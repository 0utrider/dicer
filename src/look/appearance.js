// Plain-data Appearance model. Pure and three-free.
// The ELEMENTS import brings the element list into the world start; elements.js imports nothing.

import { ELEMENTS } from '../effects/elements.js';

/** Body types with named presets (the preset picks a look; its first entry is the default). */
export const BODY_PRESETS = Object.freeze({
  iridescent: ['chameleon', 'opal', 'dichroic'],
  gem: ['amethyst', 'malachite', 'obsidian', 'quartz'],
  wood: ['oak', 'walnut', 'cherry', 'ebony'],
  stone: ['granite', 'slate', 'sandstone', 'rock', 'brick'],
  bone: ['bone', 'ivory', 'fossil'],
});
const BODY_TYPES = ['opaque', 'resin', 'metal', 'marble', 'pearl', 'iridescent', 'gem', 'wood', 'stone', 'bone', 'jelly'];
const FINISHES = ['polished', 'brushed', 'antique', 'patina', 'worn', 'mirror'];
const AGED = ['patina', 'worn']; // metal finishes drawn by the look-extras chunk
const INTERIOR_TYPES = ['none', 'liquid', 'glitter', 'swirl', 'nebula', 'shape', 'foil', 'eye', 'botanical', 'smoke', 'fire', 'lava', 'storm', 'frost', 'cat-eyes'];
/** Cat eyes: the coat behind the eyes, and its three colours when a look names none. */
export const CAT_COATS = Object.freeze({
  fur: ['#08080b', '#34343f', '#000000'],
  mist: ['#0b0a2a', '#4a3f94', '#dfe6ff'],
  stripes: ['#5a1f8f', '#e0409a', '#000000'],
  lapis: ['#0c1f6a', '#2450b8', '#e8b83e'],
  face: ['#e08a35', '#a9521a', '#fff6ec'],
});
const INCLUSIONS = ['flower', 'moss', 'butterfly'];
const EXTRAS = ['none', 'foil', 'glitter', 'sand', 'bubbles']; // the suspension over the inside (look-extras chunk)
// the new insides (drawn by the look-extras chunk) and what they draw while it is missing
const NEW_INSIDES = { foil: { type: 'glitter' }, eye: { type: 'shape', shape: 'sphere' }, botanical: { type: 'swirl' }, smoke: { type: 'swirl' }, fire: { type: 'liquid' }, lava: { type: 'liquid' }, storm: { type: 'nebula' }, frost: { type: 'glitter' }, 'cat-eyes': { type: 'glitter' } };
const SHAPES = ['star', 'heart', 'skull', 'sphere', 'sword', 'axe', 'shield', 'dragon', 'runes']; // those after the first four: look-extras chunk
const FILLS = ['paint', 'gold', 'silver', 'enamel', 'outline', 'holo', 'glow'];
const RELIEFS = ['engraved', 'raised'];
const COINS = ['numbers', 'heads-tails', 'sun-moon']; // d2 faces; the motifs: look-extras chunk
/** Crit/fumble icons a die can show instead of the number. */
export const ICON_IDS = Object.freeze(['starburst', 'crown', 'skull', 'broken-shield', 'heart', 'flame', 'dicer']);
/** Edge sharpness steps: 0 sharp .. 1 very rounded. One cached geometry per step per die type. */
export const EDGE_STEPS = Object.freeze([0, 0.25, 0.5, 0.75, 1]);
/** Styled bevel strips (edges.strip.style; the first is the default); a strip draws only with strength > 0 and a rounded edge. */
export const STRIP_STYLES = Object.freeze(['body', 'paint', 'metal', 'glow']);
// strength and radius are never negative once normalised: their product is > 0 when both are
export const stripActive = (a, s = a.edges.strip) => s.style != 'body' && s.strength * a.edges.radius > 0;
/** Fonts that ship with the module; others are 'css:<family>' or 'file:<path>'. */
export const FONT_IDS_BUILTIN = Object.freeze(['serif', 'sans', 'blackletter', 'norse', 'uncial', 'scifi', 'handwritten', 'deco']);

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export const DEFAULT_APPEARANCE = deepFreeze({
  body: { type: 'resin', color: '#1f5fd1', color2: '#0b1f4a', finish: 'polished', roughness: 0.05, preset: null },
  interior: { type: 'nebula', colors: ['#8a4dff', '#22d3ee'], density: 0.6, shape: 'star', inclusion: 'flower', bubble: false, sand: false, motion: true, extra: 'none', extraColor: '#ffffff', extraDensity: 0.5 },
  numbers: { fill: 'gold', relief: 'engraved', icons: { crit: null, fumble: null }, color: '#e2b04a', contrast: true, inkGlow: 1, depth: 0.5, font: 'serif', pips: false, coin: 'numbers', size: 1, weight: 0, offsetY: 0 },
  edges: { radius: 0.5, style: 'rounded', strip: { style: 'body', color: '#e2b04a', strength: 1 } },
  glow: { color: '#ffffff', intensity: 0 },
  shapes: { d4: 'classic' },
});

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function color(v, fallback) {
  if (typeof v !== 'string') return fallback;
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  return fallback;
}
const num = (v, min, max, fallback) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
// the nearest limit for a number out of range; the fallback only for what is not a number
const clampNum = (v, min, max, fallback) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);

