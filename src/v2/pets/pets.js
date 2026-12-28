import { Group, Quaternion, Vector3 } from 'three';
import { ACCESSORIES_HOOK } from '../../api/pet-accessories.js';
import { elementOf } from '../../effects/element-of.js';
import { restFrame } from '../../pet/chunk/accessories.js';
import { ELEMENT_FX } from '../../pet/chunk/element-fx.js';
import { createModelCreature } from '../../pet/chunk/model-pet.js';
import { createMoods } from '../../pet/chunk/moods.js';
import { HUFF_HITS, HUFF_IGNORE_MS, HUFF_WINDOW_MS } from '../../pet/chunk/petting.js';
import { summarize } from '../../pet/chunk/reaction.js';
import { KIND_FOOTPRINT, PET_HEIGHT } from '../../pet/chunk/resting.js';
import {
  ENTER_MS,
  EXIT_MS,
  REACT_MS,
  REFORM_MS,
  REST_HOP_MS,
  SPLAT_MS,
  THROW_MS,
} from '../../pet/chunk/timeline.js';
import { NATURAL_COLORS } from '../../pet/natural-colors.js';
import { readPet } from '../../pet/pet-for.js';
import { readPitch, shows } from '../../ui/pet-window.js';
import { registerCatch } from './catch.js';
import { besideDice, diceInArea, placedSpot, REST_SPOTS, withPlaced } from './rest.js';
import { createPuddle, DOWN, PUDDLE_MS, puddleWait, risen, splatHit } from './splat.js';
import { createWardrobe } from './wardrobe.js';

const MODULE = 'dicer';
export const petTint = (kind, color, natural) =>
  natural ? (NATURAL_COLORS[kind] ?? null) : color;

export const MAX_PETS = 4;
const MODEL_FIT = { mimic: 2 };
const COLLIDER_SHARE = 0.75;
const DRAG_PX = 6;
const EDGE = 0.07;
const FAR_EDGE = 0.93;
const REACT_WAIT_MS = 200;
export const REACT_REACH = 2;
export const VIEW_TILT = Object.freeze({ top: 0, angled: 0.7, front: 1.15 });
export const STAY_CHOICES = Object.freeze([0, 30, 60, 120, -1]);
export const ACTION_MS = Object.freeze({
  enter: ENTER_MS,
  throw: THROW_MS,
  react: REACT_MS,
  exit: EXIT_MS,
  move: REST_HOP_MS,
  pet: 900,
  huff: 600,
  startle: 750,
  scorch: 1200,
  shiver: 1300,
  bristle: 1000,
  proud: 800,
  sulk: 800,
  cheer: 1300,
  splat: SPLAT_MS,
  puddle: PUDDLE_MS,
  reform: REFORM_MS,
  fade: REST_HOP_MS,
});
const BUSY = new Set([
  'enter',
  'throw',
  'react',
  'exit',
  'move',
  'huff',
  'scorch',
  'shiver',
  'bristle',
  'startle',
  'cheer',
  ...DOWN,
]);
const ANSWERS = new Set(['throw', 'react', 'cheer', 'scorch', 'shiver', 'bristle']);
const SPOTS = [
  { x: 0.14, y: 0.8 },
  { x: 0.86, y: 0.8 },
  { x: 0.14, y: 0.2 },
  { x: 0.86, y: 0.2 },
];
const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);

export const petObjectId = (userId) => `${MODULE}.pet.${userId}`;
export const modelUrl = (kind) => `modules/${MODULE}/assets/pets/${kind}.glb`;
const clamp = (v) => Math.min(FAR_EDGE, Math.max(EDGE, v));
const ease = (k) => k * k * (3 - 2 * k);

export function spotOf(user, index = 0) {
  let s = null;
  try {
    s = user?.getFlag?.(MODULE, 'pet')?.spot;
  } catch {
    s = null;
  }
  if (Number.isFinite(s?.x) && Number.isFinite(s?.y)) return { x: clamp(s.x), y: clamp(s.y) };
  return { ...SPOTS[index % SPOTS.length] };
}

export function stableIndex(user, users) {
  const ids = [...users]
    .filter((u) => readPet(u).kind !== 'none')
    .map((u) => u.id)
    .sort();
  return Math.max(0, ids.indexOf(user.id));
}

export const facing = (spot) => Math.atan2(0.5 - spot.x, 0.5 - spot.y);

