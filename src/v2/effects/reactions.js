import { matchRule } from '../../effects/rules.js';
import { DIE_EFFECTS } from '../../effects/library/die-effects.js';
import { REACTIONS_SETTING, settingDefaults } from '../materials/defaults.js';
import { damageThemeId } from '../themes/damage.js';
import { dsnLook } from '../themes/dsn-look.js';
import { tableThemes } from '../themes/library.js';
import { GROUP } from '../sounds/register.js';
import { damageTypeOf, effectContext, EFFECTS, REPLACED_BY, trailClass, v1Die } from './classes.js';
import { jb2a } from './jb2a.js';
import { playMoment } from './moments.js';
import { isScene, SCENES } from './scenes.js';
import { photosensitive, stageOf } from './stage.js';

export const CELEBRATION_ID = 'DicerCelebration';

function startEffect(sfx, mod, effect) {
  const real = Object.hasOwn(DIE_EFFECTS, mod.id);
  try {
    const stage = stageOf(sfx.box);
    const die = v1Die(sfx.dicemesh, stage, { real });
    const played = jb2a().moduleFor(mod, effect);
    const handle = played.start(effectContext(sfx, mod, stage, die, effect));
    return typeof handle?.update === 'function' ? handle : null;
  } catch (err) {
    console.warn(`dicer: effect "${mod.id}" failed to start`, err);
    return null;
  }
}

function updateEffect({ id, handle }, now) {
  try {
    return handle.update(now) === true;
  } catch (err) {
    console.warn(`dicer: effect "${id}" failed`, err);
    return false;
  }
}

function stopEffect({ id, handle }) {
  try {
    handle.stop?.();
  } catch (err) {
    console.warn(`dicer: effect "${id}" failed to stop`, err);
  }
}

