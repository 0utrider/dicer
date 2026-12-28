import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { physicsConfig, setMode, syncPhysics } from '../../src/v2/tray/modes.js';
import {
  catchThrow,
  catching,
  needOf,
  letGo,
  physicsResolver,
  sweepLeftovers,
  thrownBy,
  throwable,
  throwByHand,
} from '../../src/v2/rolls/physics.js';
import { handRequest } from '../../src/v2/rolls/hand.js';
import { flagDoc } from '../helpers/v2-world.js';

const CONFIG = {
  Dice: {
    fulfillment: {
      defaultMethod: 'mersenne',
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

function world({ core = {}, physics = true, stash = {}, method = true } = {}) {
  const values = new Map([
    ['core.diceConfiguration', core],
    ['dicer.manualStash', {}],
    ['dicer.physicsStash', stash],
    ['dicer.physicsResults', physics],
    ['dicer.handRollsAllowed', 'all'],
    ['dicer.handDiceLikeV1', false],
    ['dicer.handRolls', ''],
    ['dice-so-nice.interactiveThrows', '1'],
    ['dice-so-nice.allowInteractivity', true],
    ['dice-so-nice.persistentDice', true],
    ['dice-so-nice.immediatelyDisplayChatMessages', false],
  ]);
  const user = flagDoc('u1', {}, { hasPermission: () => true, isGM: false, role: 1 });
  const game = {
    user,
    modules: new Map([['dice-so-nice', { active: true }]]),
    settings: {
      get: (m, k) => values.get(`${m}.${k}`),
      set: vi.fn(async (m, k, v) => void values.set(`${m}.${k}`, v)),
    },
    i18n: { localize: (k) => k, format: (k) => k },
  };
  const methods = { ...CONFIG.Dice.fulfillment.methods };
  if (!method) delete methods['dice-so-nice'];
  const config = { Dice: { fulfillment: { ...CONFIG.Dice.fulfillment, methods } } };
  const ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
  return { game, CONFIG: config, ui, values };
}

const die = (faces, number = 1, results = []) => ({
  denomination: `d${faces}`,
  faces,
  number,
  results: [...results],
});

afterEach(() => vi.restoreAllMocks());

describe('v2 physics decides the result: dice configuration', () => {
  it('puts every die on the 3D dice method and keeps electronic dice', () => {
    const { out, stash } = physicsConfig({ d4: 'pixels', d6: 'mersenne' }, {}, true, CONFIG);
    expect(out).toEqual({
      d4: 'pixels',
      d6: 'dice-so-nice',
      d20: 'dice-so-nice',
      default: 'dice-so-nice',
    });
    expect(stash).toEqual({ d6: 'mersenne', d20: '', default: '' });
  });

  it('puts back what it took, and keeps a die the player moved since', () => {
    const core = { d4: 'pixels', d6: 'dice-so-nice', d20: 'manual', default: 'dice-so-nice' };
    const { out, stash } = physicsConfig(
      core,
      { d6: 'mersenne', d20: '', default: '' },
      false,
      CONFIG,
    );
    expect(out).toEqual({ d4: 'pixels', d6: 'mersenne', d20: 'manual' });
    expect(stash).toEqual({});
  });

  it('syncs from the setting, and undoes it when the GM does not allow the resolver', async () => {
    const on = world();
    expect(await syncPhysics(on)).toBe(true);
    expect(on.values.get('core.diceConfiguration').d20).toBe('dice-so-nice');
    const off = world({
      method: false,
      core: { d20: 'dice-so-nice' },
      stash: { d20: '' },
    });
    expect(await syncPhysics(off)).toBe(true);
    expect(off.values.get('core.diceConfiguration')).toEqual({});
  });

  it('leaves typed-in dice alone and comes back after them', async () => {
    const w = world();
    await setMode('manual', w);
    expect(w.values.get('core.diceConfiguration').d20).toBe('manual');
    await setMode('auto', w);
    expect(w.values.get('core.diceConfiguration').d20).toBe('dice-so-nice');
  });
});

describe('v2 physics decides the result: hand throws', () => {
  let spawned;
  let game;
  beforeEach(() => {
    spawned = [];
    let n = 0;
    globalThis.foundry = {
      utils: { randomID: () => `id${++n}` },
      dice: {
        Roll: { defaultImplementation: { identifyFulfillableTerms: (terms) => terms } },
      },
      applications: { api: {} },
    };
    game = {
      user: { id: 'u1' },
      i18n: { localize: (k) => k },
      dice3d: {
        canInteract: true,
        box: { persistentDiceManager: { selectedPersistentDiceIds: new Set() } },
        persistent: {
          spawn: vi.fn(async (type, _pos, opts) => {
            const mesh = {
              id: `m${spawned.length}`,
              type,
              opts,
              userData: { persistentId: `p${spawned.length}` },
            };
            spawned.push(mesh);
            return mesh;
          }),
          remove: vi.fn(),
        },
      },
    };
  });
  afterEach(() => delete globalThis.foundry);

  const thrown = (dice) => ({
    author: { id: 'u1' },
    flags: { 'dice-so-nice': { persistent: true } },
    rolls: [
      { dice: dice.map(([faces, result]) => ({ faces, results: [{ result, active: true }] })) },
    ],
  });

  it('knows which dice the table can throw', () => {
    expect(throwable(die(20))).toBe(true);
    expect(throwable(die(100, 2))).toBe(true);
    expect(throwable(die(3))).toBe(false);
    expect(throwable({ ...die(2), denomination: 'c' })).toBe(false);
    expect(throwable(die(20, 1, [{ result: 4 }]))).toBe(false);
    expect([...needOf([die(20, 2), die(6), die(20)])]).toEqual([
      [20, 3],
      [6, 1],
    ]);
  });

  it('puts the dice on the table, picks them up, and reads the faces they land on', async () => {
    const wait = vi.fn();
    const result = throwByHand(
      new Map([
        [20, 1],
        [100, 1],
      ]),
      { game, wait },
    );
    await vi.waitFor(() => expect(catching()).toBe(true));
    expect(spawned.map((m) => m.type)).toEqual(['d20', 'd100', 'd10']);
    expect(spawned[2].opts).toMatchObject({ linkGroupSecondary: true, digitPlace: 1 });
    expect(game.dice3d.box.persistentDiceManager.selectedPersistentDiceIds.size).toBe(3);
    expect(catchThrow({ ...thrown([[20, 17]]), author: { id: 'u2' } }, game.user)).toBe(false);
    expect(catchThrow({ rolls: [] }, game.user)).toBe(false);
    expect(catchThrow(thrown([[20, 17]]), game.user)).toBe(true);
    expect(catching()).toBe(true);
    expect(catchThrow(thrown([[100, 42]]), game.user)).toBe(true);
    const got = await result;
    expect(got.get(20)).toEqual([17]);
    expect(got.get(100)).toEqual([42]);
    expect(catching()).toBe(false);
    wait.mock.calls[0][0]();
    expect(game.dice3d.persistent.remove).toHaveBeenCalledWith(['p0', 'p1', 'p2']);
  });

  it('rolls them for you when the Dicer button leaves hand mode, and takes the dice away', async () => {
    const result = throwByHand(new Map([[20, 1]]), { game });
    await vi.waitFor(() => expect(catching()).toBe(true));
    letGo();
    expect(await result).toBe(null);
    expect(catching()).toBe(false);
    expect(game.dice3d.persistent.remove).toHaveBeenCalledWith(['p0']);
    letGo();
  });

  it('does nothing when the dice cannot be put on the table', async () => {
    game.dice3d.canInteract = false;
    expect(await throwByHand(new Map([[20, 1]]), { game })).toBe(null);
    expect(spawned).toEqual([]);
  });

  class Base {
    constructor(roll) {
      this.roll = roll;
    }
    async awaitFulfillment() {
      this.base = true;
    }
    async resolveResult() {
      return 'base';
    }
  }

  it('gives the roll the faces thrown by hand and marks it', async () => {
    const throwHand = vi.fn(
      async (need) => new Map([...need].map(([f, c]) => [f, Array(c).fill(f - 1)])),
    );
    const R = physicsResolver(Base, {
      active: () => true,
      throwHand,
      method: () => 'dice-so-nice',
    });
    const d20 = die(20, 2);
    const d3 = die(3);
    const roll = { terms: [d20, d3], options: {} };
    const r = new R(roll);
    await r.awaitFulfillment();
    expect(r.base).toBeUndefined();
    expect(d20.results).toEqual([
      { result: 19, active: true },
      { result: 19, active: true },
    ]);
    expect(d20.method).toBe('dice-so-nice');
    expect(d3.results).toEqual([]);
    expect(roll.options.dicerPhysics).toBe('hand');
    expect(await r.resolveResult(d20, 'dice-so-nice')).toBe(19);
    expect(await r.resolveResult(d3, 'dice-so-nice')).toBe('base');
  });

  it('lets Dice So Nice throw when the player asks it to, or outside hand mode', async () => {
    const R = physicsResolver(Base, {
      active: () => true,
      throwHand: async () => null,
      method: () => 'dice-so-nice',
    });
    const roll = { terms: [die(20)], options: {} };
    const r = new R(roll);
    await r.awaitFulfillment();
    expect(r.base).toBe(true);
    expect(roll.options.dicerPhysics).toBe('auto');
    const off = physicsResolver(Base, {
      active: () => false,
      throwHand: vi.fn(),
      method: () => 'dice-so-nice',
    });
    const o = new off({ terms: [die(20)], options: {} });
    await o.awaitFulfillment();
    expect(o.base).toBe(true);
  });

  it('a roll decided by the physics is not thrown by hand again', () => {
    const message = (way) => ({
      author: 'u1',
      rolls: [{ dice: [die(20)], options: { dicerPhysics: way } }],
    });
    expect(thrownBy(message('hand'))).toBe('hand');
    expect(thrownBy(message('auto'))).toBe('auto');
    expect(thrownBy({ rolls: [{ dice: [], options: {} }] })).toBe(null);
    const get = (_k, fallback) => fallback;
    expect(handRequest(message('hand'), { user: { id: 'u1' }, get, mode: 'hand' })).toBe(false);
  });
});

describe('v2 physics decides the result: dice left on the table', () => {
  it('remembers the dice it puts down and forgets them once cleared', async () => {
    globalThis.foundry = { utils: { randomID: () => 'x' }, applications: { api: {} } };
    const user = flagDoc('u1');
    let n = 0;
    const game = {
      user,
      i18n: { localize: (k) => k },
      dice3d: {
        canInteract: true,
        box: {},
        persistent: {
          spawn: vi.fn(async () => ({ id: ++n, userData: { persistentId: `p${n}` } })),
          remove: vi.fn(),
        },
      },
    };
    const wait = vi.fn();
    const result = throwByHand(new Map([[20, 1]]), { game, wait });
    await vi.waitFor(() => expect(catching()).toBe(true));
    expect(user.getFlag('dicer', 'tableDice')).toEqual(['p1']);
    catchThrow(
      {
        author: { id: 'u1' },
        flags: { 'dice-so-nice': { persistent: true } },
        rolls: [{ dice: [{ faces: 20, results: [{ result: 5, active: true }] }] }],
      },
      user,
    );
    await result;
    wait.mock.calls[0][0]();
    await vi.waitFor(() => expect(user.getFlag('dicer', 'tableDice')).toEqual([]));
    delete globalThis.foundry;
  });

  it('takes leftovers off the table and out of the saved dice on load', async () => {
    const user = flagDoc('u1', {
      dicer: { tableDice: ['p1'] },
      'dice-so-nice': { persistentDice: [{ persistentId: 'p1' }, { persistentId: 'mine' }] },
    });
    const remove = vi.fn();
    const n = await sweepLeftovers(
      { user, dice3d: { persistent: { remove } } },
      { wait: async () => {} },
    );
    expect(n).toBe(1);
    expect(user.getFlag('dice-so-nice', 'persistentDice')).toEqual([{ persistentId: 'mine' }]);
    expect(remove).toHaveBeenCalledWith(['p1']);
    expect(user.getFlag('dicer', 'tableDice')).toBeUndefined();
    expect(await sweepLeftovers({ user, dice3d: {} })).toBe(0);
  });
});