export function tiltQuaternion(yaw, tilt, out = new Quaternion()) {
  if (!tilt) return out.identity();
  const turn = new Quaternion().setFromAxisAngle(AXIS_Y, yaw);
  out.setFromAxisAngle(AXIS_X, -tilt).multiply(turn);
  return out.premultiply(turn.invert());
}

export function petsShown(me, getSetting) {
  const byGm = shows(me);
  return {
    own: byGm.showPets !== false && getSetting('showPets') !== false,
    others: byGm.showOthersPets !== false && getSetting('showOthersPets') !== false,
  };
}

export function petsToShow({ users, me, getSetting }) {
  const { own, others } = petsShown(me, getSetting);
  if (getSetting('petsAllowed') === false || !own) return [];
  const list = [...users]
    .filter((u) => u.id === me?.id || (others && u.active))
    .filter((u) => readPet(u).kind !== 'none');
  list.sort((a, b) => Number(b.id === me?.id) - Number(a.id === me?.id));
  return list.slice(0, MAX_PETS);
}

export function elementReaction(damageType) {
  const element = elementOf(null, damageType);
  const fx = element ? ELEMENT_FX[element] : null;
  return fx ? { element, pose: fx.pose, sound: fx.sound } : null;
}

export function createPet({
  TabletopObject,
  dice3d,
  user,
  index = 0,
  home = null,
  canMove = false,
  now = () => performance.now(),
  saveSpot = () => {},
  view = globalThis,
  voice = () => {},
  getSetting = () => undefined,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  wardrobe = null,
}) {
  const { kind, color, natural } = readPet(user);
  const spot = home ? { x: clamp(home.x), y: clamp(home.y) } : spotOf(user, index);
  const radius = (KIND_FOOTPRINT[kind] ?? 0.8) * COLLIDER_SHARE;
  const collider = [{ type: 'cylinder', radius, height: PET_HEIGHT }];
  const object = new TabletopObject(petObjectId(user.id))
    .setModel(modelUrl(kind))
    .setCollider([])
    .setPosition(spot)
    .setRotation(facing(spot));
  const EVENT = TabletopObject.OBJECT_EVENT_TYPE;
  const look = { yaw: 0, now: 0 };
  const holder = new Group();
  let creature = null;
  let puddle = null;
  let action = null;
  let queue = [];
  let later = [];
  let mood = null;
  let present = false;
  let removed = false;
  let down = false;
  let rising = false;
  let held = false;
  let stayTimer = null;
  let pats = [];
  let ignoreUntil = -Infinity;

  const setting = (key, fallback) => {
    try {
      return getSetting(key) ?? fallback;
    } catch {
      return fallback;
    }
  };

  const stopStay = () => {
    if (stayTimer !== null) clearTimer(stayTimer);
    stayTimer = null;
  };

  function fit() {
    tiltQuaternion(facing(spot), VIEW_TILT[setting('petView', 'angled')] ?? 0, holder.quaternion);
    puddle?.level();
    const scale = Number(setting('petScale', 1));
    object.setScale?.(scale > 0 ? scale : 1);
  }

  function start(next) {
    action = { ...next, t0: now(), ms: ACTION_MS[next.phase] };
    if (next.to) action.from = { ...spot };
    object.setAnimated(true);
    voice(kind, next.phase, next.reaction, next.sound);
  }

  const allowed = (phase) =>
    !!creature && present && !!ACTION_MS[phase] && (!down || rising || DOWN.has(phase));

  function act(phase, reaction = 'plain', { sound, then, to } = {}) {
    if (!allowed(phase)) return false;
    if (held) {
      later.push({ phase, reaction, sound, then, to });
      return true;
    }
    queue = [];
    start({ phase, reaction, sound, then, to });
    return true;
  }

  function after(phase, reaction = 'plain', { sound, then, to } = {}) {
    if (!allowed(phase)) return false;
    if (held) later.push({ phase, reaction, sound, then, to });
    else if (!action) start({ phase, reaction, sound, then, to });
    else queue.push({ phase, reaction, sound, then, to });
    return true;
  }

  function moveTo(at, { hop = false } = {}) {
    spot.x = clamp(at.x);
    spot.y = clamp(at.y);
    object.setPosition({ x: spot.x, y: spot.y }).setRotation(facing(spot));
    fit();
    if (hop && present && !action) act('move');
  }

  function walk(a, k) {
    const e = ease(k);
    moveTo({ x: a.from.x + (a.to.x - a.from.x) * e, y: a.from.y + (a.to.y - a.from.y) * e });
  }

  function pose(phase, k, reaction) {
    if (!DOWN.has(phase)) {
      creature.pose(phase, k, reaction, look);
      return;
    }
    puddle.pose(phase, k);
    if (phase !== 'reform') return;
    const up = risen(k);
    creature.root.visible = up > 0;
    if (up > 0) creature.pose('enter', up, 'plain', look);
  }

  function step() {
    if (!creature || !present) return;
    const t = now();
    look.now = t;
    if (held) return;
    while (action) {
      const k = (t - action.t0) / action.ms;
      if (k < 1) {
        if (action.to) walk(action, k);
        pose(action.phase, k, action.reaction);
        return;
      }
      const done = action;
      action = null;
      if (done.to) walk(done, 1);
      done.then?.();
      if (!present || held) return;
      if (action) continue;
      const next = queue.shift();
      if (next) start(next);
    }
    object.setAnimated(false);
    if (down) return;
    if (mood) creature.pose(mood, 1, 'plain', look);
    else creature.pose('watch', 0, 'plain', look);
  }

  function hide() {
    present = false;
    action = null;
    queue = [];
    later = [];
    held = false;
    down = false;
    rising = false;
    holder.position.set(0, 0, 0);
    if (creature) {
      creature.root.visible = false;
      creature.root.rotation.y = 0;
    }
    puddle?.show(false);
    object.setCollider([]);
    object.setAnimated(false);
    object.setPersistent(false);
  }

  function dress() {
    if (creature) wardrobe?.dress(creature, kind);
  }

  function arrive() {
    if (!creature) return false;
    dress();
    stopStay();
    if (present) return false;
    present = true;
    mood = null;
    creature.root.visible = true;
    object.setCollider(collider);
    object.setPersistent(true);
    fit();
    start({ phase: 'enter', reaction: 'plain' });
    return true;
  }

  function leave() {
    stopStay();
    if (!present || held) return false;
    act(down ? 'fade' : 'exit', 'plain', { then: hide });
    return true;
  }

  function rest() {
    if (!present) return;
    stopStay();
    const stay = Number(setting('petStay', 60));
    if (down) {
      stayTimer = setTimer(() => ((stayTimer = null), leave()), puddleWait(stay));
      return;
    }
    if (stay === 0) {
      leave();
      return;
    }
    if (stay > 0) stayTimer = setTimer(() => ((stayTimer = null), leave()), stay * 1000);
  }

  function splat() {
    if (!creature || !present || down || held) return false;
    stopStay();
    down = true;
    rising = false;
    later = [];
    mood = null;
    creature.root.visible = false;
    puddle ??= createPuddle(holder, kind, color);
    puddle.level();
    puddle.show(true);
    object.setCollider([]);
    queue = [];
    start({ phase: 'splat', reaction: 'plain' });
    queue.push({ phase: 'puddle', reaction: 'plain', then: () => rest() });
    return true;
  }

  function rise() {
    if (!down || !present || rising) return false;
    stopStay();
    rising = true;
    queue = [];
    start({
      phase: 'reform',
      reaction: 'plain',
      then: () => {
        down = false;
        rising = false;
        puddle?.show(false);
        creature.root.visible = true;
        object.setCollider(collider);
      },
    });
    return true;
  }

  function hold() {
    if (!creature || !present || down || held) return false;
    stopStay();
    held = true;
    action = null;
    queue = [];
    object.setAnimated(true);
    return true;
  }

  function release() {
    if (!held) return;
    held = false;
    holder.position.set(0, 0, 0);
    if (creature) creature.root.rotation.y = 0;
    object.setAnimated(false);
    const replay = later;
    later = [];
    for (const a of replay) after(a.phase, a.reaction, a);
    if (!action) step();
  }

  function pat() {
    const t = now();
    pats = pats.filter((at) => t - at < HUFF_WINDOW_MS);
    pats.push(t);
    if (pats.length >= HUFF_HITS) {
      pats = [];
      ignoreUntil = t + HUFF_IGNORE_MS;
      act('huff');
    } else act('pet');
  }

  function onClick() {
    if (!present || down || held || setting('petClick', true) === false || now() < ignoreUntil)
      return;
    const target = dice3d.getTray?.()?.window ?? view.window ?? view;
    let from = null;
    let dragged = false;
    const move = (event) => {
      from ??= { x: event.clientX, y: event.clientY };
      if (!dragged && Math.hypot(event.clientX - from.x, event.clientY - from.y) < DRAG_PX) return;
      if (!canMove) return;
      dragged = true;
      const place = dice3d.getAreaPosition?.({ x: event.clientX, y: event.clientY });
      if (place) moveTo(place);
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      if (dragged) {
        act('move');
        saveSpot({ x: spot.x, y: spot.y });
      } else pat();
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up, { once: true });
  }

  function onHit(event = {}) {
    if (!present || down || held || event.delay > 1 / 15) return;
    if (setting('petSplat', true) !== false && splatHit(event)) {
      splat();
      return;
    }
    if (!BUSY.has(action?.phase)) act('startle');
  }

  object.on(EVENT.FRAME, () => step());
  object.on(EVENT.HIT, (event) => onHit(event));
  object.on(EVENT.CLICK, () => onClick());

  const ready = Promise.resolve(dice3d.addTabletopObject(object))
    .then(() => {
      if (removed || !object.model) return false;
      creature = createModelCreature(object.model, petTint(kind, color, natural), {
        kind,
        drawHeight: MODEL_FIT[kind],
      });
      if (wardrobe) restFrame(creature);
      holder.name = `${kind}-pet`;
      holder.add(creature.root);
      creature.root.visible = false;
      fit();
      object.setModel(holder);
      creature.pose('watch', 0, 'plain', look);
      return true;
    })
    .catch((err) => {
      console.warn(`dicer: the ${kind} pet cannot be shown`, err);
      return false;
    });

  return {
    userId: user.id,
    kind,
    color,
    natural,
    object,
    ready,
    act,
    after,
    step,
    arrive,
    leave,
    rest,
    moveTo,
    fit,
    dress,
    splat,
    rise,
    hold,
    release,
    get action() {
      return action?.phase ?? null;
    },
    get present() {
      return present;
    },
    get busy() {
      return held || BUSY.has(action?.phase);
    },
    get down() {
      return down;
    },
    get held() {
      return held;
    },
    get spot() {
      return { ...spot };
    },
    get mood() {
      return mood;
    },
    setMood(next) {
      mood = next === 'proud' || next === 'sulk' ? next : null;
    },
    place(local, yaw) {
      if (!held) return;
      holder.position.set(local.x, 0, local.z);
      if (creature && Number.isFinite(yaw)) creature.root.rotation.y = yaw;
    },
    pose(phase, k) {
      if (!held || !creature) return;
      look.now = now();
      creature.pose(phase, k, 'plain', look);
    },
    say(sound, share = 1) {
      voice(kind, 'catch', 'plain', sound, share);
    },
    toLocal: (world, out = new Vector3()) =>
      holder.parent ? holder.parent.worldToLocal(out.copy(world)) : null,
    toWorld: (local, out = new Vector3()) =>
      holder.parent ? holder.parent.localToWorld(out.copy(local)) : null,
    position: (out = new Vector3()) => (object.model ? object.model.getWorldPosition(out) : null),
    remove() {
      removed = true;
      stopStay();
      dice3d.removeTabletopObject(object.id ?? petObjectId(user.id));
      if (creature) wardrobe?.takeOff(creature);
      creature?.dispose();
      puddle?.dispose();
      creature = null;
      puddle = null;
      present = false;
      held = false;
    },
  };
}

