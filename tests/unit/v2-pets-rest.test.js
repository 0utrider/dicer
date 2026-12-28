import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { launchFrom, petLaunch } from '../../src/v2/pets/launch.js';
import { ACTION_MS, createPets, spotOf } from '../../src/v2/pets/pets.js';
import {
  besideDice,
  diceInArea,
  fromRestAt,
  placedSpot,
  REST_GAP,
  toRestAt,
  withPlaced,
} from '../../src/v2/pets/rest.js';
import { TabletopObject } from '../helpers/dsn-api.js';

const EVENT = TabletopObject.OBJECT_EVENT_TYPE;

function user(id, pet, { isGM = false } = {}) {
  const flags = { pet };
  return {
    id,
    active: true,
    isGM,
    color: '#3366cc',
    flags,
    getFlag: (_scope, key) => flags[key],
    setFlag: vi.fn(async (_scope, key, value) => void (flags[key] = value)),
  };
}

function clock() {
  const c = { t: 0, timers: [] };
  c.now = () => c.t;
  c.setTimer = (fn, ms) => {
    const timer = { fn, at: c.t + ms, off: false };
    c.timers.push(timer);
    return timer;
  };
  c.clearTimer = (timer) => void (timer.off = true);
  c.advance = (ms, pets = []) => {
    const end = c.t + ms;
    while (c.t < end) {
      c.t = Math.min(end, c.t + 50);
      for (const timer of c.timers.filter((x) => !x.off && x.at <= c.t)) {
        timer.off = true;
        timer.fn();
      }
      for (const pet of pets) pet.object.emit(EVENT.FRAME, {});
    }
  };
  return c;
}

function dsn() {
  return {
    box: { dicefactory: { baseScale: 0.04 } },
    addTabletopObject: vi.fn(async (object) => {
      if (typeof object.modelSource !== 'string') return;
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial()));
      object.model = scene;
    }),
    removeTabletopObject: vi.fn(),
    getScreenPosition: vi.fn((mesh) => mesh.screen ?? null),
    getAreaPosition: vi.fn(({ x, y }) => ({ x: x / 1000, y: y / 1000 })),
  };
}

function pointerTarget() {
  const listeners = {};
  return {
    addEventListener: (type, fn) => void (listeners[type] = fn),
    removeEventListener: (type) => void delete listeners[type],
    fire: (type, event) => listeners[type]?.(event),
  };
}

function table({ settings = {}, me = user('me', { kind: 'cat', spot: { x: 0.2, y: 0.8 } }) } = {}) {
  const c = clock();
  const dice3d = dsn();
  const other = user('a', { kind: 'owl', spot: { x: 0.8, y: 0.8 } });
  const store = { petStay: 60, ...settings };
  const setSetting = vi.fn((key, value) => void (store[key] = value));
  const pets = createPets({
    TabletopObject,
    getDice3d: () => dice3d,
    getUsers: () => [me, other],
    getMe: () => me,
    getSetting: (key) => store[key],
    setSetting,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
    now: c.now,
    voices: { pet: vi.fn() },
  });
  pets.refresh();
  const each = () => [pets.pet('me'), pets.pet('a')].filter(Boolean);
  return {
    c,
    dice3d,
    me,
    other,
    store,
    setSetting,
    pets,
    each,
    tick: (ms) => c.advance(ms, each()),
  };
}

const dieAt = (x, y) =>
  Object.assign(new THREE.Mesh(), { die: { role: 'basic' }, screen: { x, y } });

afterEach(() => vi.restoreAllMocks());

