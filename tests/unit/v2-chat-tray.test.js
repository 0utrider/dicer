import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import {
  assignDie,
  canThrowByHand,
  lookTints,
  postHandThrow,
  registerChatTray,
  registerChatTraySetting,
  v2TrayServices,
} from '../../src/v2/tray/register.js';

function user(flags = {}, color = '#3366cc') {
  const store = structuredClone(flags);
  return {
    id: 'me',
    color,
    getFlag: (scope, key) => store[scope]?.[key],
    setFlag: vi.fn(async (scope, key, value) => void ((store[scope] ??= {})[key] = value)),
    unsetFlag: vi.fn(async (scope, key) => void delete store[scope]?.[key]),
    store,
  };
}

const theme = BUILTIN_THEMES.find((t) => t.id !== 'default');

afterEach(() => vi.unstubAllGlobals());

describe('v2 chat dice bar', () => {
  it('tints the die buttons as the player`s Dice So Nice look, die type by die type', () => {
    const me = user({
      'dice-so-nice': {
        appearance: {
          global: { diceColor: '#112233', labelColor: '#ffffff' },
          d20: { diceColor: '#aa0000' },
        },
      },
    });
    const tints = lookTints(me);
    expect(tints.d6).toEqual({ body: '#112233', number: '#ffffff' });
    expect(tints.d20.body).toBe('#aa0000');
  });

  it('tints in the player`s colour when they never saved a look, as Dice So Nice draws them', () => {
    expect(lookTints(user({}, '#3366cc')).d8.body).toBe('#3366cc');
    expect(lookTints(user({}, null))).toBeNull();
  });

  it('puts a theme on one die type, keeping the rest of the look, and takes it off again', async () => {
    vi.stubGlobal('game', { socket: null });
    const me = user({ 'dice-so-nice': { appearance: { global: { diceColor: '#112233' } } } });
    await assignDie(me, 'd20', theme, null);
    const look = me.store['dice-so-nice'].appearance;
    expect(look.global).toEqual({ diceColor: '#112233' });
    const whole = dsnAppearance(theme);
    expect(look.d20).toEqual(whole.d20 ?? whole.global);
    expect(me.store.dicer.appearance.d20).toMatchObject({ theme: theme.id });
    expect(me.store['dice-so-nice'].saved).toEqual({ appearance: true, sfx: false });
    await assignDie(me, 'd20', null, null);
    expect(me.store['dice-so-nice'].appearance).toEqual({ global: { diceColor: '#112233' } });
    expect(me.store.dicer.appearance).toBeUndefined();
  });

  it('picks the theme for all dice through the player`s theme choice, or clears it', async () => {
    const choice = { use: vi.fn(), clear: vi.fn() };
    const me = user();
    const services = v2TrayServices(choice, { getUser: () => me });
    await services.assign('default', theme.id);
    expect(choice.use).toHaveBeenCalledWith(expect.objectContaining({ id: theme.id }));
    await services.assign('default', null);
    expect(choice.clear).toHaveBeenCalledTimes(1);
    expect(services.canThrow()).toBe(false);
  });

  it('docks under the chat on each chat render, with its setting registered by Dicer 1`s name', () => {
    const on = vi.fn();
    const once = vi.fn();
    registerChatTray({ use() {}, clear() {} }, { on, once });
    expect(on.mock.calls.map(([name]) => name)).toEqual(['renderChatInput', 'renderChatLog']);
    expect(once).toHaveBeenCalledWith('ready', expect.any(Function));
    const register = vi.fn();
    registerChatTraySetting({ register });
    expect(register).toHaveBeenCalledWith(
      'dicer',
      'chatTray',
      expect.objectContaining({ scope: 'user', type: Boolean, default: true }),
    );
  });
});

describe('v2 chat dice bar throws by hand', () => {
  function world({ dsn = {}, own = {}, allowed = 'all', box = true, role = 1 } = {}) {
    const values = {
      'dice-so-nice.interactiveThrows': '1',
      'dice-so-nice.allowInteractivity': true,
      'dice-so-nice.persistentDice': true,
      'dice-so-nice.immediatelyDisplayChatMessages': false,
      'dicer.handRollsAllowed': allowed,
      ...dsn,
    };
    return {
      modules: new Map([['dice-so-nice', { active: true }]]),
      settings: { get: (m, k) => values[`${m}.${k}`] },
      user: { id: 'me', role, getFlag: () => own },
      dice3d: box ? { box: {} } : null,
    };
  }

  it('lets the dice be dragged onto the table where Dice So Nice`s interactive throws work', () => {
    expect(canThrowByHand({ game: world() })).toBe(true);
    expect(
      canThrowByHand({ game: world({ dsn: { 'dice-so-nice.interactiveThrows': '0' } }) }),
    ).toBe(false);
    expect(canThrowByHand({ game: world({ own: { visibility: 'none' } }) })).toBe(false);
    expect(canThrowByHand({ game: world({ box: false }) })).toBe(false);
    expect(canThrowByHand({ game: world({ allowed: 'trusted' }) })).toBe(false);
    expect(canThrowByHand({ game: world({ allowed: 'trusted', role: 2 }) })).toBe(true);
  });

  it('posts the dropped dice with Dice So Nice`s hand-throw request, so its throw takes over', async () => {
    const toMessage = vi.fn(async () => ({ id: 'm1' }));
    const Roll = vi.fn(function Roll(formula) {
      this.formula = formula;
      this.toMessage = toMessage;
    });
    const msg = await postHandThrow({ counts: { d6: 2 }, modifier: 1, mode: 'gm' }, { Roll });
    expect(Roll).toHaveBeenCalledWith('2d6 + 1');
    expect(toMessage).toHaveBeenCalledWith(
      { flags: { 'dice-so-nice': { interactive: true } } },
      { messageMode: 'gm' },
    );
    expect(msg).toEqual({ id: 'm1' });
    await postHandThrow({ counts: { d20: 1 }, formula: '2d20kh' }, { Roll });
    expect(Roll).toHaveBeenLastCalledWith('2d20kh');
    expect(await postHandThrow({ counts: {} }, { Roll })).toBeNull();
  });

  it('hands the throw to the bar`s drag', async () => {
    const services = v2TrayServices({}, { canThrow: () => true });
    expect(services.canThrow()).toBe(true);
    expect(typeof services.throwTray).toBe('function');
  });
});
