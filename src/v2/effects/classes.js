import { Color, Vector3 } from 'three';
import { ELEMENTS } from '../../effects/elements.js';
import { BURSTS } from '../../effects/library/bursts.js';
import { CATALOGUE } from '../../effects/library/catalogue.js';
import { DIE_EFFECTS } from '../../effects/library/die-effects.js';
import { localScaleOf } from '../materials/bodies.js';
import { GROUP, MODULE_ID } from '../sounds/register.js';
import { tierConfig } from '../quality/state.js';
import { messageIdOf, messageOf, rollerOf } from './context.js';
import { offerLines } from './packs.js';
import { jb2a } from './jb2a.js';
import { isScene, SCENES } from './scenes.js';
import { effectOn, effectSetting, focusGain } from './settings.js';
import { reducedMotion, stageOf } from './stage.js';

export const EFFECTS = Object.freeze({ ...DIE_EFFECTS, ...CATALOGUE, ...BURSTS, ...SCENES });
export const TRAIL_ID = 'DicerTrail';
export const SPARKS_ID = 'DicerImpactSparks';
export const sfxId = (id) => `Dicer.${id}`;
export const PICTURE_DIR = 'assets/sfx';
export const SCENE_GROUP = 'DICER.V2.CritScenes';
export const pictureOf = (id) => `modules/${MODULE_ID}/${PICTURE_DIR}/${id}.webp`;

const ROLE_DAMAGE = Object.freeze({ ice: 'cold' });
export const RESULT_SOUNDS = Object.freeze({ celebrate: 'fanfare', fumble: 'fizzle' });
const TRAIL_REST_MS = 600;
const PLAIN_TRAIL = 'force';
const TRAIL_MAX_MS = 12000;
const FADE_MAX_MS = 4000;
const SPARKS_MS = 450;
const SHAKE_PX = 6;

export const SPARK_STRENGTH = 0.9;
export const REPLACED_BY = Object.freeze({ celebrate: 'dicer.nat20', fumble: 'dicer.nat1' });

export function damageTypeOf(dicemesh) {
  const role = dicemesh?.die?.role;
  if (typeof role !== 'string' || role === 'basic') return null;
  return ROLE_DAMAGE[role] ?? role;
}

export function v1Die(dicemesh, stage, { real = false, messageId = null } = {}) {
  const position = new Vector3();
  const world = new Vector3();
  const sync = () => stage.toStage((dicemesh.parent ?? dicemesh).getWorldPosition(world), position);
  sync();
  const radius = 1 / localScaleOf(dicemesh.geometry) / stage.scale;
  const proxy = {
    isMesh: true,
    geometry: { boundingSphere: { radius } },
    updateWorldMatrix() {},
    getWorldScale: (v) => v.set(1, 1, 1),
  };
  const outer = {
    position,
    get visible() {
      return dicemesh.visible;
    },
    set visible(v) {
      dicemesh.visible = v;
    },
    get parent() {
      return stage.group;
    },
    traverse: (fn) => fn(proxy),
  };
  return {
    outer,
    inner: real ? dicemesh : proxy,
    type: dicemesh.die?.type,
    value: dicemesh.die?.result,
    damageType: damageTypeOf(dicemesh),
    mesh: dicemesh,
    geometry: proxy.geometry,
    appearance: null,
    trail: 1,
    fx: [{ user: rollerOf(dicemesh, messageOf(messageId)) }],
    sync,
  };
}

export function fxUniforms(dicemesh) {
  if (!dicemesh.material?.userData?.uniforms?.uFxTint) return null;
  return dicemesh.die?.isolateMaterial()?.userData.uniforms ?? null;
}

export function shake(amount, ms, layer = globalThis.game?.dice3d?.canvas) {
  const amp = SHAKE_PX * Math.min(1, Math.max(0, Number(amount) || 0));
  if (!layer?.animate || !(amp > 0) || !(ms > 0) || reducedMotion()) return;
  if (!effectOn('screenShake')) return;
  const frames = [];
  const n = Math.max(4, Math.round(ms / 40));
  const seed = Math.random() * 6.283;
  for (let i = 0; i <= n; i++) {
    const k = 1 - i / n;
    const a = amp * k * k * Math.sin(i * 3.6 + seed);
    const dir = i * 0.9 + seed * 1.7;
    frames.push({
      transform: `translate(${(a * Math.cos(dir)).toFixed(2)}px, ${(a * Math.sin(dir)).toFixed(2)}px)`,
    });
  }
  frames[n] = { transform: 'translate(0px, 0px)' };
  // added to the transform another package may have on the layer
  layer.animate(frames, { duration: ms, composite: 'add' });
}

