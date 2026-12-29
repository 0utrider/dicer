import * as THREE from 'three';
import { NOISE_GLSL } from '../../shaders/noise.js';
import { INTERIOR_PARS, INTERIOR_MARCH, interiorChunk } from '../../shaders/interior.js';
import { EXTRA_KINDS, withExtra, extraUniforms } from './extra.js';
import * as foil from './foil.js';
import * as eye from './eye.js';
import * as catEyes from './cat-eyes.js';
import * as botanical from './botanical.js';
import * as smoke from './smoke.js';
import * as fire from './fire.js';
import * as lava from './lava.js';
import * as storm from './storm.js';
import * as frost from './frost.js';
import * as liquidExtras from './liquid-extras.js';
import * as weapons from './weapons.js';
import * as dragon from './dragon.js';
import * as runes from './runes.js';
import * as living from './living.js';
import { insideMotion, motionUniforms, MOTION_PARS, prefersReduced, BUILT_IN_SHAPES } from './live.js';

/**
 * Inside modules: one per new resin inside (foil, eye, cat-eyes, botanical, smoke, fire, lava, storm,
 * frost), plus `liquid` for
 * liquid with the bubble and / or sand options (plain liquid stays interior.js's, unpatched), plus
 * one per fantasy shape of type 'shape' under its shape id (weapons.js serves sword, axe and
 * shield; dragon.js the dragon; runes.js the magic circle). Insides combine with the resin body only.
 *
 * Contract of a module:
 * - `<type>Inside(a) -> { body: string, uniforms?: object }`: `body` is its GLSL, defining
 *   `vec4 dcInterior( vec3 p, vec3 rd, float dt )` (premultiplied colour and opacity of one
 *   march segment, as in shaders/interior.js), using only INTERIOR_PARS (uInteriorColors,
 *   uInteriorDensity, dcIKey, dcILight, dcIVolume, dcIEdge, dcIAlpha), `dcIUp` (the die's
 *   current world up in the canonical frame, set before the loop) and its own `dc<Prefix>` names;
 * - `setup` (optional, returned with the body): GLSL lines run once before the march, ahead of
 *   its interval, where the resin block's own names (dcRm, dcIs, vLocalCam) can be read and the ray
 *   (dcIdv, dcIdl, dcIrd) and dcRefracted changed;
 * - `USES_NOISE = true` when the GLSL calls the noise library (dcHash13, dcNoise3, dcFbm3).
 *
 * insidePatch builds pars as [NOISE_GLSL if needed, INTERIOR_PARS, 'vec3 dcIUp;', body] and uses
 * marchWithUp() as the march, so every inside gets dcIUp whether it reads it or not.
 */
export const MODULES = {
  foil: [foil.foilInside, foil.USES_NOISE],
  eye: [eye.eyeInside, eye.USES_NOISE],
  'cat-eyes': [catEyes.catEyesInside, catEyes.USES_NOISE],
  botanical: [botanical.botanicalInside, botanical.USES_NOISE],
  smoke: [smoke.smokeInside, smoke.USES_NOISE],
  fire: [fire.fireInside, fire.USES_NOISE],
  lava: [lava.lavaInside, lava.USES_NOISE],
  storm: [storm.stormInside, storm.USES_NOISE],
  frost: [frost.frostInside, frost.USES_NOISE],
  liquid: [liquidExtras.liquidExtrasInside, liquidExtras.USES_NOISE], // only with bubble / sand
  // fantasy shapes of type 'shape', by shape id
  sword: [weapons.weaponsInside, weapons.USES_NOISE],
  axe: [weapons.weaponsInside, weapons.USES_NOISE],
  shield: [weapons.weaponsInside, weapons.USES_NOISE],
  dragon: [dragon.dragonInside, dragon.USES_NOISE],
  runes: [runes.runesInside, runes.USES_NOISE],
};

/** Share of the tint target mixed into the resin body at low tier (steps 0), per new inside. */
export const INSIDE_TINT = Object.freeze({ foil: 0.15, eye: 0.2, 'cat-eyes': 0.1, botanical: 0.25, smoke: 0.4, fire: 0.45, lava: 0.45, storm: 0.45, frost: 0.3 });

const UP_LINE = 'dcIUp = normalize( transpose( dcRm ) * vec3( 0.0, 1.0, 0.0 ) * dcIs );';

/** INTERIOR_MARCH with the die's up direction (dcIUp) set on the line after dcIKey's, and a module's `setup` lines ahead of the march's interval. */
export function marchWithUp(setup = []) {
  return INTERIOR_MARCH.replace(/^([ \t]*)(dcIKey = [^\n]*\n)/m, (_m, tab, key) =>
    `${tab}${key}${tab}${UP_LINE}\n`,
  ).replace(/^([ \t]*)(vec2 dcIt = )/m, (_m, tab, line) => setup.map((l) => `${tab}${l}\n`).join('') + tab + line);
}

const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/**
 * The low-tier tint target, recomputed the same way as dice-material.js tintTarget() (kept
 * local: importing it would add a world-start export): colors[0]'s hue at the body colour's
 * luminance, in linear colour.
 */