/** A look's own trail: `{ element, colors? }` (an element id or 'none'), stored only when valid. */
function trailOf(raw) {
  const t = typeof raw === 'string' ? { element: raw } : raw;
  if (!isObj(t) || !(t.element === 'none' || ELEMENTS.includes(t.element))) return null;
  const colors = [color(t.colors?.[0], null), color(t.colors?.[1], null)];
  return { trail: { element: t.element, ...(colors[0] && colors[1] && { colors }) } };
}

// The other die types' shapes (dice-shapes ALT_SHAPES): only a chosen one is kept, so a look
// without one keeps its key.
const ALT = { d6: 'bullet', d8: 'crystal', d10: 'crystal' };
const altShapes = (s) => Object.fromEntries(Object.entries(ALT).filter(([t, v]) => s?.[t] === v));

const snapEdge = (v) => EDGE_STEPS.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), EDGE_STEPS[0]);

// radius wins; a legacy edges.style 'sharp' means radius 0
function edgeRadius(e, fallback) {
  if (typeof e.radius === 'number' && Number.isFinite(e.radius)) return snapEdge(e.radius);
  if (e.radius !== undefined) return fallback;
  return e.style === 'sharp' ? 0 : fallback;
}

// Block only the dangerous: control chars, backslash, ? # : (http:, data:, C:), encoded dots/slashes.
// eslint-disable-next-line no-control-regex
const FONT_BAD = /[\u0000-\u001f\u007f-\u009f\\?#:]|%2e|%2f|%5c/i;
const FONT_FILE = { test: (p) => !FONT_BAD.test(p) && /^[^]+\.(woff2?|ttf|otf)$/i.test(p) && p === p.trim() };
function font(v, fallback) {
  if (typeof v !== 'string') return fallback;
  if (FONT_IDS_BUILTIN.includes(v)) return v;
  if (v.startsWith('css:')) return /^css:[A-Za-z0-9 -]{1,64}$/.test(v) ? v : fallback;
  if (v.startsWith('file:')) {
    const p = v.slice(5);
    if (!FONT_FILE.test(p) || p.startsWith('/')) return fallback;
    if (p.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) return fallback;
    return v;
  }
  return fallback;
}

// Plan 1 flat shape: { body: 'opaque'|'metal'|'resin', bodyColor, fillColor, fillMetallic, engraveDepth }
function fromLegacy(i) {
  const out = { body: { type: i.body }, numbers: {} };
  if ('bodyColor' in i) out.body.color = i.bodyColor;
  if ('fillColor' in i) out.numbers.color = i.fillColor;
  if ('fillMetallic' in i) out.numbers.fill = i.fillMetallic ? 'gold' : 'paint';
  if ('engraveDepth' in i) out.numbers.depth = i.engraveDepth;
  return out;
}

// dc / df / d100: the coin (1 heads, 0 tails), the Fate die (-1, 0, 1) and the d100's tens die (10 ... 100).
const FACE_TYPES = ['d2', 'd4', 'd6', 'd8', 'd10', 'd12', 'd20', 'dc', 'df', 'd100'];
// an image path in the Foundry data folder, or an http(s) url: no other scheme
// (#xywh=x,y,w,h: one frame of a Dice So Nice atlas sheet, render/image-crop.js)
const FACE_IMAGE = /^(?:https?:\/\/[^<>"#]+|[^:<>"#]+)\.(?:png|jpe?g|webp|svg|gif|avif)(?:\?[^<>"#]*)?(?:#xywh=\d{1,5},\d{1,5},\d{1,5},\d{1,5})?$/i;
/**
 * The look's face images: {faces: {[die type]: {[face value]: path}}, facesTint?}, only valid
 * entries, or nothing (no field: a look without images keeps its key).
 */
const IMAGE_MODES = ['wrap', 'face'];
/** The body image: {bodyImage: {src, mode, scale, rotation, blend, tint}}, or nothing (no field). */
function bodyImageOf(b) {
  if (!isObj(b) || typeof b.src !== 'string' || b.src.length >= 400 || !FACE_IMAGE.test(b.src)) return {};
  return {
    bodyImage: {
      src: b.src,
      mode: pick(b.mode, IMAGE_MODES, 'wrap'),
      scale: num(b.scale, 0.25, 4, 1),
      rotation: num(b.rotation, 0, 360, 0),
      blend: num(b.blend, 0, 1, 1),
      tint: b.tint === true,
    },
  };
}

/** The cat eyes' coat: {coat, coatColors}, or nothing (no field: other insides keep their key). */
function coatOf(it) {
  if (it.type !== 'cat-eyes' || !Object.hasOwn(CAT_COATS, it.coat)) return {};
  return { coat: it.coat, coatColors: CAT_COATS[it.coat].map((d, i) => color(it.coatColors?.[i], d)) };
}

function faceImages(f, tint) {
  const faces = {};
  for (const t of FACE_TYPES) {
    const m = {};
    for (const [v, url] of Object.entries(isObj(f?.[t]) ? f[t] : {}))
      if (/^-?\d{1,3}$/.test(v) && typeof url === 'string' && url.length < 400 && FACE_IMAGE.test(url)) m[v] = url;
    if (Object.keys(m).length) faces[t] = m;
  }
  return Object.keys(faces).length ? { faces, ...(tint === true ? { facesTint: true } : {}) } : {};
}

export function normalizeAppearance(input) {
  try {
    const D = DEFAULT_APPEARANCE;
    let i = isObj(input) ? input : {};
    if (typeof i.body === 'string') i = fromLegacy(i);
    const b = isObj(i.body) ? i.body : {};
    const n = isObj(i.numbers) ? i.numbers : {};
    const e = isObj(i.edges) ? i.edges : {};
    const es = e.strip || {}; // a primitive strip reads as no fields; the catch below covers the rest
    const g = isObj(i.glow) ? i.glow : {};
    const it = isObj(i.interior) ? i.interior : {};
    const cols = Array.isArray(it.colors) ? it.colors : [];
    const ic = isObj(n.icons) ? n.icons : {};

    const type = pick(b.type, BODY_TYPES, D.body.type);
    const presets = BODY_PRESETS[type];
    const body = {
      type,
      color: color(b.color, D.body.color),
      color2: color(b.color2, D.body.color2),
      finish: pick(b.finish, FINISHES, D.body.finish),
      roughness: num(b.roughness, 0, 1, D.body.roughness),
      preset: presets ? pick(b.preset, presets, presets[0]) : null,
    };
    // Dichroic glass: false turns its thin bright layer lines off (the Dichroic style only; absent means on, so Dichroic to Opal and back does not keep it off unseen)
    if (type === 'iridescent' && body.preset === 'dichroic' && b.streaks === false) body.streaks = false;
    const interior = {
      type: pick(it.type, INTERIOR_TYPES, D.interior.type),
      colors: [color(cols[0], D.interior.colors[0]), color(cols[1], D.interior.colors[1])],
      density: num(it.density, 0, 1, D.interior.density),
      shape: pick(it.shape, SHAPES, D.interior.shape),
      inclusion: pick(it.inclusion, INCLUSIONS, D.interior.inclusion),
      bubble: it.bubble === true,
      sand: it.sand === true,
      motion: it.motion !== false,
      extra: pick(it.extra, EXTRAS, 'none'),
      extraColor: color(it.extraColor, '#ffffff'),
      extraDensity: num(it.extraDensity, 0, 1, 0.5),
      ...coatOf(it),
    };
    if (body.type !== 'resin') interior.type = 'none';
    const radius = edgeRadius(e, D.edges.radius);
    const outline = color(n.outline, null);
    return {
      body,
      interior,
      numbers: {
        fill: pick(n.fill, FILLS, D.numbers.fill),
        relief: pick(n.relief, RELIEFS, D.numbers.relief),
        icons: { crit: pick(ic.crit, ICON_IDS, null), fumble: pick(ic.fumble, ICON_IDS, null) },
        color: color(n.color, D.numbers.color),
        contrast: n.contrast !== false, // kept readable on the die (contrast.js); off: the colour as picked
        inkGlow: num(n.inkGlow, 0, 2, D.numbers.inkGlow), // glow ink's brightness (x GLOW_INK)
        depth: num(n.depth, 0, 1, D.numbers.depth),
        font: font(n.font, D.numbers.font),
        pips: n.pips === true,
        ...(n.hidden === true && { hidden: true }), // no numbers at all: the roll is read in chat
        coin: pick(n.coin, COINS, 'numbers'),
        // glyph scale and stroke weight (engrave.js uNum); the defaults draw exactly as before
        size: clampNum(n.size, 0.6, 1.4, 1),
        weight: clampNum(n.weight, -1, 1, 0),
        offsetY: clampNum(n.offsetY, -0.5, 0.5, 0), // vertical shift in face units, positive up (engrave.js uNum)
        // an outline around the numbers (extras/outline.js): stored only with a colour, width 0..1 of the widest
        ...(outline && { outline, outlineWidth: num(n.outlineWidth, 0, 1, 0.8) }),
        // the contrast ratio the numbers must reach (contrast.js): stored only from 1.5 up, else automatic
        ...(num(n.minContrast, 0, 7, 0) >= 1.5 && { minContrast: num(n.minContrast, 0, 7, 0) }),
      },
      edges: {
        radius,
        style: radius === 0 ? 'sharp' : 'rounded',
        strip: { style: pick(es.style, STRIP_STYLES, STRIP_STYLES[0]), color: color(es.color, '#e2b04a'), strength: num(es.strength, 0, 1, 1) },
      },
      glow: { color: color(g.color, D.glow.color), intensity: num(g.intensity, 0, 2, D.glow.intensity) },
      shapes: { d4: i.shapes?.d4 === 'crystal' ? 'crystal' : 'classic', ...altShapes(i.shapes) },
      ...faceImages(i.faces, i.facesTint),
      ...bodyImageOf(i.bodyImage),
      // names an add-on's material hook (api.registerMaterial): a short id; unknown ids draw as plain dice
      ...(typeof i.material === 'string' && i.material && i.material.length <= 64 && { material: i.material }),
      ...trailOf(i.trail),
      // a look that never lights the table (diceLight pools), stored only when off
      ...(i.light === false && { light: false }),
    };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_APPEARANCE));
  }
}

function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (isObj(v)) {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = canonical(v[k]);
    return o;
  }
  return v;
}

