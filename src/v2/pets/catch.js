import { Quaternion, Vector3 } from 'three';
import { dashMs, GULP_MS, MOUTH_SCALE, slowing, SPIT_MS, spitPath } from '../../pet/chunk/catch.js';
import { KIND_FOOTPRINT, PET_HEIGHT } from '../../pet/chunk/resting.js';
import { REST_HOP_MS } from '../../pet/chunk/timeline.js';
import { readCatch } from '../../ui/pet-window.js';
import { reducedMotion, stageScale } from '../effects/stage.js';
import { GROUP, MODULE_ID } from '../sounds/register.js';

export const CATCH_ID = 'Dicer.PetCatch';
export const CATCH_PACK = `${MODULE_ID}.pets`;
export const CATCH_NAME = 'DICER.V2.Pets.Catch';
export const CATCH_PICTURE = `modules/${MODULE_ID}/assets/sfx/celebrate.webp`;
export const CARRY_MAX_MS = 15000;
const DIE_REACH = 0.6;
const FOLLOW_MS = 120;
const UP = new Vector3(0, 1, 0);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (k) => k * k * (3 - 2 * k);
const yawTo = (to, from) => Math.atan2(to.x - from.x, to.z - from.z);

export function catcherOf(dicemesh, { pets, getUser, calm = reducedMotion } = {}) {
  const die = dicemesh?.die;
  if (die?.type !== 'd20' || Number(die.result) !== 20) return null;
  if (dicemesh.options?.ghost || dicemesh.dicerBorrowed || calm()) return null;
  const user = dicemesh.options?.owner ? getUser(dicemesh.options.owner) : null;
  if (!user || !readCatch(user)) return null;
  const pet = pets.pet(user.id);
  return pet?.present && !pet.down && !pet.held ? pet : null;
}

export function createCatch({
  pet,
  dicemesh,
  box,
  landed = () => false,
  now = () => performance.now(),
}) {
  const body = dicemesh.parent ?? dicemesh;
  const unit = stageScale(box);
  const reach = DIE_REACH + (KIND_FOOTPRINT[pet.kind] ?? 0.8);
  const tracks = new Map();
  const probe = { outer: { position: new Vector3() } };
  const world = new Vector3();
  const die = new Vector3();
  const stand = new Vector3();
  const pos = new Vector3();
  const from = new Vector3();
  const mouth = new Vector3();
  const arc = new Vector3();
  const turn = new Quaternion();
  const size = dicemesh.scale.clone();
  const visible = dicemesh.visible;
  const dir = { x: 0, z: 1 };
  let phase = 'wait';
  let t0 = now();
  let last = t0;
  let ms = 0;
  let rest = null;
  let borrowed = false;
  let yaw = 0;

  const dieAt = () => pet.toLocal(body.getWorldPosition(world), die);
  const standAt = (d) => stand.set(d.x - dir.x * reach, 0, d.z - dir.z * reach);
  const face = (d) => (yaw = yawTo(d, pos));

  function grab(t) {
    if (dicemesh.dicerBorrowed || !pet.hold()) return false;
    const d = dieAt();
    if (!d) {
      pet.release();
      return false;
    }
    borrowed = true;
    dicemesh.dicerBorrowed = true;
    const length = Math.hypot(d.x, d.z);
    if (length > 1e-6) {
      dir.x = d.x / length;
      dir.z = d.z / length;
    }
    const at = pet.position(new Vector3());
    ms = dashMs(at ? at.distanceTo(world) / unit : 0);
    pos.set(0, 0, 0);
    from.set(0, 0, 0);
    phase = 'dash';
    t0 = t;
    pet.say('petYip');
    return true;
  }

  function wait(t) {
    if (landed(dicemesh) || t - t0 > CARRY_MAX_MS) return false;
    probe.outer.position.copy(body.getWorldPosition(world)).divideScalar(unit);
    if (!slowing(tracks, probe, t)) return true;
    return grab(t);
  }

  function dash(t) {
    const k = clamp01((t - t0) / ms);
    const d = dieAt();
    pos.lerpVectors(from, standAt(d), ease(k));
    pet.place(pos, face(d));
    pet.pose('move', (k * 3) % 1);
    if (k >= 1) {
      phase = 'gulp';
      t0 = t;
    }
    return true;
  }

  function gulp(t) {
    const k = clamp01((t - t0) / GULP_MS);
    const d = dieAt();
    pos.copy(standAt(d));
    pet.place(pos, face(d));
    dicemesh.scale.copy(size).multiplyScalar(1 - (1 - MOUTH_SCALE) * k);
    pet.pose('throw', k);
    if (k >= 1) {
      dicemesh.visible = false;
      phase = 'carry';
      t0 = t;
      last = t;
      pet.say('petBleh');
    }
    return true;
  }

  function carry(t) {
    const d = dieAt();
    if (landed(dicemesh)) {
      rest = {
        position: body.position.clone(),
        quaternion: body.quaternion.clone(),
        local: d.clone(),
      };
      phase = 'spit';
      t0 = t;
      return true;
    }
    if (t - t0 > CARRY_MAX_MS) return false;
    const a = 1 - Math.exp(-Math.max(0, t - last) / FOLLOW_MS);
    last = t;
    standAt(d);
    pos.x += (stand.x - pos.x) * a;
    pos.z += (stand.z - pos.z) * a;
    pet.place(pos, face(d));
    pet.pose('watch', 0);
    return true;
  }

  function spit(t) {
    const k = clamp01((t - t0) / SPIT_MS);
    pet.place(pos, face(rest.local));
    pet.pose('throw', Math.sin(Math.PI * k));
    mouth.set(
      pos.x + Math.sin(yaw) * PET_HEIGHT * 0.45,
      PET_HEIGHT * 0.55,
      pos.z + Math.cos(yaw) * PET_HEIGHT * 0.45,
    );
    const out = spitPath(k, mouth, rest.local, DIE_REACH, arc);
    if (out) {
      dicemesh.visible = visible;
      dicemesh.scale.copy(size);
      const w = pet.toWorld(out.position, world);
      if (w) body.position.copy(body.parent ? body.parent.worldToLocal(w) : w);
      turn.setFromAxisAngle(UP, out.turns * Math.PI * 2);
      body.quaternion.copy(rest.quaternion).premultiply(turn);
    }
    if (k >= 1) {
      putBack();
      from.copy(pos);
      phase = 'home';
      t0 = t;
    }
    return true;
  }

  function home(t) {
    const k = clamp01((t - t0) / REST_HOP_MS);
    pos.copy(from).multiplyScalar(1 - ease(k));
    pet.place(pos, yaw * (1 - k));
    pet.pose('move', k);
    return k < 1;
  }

  function putBack() {
    if (rest) {
      body.position.copy(rest.position);
      body.quaternion.copy(rest.quaternion);
    }
    dicemesh.visible = visible;
    dicemesh.scale.copy(size);
  }

  const STEPS = { wait, dash, gulp, carry, spit, home };

  return {
    get phase() {
      return phase;
    },
    frame() {
      if (!pet.present || pet.down || (phase !== 'wait' && !pet.held)) return false;
      if (!body.parent) return false;
      return STEPS[phase](now());
    },
    end() {
      putBack();
      if (borrowed) delete dicemesh.dicerBorrowed;
      borrowed = false;
      if (pet.held) pet.release();
      phase = 'done';
    },
  };
}