function tintTarget(a) {
  const c0 = new THREE.Color(a.interior.colors[0]);
  const body = new THREE.Color(a.body.color);
  const l = luminance(c0);
  return l > 0 ? c0.multiplyScalar(luminance(body) / l) : body;
}

function stillInside(a) {
  const pars = interiorChunk(a.interior.type, a.interior.shape).pars;
  return { body: pars.slice(pars.indexOf(INTERIOR_PARS) + INTERIOR_PARS.length) };
}

const hasLiquidExtras = (i) => i.type === 'liquid' && (i.bubble || i.sand);
// BUILT_IN_SHAPES (live.js): the closed list of shapes interior.js draws itself (the keys of its SDF_NAME, pinned by a test):
// every other shape of type 'shape' (plan 3b: sword, axe, shield, dragon, runes) is a module in
// MODULES under its shape id
const isFantasy = (i) => i.type === 'shape' && !BUILT_IN_SHAPES.includes(i.shape);

/**
 * ExtrasPatch for the inside: {} unless the body is resin, interiors are on and a new inside (or
 * liquid with bubble / sand) is set.
 * - marched (steps > 0): `{ interior: { pars, main }, uniforms }` (liquid with bubble / sand: the
 *   liquid-extras module's); a shape other than the four built-in ones without a module (a safety
 *   net, e.g. a shape added to the world-start list but not here) throws, so
 *   patchMaterial fails and createDiceMaterial draws the fallback look (it would
 *   otherwise call interiorChunk() with a type it does not know, outside its try/catch);
 * - fake (steps 0): `{ uniforms: { uResinTint } }` with w = INSIDE_TINT[type] (liquid keeps
 *   today's fake: {}).
 * With insideMotion.wants(a, flags) (live.js), the marched patch also declares the four motion
 * uniforms in its pars (MOTION_PARS) and supplies them at their defaults, and each module's build
 * gets `live` (true) as its second argument (smoke drifts, liquid-extras uses the lagged up);
 * today's liquid, glitter, swirl and nebula are drawn by living.js (animated); the four built-in
 * shapes are never live (no GLSL of theirs reads the uniforms). Without it, every patch is exactly as before.
 * With interior.extra (a suspension layer, extra.js) on a marched tier, the main inside's body (a
 * module's, the living one, or interior.js's own for today's still insides) gets the layer
 * composited over it (withExtra) and the layer's two uniforms; the fake tier ignores the layer.
 * Under prefers-reduced-motion (live.js prefersReduced, read in this chunk), a live marched patch
 * also carries the define DICER_CALM (storm's sparks hold at half brightness instead of flashing).
 * three's program cache key includes material.defines, so a calm program never stands in for a
 * flashing one; the answer is read once per session, so the DiceBox material cache (keyed by
 * programKey) never mixes the two either.
 */
export function insidePatch(a, flags) {
  const i = a.interior;
  if (a.body?.type !== 'resin' || !i || !flags.interiors) return {};
  const live = insideMotion.wants(a, flags);
  const isNew = Object.hasOwn(INSIDE_TINT, i.type);
  const today = !isNew && !hasLiquidExtras(i) && !isFantasy(i); // interior.js draws it
  const animated = live && today && living.LIVING_TYPES.includes(i.type);
  // the suspension layer (extra.js): marched tiers only (the low tier's fake tint drops it)
  const extra = EXTRA_KINDS.includes(i.extra) && flags.interiorSteps > 0;
  // today's insides: still, no patch; with motion, the built-in shapes get only the four uniforms
  if (today && !animated && !extra) return live ? { uniforms: motionUniforms() } : {};
  if (!(flags.interiorSteps > 0)) {
    if (!isNew) return {};
    const t = tintTarget(a);
    return { uniforms: { uResinTint: { value: new THREE.Vector4(t.r, t.g, t.b, INSIDE_TINT[i.type]) } } };
  }
  const key = hasLiquidExtras(i) ? 'liquid' : isFantasy(i) ? i.shape : i.type;
  // today's still insides under a layer: interior.js's own body (its pars minus the shared head)
  const mod = animated
    ? [living.livingInside, living.USES_NOISE]
    : today
      ? [stillInside, true]
      : Object.hasOwn(MODULES, key)
        ? MODULES[key]
        : null;
  if (!mod) throw new Error(`dicer: no inside module for "${key}"`);
  const [build, usesNoise] = mod;
  let { body, uniforms = {}, setup } = build(a, live);
  if (extra) {
    body = withExtra(body, live);
    uniforms = { ...uniforms, ...extraUniforms(i) };
  }
  const pars = [usesNoise || extra ? NOISE_GLSL : '', INTERIOR_PARS, live ? MOTION_PARS : '', 'vec3 dcIUp;', body]
    .filter(Boolean)
    .join('\n');
  const out = { interior: { pars, main: marchWithUp(setup) }, uniforms: live ? { ...motionUniforms(), ...uniforms } : uniforms };
  if (live && prefersReduced()) out.defines = { DICER_CALM: '' };
  return out;
}