export function effectContext(sfx, mod, stage, die, effect = {}) {
  const d = mod.defaults ?? {};
  const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);
  let color;
  try {
    color = new Color(effect.color ?? d.color ?? '#ffffff');
  } catch {
    color = new Color('#ffffff');
  }
  return {
    scene: stage.group,
    camera: sfx.box.camera,
    die,
    position: die.outer.position.clone(),
    color,
    intensity: num(effect.intensity, num(d.intensity, 1)),
    duration: Math.max(0, num(effect.duration, num(d.duration, 1000))),
    options: { ...effect },
    get particles() {
      return stage.particles;
    },
    tier: tierConfig(),
    isolate: (target) => (target === die ? fxUniforms(sfx.dicemesh) : null),
    shake: (amount, ms) => shake(amount, ms),
    reducedMotion: reducedMotion(),
    setting: (key) => effectSetting(key),
    box: null,
    stage,
  };
}

export const isBurst = (id) => typeof id === 'string' && id.startsWith('burst-');

export function effectClass(DiceSFX, mod, name, { replaced = () => false, voices = null } = {}) {
  const burst = isBurst(mod.id);
  return class extends DiceSFX {
    static id = sfxId(mod.id);
    static specialEffectName = name;
    static picture = pictureOf(mod.id);
    static group = isScene(mod.id) ? SCENE_GROUP : GROUP;

    async play() {
      if (
        replaced(this.dicemesh, mod.id, messageIdOf(this)) ||
        (burst && !effectOn('elementalCritBursts'))
      ) {
        this.destroyed = true;
        return false;
      }
      const sound = Object.hasOwn(RESULT_SOUNDS, mod.id)
        ? voices?.effectSound({ builtin: RESULT_SOUNDS[mod.id] })
        : null;
      if (sound) this.playSound(sound, focusGain());
      this.stage = stageOf(this.box);
      const die = v1Die(this.dicemesh, this.stage, {
        real: Object.hasOwn(DIE_EFFECTS, mod.id),
        messageId: messageIdOf(this),
      });
      try {
        const color = typeof this.options?.color === 'string' ? { color: this.options.color } : {};
        const played = jb2a().moduleFor(mod, color);
        this.handle = played.start(effectContext(this, mod, this.stage, die, color));
      } catch (err) {
        console.warn(`dicer: effect "${mod.id}" failed to start`, err);
        this.handle = null;
      }
      if (typeof this.handle?.update === 'function') return true;
      this.destroyed = true;
      return false;
    }

    render() {
      const now = performance.now();
      this.stage.tick(now);
      let alive = false;
      try {
        alive = this.handle?.update(now) === true;
      } catch (err) {
        console.warn(`dicer: effect "${mod.id}" failed`, err);
      }
      if (!alive) this.destroy();
    }

    destroy() {
      const handle = this.handle;
      this.handle = null;
      try {
        handle?.stop?.();
      } catch (err) {
        console.warn(`dicer: effect "${mod.id}" failed to stop`, err);
      }
      this.destroyed = true;
    }
  };
}

const ownTrails = new WeakSet();

/** The trail of a die: its damage type's, or with `lookOf` only the one its look names itself. */
function settleStage(sfx) {
  if (!sfx.destroyed && sfx.stage?.tick(performance.now())) sfx.stage.clear();
  sfx.destroyed = true;
}

function fadeOut(sfx, alive, now) {
  if (!alive) sfx.destroyed = true;
  else if (now - sfx.endedAt > FADE_MAX_MS) settleStage(sfx);
}

export function trailClass(DiceSFX, name, { id = TRAIL_ID, lookOf = null } = {}) {
  return class extends DiceSFX {
    static id = id;
    static moments = ['throw'];
    static specialEffectName = name;
    static picture = pictureOf('trail');
    static group = GROUP;

    async play() {
      this.stage = stageOf(this.box);
      this.die = v1Die(this.dicemesh, this.stage);
      const look = lookOf?.(this.dicemesh);
      if (look?.trail) {
        ownTrails.add(this.dicemesh);
        this.die.appearance = look;
      }
      if (!lookOf && !this.die.damageType) this.die.damageType = PLAIN_TRAIL;
      if ((lookOf && !look?.trail) || reducedMotion() || !effectOn('elementalTrails')) {
        this.destroyed = true;
        return false;
      }
      this.dice = [this.die];
      this.t0 = performance.now();
      this.movedAt = this.t0;
      this.last = this.die.outer.position.clone();
      return true;
    }

    render() {
      const now = performance.now();
      this.die.sync();
      // the look's own trail takes the place of the damage type's
      if (!lookOf && ownTrails.has(this.dicemesh)) this.destroyed = true;
      else if (
        this.endedAt === undefined &&
        this.die.outer.position.distanceToSquared(this.last) > 1e-6
      ) {
        this.movedAt = now;
        this.last.copy(this.die.outer.position);
        this.stage.trailFx.flight(this.dice, now);
      }
      const alive = this.stage.tick(now);
      this.endedAt ??=
        now - this.movedAt > TRAIL_REST_MS || now - this.t0 > TRAIL_MAX_MS ? now : undefined;
      if (this.endedAt !== undefined) fadeOut(this, alive, now);
    }

    destroy() {
      settleStage(this);
    }
  };
}

