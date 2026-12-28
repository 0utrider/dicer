// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FOLLOW_MS,
  HAND_WINDOW,
  handAllowed,
  handRequest,
  hookFirst,
  registerHandRolls,
  registerHandSettings,
  spawnHandDice,
} from '../../src/v2/rolls/hand.js';
import { flagDoc } from '../helpers/v2-world.js';
import { buildForm } from '../../src/ui/roll-filters.js';

const me = { id: 'me', role: 1, isGM: false };
const message = ({ flags = {}, n = 1, author = 'me', whisper = [], blind = false } = {}) => {
  const msg = {
    flags: structuredClone(flags),
    author: author ? { id: author } : null,
    whisper,
    blind,
    rolls: [{ dice: [{ number: n, faces: 20 }] }],
  };
  msg.updateSource = vi.fn((changes) => {
    for (const [path, value] of Object.entries(changes)) {
      const [, scope, key] = path.split('.');
      (msg.flags[scope] ??= {})[key] = value;
    }
  });
  return msg;
};
const settings =
  (values = {}) =>
  (key, fallback) =>
    key in values ? values[key] : fallback;
const initiative = { core: { initiativeRoll: true } };

afterEach(() => vi.unstubAllGlobals());

describe('v2 who may roll by hand', () => {
  it('follows Dicer 1`s roles: everyone, trusted, GMs only or nobody', () => {
    const trusted = { role: 2 };
    expect(handAllowed(me, 'all')).toBe(true);
    expect(handAllowed(me, 'trusted')).toBe(false);
    expect(handAllowed(trusted, 'trusted')).toBe(true);
    expect(handAllowed(trusted, 'gm')).toBe(false);
    expect(handAllowed({ isGM: true }, 'gm')).toBe(true);
    expect(handAllowed({ isGM: true }, 'none')).toBe(false);
    expect(handAllowed(null)).toBe(false);
  });
});

describe('v2 hand-roll request on the chat message', () => {
  it('never throws by hand for a player the GM does not allow', () => {
    const get = settings({ handRollsAllowed: 'trusted', handRollsRequired: true });
    expect(handRequest(message(), { user: me, get })).toBe(false);
  });

  it('forces a hand throw while the GM requires it, except a kind the world default sets to Off', () => {
    const world = { hand: { initiative: 'off' } };
    const get = settings({ handRollsRequired: true, rollFiltersDefault: world });
    expect(handRequest(message(), { user: me, get })).toBe(true);
    expect(handRequest(message({ flags: initiative }), { user: me, get })).toBe(false);
  });

  it('reads the roll filters`s hand column, the most cautious kind first, else All rolls', () => {
    const mine = { hand: { initiative: 'off', big: 'always' }, bigDice: 3 };
    const get = settings({ rollFilters: mine, handRolls: 'always' });
    expect(handRequest(message(), { user: me, get })).toBe(true);
    expect(handRequest(message({ n: 5 }), { user: me, get })).toBe(true);
    expect(handRequest(message({ n: 5, flags: initiative }), { user: me, get })).toBe(false);
    const combat = settings({ rollFiltersDefault: { hand: { combat: 'always' } } });
    expect(handRequest(message(), { user: me, get: combat, combat: { started: true } })).toBe(true);
    expect(handRequest(message(), { user: me, get: combat, combat: null })).toBeUndefined();
  });

  it('leaves Dice So Nice to decide when nothing was chosen, or Dicer 1`s Ask each time', () => {
    expect(handRequest(message(), { user: me, get: settings() })).toBeUndefined();
    expect(
      handRequest(message(), { user: me, get: settings({ handRolls: 'ask' }) }),
    ).toBeUndefined();
  });

  it('keeps a request another module made, and leaves other people`s messages alone', () => {
    const get = settings({ handRollsRequired: true });
    const asked = message({ flags: { 'dice-so-nice': { interactive: false } } });
    expect(handRequest(asked, { user: me, get })).toBeUndefined();
    expect(handRequest(message({ author: 'gm' }), { user: me, get })).toBeUndefined();
    expect(handRequest({ rolls: [] }, { user: me, get })).toBeUndefined();
  });

  it('throws a follow-up roll for the player, even while hand rolls are required', () => {
    const get = settings({ handRollsRequired: true });
    expect(handRequest(message(), { user: me, get, following: true })).toBe(false);
    const off = settings({ handRollsRequired: true, handFollowUps: false });
    expect(handRequest(message(), { user: me, get: off, following: true })).toBe(true);
  });
});