/** Material-cache key: stable over key order; equal looks give equal keys. */
export function appearanceKey(a) {
  return JSON.stringify(canonical(a));
}

/**
 * Shader-program key. Excludes every colour and numeric look parameter.
 * P2-R1: interior part (type, shape, steps) only when the interior is active.
 * P2-R2: glow part is the boolean flags.glow && glow.intensity > 0.
 * P2-R12: the safe flag is a boolean part; a safe material is plain opaque whatever the body,
 * so every safe look shares one key. edges.style is not part of it: no define depends on it
 * (it only selects the geometry).
 */
/** Whether the numbers have an outline to draw: a colour and a width above 0 (one rule for the program key, the extras need and the patch). */
export const hasOutline = (n) => !!n.outline && n.outlineWidth > 0;

export function programKey(a, flags) {
  if (flags.safe) return ['opaque', '-', 'none', 'eng0', 'glow0', 'fx0', 'safe1'].join('|');
  const steps = flags.interiorSteps;
  const active =
    a.body.type === 'resin' && !!flags.interiors && steps > 0 && a.interior.type !== 'none';
  const { type, shape, motion } = a.interior;
  const interior = active ? `${type}${type === 'shape' ? ':' + shape : ''}${INSIDE_EXTRA(a)}:${steps}` : 'none';
  const finish = a.body.type === 'metal' ? a.body.finish : '-';
  const glow = !!flags.glow && a.glow.intensity > 0 ? 1 : 0;
  const fx = flags.effects ? 1 : 0; // the die fx uniform block (trigger effects)
  const parts = [a.body.type, finish, interior, `eng${flags.engraving ? 1 : 0}`, `glow${glow}`, `fx${fx}`, 'safe0'];
  // motion: the client setting AND the look's interior.motion (normalised looks; it is absent on raw ones)
  if (active && flags.insideMotion && motion && (type !== 'shape' || SHAPES.indexOf(shape) > 3)) parts.push('mo'); // living insides (the look-extras chunk's)
  const { fill, relief } = a.numbers;
  if (FILLS.indexOf(fill) > 3 || relief === 'raised') parts.push(`n:${fill}${relief === 'raised' ? '+r' : ''}`);
  if (hasOutline(a.numbers)) parts.push('ol'); // the number outline (its colour and width are uniforms)
  if (stripActive(a)) parts.push(a.edges.strip.style == 'glow' ? 'e:glow' : 'e'); // paint and metal: same GLSL
  return parts.join('|');
}

