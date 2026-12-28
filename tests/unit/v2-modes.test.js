import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  currentMode,
  handAvailable,
  handBlockers,
  manualConfig,
  manualOn,
  modesHere,
  nextMode,
  rolledConfig,
  setMode,
  stepMode,
} from '../../src/v2/tray/modes.js';
import { flagDoc } from '../helpers/v2-world.js';

const CONFIG = {
  Dice: {
    fulfillment: {
      dice: { d4: {}, d6: {}, d20: {} },
      methods: {
        manual: { interactive: true },
        pixels: { interactive: true },
        'dice-so-nice': { interactive: true },
        mersenne: {},
      },
    },
  },
};

function world({
  core = {},
  dsn = {},
  own = {},
  manualRolls = true,
  dsnOn = true,
  gm = false,
  allowed = 'all',
  likeV1 = true,
  handRolls = '',
  required = false,
  confirm = async () => true,
} = {}) {
  const values = new Map([
    ['core.diceConfiguration', core],
    ['dicer.manualStash', {}],
    ['dicer.handRollsAllowed', allowed],
    ['dicer.handDiceLikeV1', likeV1],
    ['dicer.handRolls', handRolls],
    ['dicer.handRollsRequired', required],
    ['dice-so-nice.interactiveThrows', '1'],
    ['dice-so-nice.allowInteractivity', true],
    ['dice-so-nice.persistentDice', true],
    ['dice-so-nice.immediatelyDisplayChatMessages', false],
    ...Object.entries(dsn).map(([k, v]) => [`dice-so-nice.${k}`, v]),
  ]);
  const user = flagDoc(
    'u1',
    { 'dice-so-nice': { settings: own } },
    { hasPermission: () => manualRolls, isGM: gm, role: gm ? 4 : 1 },
  );
  const game = {
    user,
    modules: new Map([['dice-so-nice', { active: dsnOn }]]),
    settings: {
      get: (m, k) => values.get(`${m}.${k}`),
      set: vi.fn(async (m, k, v) => void values.set(`${m}.${k}`, v)),
    },
    i18n: { localize: (k) => k, format: (k, d) => `${k}:${d?.settings ?? ''}` },
  };
  const ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
  return { game, CONFIG, ui, values, user, confirm: vi.fn(confirm), reload: vi.fn() };
}

afterEach(() => vi.restoreAllMocks());

describe('v2 dice mode switch: typed-in dice', () => {
  it('types in every die and keeps dice on electronic dice', () => {
    const { out, stash } = manualConfig({ d4: 'pixels', d20: 'dice-so-nice' }, CONFIG);
    expect(out).toEqual({ d4: 'pixels', d6: 'manual', d20: 'manual', default: 'manual' });
    expect(stash).toEqual({ d6: '', d20: 'dice-so-nice', default: '' });
    expect(manualOn(out, CONFIG)).toBe(true);
    expect(manualOn({ d6: 'manual' }, CONFIG)).toBe(false);
  });

  it('puts back what the dice had before', () => {
    const { out, stash } = manualConfig({ d4: 'pixels', d20: 'dice-so-nice' }, CONFIG);
    expect(rolledConfig(out, stash, CONFIG)).toEqual({ d4: 'pixels', d20: 'dice-so-nice' });
  });
});

describe('v2 dice mode switch: hand rolls the GM requires', () => {
  it('shows a player only By hand, and leaves the GM free', () => {
    const player = world({ required: true, handRolls: 'off' });
    expect(currentMode(player)).toBe('hand');
    expect(modesHere(player)).toEqual(['hand']);
    const gm = world({ required: true, gm: true });
    expect(currentMode(gm)).toBe('auto');
    expect(modesHere(gm)).toEqual(['auto', 'manual', 'hand']);
  });
});