export function sparksClass(DiceSFX, name) {
  return class extends DiceSFX {
    static id = SPARKS_ID;
    static moments = ['collide'];
    static specialEffectName = name;
    static picture = pictureOf('impact-sparks');
    static group = GROUP;

    async play() {
      const hit = this.hit;
      if (!hit?.position || hit.kind !== 'table' || reducedMotion() || !effectOn('impactEffects')) {
        this.destroyed = true;
        return false;
      }
      this.stage = stageOf(this.box);
      const strength = Number(hit.strength);
      if (!(strength >= SPARK_STRENGTH)) {
        this.destroyed = true;
        return false;
      }
      this.t0 = performance.now();
      this.stage.impactFx.impact({
        speed: (this.stage.impactFx.minSpeed * strength) / SPARK_STRENGTH,
        position: this.stage.toStage(hit.position),
        dieKey: this.dicemesh.id,
      });
      return true;
    }

    render() {
      const now = performance.now();
      const alive = this.stage.tick(now);
      if (now - this.t0 > SPARKS_MS) {
        this.endedAt ??= now;
        fadeOut(this, alive, now);
      }
    }

    destroy() {
      settleStage(this);
    }
  };
}

const TITLE = (id) =>
  id.replace(/(^|-)([a-z])/g, (_m, dash, c) => (dash ? ' ' : '') + c.toUpperCase());

export function effectName(id, localize = (k) => globalThis.game?.i18n?.localize(k) ?? k) {
  if (isScene(id)) return TITLE(id.slice(6));
  const key = `DICER.V2.Effects.${id}`;
  const text = localize(key);
  return text && text !== key ? text : TITLE(id);
}

export function defaultLines() {
  const lines = [
    { id: 'celebrate', diceType: 'd20', onResult: ['20'], specialEffect: sfxId('celebrate') },
    { id: 'fumble', diceType: 'd20', onResult: ['1'], specialEffect: sfxId('fumble') },
    { id: 'sparks', diceType: '*', onResult: ['*'], specialEffect: SPARKS_ID },
  ];
  const roles = {
    fire: 'fire',
    cold: 'frost',
    ice: 'frost',
    lightning: 'storm',
    acid: 'acid',
    necrotic: 'void',
    radiant: 'vitality',
    poison: 'poison',
    thunder: 'sonic',
    force: 'force',
    psychic: 'mental',
    electricity: 'storm',
    sonic: 'sonic',
    void: 'void',
    vitality: 'vitality',
    healing: 'vitality',
    mental: 'mental',
    spirit: 'spirit',
    bleed: 'bleed',
  };
  for (const [role, element] of Object.entries(roles)) {
    if (!ELEMENTS.includes(element)) continue;
    lines.push({
      id: `trail-${role}`,
      diceType: '*',
      roles: [role],
      onResult: ['*'],
      specialEffect: TRAIL_ID,
    });
    lines.push({
      id: `burst-${role}`,
      diceType: 'd20',
      roles: [role],
      onResult: ['20'],
      specialEffect: sfxId(`burst-${element}`),
    });
  }
  return lines;
}

export function registerEffects(dice3d, DiceSFX, { replaced, voices = null } = {}) {
  const ids = [];
  const add = (cls) => {
    dice3d.addSFXMode(cls);
    ids.push(cls.id);
  };
  for (const mod of Object.values(EFFECTS))
    add(effectClass(DiceSFX, mod, effectName(mod.id), { replaced, voices }));
  add(trailClass(DiceSFX, effectName('trail')));
  add(sparksClass(DiceSFX, effectName('impact-sparks')));
  offerLines(dice3d, {
    id: 'effects',
    name: 'DICER.V2.Effects.Pack',
    art: 'celebrate',
    lines: defaultLines(),
  });
  return ids;
}
