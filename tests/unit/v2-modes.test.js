import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  currentMode,
  handAvailable,
  manualConfig,
  manualOn,
  modesHere,
  nextMode,
  rolledConfig,
  setMode,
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

function world({ core = {}, dsn = {}, own = {}, manualRolls = true, dsnOn = true } = {}) {
  const values = new Map([
    ['core.diceConfiguration', core],
    ['dicer.manualStash', {}],
    ['dice-so-nice.interactiveThrows', '1'],
    ['dice-so-nice.allowInteractivity', true],
    ['dice-so-nice.persistentDice', true],
    ['dice-so-nice.immediatelyDisplayChatMessages', false],
    ...Object.entries(dsn).map(([k, v]) => [`dice-so-nice.${k}`, v]),
  ]);
  const user = flagDoc(
    'u1',
    { 'dice-so-nice': { settings: own } },
    { hasPermission: () => manualRolls },
  );
  const game = {
    user,
    modules: new Map([['dice-so-nice', { active: dsnOn }]]),
    settings: {
      get: (m, k) => values.get(`${m}.${k}`),
      set: vi.fn(async (m, k, v) => void values.set(`${m}.${k}`, v)),
    },
    i18n: { localize: (k) => k, format: (k) => k },
  };
  const ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
  return { game, CONFIG, ui, values, user };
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

  it('offers by hand only where Dice So Nice allows interactive throws', () => {
    expect(modesHere(world())).toEqual(['auto', 'manual', 'hand']);
    for (const w of [
      world({ dsn: { interactiveThrows: '0' } }),
      world({ dsn: { persistentDice: false } }),
      world({ dsn: { immediatelyDisplayChatMessages: true } }),
      world({ own: { visibility: 'none' } }),
      world({ dsnOn: false }),
    ]) {
      expect(handAvailable(w)).toBe(false);
      expect(modesHere(w)).toEqual(['auto', 'manual']);
    }
  });

  it('does not type in dice without the Make Manual Rolls permission', async () => {
    const w = world({ manualRolls: false });
    expect(await setMode('manual', w)).toBe(false);
    expect(w.ui.notifications.warn).toHaveBeenCalledWith('DICER.Manual.NoPermission');
    expect(currentMode(w)).toBe('auto');
  });

  it('refuses by hand where it is off, with a word on why', async () => {
    const w = world({ dsn: { interactiveThrows: '0' } });
    expect(await setMode('hand', w)).toBe(false);
    expect(w.ui.notifications.warn).toHaveBeenCalledWith('DICER.Manual.NoHand');
  });
});