const sorted = (o) =>
  Object.fromEntries(Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
const lower = (v) => (typeof v === 'string' ? v.toLowerCase() : '');

export function lookKey({ material, materialSettings, dice, label }) {
  const settings = { ...settingDefaults(material), ...materialSettings };
  delete settings[REACTIONS_SETTING];
  return JSON.stringify([material, sorted(settings), lower(dice), lower(label)]);
}

const RULE_TYPES = Object.freeze({ dc: 'd2' });

const looseKey = (material, materialSettings, label) =>
  `tinted:${lookKey({ material, materialSettings, dice: '', label })}`;

/** The themes by look. Several can share one: a damage set and its copy with other sounds. */
export function themeIndex(themes = tableThemes()) {
  const index = new Map();
  const add = (theme, a, type) => {
    const look = dsnLook(a);
    const key = lookKey({
      material: look.material,
      materialSettings: look.materialSettings,
      dice: look.diceColor,
      label: look.labelColor,
    });
    const entry = { theme, type, appearance: a };
    for (const k of [key, looseKey(look.material, look.materialSettings, look.labelColor)]) {
      const list = index.get(k) ?? [];
      list.push(entry);
      index.set(k, list);
    }
  };
  for (const theme of themes) {
    add(theme, theme.appearance, null);
    for (const [type, a] of Object.entries(theme.perType ?? {})) add(theme, a, type);
  }
  return index;
}

/** The index of the themes on this table, made again after they change. */
export function createThemeFinder(themes = tableThemes) {
  let index = null;
  return {
    get index() {
      return (index ??= themeIndex(themes()));
    },
    forget: () => void (index = null),
  };
}

const playerColours = (users) =>
  new Set(
    [...(typeof users?.[Symbol.iterator] === 'function' ? users : [])].map((u) =>
      String(u?.color?.css ?? u?.color ?? '').toLowerCase(),
    ),
  );

function entryOf(dice, type, index, users = globalThis.game?.users) {
  const a = dice?.die?.appearance;
  if (!a?.material) return null;
  const key = lookKey({
    material: a.material,
    materialSettings: a.materialSettings,
    dice: a.background,
    label: a.foreground,
  });
  const exact = index.get(key);
  const tinted = playerColours(users).has(String(a.background ?? '').toLowerCase())
    ? index.get(looseKey(a.material, a.materialSettings, a.foreground))
    : null;
  const found = exact?.length ? exact : tinted;
  const entries = (found ?? []).filter(
    (e) => e.type === type || (e.type === null && !e.theme.perType?.[type]),
  );
  const damage = damageThemeId(dice.die.role);
  return (
    entries.find((e) => damage && e.theme.id === damage) ??
    entries.find((e) => e.type === type && e.theme.rules?.length) ??
    entries.find((e) => e.theme.rules?.length) ??
    entries[0] ??
    null
  );
}

export const themeOf = (dice, type, index, users) =>
  entryOf(dice, type, index, users)?.theme ?? null;

export function sceneBeside(effect) {
  if (!effect || isScene(effect.id) || !isScene(effect.scene)) return null;
  return effect.sceneText
    ? { id: effect.scene, sceneText: effect.sceneText }
    : { id: effect.scene };
}

const plays = (rule) =>
  (rule.effect && Object.hasOwn(EFFECTS, rule.effect.id)) ||
  sceneBeside(rule.effect) ||
  rule.sound ||
  rule.moment;

export function celebrationsFor(theme, type, result, damageType = undefined) {
  const faces = Number.parseInt(String(type).slice(1), 10);
  const die = {
    type: RULE_TYPES[type] ?? type,
    dsnType: type,
    value: result,
    faces: Number.isFinite(faces) ? faces : undefined,
    damageType,
  };
  return theme.rules.filter(
    (rule) => rule.enabled !== false && plays(rule) && matchRule(rule, die),
  );
}

export function themeReplaces(finder) {
  return (dicemesh, effectId) => {
    const ruleId = REPLACED_BY[effectId];
    const { type, result } = dicemesh?.die ?? {};
    if (!ruleId || result == null) return false;
    const theme = themeOf(dicemesh, type, finder.index);
    if (!theme) return false;
    const damage = damageTypeOf(dicemesh) ?? undefined;
    return celebrationsFor(theme, type, result, damage).some((rule) => rule.id === ruleId);
  };
}

export function celebrationClass(DiceSFX, { finder = createThemeFinder(), voices = null } = {}) {
  return class extends DiceSFX {
    static id = CELEBRATION_ID;
    static group = GROUP;
    // DsN would skip the sound too: play() checks the mode itself and draws nothing
    static IGNORE_PHOTOSENSITIVE_MODE = true;

    async play() {
      const { type, result } = this.dicemesh.die;
      const theme = result == null ? null : themeOf(this.dicemesh, type, finder.index);
      this.running = [];
      const draws = !photosensitive();
      const damage = damageTypeOf(this.dicemesh) ?? undefined;
      for (const rule of theme ? celebrationsFor(theme, type, result, damage) : []) {
        const sound = voices?.effectSound(rule.sound);
        if (sound) this.playSound(sound, rule.sound.volume ?? 1);
        playMoment(rule, theme, this);
        const mod = Object.hasOwn(EFFECTS, rule.effect?.id) ? EFFECTS[rule.effect.id] : null;
        const handle = mod && draws ? startEffect(this, mod, rule.effect) : null;
        if (handle) this.running.push({ id: mod.id, handle });
        const beside = sceneBeside(rule.effect);
        if (beside && draws && !this.running.some((r) => isScene(r.id))) {
          const played = startEffect(this, SCENES[beside.id], beside);
          if (played) this.running.push({ id: beside.id, handle: played });
        }
      }
      if (this.running.length) return true;
      this.destroyed = true;
      return false;
    }

    render() {
      const now = performance.now();
      stageOf(this.box).tick(now);
      this.running = this.running.filter((r) => {
        const alive = updateEffect(r, now);
        if (!alive) stopEffect(r);
        return alive;
      });
      if (!this.running.length) this.destroyed = true;
    }

    destroy() {
      for (const r of this.running ?? []) stopEffect(r);
      this.running = [];
      this.destroyed = true;
    }
  };
}

export const THEME_TRAIL_ID = 'DicerThemeTrail';

/** What every Dicer material does on a roll: its theme's own trail in flight, its rules on landing. */
export function celebrationReaction(DiceSFX, { voices = null, finder = createThemeFinder() } = {}) {
  const specialEffect = celebrationClass(DiceSFX, { voices, finder });
  const trailOf = (dice) => entryOf(dice, dice.die?.type, finder.index)?.appearance;
  const trail = trailClass(DiceSFX, THEME_TRAIL_ID, { id: THEME_TRAIL_ID, lookOf: trailOf });
  return (material) =>
    material
      .addReaction({ formula: 'd*', specialEffect })
      .addReaction({ formula: 'd*', specialEffect: trail, moment: 'throw' });
}

// plays one effect on a die outside a roll, for the module API
export function createReactions({
  getBox = () => globalThis.game?.dice3d?.box,
  now = () => performance.now(),
} = {}) {
  const running = [];
  let lastTick = -1;

  const hold = (dice, by) => {
    const data = dice.userData;
    data.dicerHolds = (data.dicerHolds ?? 0) + by;
    if (data.dicerHolds > 0) {
      if (data.dicerHolds === by) data.dicerWasAnimated = data.animated;
      data.animated = true;
    } else {
      data.animated = data.dicerWasAnimated;
      delete data.dicerHolds;
      delete data.dicerWasAnimated;
    }
  };

  const end = (i) => {
    const [r] = running.splice(i, 1);
    stopEffect(r);
    hold(r.dice, -1);
  };

  function play(dice, effect) {
    const box = getBox();
    const mod = EFFECTS[effect?.id];
    if (!box || !mod || !dice || photosensitive()) return false;
    const handle = startEffect({ box, dicemesh: dice }, mod, effect);
    if (!handle) return false;
    running.push({ dice, handle, id: mod.id, stage: stageOf(box) });
    hold(dice, 1);
    return true;
  }

  return {
    get running() {
      return running.length;
    },
    play,
    onFrame() {
      if (!running.length) return;
      const t = now();
      if (t === lastTick) return;
      lastTick = t;
      for (let i = running.length - 1; i >= 0; i--) {
        const r = running[i];
        r.stage.tick(t);
        if (!updateEffect(r, t)) end(i);
      }
    },
    onDespawn({ dice }) {
      for (let i = running.length - 1; i >= 0; i--) if (running[i].dice === dice) end(i);
    },
  };
}

export function registerReactions(hooks = globalThis.Hooks, reactions = createReactions()) {
  hooks.on('diceSoNiceDiceFrame', () => void reactions.onFrame());
  hooks.on('diceSoNiceDiceDespawn', (event) => void reactions.onDespawn(event));
  return reactions;
}
