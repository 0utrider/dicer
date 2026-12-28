import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACTION_MS, createPet, createPets } from '../../src/v2/pets/pets.js';
import {
  maySplat,
  PUDDLE_LEAVE_MS,
  puddleWait,
  SPLAT_STRENGTH,
  splatHit,
} from '../../src/v2/pets/splat.js';
import { TabletopObject } from '../helpers/dsn-api.js';

const EVENT = TabletopObject.OBJECT_EVENT_TYPE;

function user(id, pet) {
  const flags = { pet };
  return {
    id,
    active: true,
    color: '#3366cc',
    flags,
    getFlag: (_scope, key) => flags[key],
    setFlag: vi.fn(async (_scope, key, value) => void (flags[key] = value)),
  };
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

const d20 = (role = 'basic') => ({ die: { type: 'd20', role } });
const hard = (dice = d20()) => ({ delay: 0, strength: 0.8, dice });

async function restingPet(settings = {}) {
  const c = clock();
  const voice = vi.fn();
  const pet = createPet({
    TabletopObject,
    dice3d: dsn(),
    user: user('u1', { kind: 'cat' }),
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
    getSetting: (key) => settings[key],
    voice,
  });
  await pet.ready;
  pet.arrive();
  c.advance(ACTION_MS.enter + 50, [pet]);
  return { pet, c, voice, settings };
}

afterEach(() => vi.restoreAllMocks());

describe('v2 pet splat: a hard d20 turns the pet into a puddle (v1 splat)', () => {
  it('only a check`s d20 hitting hard enough splats', () => {
    expect(maySplat(d20())).toBe(true);
    expect(maySplat({ die: { type: 'd20' } })).toBe(true);
    expect(maySplat(d20('fire'))).toBe(false);
    expect(maySplat({ die: { type: 'd6' } })).toBe(false);
    expect(maySplat(null)).toBe(false);
    expect(splatHit({ strength: SPLAT_STRENGTH, dice: d20() })).toBe(true);
    expect(splatHit({ strength: SPLAT_STRENGTH - 0.01, dice: d20() })).toBe(false);
    expect(splatHit({ dice: d20() })).toBe(false);
    expect(splatHit()).toBe(false);
    expect(puddleWait(2)).toBe(2000);
    expect(puddleWait(60)).toBe(PUDDLE_LEAVE_MS);
    expect(puddleWait(0)).toBe(PUDDLE_LEAVE_MS);
    expect(puddleWait(-1)).toBe(PUDDLE_LEAVE_MS);
  });

  it('bursts into a flat puddle the dice go through, says oof, then fades and is gone', async () => {
    const { pet, c, voice } = await restingPet({ petStay: 60 });
    const creature = pet.object.model.children[0];
    pet.object.emit(EVENT.HIT, hard());
    expect(pet.action).toBe('splat');
    expect(pet.down).toBe(true);
    expect(pet.busy).toBe(true);
    expect(voice).toHaveBeenLastCalledWith('cat', 'splat', 'plain', undefined);
    expect(creature.visible).toBe(false);
    expect(pet.object.collider).toEqual([]);
    const flat = pet.object.model.children[1];
    expect(flat.name).toBe('cat-puddle');
    expect(flat.visible).toBe(true);
    expect(flat.children.length).toBe(1);
    const world = new THREE.Quaternion();
    flat.getWorldQuaternion(world);
    expect(world.angleTo(new THREE.Quaternion())).toBeCloseTo(0, 6);
    c.advance(ACTION_MS.splat + 50, [pet]);
    expect(pet.action).toBe('puddle');
    c.advance(ACTION_MS.puddle + 50, [pet]);
    expect(pet.action).toBeNull();
    expect(pet.object.animated).toBe(false);
    expect(pet.present).toBe(true);
    pet.object.emit(EVENT.HIT, hard());
    pet.object.emit(EVENT.CLICK, {});
    expect(pet.action).toBeNull();
    c.advance(PUDDLE_LEAVE_MS, [pet]);
    expect(pet.action).toBe('fade');
    c.advance(ACTION_MS.fade + 50, [pet]);
    expect(pet.present).toBe(false);
    expect(pet.down).toBe(false);
    expect(flat.visible).toBe(false);
    expect(pet.arrive()).toBe(true);
    expect(creature.visible).toBe(true);
  });

  it('a soft hit, a damage die or the setting off only startle it', async () => {
    const soft = await restingPet();
    soft.pet.object.emit(EVENT.HIT, { delay: 0, strength: 0.3, dice: d20() });
    expect(soft.pet.action).toBe('startle');
    const fire = await restingPet();
    fire.pet.object.emit(EVENT.HIT, hard(d20('fire')));
    expect(fire.pet.action).toBe('startle');
    const off = await restingPet({ petSplat: false });
    off.pet.object.emit(EVENT.HIT, hard());
    expect(off.pet.action).toBe('startle');
    const late = await restingPet();
    late.pet.object.emit(EVENT.HIT, { ...hard(), delay: 0.2 });
    expect(late.pet.action).toBeNull();
  });

  it('a puddle takes no reaction; its owner`s next roll pulls it together and it throws', async () => {
    const { pet, c } = await restingPet();
    pet.object.emit(EVENT.HIT, hard());
    c.advance(ACTION_MS.splat + ACTION_MS.puddle + 100, [pet]);
    expect(pet.act('react', 'crit')).toBe(false);
    expect(pet.after('throw')).toBe(false);
    expect(pet.rise()).toBe(true);
    expect(pet.rise()).toBe(false);
    expect(pet.action).toBe('reform');
    expect(pet.after('throw')).toBe(true);
    c.advance(ACTION_MS.reform + 50, [pet]);
    expect(pet.down).toBe(false);
    expect(pet.action).toBe('throw');
    expect(pet.object.model.children[0].visible).toBe(true);
    expect(pet.object.model.children[1].visible).toBe(false);
    expect(pet.object.collider.length).toBe(1);
  });

  it('the controller reforms the roller`s puddle before its throw, and skips the puddle`s reaction', async () => {
    const c = clock();
    const me = user('me', { kind: 'cat', spot: { x: 0.5, y: 0.5 } });
    const pets = createPets({
      TabletopObject,
      getDice3d: () => dsn(),
      getUsers: () => [me],
      getMe: () => me,
      getSetting: (key) => ({ petStay: 60 })[key],
      setSetting: vi.fn(),
      setTimer: c.setTimer,
      clearTimer: c.clearTimer,
      now: c.now,
      voices: { pet: vi.fn() },
    });
    pets.refresh();
    const cat = pets.pet('me');
    await cat.ready;
    pets.onRollStart('m1', { user: me });
    c.advance(ACTION_MS.enter + ACTION_MS.throw + 100, [cat]);
    cat.object.emit(EVENT.HIT, hard());
    expect(cat.down).toBe(true);
    pets.onResult({ dice: new THREE.Mesh(), type: 'd20', result: 20 });
    c.advance(300, [cat]);
    expect(cat.action).not.toBe('react');
    c.advance(ACTION_MS.splat + ACTION_MS.puddle, [cat]);
    pets.onRollStart('m2', { user: me });
    expect(cat.action).toBe('reform');
    c.advance(ACTION_MS.reform + 50, [cat]);
    expect(cat.action).toBe('throw');
  });
});
