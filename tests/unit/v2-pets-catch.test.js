import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GULP_MS, SPIT_MS } from '../../src/pet/chunk/catch.js';
import { REST_HOP_MS } from '../../src/pet/chunk/timeline.js';
import { V1_D6_EDGE } from '../../src/v2/effects/stage.js';
import {
  CATCH_ID,
  CATCH_PACK,
  catcherOf,
  catchClass,
  catchLines,
  createCatch,
  registerCatch,
} from '../../src/v2/pets/catch.js';
import { ACTION_MS, createPet, registerPets } from '../../src/v2/pets/pets.js';
import { DiceSFX, TabletopObject } from '../helpers/dsn-api.js';

const EVENT = TabletopObject.OBJECT_EVENT_TYPE;
const box = { dicefactory: { baseScale: V1_D6_EDGE } };

function user(id, pet) {
  const flags = { pet };
  return { id, color: '#3366cc', flags, getFlag: (_scope, key) => flags[key] };
}

function die({ result = 20, owner = 'me', ghost = false } = {}) {
  const scene = new THREE.Scene();
  const body = new THREE.Group();
  const mesh = new THREE.Mesh();
  body.add(mesh);
  scene.add(body);
  mesh.die = { type: 'd20', result };
  mesh.options = { owner, ghost };
  return { mesh, body };
}

function fakePet(over = {}) {
  const pet = {
    kind: 'cat',
    present: true,
    down: false,
    held: false,
    placed: [],
    poses: [],
    said: [],
    hold: vi.fn(() => (pet.held = true)),
    release: vi.fn(() => void (pet.held = false)),
    place: (p, yaw) => pet.placed.push({ x: p.x, z: p.z, yaw }),
    pose: (phase, k) => pet.poses.push([phase, k]),
    say: (sound) => pet.said.push(sound),
    toLocal: (w, out = new THREE.Vector3()) => out.copy(w),
    toWorld: (l, out = new THREE.Vector3()) => out.copy(l),
    position: (out = new THREE.Vector3()) => out.set(0, 0, 0),
    ...over,
  };
  return pet;
}

afterEach(() => vi.restoreAllMocks());