// liquid's bubble / sand programs: '+b', '+s', '+bs' (nothing for other insides); any inside with a
// suspension layer: '+x' (one program for every kind: kind, colour and density are uniforms)
const INSIDE_EXTRA = ({ interior: i }) =>
  (i.type === 'liquid' && (i.bubble || i.sand) ? `+${i.bubble ? 'b' : ''}${i.sand ? 's' : ''}` : '') + (EXTRAS.indexOf(i.extra) > 0 ? '+x' : '');

/** True when the look needs the lazy look-extras chunk (new fills, raised relief, icons, pips, coin motifs, bodies, finishes, edge strips). */
export const needsLookExtras = (a) =>
  FILLS.indexOf(a.numbers.fill) > 3 ||
  a.numbers.relief === 'raised' ||
  !!(a.numbers.icons.crit || a.numbers.icons.fumble || a.numbers.pips) ||
  a.numbers.coin !== 'numbers' ||
  hasOutline(a.numbers) ||
  !!BODY_PRESETS[a.body.type] ||
  a.body.type === 'jelly' ||
  (a.body.type === 'metal' && AGED.includes(a.body.finish)) ||
  stripActive(a) ||
  !!a.bodyImage ||
  (a.body.type === 'resin' && (a.interior.type in NEW_INSIDES || INSIDE_EXTRA(a) !== '' || (a.interior.type === 'shape' && SHAPES.indexOf(a.interior.shape) > 3)));