export function createPets({
  TabletopObject,
  getDice3d = () => globalThis.game?.dice3d,
  getUsers = () => globalThis.game?.users ?? [],
  getMe = () => globalThis.game?.user,
  getSetting = (key) => globalThis.game.settings.get(MODULE, key),
  setSetting = (key, value) => globalThis.game.settings.set(MODULE, key, value),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  now,
  voices = null,
  moods = createMoods(),
  wardrobe = null,
  voiceOfUser = () => 1,
  voiceOfDie = () => 1,
} = {}) {
  const pets = new Map();
  const homes = new Map();
  const landed = new WeakSet();
  let rolling = null;
  let volume = 1;
  const here = new Vector3();
  const there = new Vector3();

  const read = (key) => {
    try {
      return getSetting(key);
    } catch {
      return undefined;
    }
  };
  const on = (key) => read(key) !== false;
  const save = (key, value) => {
    try {
      return Promise.resolve(setSetting(key, value)).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  };
  wardrobe ??= createWardrobe({
    allowed: () => on('petAccessories'),
    onLoaded: () => void redress(),
  });

  let shown = null;
  const shownKey = () => JSON.stringify(petsShown(getMe(), read));

  function redress() {
    for (const pet of pets.values()) pet.dress();
  }

  function homeOf(user) {
    const index = stableIndex(user, getUsers());
    return placedSpot(read('petRestAt'), user.id, index) ?? spotOf(user, index);
  }

  function make(user) {
    const dice3d = getDice3d();
    const me = getMe();
    const writes = user.id === me?.id || me?.isGM === true;
    const saveSpot = (spot) => {
      save('petRestAt', withPlaced(read('petRestAt'), user.id, spot));
      if (read('petRestSpot') !== 'placed') save('petRestSpot', 'placed');
      homes.set(user.id, JSON.stringify(spot));
      if (!writes) return;
      Promise.resolve(
        user.setFlag?.(MODULE, 'pet', { ...(user.getFlag?.(MODULE, 'pet') ?? {}), spot }),
      ).catch(() => {});
    };
    const home = homeOf(user);
    homes.set(user.id, JSON.stringify(home));
    return createPet({
      TabletopObject,
      dice3d,
      user,
      home,
      canMove: true,
      saveSpot,
      getSetting: read,
      setTimer,
      clearTimer,
      wardrobe,
      voice: (kind, phase, reaction, sound, share) =>
        void voices?.pet(
          kind,
          phase,
          reaction,
          sound,
          share ?? (ANSWERS.has(phase) ? volume : 1),
          readPitch(user),
        ),
      ...(now && { now }),
    });
  }

  function refresh() {
    const dice3d = getDice3d();
    if (!dice3d?.addTabletopObject) return;
    shown = shownKey();
    for (const pet of pets.values()) pet.remove();
    pets.clear();
    for (const user of petsToShow({ users: getUsers(), me: getMe(), getSetting: read }))
      pets.set(user.id, make(user));
  }

  function reactToElement(dice) {
    if (!rolling || !on('petElemental')) return;
    const fx = elementReaction(dice?.die?.role === 'ice' ? 'cold' : dice?.die?.role);
    const edge = Number(getDice3d()?.box?.dicefactory?.baseScale);
    const from = dice?.parent?.getWorldPosition?.(there) ?? dice?.getWorldPosition?.(there);
    if (!fx || !(edge > 0) || !from) return;
    for (const pet of pets.values()) {
      if (!pet.present || pet.busy || pet.down || rolling.reacted.has(pet)) continue;
      const at = pet.position(here);
      if (!at || Math.hypot(at.x - from.x, at.z - from.z) > REACT_REACH * edge) continue;
      rolling.reacted.add(pet);
      pet.act(fx.pose, 'plain', { sound: fx.sound });
    }
  }

  function besideRoll(roll, pet) {
    if (read('petRestSpot') === 'placed' || !roll.meshes.length) return null;
    return besideDice(diceInArea(getDice3d(), roll.meshes), pet.spot);
  }

  function finish(roll) {
    const reaction = summarize(roll.dice, false);
    const values = roll.dice.filter((d) => d.type === 'd20' && !d.ghost).map((d) => d.value);
    if (roll.pet) {
      moods.record(roll.pet.userId, values);
      const pet = roll.pet;
      const settle = () => {
        pet.setMood(on('petMoods') ? moods.moodOf(pet.userId) : null);
        if (pet.mood) pet.after(pet.mood, 'plain', { then: () => pet.rest() });
        else pet.rest();
      };
      pet.act('react', reaction, {
        then: () => {
          const to = besideRoll(roll, pet);
          if (to && pet.after('move', 'plain', { to, then: settle })) return;
          settle();
        },
      });
    }
    if (reaction !== 'crit' || !on('petCheer')) return;
    let voiced = false;
    for (const pet of pets.values()) {
      if (pet === roll.pet || !pet.present || pet.busy || pet.down) continue;
      pet.act('cheer', 'plain', { sound: voiced ? null : 'petHappy' });
      voiced = true;
    }
  }

  return {
    get size() {
      return pets.size;
    },
    pet: (userId) => pets.get(userId) ?? null,
    hasLanded: (dice) => !!dice && landed.has(dice),
    refresh,
    onRollStart(_messageId, context) {
      const id = context?.user?.id ?? context?.user ?? null;
      const pet = pets.get(id) ?? null;
      rolling = { pet, dice: [], meshes: [], timer: null, reacted: new Set() };
      volume = voiceOfUser(context?.user);
      pet?.dress();
      if (!pet) return;
      if (pet.rise() || pet.arrive()) pet.after('throw');
      else pet.act('throw');
    },
    onResult({ dice, type, result }) {
      if (dice && typeof dice === 'object') landed.add(dice);
      if (!rolling) return;
      if (!rolling.dice.length) volume = 1;
      volume = Math.min(volume, voiceOfDie(dice, type));
      rolling.dice.push({ type, value: result, ghost: result == null });
      if (result != null && dice) rolling.meshes.push(dice);
      if (result != null) reactToElement(dice);
      if (rolling.timer) return;
      const roll = rolling;
      roll.timer = setTimer(() => {
        if (rolling === roll) rolling = null;
        finish(roll);
      }, REACT_WAIT_MS);
    },
    onUserChanged(user, changes) {
      if (changes?.flags?.[MODULE]?.pet === undefined && changes?.color === undefined) return;
      if (user.id === getMe()?.id && shownKey() !== shown) {
        refresh();
        return;
      }
      const pet = pets.get(user.id);
      const next = readPet(user);
      const same =
        pet && pet.kind === next.kind && pet.color === next.color && pet.natural === next.natural;
      if (same) {
        const home = homeOf(user);
        const key = JSON.stringify(home);
        if (homes.get(user.id) !== key) {
          homes.set(user.id, key);
          pet.moveTo(home);
        }
        return;
      }
      const wasHere = pet?.present === true;
      refresh();
      const again = pets.get(user.id);
      if (wasHere && again) again.ready.then((ok) => ok && again.arrive() && again.rest());
    },
    onAccessories() {
      wardrobe.tidy();
      redress();
    },
    onViewChanged() {
      for (const pet of pets.values()) pet.fit();
    },
  };
}

export function registerPetSettings(pets, settings = globalThis.game.settings) {
  const base = (key) => ({
    name: `DICER.Settings.${key}.Name`,
    hint: `DICER.Settings.${key}.Hint`,
    config: key === 'petsAllowed',
  });
  const toggle = (key, scope, onChange) =>
    settings.register(MODULE, key, { ...base(key), scope, type: Boolean, default: true, onChange });
  const refresh = () => void pets.refresh();
  const fit = () => void pets.onViewChanged();
  toggle('petsAllowed', 'world', refresh);
  toggle('showPets', 'user', refresh);
  toggle('showOthersPets', 'user', refresh);
  settings.register(MODULE, 'petStay', {
    ...base('petStay'),
    scope: 'user',
    type: Number,
    choices: Object.fromEntries(
      STAY_CHOICES.map((v) => [v, `DICER.Settings.petStay.Choices.${v}`]),
    ),
    default: 60,
  });
  settings.register(MODULE, 'petView', {
    ...base('petView'),
    scope: 'user',
    type: String,
    choices: Object.fromEntries(
      Object.keys(VIEW_TILT).map((v) => [v, `DICER.Settings.petView.Choices.${v}`]),
    ),
    default: 'angled',
    onChange: fit,
  });
  settings.register(MODULE, 'petScale', {
    ...base('petScale'),
    scope: 'user',
    type: Number,
    range: { min: 0.5, max: 3, step: 0.1 },
    default: 1,
    onChange: fit,
  });
  toggle('petAccessories', 'user', () => void pets.onAccessories());
  for (const key of ['petClick', 'petElemental', 'petMoods', 'petCheer', 'petSplat'])
    toggle(key, 'user');
  settings.register(MODULE, 'petRestSpot', {
    ...base('petRestSpot'),
    scope: 'user',
    type: String,
    choices: Object.fromEntries(
      REST_SPOTS.map((v) => [v, `DICER.Settings.petRestSpot.Choices.${v}`]),
    ),
    default: 'dice',
  });
  settings.register(MODULE, 'petRestAt', {
    scope: 'client',
    config: false,
    type: Object,
    default: null,
  });
}

export function registerPets(
  TabletopObject,
  hooks = globalThis.Hooks,
  pets = createPets({ TabletopObject }),
  DiceSFX = null,
) {
  hooks.once('init', () => registerPetSettings(pets));
  hooks.once('diceSoNiceReady', (dice3d) => {
    pets.refresh();
    if (DiceSFX && dice3d) registerCatch(dice3d, DiceSFX, pets);
  });
  hooks.on(
    'diceSoNiceRollStart',
    (messageId, context) => void pets.onRollStart(messageId, context),
  );
  hooks.on('diceSoNiceDiceResult', (event) => void pets.onResult(event));
  hooks.on('updateUser', (user, changes) => void pets.onUserChanged(user, changes));
  hooks.on(ACCESSORIES_HOOK, () => void pets.onAccessories());
  hooks.on('userConnected', () => void pets.refresh());
  return pets;
}