export function catchClass(
  DiceSFX,
  {
    pets,
    getUser = (id) => globalThis.game?.users?.get(id) ?? null,
    now = () => performance.now(),
    name = CATCH_NAME,
  } = {},
) {
  return class extends DiceSFX {
    static id = CATCH_ID;
    static specialEffectName = name;
    static picture = CATCH_PICTURE;
    static group = GROUP;
    static moments = ['throw'];
    static IGNORE_PHOTOSENSITIVE_MODE = true;

    async play() {
      const pet = catcherOf(this.dicemesh, { pets, getUser });
      if (!pet) {
        this.destroyed = true;
        return false;
      }
      this.run = createCatch({
        pet,
        dicemesh: this.dicemesh,
        box: this.box,
        landed: (dice) => pets.hasLanded(dice),
        now,
      });
      return true;
    }

    render() {
      let alive = false;
      try {
        alive = this.run?.frame() === true;
      } catch (err) {
        console.warn('dicer: the pet catch failed', err);
      }
      if (!alive) this.destroy();
    }

    destroy() {
      const run = this.run;
      this.run = null;
      try {
        run?.end();
      } catch (err) {
        console.warn('dicer: the pet catch failed to end', err);
      }
      this.destroyed = true;
    }
  };
}

export const catchLines = () => [
  { id: 'catch', diceType: 'd20', onResult: ['20'], specialEffect: CATCH_ID },
];

export function registerCatch(dice3d, DiceSFX, pets) {
  const cls = catchClass(DiceSFX, { pets });
  dice3d.addSFXMode?.(cls);
  if (dice3d.addSFXPack)
    dice3d.addSFXPack({
      id: CATCH_PACK,
      name: 'DICER.V2.Pets.Pack',
      picture: CATCH_PICTURE,
      package: MODULE_ID,
      enabledByDefault: true,
      lines: catchLines(),
    });
  else dice3d.addSFXDefaults?.(catchLines().map(({ id: _id, ...line }) => line));
  return cls;
}