describe('v2 pet rest spots: beside the dice, or where the player put them (v1 petRestSpot)', () => {
  it('finds a spot beside the dice, on the side the pet comes from, off the walls', () => {
    const spot = besideDice([{ x: 0.5, y: 0.5 }], { x: 0.1, y: 0.5 });
    expect(spot.x).toBeCloseTo(0.5 - REST_GAP, 12);
    expect(spot.y).toBeCloseTo(0.5, 12);
    const spread = besideDice(
      [
        { x: 0.4, y: 0.5 },
        { x: 0.6, y: 0.5 },
      ],
      { x: 0.5, y: 0.9 },
    );
    expect(spread.x).toBeCloseTo(0.5, 12);
    expect(spread.y).toBeCloseTo(0.5 + 0.1 + REST_GAP, 12);
    expect(besideDice([{ x: 0.5, y: 0.5 }], { x: 0.5, y: 0.5 })).toEqual({ x: 0.5, y: 0.6 });
    expect(besideDice([{ x: 0.02, y: 0.98 }], { x: 0, y: 1 })).toEqual({ x: 0.07, y: 0.93 });
    expect(besideDice([], { x: 0, y: 0 })).toBeNull();
    expect(besideDice([{ x: NaN, y: 1 }], { x: 0, y: 0 })).toBeNull();
  });

  it('reads Dicer 1`s petRestAt: a pet`s own placed spot first, then the shared one', () => {
    expect(toRestAt({ x: 0.25, y: 0.75 })).toEqual({ x: -0.5, z: 0.5 });
    expect(fromRestAt({ x: -0.5, z: 0.5 })).toEqual({ x: 0.25, y: 0.75 });
    const restAt = { x: 0, z: 0, pets: { me: { x: -0.5, z: 0.5 }, bad: { x: 4, z: 0 } } };
    expect(placedSpot(restAt, 'me')).toEqual({ x: 0.25, y: 0.75 });
    expect(placedSpot(restAt, 'bad', 1)).toEqual({ x: 0.58, y: 0.5 });
    expect(placedSpot({ pets: {} }, 'me')).toBeNull();
    expect(placedSpot(null, 'me')).toBeNull();
    expect(withPlaced(restAt, 'a', { x: 0.5, y: 0.5 }).pets).toEqual({
      ...restAt.pets,
      a: { x: 0, z: 0 },
    });
    expect(withPlaced('junk', 'a', { x: 1, y: 0 })).toEqual({ pets: { a: { x: 1, z: -1 } } });
  });

  it('reads where dice lie in the roll area through Dice So Nice`s screen projections', () => {
    const dice3d = dsn();
    expect(diceInArea(dice3d, [dieAt(500, 400), new THREE.Mesh()])).toEqual([{ x: 0.5, y: 0.4 }]);
    const broken = {
      getScreenPosition: () => ({ x: 1, y: 1 }),
      getAreaPosition: () => {
        throw new Error('no box');
      },
    };
    expect(diceInArea(broken, [dieAt(1, 1)])).toEqual([]);
    expect(diceInArea(null, [dieAt(1, 1)])).toEqual([]);
  });

  it('after its reaction, the roller`s pet hops beside its dice; with placed it stays', async () => {
    const t = table();
    await Promise.all(t.each().map((p) => p.ready));
    const cat = t.pets.pet('me');
    t.pets.onRollStart('m1', { user: t.me });
    t.tick(ACTION_MS.enter + ACTION_MS.throw + 100);
    t.pets.onResult({ dice: dieAt(500, 500), type: 'd20', result: 12 });
    t.tick(250);
    expect(cat.action).toBe('react');
    t.tick(ACTION_MS.react);
    expect(cat.action).toBe('move');
    t.tick(ACTION_MS.move + 100);
    expect(cat.action).toBeNull();
    const beside = besideDice([{ x: 0.5, y: 0.5 }], { x: 0.2, y: 0.8 });
    expect(cat.object.position.x).toBeCloseTo(beside.x, 9);
    expect(cat.object.position.y).toBeCloseTo(beside.y, 9);
    expect(cat.spot).toEqual(cat.object.position);
    expect(
      petLaunch({ user: t.me, users: [t.me], getSetting: () => true, pets: t.pets }).from,
    ).toEqual(launchFrom(cat.spot));
    expect(t.pets.pet('a').object.position).toEqual({ x: 0.8, y: 0.8 });
    const placed = table({ settings: { petRestSpot: 'placed' } });
    await Promise.all(placed.each().map((p) => p.ready));
    placed.pets.onRollStart('m1', { user: placed.me });
    placed.tick(ACTION_MS.enter + ACTION_MS.throw + 100);
    placed.pets.onResult({ dice: dieAt(500, 500), type: 'd20', result: 12 });
    placed.tick(250 + ACTION_MS.react + ACTION_MS.move);
    expect(placed.pets.pet('me').object.position).toEqual({ x: 0.2, y: 0.8 });
  });

  it('a player can drag any pet on their own screen: kept in this browser, the flag only for their own', async () => {
    const t = table();
    await Promise.all(t.each().map((p) => p.ready));
    const owl = t.pets.pet('a');
    owl.arrive();
    t.tick(ACTION_MS.enter + 100);
    const view = pointerTarget();
    vi.stubGlobal('window', view);
    owl.object.emit(EVENT.CLICK, {});
    view.fire('pointermove', { clientX: 100, clientY: 100 });
    view.fire('pointermove', { clientX: 300, clientY: 400 });
    view.fire('pointerup', {});
    vi.unstubAllGlobals();
    expect(owl.object.position).toEqual({ x: 0.3, y: 0.4 });
    expect(t.other.setFlag).not.toHaveBeenCalled();
    expect(t.store.petRestSpot).toBe('placed');
    expect(placedSpot(t.store.petRestAt, 'a')).toEqual({ x: 0.3, y: 0.4 });
    t.other.flags.pet = { kind: 'owl', spot: { x: 0.8, y: 0.8 }, pitch: 1.2 };
    t.pets.onUserChanged(t.other, { flags: { dicer: { pet: { pitch: 1.2 } } } });
    expect(t.pets.pet('a').object.position).toEqual({ x: 0.3, y: 0.4 });
    t.pets.refresh();
    expect(t.pets.pet('a').object.position).toEqual({ x: 0.3, y: 0.4 });
    expect(t.pets.pet('me').object.position).toEqual(spotOf(t.me));
  });
});
