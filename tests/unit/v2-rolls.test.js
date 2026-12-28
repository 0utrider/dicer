import { describe, expect, it, vi } from 'vitest';
import {
  addRollRoles,
  dressRoll,
  registerRolls,
  rollKindOf,
  skipsRoll,
} from '../../src/v2/rolls/register.js';

const die = (options = {}) => ({ number: 1, faces: 20, options });
const rollOf = (...dice) => ({ dice });

describe('v2 roles per kind of roll', () => {
  it('reads the kind from PF2e`s context, dnd5e`s message type or old flag, and initiative', () => {
    expect(rollKindOf({ flags: { pf2e: { context: { type: 'attack-roll' } } } })).toBe('attack');
    expect(rollKindOf({ type: 'save', flags: {} })).toBe('save');
    expect(rollKindOf({ flags: { dnd5e: { roll: { type: 'skill' } } } })).toBe('skill');
    expect(rollKindOf({ flags: { core: { initiativeRoll: true } } })).toBe('initiative');
    expect(rollKindOf({ flags: { pf2e: { context: { type: 'flat-check' } } } })).toBe('check');
    expect(rollKindOf({ type: 'base', flags: {} })).toBeNull();
    expect(rollKindOf(null)).toBeNull();
  });

  it('registers Dicer`s roles in Dice So Nice, each customizable by players', () => {
    const addRole = vi.fn();
    addRollRoles({ addRole }, (k) => k);
    expect(addRole).toHaveBeenCalledTimes(5);
    expect(addRole).toHaveBeenCalledWith(
      { id: 'dicer-attack', label: 'DICER.Themes.Role.attack', group: 'Dicer', customizable: true },
      { package: 'dicer' },
    );
  });

  it('gives an attack`s dice the attack role, keeps a die`s own role, and never touches damage', () => {
    const own = die({ dsnRole: 'daggerheart-hope' });
    const plain = die();
    dressRoll(
      { flags: { pf2e: { context: { type: 'attack-roll' } } } },
      { roll: rollOf(own, plain) },
    );
    expect(plain.options.dsnRole).toBe('dicer-attack');
    expect(own.options.dsnRole).toBe('daggerheart-hope');
    const fire = die();
    dressRoll({ type: 'damage', flags: {} }, { roll: rollOf(fire) });
    expect(fire.options.dsnRole).toBeUndefined();
  });
});

describe('v2 dice in player colours', () => {
  it('colours a player`s dice in their colour when the world asks for it', () => {
    const d = die();
    dressRoll(null, { roll: rollOf(d), user: { color: '#3366FF' } }, { playerColours: true });
    expect(d.options.appearance).toEqual({
      background: '#3366ff',
      edge: '#3366ff',
    });
  });

  it('keeps dice that name their own look, damage dice, and everything when the switch is off', () => {
    const colorset = die({ colorset: 'fire' });
    const off = die();
    dressRoll(
      null,
      { roll: rollOf(colorset), user: { color: '#3366ff' } },
      { playerColours: true },
    );
    dressRoll(null, { roll: rollOf(off), user: { color: '#3366ff' } });
    expect(colorset.options.appearance).toBeUndefined();
    expect(off.options.appearance).toBeUndefined();
    const dmg = die();
    dressRoll(
      { type: 'damage', flags: {} },
      { roll: rollOf(dmg), user: { color: '#3366ff' } },
      { playerColours: true },
    );
    expect(dmg.options.appearance).toBeUndefined();
    const attack = die();
    dressRoll(
      { type: 'attack', flags: {} },
      { roll: rollOf(attack), user: { color: '#3366ff' } },
      { playerColours: true },
    );
    expect(attack.options).toMatchObject({
      dsnRole: 'dicer-attack',
      appearance: { background: '#3366ff' },
    });
  });
});

describe('v2 roll filters', () => {
  const user = { id: 'me' };
  const message = (over = {}) => ({
    author: { id: 'other' },
    whisper: [],
    flags: {},
    rolls: [rollOf(die())],
    ...over,
  });

  it('skips the rolls a player filtered out, here only', () => {
    expect(skipsRoll(message(), { user, mine: { others: 'skip' }, world: {} })).toBe(true);
    expect(
      skipsRoll(message({ author: { id: 'me' } }), { user, mine: { others: 'skip' }, world: {} }),
    ).toBe(false);
    expect(skipsRoll(message(), { user, mine: {}, world: { others: 'skip' } })).toBe(true);
    expect(
      skipsRoll(message(), { user, mine: { others: 'show' }, world: { others: 'skip' } }),
    ).toBe(false);
  });

  it('knows dnd5e 6`s damage messages, and leaves rolls without dice alone', () => {
    expect(
      skipsRoll(message({ type: 'damage', author: { id: 'me' } }), {
        user,
        mine: { damage: 'skip' },
        world: {},
      }),
    ).toBe(true);
    expect(
      skipsRoll(message({ rolls: [rollOf()] }), { user, mine: { others: 'skip' }, world: {} }),
    ).toBe(false);
  });

  it('turns the 3D roll off through Dice So Nice`s pre-process hook', () => {
    const handlers = {};
    const hooks = { on: (n, f) => (handlers[n] = f), once: (n, f) => (handlers[n] = f) };
    globalThis.game = {
      user,
      combat: null,
      messages: new Map([['m1', message()]]),
      settings: { get: (_m, k) => (k === 'rollFilters' ? { others: 'skip' } : {}) },
    };
    registerRolls(hooks);
    const interception = { willTrigger3DRoll: true };
    handlers.diceSoNiceMessagePreProcess('m1', interception);
    expect(interception.willTrigger3DRoll).toBe(false);
    delete globalThis.game;
  });
});

describe('v2 player colours with a number size', () => {
  it('colours a die that only carries its number size, and keeps the size', () => {
    const sized = die({ appearance: { fontScale: { d6: 0.845 } } });
    dressRoll(null, { roll: rollOf(sized), user: { color: '#3366ff' } }, { playerColours: true });
    expect(sized.options.appearance).toEqual({
      fontScale: { d6: 0.845 },
      background: '#3366ff',
      edge: '#3366ff',
    });
  });
});

describe('v2 damage roles', () => {
  const pf2eDamage = { flags: { pf2e: { context: { type: 'damage-roll' } } } };

  it('gives a PF2e damage instance`s dice the role of its type when Dice So Nice has it', () => {
    const spark = die();
    const cut = die();
    const roll = {
      dice: [spark, cut],
      terms: [
        { type: 'electricity', terms: [spark] },
        { type: 'slashing', terms: [cut] },
      ],
    };
    dressRoll(pf2eDamage, { roll }, { hasRole: (id) => id === 'electricity' });
    expect(spark.options.dsnRole).toBe('electricity');
    expect(cut.options.dsnRole).toBeUndefined();
  });

  it('keeps a damage die`s own role, and falls back from cold to ice', () => {
    const own = die({ dsnRole: 'my-fire' });
    const chill = die();
    const roll = {
      dice: [own, chill],
      terms: [
        { type: 'fire', terms: [own] },
        { type: 'cold', terms: [chill] },
      ],
    };
    dressRoll(pf2eDamage, { roll }, { hasRole: (id) => id === 'ice' || id === 'fire' });
    expect(own.options.dsnRole).toBe('my-fire');
    expect(chill.options.dsnRole).toBe('ice');
  });
});
