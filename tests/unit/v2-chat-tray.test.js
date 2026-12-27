import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import {
  assignDie,
  lookTints,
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
    registerChatTray({ use() {}, clear() {} }, { on });
    expect(on.mock.calls.map(([name]) => name)).toEqual(['renderChatInput', 'renderChatLog']);
    const register = vi.fn();
    registerChatTraySetting({ register });
    expect(register).toHaveBeenCalledWith(
      'dicer',
      'chatTray',
      expect.objectContaining({ scope: 'user', type: Boolean, default: true }),
    );
  });
});