describe('v2 dice mode switch: modes', () => {
  it('steps from rolled to typed in to thrown by hand and back', async () => {
    const w = world();
    expect(currentMode(w)).toBe('auto');
    expect(nextMode(w)).toBe('manual');
    await setMode('manual', w);
    expect(currentMode(w)).toBe('manual');
    expect(nextMode(w)).toBe('hand');
    await setMode('hand', w);
    expect(currentMode(w)).toBe('hand');
    expect(w.values.get('core.diceConfiguration')).toEqual({});
    expect(w.user.getFlag('dice-so-nice', 'settings').interactiveThrowsUser).toBe('on');
    expect(w.user.getFlag('dice-so-nice', 'settings').interactiveThrowsAutoSpawn).toBe(true);
    await setMode('auto', w);
    expect(currentMode(w)).toBe('auto');
    expect(w.user.getFlag('dice-so-nice', 'settings').interactiveThrowsUser).toBe('default');
  });

  it('turns off throws that are on by default in the world, and keeps a player`s Never', async () => {
    const w = world({ dsn: { interactiveThrows: '2' } });
    expect(currentMode(w)).toBe('hand');
    await setMode('auto', w);
    expect(w.user.getFlag('dice-so-nice', 'settings').interactiveThrowsUser).toBe('off');
    const never = world({
      dsn: { interactiveThrows: '2' },
      own: { interactiveThrowsUser: 'disabled' },
    });
    await setMode('manual', never);
    expect(never.user.setFlag).not.toHaveBeenCalled();
  });

  it('offers by hand wherever Dice So Nice is on and the GM lets the player', () => {
    expect(modesHere(world())).toEqual(['auto', 'manual', 'hand']);
    for (const w of [
      world({ dsn: { interactiveThrows: '0' } }),
      world({ dsn: { persistentDice: false } }),
      world({ dsn: { immediatelyDisplayChatMessages: true } }),
      world({ own: { visibility: 'none' } }),
    ]) {
      expect(handAvailable(w)).toBe(false);
      expect(modesHere(w)).toEqual(['auto', 'manual', 'hand']);
    }
    expect(modesHere(world({ dsnOn: false }))).toEqual(['auto', 'manual']);
    expect(modesHere(world({ allowed: 'trusted' }))).toEqual(['auto', 'manual']);
    expect(modesHere(world({ allowed: 'gm', gm: true }))).toEqual(['auto', 'manual', 'hand']);
  });

  it('does not type in dice without the Make Manual Rolls permission', async () => {
    const w = world({ manualRolls: false });
    expect(await setMode('manual', w)).toBe(false);
    expect(w.ui.notifications.warn).toHaveBeenCalledWith('DICER.Manual.NoPermission');
    expect(currentMode(w)).toBe('auto');
  });

  it('tells a player which Dice So Nice settings block hand throws, and to ask the GM', async () => {
    const w = world({ dsn: { interactiveThrows: '0', persistentDice: false } });
    expect(handBlockers(w)).toEqual(['interactiveThrows', 'persistentDice']);
    expect(await setMode('hand', w)).toBe(false);
    expect(w.ui.notifications.warn).toHaveBeenCalledWith(
      'DICER.V2.Rolling.AskGm:DICER.V2.Rolling.Block.interactiveThrows, DICER.V2.Rolling.Block.persistentDice',
    );
    expect(w.confirm).not.toHaveBeenCalled();
    expect(w.values.get('dice-so-nice.interactiveThrows')).toBe('0');
    const own = world({ own: { visibility: 'none' } });
    await setMode('hand', own);
    expect(own.ui.notifications.warn).toHaveBeenCalledWith('DICER.V2.Rolling.OwnDice');
  });

  it('turns hand throws on for a GM who confirms, then reloads for persistent dice', async () => {
    const w = world({
      gm: true,
      dsn: {
        interactiveThrows: '0',
        allowInteractivity: false,
        persistentDice: false,
        immediatelyDisplayChatMessages: true,
      },
    });
    expect(await setMode('hand', w)).toBe(true);
    expect(w.confirm).toHaveBeenCalledWith(w, [
      'interactiveThrows',
      'allowInteractivity',
      'persistentDice',
      'immediatelyDisplayChatMessages',
    ]);
    expect(w.values.get('dice-so-nice.interactiveThrows')).toBe('1');
    expect(w.values.get('dice-so-nice.allowInteractivity')).toBe(true);
    expect(w.values.get('dice-so-nice.persistentDice')).toBe(true);
    expect(w.values.get('dice-so-nice.immediatelyDisplayChatMessages')).toBe(false);
    expect(w.user.getFlag('dice-so-nice', 'settings').interactiveThrowsUser).toBe('on');
    expect(w.reload).toHaveBeenCalledTimes(1);
    const quick = world({ gm: true, dsn: { allowInteractivity: false } });
    expect(await setMode('hand', quick)).toBe(true);
    expect(quick.reload).not.toHaveBeenCalled();
    expect(currentMode(quick)).toBe('hand');
  });

  it('changes nothing when the GM says no', async () => {
    const w = world({ gm: true, dsn: { persistentDice: false }, confirm: async () => false });
    expect(await setMode('hand', w)).toBe(false);
    expect(w.values.get('dice-so-nice.persistentDice')).toBe(false);
    expect(w.reload).not.toHaveBeenCalled();
  });

  it('refuses by hand for a player the GM does not allow', async () => {
    const w = world({ allowed: 'none' });
    expect(await setMode('hand', w)).toBe(false);
    expect(w.ui.notifications.warn).toHaveBeenCalledWith('DICER.V2.Rolling.NotAllowed');
  });

  it('steps on past a refused hand mode, so the switch never sticks', async () => {
    const w = world({ dsn: { interactiveThrows: '0' } });
    await setMode('manual', w);
    expect(await stepMode(w)).toBe(true);
    expect(currentMode(w)).toBe('auto');
  });

  it('leaves the dice on the table when the Dicer 1 vanish setting is off', async () => {
    const w = world({ likeV1: false });
    await setMode('hand', w);
    expect(w.user.getFlag('dice-so-nice', 'settings').interactiveThrowsAutoSpawn).toBeUndefined();
  });
});

describe("v2 dice mode switch: Dicer's own hand setting", () => {
  it("does not show the hand while Dicer's own setting rolls for the player", () => {
    const e = world({ own: { interactiveThrowsUser: 'on' }, handRolls: 'off' });
    expect(currentMode(e)).toBe('auto');
    expect(currentMode(world({ own: { interactiveThrowsUser: 'on' } }))).toBe('hand');
  });

  it('clears a leftover Dicer 1 "off" when the player picks throw by hand', async () => {
    const e = world({ own: { interactiveThrowsUser: 'on' }, handRolls: 'off' });
    expect(await setMode('hand', e)).toBe(true);
    expect(e.values.get('dicer.handRolls')).toBe('');
    expect(currentMode(e)).toBe('hand');
  });

  it('clears "always" when the player leaves throw by hand', async () => {
    const e = world({ own: { interactiveThrowsUser: 'on' }, handRolls: 'always' });
    expect(await setMode('auto', e)).toBe(true);
    expect(e.values.get('dicer.handRolls')).toBe('');
    expect(currentMode(e)).toBe('auto');
  });

  it("leaves Dicer's setting alone when it agrees", async () => {
    const e = world({ handRolls: 'off' });
    await setMode('auto', e);
    expect(e.values.get('dicer.handRolls')).toBe('off');
  });
});