/** The numbers without their outline (the look-extras chunk draws it): both keys go, so it keeps the "stored only with a colour" shape. */
const withoutOutline = (n) => {
  const c = { ...n };
  delete c.outline;
  delete c.outlineWidth;
  return c;
};

/** The look a die draws while the chunk is missing (and for safe flags): today's body, plain fill, engraved, numbers. */
export const fallbackLook = (a) =>
  needsLookExtras(a)
    ? {
        ...a,
        body: {
          ...a.body,
          type: { iridescent: 'pearl', gem: 'marble', wood: 'opaque', stone: 'marble', bone: 'opaque', jelly: 'resin' }[a.body.type] ?? a.body.type,
          finish: AGED.includes(a.body.finish) ? 'antique' : a.body.finish,
          preset: null,
        },
        interior: {
          ...a.interior,
          shape: SHAPES.indexOf(a.interior.shape) > 3 ? 'star' : a.interior.shape,
          ...NEW_INSIDES[a.interior.type],
          bubble: false,
          sand: false,
          extra: 'none',
        },
        edges: { ...a.edges, strip: { ...a.edges.strip, style: 'body' } },
        numbers: {
          ...withoutOutline(a.numbers),
          fill: { outline: 'paint', holo: 'gold', glow: 'paint' }[a.numbers.fill] || a.numbers.fill,
          relief: 'engraved',
          icons: { crit: null, fumble: null },
          pips: false,
          coin: 'numbers',
        },
      }
    : a;
