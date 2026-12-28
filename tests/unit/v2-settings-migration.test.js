import { describe, expect, it, vi } from 'vitest';
import {
  carryClientSettings,
  migrateSettings,
  parseStored,
  storedReader,
  userChanges,
  worldChanges,
} from '../../src/v2/settings-migration.js';

const reader = (values) => (key) => values[key];

const fakeGame = ({ world = {}, users = {}, dsn = {}, migrated = false, gm = true } = {}) => {
  const docs = new Map();
  for (const [k, v] of Object.entries(world)) docs.set(`dicer.${k}|null`, JSON.stringify(v));
  for (const [id, values] of Object.entries(users))
    for (const [k, v] of Object.entries(values)) docs.set(`dicer.${k}|${id}`, JSON.stringify(v));
  const values = new Map([
    ['dicer.settingsMigrated', migrated],
    ...Object.entries(dsn).map(([k, v]) => [`dice-so-nice.${k}`, v]),
  ]);
  const userDocs = Object.keys(users).map((id) => ({
    id,
    name: id,
    flag: {},
    getFlag() {
      return this.flag;
    },
    setFlag: vi.fn(async function (_scope, _key, value) {
      this.flag = { ...this.flag, ...value };
    }),
  }));
  return {
    user: { isGM: gm, id: 'gm' },
    users: userDocs,
    modules: new Map([['dice-so-nice', { active: true }]]),
    settings: {
      storage: new Map([['world', { getItem: (key, user) => docs.get(`${key}|${user}`) ?? null }]]),
      get: (scope, key) => values.get(`${scope}.${key}`),
      set: vi.fn(async (scope, key, value) => values.set(`${scope}.${key}`, value)),
    },
    values,
  };
};

describe('carrying Dicer 1 settings over to Dice So Nice', () => {
  it('reads stored world and user values, even for keys Dicer 2 no longer registers', () => {
    const game = fakeGame({ world: { maxDice: 40 }, users: { u1: { timeBeforeHide: 5000 } } });
    expect(storedReader(game)('maxDice')).toBe(40);
    expect(storedReader(game, 'u1')('timeBeforeHide')).toBe(5000);
    expect(storedReader(game, 'u1')('maxDice')).toBeUndefined();
    expect(parseStored('wood')).toBe('wood');
    expect(parseStored('"wood"')).toBe('wood');
    expect(parseStored(0.25)).toBe(0.25);
  });

  it('fits the dice limit to Dice So Nice`s steps and turns ghost dice on, only over defaults', () => {
    expect(worldChanges(reader({ maxDice: 42, showGhostDice: true }))).toEqual({
      maxDiceNumber: 40,
      showGhostDice: '1',
    });
    expect(worldChanges(reader({ maxDice: 8 }))).toEqual({});
    expect(worldChanges(reader({ maxDice: 60 }), { maxDiceNumber: 50 })).toEqual({});
    expect(worldChanges(reader({ showGhostDice: true }), { showGhostDice: '2' })).toEqual({});
  });

  it('carries a player`s values, never over what they set in Dice So Nice', () => {
    const read = reader({
      timeBeforeHide: 4000,
      showExtraDice: false,
      sounds: false,
      soundVolume: 0.3,
      soundSurfaceOverride: 'world',
      diceAboveWindows: 'all',
    });
    expect(userChanges(read, 'wood')).toEqual({
      timeBeforeHide: 4000,
      showExtraDice: false,
      sounds: false,
      soundsVolume: 0.3,
      soundsSurface: 'dicer.wood',
      canvasZIndex: 'over',
    });
    expect(userChanges(reader({ soundSurfaceOverride: 'metal' }), 'wood')).toEqual({
      soundsSurface: 'dicer.metal',
    });
    const saved = userChanges(read, 'felt', {
      timeBeforeHide: 1000,
      sounds: true,
      soundsVolume: 0.5,
    });
    expect(saved).not.toHaveProperty('timeBeforeHide');
    expect(saved).toMatchObject({ sounds: false, soundsVolume: 0.3 });
    expect(userChanges(reader({}), undefined)).toEqual({});
  });

  it('runs once, for the GM, and writes each player`s Dice So Nice flag', async () => {
    const game = fakeGame({
      world: { maxDice: 50, soundSurface: 'stone' },
      users: { u1: { timeBeforeHide: 3000 }, u2: {} },
      dsn: { maxDiceNumber: 20, showGhostDice: '0' },
    });
    expect(await migrateSettings(game)).toBe(4);
    expect(game.values.get('dice-so-nice.maxDiceNumber')).toBe(50);
    expect(game.users[0].flag).toEqual({ timeBeforeHide: 3000, soundsSurface: 'dicer.stone' });
    expect(game.users[1].flag).toEqual({ soundsSurface: 'dicer.stone' });
    expect(game.values.get('dicer.settingsMigrated')).toBe(true);
    expect(await migrateSettings(game)).toBe(0);
    expect(await migrateSettings(fakeGame({ world: { maxDice: 50 }, gm: false }))).toBe(0);
  });

  it('keeps pet choices made in 2.0 for the player, and clears this browser`s copy', async () => {
    const game = fakeGame();
    game.values.set('dicer.petScale', 1);
    game.values.set('dicer.showPets', true);
    const stored = new Map([
      ['dicer.petScale', '1.5'],
      ['dicer.showPets', 'true'],
    ]);
    const storage = {
      getItem: (k) => stored.get(k) ?? null,
      removeItem: (k) => stored.delete(k),
    };
    expect(await carryClientSettings(game, storage)).toBe(1);
    expect(game.values.get('dicer.petScale')).toBe(1.5);
    expect(stored.size).toBe(0);
  });
});