describe('v2 pet catch: the pet swallows its owner`s natural 20 and spits it back (v1 catch)', () => {
  it('catches only its owner`s natural 20 d20, when the owner turned it on and the pet is here', () => {
    const me = user('me', { kind: 'cat', catch: true });
    const pet = fakePet();
    const pets = { pet: (id) => (id === 'me' ? pet : null) };
    const getUser = (id) => (id === 'me' ? me : null);
    const opts = { pets, getUser, calm: () => false };
    expect(catcherOf(die().mesh, opts)).toBe(pet);
    expect(catcherOf(die({ result: 19 }).mesh, opts)).toBeNull();
    expect(catcherOf(die({ ghost: true }).mesh, opts)).toBeNull();
    expect(catcherOf(die({ owner: 'other' }).mesh, opts)).toBeNull();
    expect(catcherOf(die().mesh, { ...opts, calm: () => true })).toBeNull();
    const borrowed = die().mesh;
    borrowed.dicerBorrowed = true;
    expect(catcherOf(borrowed, opts)).toBeNull();
    const d6 = die().mesh;
    d6.die.type = 'd6';
    expect(catcherOf(d6, opts)).toBeNull();
    me.flags.pet.catch = false;
    expect(catcherOf(die().mesh, opts)).toBeNull();
    me.flags.pet.catch = true;
    pet.down = true;
    expect(catcherOf(die().mesh, opts)).toBeNull();
    pet.down = false;
    pet.present = false;
    expect(catcherOf(die().mesh, opts)).toBeNull();
  });

  it('waits for the d20 to slow, dashes, gulps it out of sight, carries it, and spits it back onto its 20', () => {
    const pet = fakePet();
    const { mesh, body } = die();
    const landed = new WeakSet();
    let t = 0;
    const run = createCatch({
      pet,
      dicemesh: mesh,
      box,
      landed: (d) => landed.has(d),
      now: () => t,
    });
    const frame = (ms) => {
      t += ms;
      return run.frame();
    };
    body.position.set(10, 1, 0);
    expect(run.frame()).toBe(true);
    for (let i = 0; i < 7; i++) {
      body.position.x -= 1;
      expect(frame(100)).toBe(true);
    }
    expect(run.phase).toBe('wait');
    body.position.x -= 0.1;
    expect(frame(100)).toBe(true);
    expect(run.phase).toBe('dash');
    expect(pet.hold).toHaveBeenCalledTimes(1);
    expect(mesh.dicerBorrowed).toBe(true);
    expect(pet.said).toEqual(['petYip']);
    while (run.phase === 'dash') frame(50);
    const reached = pet.placed.at(-1);
    expect(Math.hypot(reached.x - body.position.x, reached.z)).toBeGreaterThan(0.5);
    expect(reached.x).toBeLessThan(body.position.x);
    expect(run.phase).toBe('gulp');
    frame(GULP_MS / 2);
    expect(mesh.scale.x).toBeLessThan(1);
    frame(GULP_MS);
    expect(run.phase).toBe('carry');
    expect(mesh.visible).toBe(false);
    expect(pet.said).toEqual(['petYip', 'petBleh']);
    body.position.set(2.5, 0.5, 0.5);
    body.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4);
    const restQ = body.quaternion.clone();
    frame(50);
    landed.add(mesh);
    frame(50);
    expect(run.phase).toBe('spit');
    frame(SPIT_MS / 2);
    expect(mesh.visible).toBe(true);
    expect(mesh.scale.x).toBe(1);
    frame(SPIT_MS);
    expect(run.phase).toBe('home');
    expect(body.position.toArray()).toEqual([2.5, 0.5, 0.5]);
    expect(body.quaternion.angleTo(restQ)).toBeCloseTo(0, 9);
    expect(frame(REST_HOP_MS / 2)).toBe(true);
    expect(frame(REST_HOP_MS)).toBe(false);
    const back = pet.placed.at(-1);
    expect(Math.hypot(back.x, back.z)).toBeCloseTo(0, 9);
    run.end();
    expect(pet.release).toHaveBeenCalled();
    expect(mesh.dicerBorrowed).toBeUndefined();
    expect(body.position.toArray()).toEqual([2.5, 0.5, 0.5]);
  });

  it('lets a die land untouched when it never slowed before landing, or the pet went away', () => {
    const pet = fakePet();
    const { mesh, body } = die();
    const landed = new WeakSet();
    let t = 0;
    const run = createCatch({
      pet,
      dicemesh: mesh,
      box,
      landed: (d) => landed.has(d),
      now: () => t,
    });
    body.position.set(5, 1, 0);
    expect(run.frame()).toBe(true);
    landed.add(mesh);
    t += 100;
    expect(run.frame()).toBe(false);
    run.end();
    expect(pet.hold).not.toHaveBeenCalled();
    expect(mesh.visible).toBe(true);
    const gone = fakePet();
    const other = createCatch({ pet: gone, dicemesh: die().mesh, box, now: () => 0 });
    gone.present = false;
    expect(other.frame()).toBe(false);
  });

  it('gives a die back, shown and full size, if the roll is cleared in the middle of the catch', () => {
    const pet = fakePet();
    const { mesh, body } = die();
    let t = 0;
    const run = createCatch({ pet, dicemesh: mesh, box, now: () => t });
    body.position.set(10, 1, 0);
    run.frame();
    for (let i = 0; i < 8; i++) {
      body.position.x -= i < 7 ? 1 : 0.1;
      t += 100;
      run.frame();
    }
    while (run.phase !== 'carry') {
      t += 50;
      run.frame();
    }
    expect(mesh.visible).toBe(false);
    body.removeFromParent();
    expect(run.frame()).toBe(false);
    run.end();
    expect(mesh.visible).toBe(true);
    expect(mesh.scale.x).toBe(1);
    expect(mesh.dicerBorrowed).toBeUndefined();
  });

  it('a held pet stands where the catch puts it and keeps its reaction for after', async () => {
    let now = 0;
    const dice3d = {
      addTabletopObject: vi.fn(async (object) => {
        const scene = new THREE.Group();
        scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial()));
        object.model = scene;
      }),
      removeTabletopObject: vi.fn(),
    };
    const pet = createPet({
      TabletopObject,
      dice3d,
      user: user('me', { kind: 'cat' }),
      now: () => now,
    });
    await pet.ready;
    const root = new THREE.Group();
    root.position.set(3, 0, 0);
    root.add(pet.object.model);
    root.updateMatrixWorld(true);
    expect(pet.hold()).toBe(false);
    pet.arrive();
    expect(pet.hold()).toBe(true);
    expect(pet.hold()).toBe(false);
    expect(pet.busy).toBe(true);
    expect(pet.object.animated).toBe(true);
    expect(pet.toLocal(new THREE.Vector3(4, 0, 0)).toArray()).toEqual([1, 0, 0]);
    expect(pet.toWorld(new THREE.Vector3(1, 0, 0)).toArray()).toEqual([4, 0, 0]);
    pet.place(new THREE.Vector3(1, 5, 2), 0.5);
    expect(pet.object.model.position.toArray()).toEqual([1, 0, 2]);
    expect(pet.object.model.children[0].rotation.y).toBe(0.5);
    pet.pose('move', 0.5);
    expect(pet.act('react', 'crit')).toBe(true);
    expect(pet.action).toBeNull();
    pet.object.emit(EVENT.HIT, { delay: 0, strength: 1, dice: { die: { type: 'd20' } } });
    expect(pet.down).toBe(false);
    expect(pet.leave()).toBe(false);
    pet.object.emit(EVENT.FRAME, {});
    expect(pet.action).toBeNull();
    pet.release();
    expect(pet.held).toBe(false);
    expect(pet.object.model.position.toArray()).toEqual([0, 0, 0]);
    expect(pet.object.model.children[0].rotation.y).toBe(0);
    expect(pet.action).toBe('react');
    now += ACTION_MS.react + 1;
    pet.object.emit(EVENT.FRAME, {});
    expect(pet.action).toBeNull();
  });

  it('is a throw-moment effect of the d20 that plays only for a pet that catches, held by DsN until it ends', async () => {
    const me = user('me', { kind: 'cat', catch: true });
    const pet = fakePet();
    const pets = { pet: () => pet, hasLanded: () => false };
    const Catch = catchClass(DiceSFX, { pets, getUser: () => me, now: () => 0 });
    expect(Catch.id).toBe(CATCH_ID);
    expect(Catch.moments).toEqual(['throw']);
    expect(Catch.IGNORE_PHOTOSENSITIVE_MODE).toBe(true);
    const { mesh } = die();
    const sfx = new Catch({ volume: 1 }, mesh, {});
    expect(await sfx.play()).toBe(true);
    sfx.render();
    expect(sfx.destroyed).toBe(false);
    sfx.destroy();
    expect(sfx.destroyed).toBe(true);
    const nope = new Catch({ volume: 1 }, die({ result: 3 }).mesh, {});
    expect(await nope.play()).toBe(false);
    expect(nope.destroyed).toBe(true);
  });

  it('registers the effect and a pack on by default with the nat 20 line, when Dice So Nice is ready', () => {
    const dice3d = { addSFXMode: vi.fn(), addSFXPack: vi.fn(), addSFXDefaults: vi.fn() };
    const cls = registerCatch(dice3d, DiceSFX, {});
    expect(dice3d.addSFXMode).toHaveBeenCalledWith(cls);
    const pack = dice3d.addSFXPack.mock.calls[0][0];
    expect(pack).toMatchObject({ id: CATCH_PACK, package: 'dicer', enabledByDefault: true });
    expect(pack.lines).toEqual(catchLines());
    expect(catchLines()).toEqual([
      { id: 'catch', diceType: 'd20', onResult: ['20'], specialEffect: CATCH_ID },
    ]);
    const old = { addSFXMode: vi.fn(), addSFXDefaults: vi.fn() };
    registerCatch(old, DiceSFX, {});
    expect(old.addSFXDefaults).toHaveBeenCalledWith([
      { diceType: 'd20', onResult: ['20'], specialEffect: CATCH_ID },
    ]);
    const hooks = { once: vi.fn(), on: vi.fn() };
    const pets = { refresh: vi.fn() };
    registerPets(TabletopObject, hooks, pets, DiceSFX);
    const ready = hooks.once.mock.calls.find(([name]) => name === 'diceSoNiceReady')[1];
    const later = { addSFXMode: vi.fn(), addSFXPack: vi.fn() };
    expect(ready(later)).toBeUndefined();
    expect(pets.refresh).toHaveBeenCalled();
    expect(later.addSFXPack).toHaveBeenCalled();
  });
});
