import { elementOf } from '../../effects/element-of.js';
import { matchRule, normalizeRules } from '../../effects/rules.js';
import { DIE_EFFECTS } from '../../effects/library/die-effects.js';
import { BURST_CAP } from '../../effects/library/bursts.js';
import { REACTIONS_SETTING, settingDefaults } from '../materials/defaults.js';
import { damageThemeId, LANDING_ID, landingOf } from '../themes/damage.js';
import { dsnLook } from '../themes/dsn-look.js';
import { tableThemes } from '../themes/library.js';
import { GROUP } from '../sounds/register.js';
import {
  damageTypeOf,
  effectContext,
  EFFECTS,
  isBurst,
  pictureOf,
  REPLACED_BY,
  trailClass,
  v1Die,
} from './classes.js';
import { dieFacts, messageIdOf } from './context.js';
import { jb2a } from './jb2a.js';
import { createMacroRunner } from './macros.js';
import { playMoment } from './moments.js';
import { isScene, SCENES } from './scenes.js';
import { effectOn, effectSetting, focusGain, KEPT_ID, KEPT_RULES } from './settings.js';
import { photosensitive, stageOf } from './stage.js';

export const CELEBRATION_ID = 'DicerCelebration';

function startEffect(sfx, mod, effect) {
  const real = Object.hasOwn(DIE_EFFECTS, mod.id);
  try {
    const stage = stageOf(sfx.box);
    const die = v1Die(sfx.dicemesh, stage, { real, messageId: messageIdOf(sfx) });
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

const bursts = new Set();

function stopEffect(entry) {
  const { id, handle } = entry;
  bursts.delete(entry);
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
  rule.moment ||
  rule.macro;

function matches(rule, die) {
  try {
    return matchRule(rule, die) || (!!die.tagged && matchRule(rule, die.tagged));
  } catch {
    return false;
  }
}

export const rulesFor = (rules, die) =>
  die
    ? (rules ?? []).filter((rule) => rule.enabled !== false && plays(rule) && matches(rule, die))
    : [];

export function celebrationsFor(theme, type, result, damageType = undefined, context = {}) {
  const faces = Number.parseInt(String(type).slice(1), 10);
  const die = {
    type: RULE_TYPES[type] ?? type,
    dsnType: type,
    value: result,
    faces: Number.isFinite(faces) ? faces : undefined,
    damageType,
  };
  for (const [k, v] of Object.entries(context ?? {})) if (v !== undefined) die[k] = v;
  return rulesFor(theme.rules, die);
}

export const factsOf = (dicemesh, messageId) =>
  dieFacts(dicemesh, messageId, { damageType: damageTypeOf(dicemesh) ?? undefined });

export function themeReplaces(finder) {
  return (dicemesh, effectId, messageId = null) => {
    const ruleId = REPLACED_BY[effectId];
    const { type, result } = dicemesh?.die ?? {};
    if (!ruleId || result == null) return false;
    const theme = themeOf(dicemesh, type, finder.index);
    if (!theme) return false;
    return rulesFor(theme.rules, factsOf(dicemesh, messageId)).some((rule) => rule.id === ruleId);
  };
}

export function insideElementOf(dicemesh) {
  const a = dicemesh?.die?.appearance;
  if (!a?.material) return null;
  const inside = a.materialSettings?.inside ?? settingDefaults(a.material).inside;
  return elementOf({ interior: { type: inside } });
}

const runMacro = createMacroRunner();

export function playRules(sfx, rules, die, { owner, voices = null, macro = runMacro, source }) {
  const draws = !photosensitive();
  const messageId = messageIdOf(sfx);
  for (const rule of rules) {
    const sound = voices?.effectSound(rule.sound);
    if (sound) sfx.playSound(sound, (rule.sound.volume ?? 1) * focusGain());
    playMoment(rule, owner, sfx);
    macro?.(rule, die, { messageId, source });
    const mod = Object.hasOwn(EFFECTS, rule.effect?.id) ? EFFECTS[rule.effect.id] : null;
    const handle = mod && draws ? startEffect(sfx, mod, rule.effect) : null;
    if (handle) sfx.running.push({ id: mod.id, handle });
    const beside = sceneBeside(rule.effect);
    if (beside && draws && !sfx.running.some((r) => isScene(r.id))) {
      const played = startEffect(sfx, SCENES[beside.id], beside);
      if (played) sfx.running.push({ id: beside.id, handle: played });
    }
  }
}

export function insideBurst(sfx, die, rules) {
  if (die?.dsnType !== 'd20' || die.value !== 20 || photosensitive()) return null;
  const element = insideElementOf(sfx.dicemesh);
  if (!element || elementOf(null, damageTypeOf(sfx.dicemesh))) return null;
  const id = `burst-${element}`;
  if (!Object.hasOwn(EFFECTS, id) || !effectOn('elementalCritBursts')) return null;
  const shows = (r) => isBurst(r.effect?.id) || isScene(r.effect?.id) || sceneBeside(r.effect);
  if (rules.some(shows) || bursts.size >= BURST_CAP) return null;
  const handle = startEffect(sfx, EFFECTS[id], { id });
  if (!handle) return null;
  const entry = { id, handle };
  bursts.add(entry);
  sfx.running.push(entry);
  return entry;
}

function runningClass(DiceSFX) {
  return class extends DiceSFX {
    static group = GROUP;
    static IGNORE_PHOTOSENSITIVE_MODE = true;

    settle() {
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

export function celebrationClass(
  DiceSFX,
  { finder = createThemeFinder(), voices = null, macro = runMacro } = {},
) {
  return class extends runningClass(DiceSFX) {
    static id = CELEBRATION_ID;

    async play() {
      const { type, result } = this.dicemesh.die;
      this.running = [];
      if (result == null) return this.settle();
      const theme = themeOf(this.dicemesh, type, finder.index);
      const die = factsOf(this.dicemesh, messageIdOf(this));
      const rules = theme ? rulesFor(theme.rules, die) : [];
      playRules(this, rules, die, { owner: theme, voices, macro, source: theme?.id });
      insideBurst(this, die, rules);
      return this.settle();
    }
  };
}

export function keptRulesOf(read = () => effectSetting(KEPT_RULES)) {
  let raw = null;
  let world = [];
  let users = new Map();
  const quiet = () => {};
  return (userId) => {
    const now = read();
    if (now !== raw) {
      raw = now;
      world = normalizeRules(now?.world, 'world', quiet);
      users = new Map(
        Object.entries(now?.users ?? {}).map(([id, list]) => [
          id,
          normalizeRules(list, 'user', quiet),
        ]),
      );
    }
    return [...world, ...((userId && users.get(userId)) || [])];
  };
}

const KEPT_OWNER = Object.freeze({ id: 'dicer-1' });

export function keptRulesClass(
  DiceSFX,
  {
    voices = null,
    rulesOf = keptRulesOf(),
    macro = runMacro,
    name = 'DICER.V2.Effects.Rules.Name',
  } = {},
) {
  return class extends runningClass(DiceSFX) {
    static id = KEPT_ID;
    static specialEffectName = name;
    static picture = pictureOf('celebrate');

    async play() {
      this.running = [];
      const die =
        this.dicemesh?.die?.result == null ? null : factsOf(this.dicemesh, messageIdOf(this));
      const rules = die ? rulesFor(rulesOf(die.userId), die) : [];
      playRules(this, rules, die, { owner: KEPT_OWNER, voices, macro, source: 'kept' });
      return this.settle();
    }
  };
}

export const KEPT_LINE = Object.freeze({ diceType: '*', onResult: ['*'], specialEffect: KEPT_ID });

export function registerKeptRules(dice3d, DiceSFX, { voices = null, withLine = false } = {}) {
  dice3d.addSFXMode(keptRulesClass(DiceSFX, { voices }));
  if (withLine) dice3d.addSFXDefaults([{ ...KEPT_LINE, onResult: [...KEPT_LINE.onResult] }]);
}

const ROLE_TYPE = Object.freeze({ ice: 'cold' });

export function landingClass(DiceSFX, { voices = null, landing = landingOf } = {}) {
  return class extends runningClass(DiceSFX) {
    static id = LANDING_ID;
    static specialEffectName = 'DICER.V2.Effects.Landing';
    static picture = pictureOf('celebrate');

    async play(options = this.options) {
      this.running = [];
      const role = this.dicemesh?.die?.role;
      const type = options?.type ?? ROLE_TYPE[role] ?? role;
      const now = typeof type === 'string' ? landing(type) : null;
      if (!now) return this.settle();
      const sound = now.sound ? voices?.effectSound({ builtin: now.sound }) : null;
      if (sound) this.playSound(sound, focusGain());
      const mod = Object.hasOwn(EFFECTS, now.effect?.id) ? EFFECTS[now.effect.id] : null;
      const handle = mod && !photosensitive() ? startEffect(this, mod, now.effect) : null;
      if (handle) this.running.push({ id: mod.id, handle });
      return this.settle();
    }
  };
}

export function registerLanding(dice3d, DiceSFX, { voices = null } = {}) {
  dice3d.addSFXMode(landingClass(DiceSFX, { voices }));
}

export const THEME_TRAIL_ID = 'DicerThemeTrail';

/** What every Dicer material does on a roll: its theme's own trail in flight, its rules on landing. */
export function celebrationReaction(DiceSFX, { voices = null, finder = createThemeFinder() } = {}) {
  const specialEffect = celebrationClass(DiceSFX, { voices, finder });
  const trailOf = (dice) => {
    const look = entryOf(dice, dice.die?.type, finder.index)?.appearance;
    if (look?.trail) return look;
    const element = insideElementOf(dice);
    return element ? { trail: { element } } : look;
  };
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