describe('v2 hand-roll hooks', () => {
  function hooks() {
    const events = {};
    return {
      events,
      handlers: {},
      on(name, fn) {
        (events[name] ??= []).push({ hook: name, fn });
        this.handlers[name] = fn;
        return events[name].length;
      },
    };
  }

  it('puts its check ahead of Dice So Nice`s own preCreateChatMessage', () => {
    const h = hooks();
    const dsn = () => {};
    h.on('preCreateChatMessage', dsn);
    const ours = () => {};
    hookFirst(h, 'preCreateChatMessage', ours);
    expect(h.events.preCreateChatMessage.map((e) => e.fn)).toEqual([ours, dsn]);
  });

  it('stamps the Dice So Nice request flag, and opens the follow-up window after a hand throw', () => {
    const h = hooks();
    let t = 1000;
    const thrown = message();
    const game = {
      user: me,
      combat: null,
      messages: { get: (id) => (id === 'm1' ? thrown : null) },
    };
    registerHandRolls(h, {
      game: () => game,
      now: () => t,
      get: settings({ handRollsRequired: true }),
    });
    const first = message();
    h.handlers.preCreateChatMessage(first);
    expect(first.flags['dice-so-nice'].interactive).toBe(true);
    h.handlers.diceSoNicePendingThrowClosed('m1');
    t += FOLLOW_MS - 1;
    const followUp = message();
    h.handlers.preCreateChatMessage(followUp);
    expect(followUp.flags['dice-so-nice'].interactive).toBe(false);
    t += 2;
    const later = message();
    h.handlers.preCreateChatMessage(later);
    expect(later.flags['dice-so-nice'].interactive).toBe(true);
  });

  it('touches nothing when Dice So Nice decides', () => {
    const h = hooks();
    registerHandRolls(h, { game: () => ({ user: me }), get: settings() });
    const plain = message();
    h.handlers.preCreateChatMessage(plain);
    expect(plain.updateSource).not.toHaveBeenCalled();
  });

  it('registers Dicer 1`s hand settings under their old keys', () => {
    const register = vi.fn();
    registerHandSettings({ register });
    const keys = register.mock.calls.map(([, key]) => key);
    expect(keys).toEqual([
      'handRollsAllowed',
      'handRollsRequired',
      'handFollowUps',
      'handDiceLikeV1',
      'handRolls',
    ]);
    expect(register.mock.calls[0][2]).toMatchObject({ scope: 'world', default: 'all' });
    expect(register.mock.calls[2][2]).toMatchObject({ scope: 'user', default: true });
  });
});

describe('v2 roll filters hand column', () => {
  it('offers Off and Always, and Dice So Nice`s choice when the world sets nothing', () => {
    vi.stubGlobal('game', { i18n: { localize: (k) => k, format: (k, d) => `${k}:${d.mode}` } });
    const form = buildForm({}, {}, true, '', { hand: HAND_WINDOW });
    const mineAll = form.querySelector('select[name="mine.hand.all"]');
    const worldAll = form.querySelector('select[name="world.hand.all"]');
    expect([...mineAll.options].map((o) => o.value)).toEqual(['', 'off', 'always']);
    expect(mineAll.options[0].textContent).toBe(
      'DICER.RollFilters.Default:DICER.V2.Rolling.HandDsn',
    );
    expect([...worldAll.options].map((o) => o.value)).toEqual(['', 'off', 'always']);
    expect(worldAll.value).toBe('');
    expect(form.textContent).toContain('DICER.V2.Rolling.HandIntro');
    expect(form.querySelector('select[name="mine.hand.damage"]')).not.toBeNull();
  });

  it('keeps Dicer 1`s form as it was', () => {
    vi.stubGlobal('game', { i18n: { localize: (k) => k, format: (k, d) => `${k}:${d.mode}` } });
    const form = buildForm({}, {}, true, '');
    const worldAll = form.querySelector('select[name="world.hand.all"]');
    expect([...worldAll.options].map((o) => o.value)).toEqual(['off', 'ask', 'always']);
    expect(form.textContent).toContain('DICER.RollFilters.HandIntro');
  });
});

describe('v2 hand-thrown dice vanish after the roll', () => {
  it('turns on Dice So Nice`s dice spawning once per player, then leaves their choice alone', async () => {
    const user = flagDoc('u1', { 'dice-so-nice': { settings: { ambiance: 'x' } } });
    expect(await spawnHandDice(user)).toBe(true);
    expect(user.getFlag('dice-so-nice', 'settings')).toEqual({
      ambiance: 'x',
      interactiveThrowsAutoSpawn: true,
    });
    await user.setFlag('dice-so-nice', 'settings', { interactiveThrowsAutoSpawn: false });
    expect(await spawnHandDice(user)).toBe(false);
    expect(user.getFlag('dice-so-nice', 'settings').interactiveThrowsAutoSpawn).toBe(false);
    expect(await spawnHandDice(user, { once: false })).toBe(true);
    expect(user.getFlag('dice-so-nice', 'settings').interactiveThrowsAutoSpawn).toBe(true);
  });

  it('does it at ready while the world setting is on and Dice So Nice is active', async () => {
    const ready = [];
    const h = { on: vi.fn(), once: (name, fn) => name === 'ready' && ready.push(fn) };
    const user = flagDoc('u1');
    const game = { user, modules: new Map([['dice-so-nice', { active: true }]]) };
    registerHandRolls(h, { game: () => game, get: settings({ handDiceLikeV1: false }) });
    registerHandRolls(h, { game: () => game, get: settings() });
    ready.forEach((fn) => fn());
    await Promise.resolve();
    await Promise.resolve();
    expect(user.getFlag('dice-so-nice', 'settings').interactiveThrowsAutoSpawn).toBe(true);
    expect(user.getFlag('dicer', 'handDiceSpawned')).toBe(true);
  });
});
