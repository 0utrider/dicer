import { edgeSystemId } from './edges.js';
import { ALT_SHAPES } from '../../core/dice-shapes.js';
import { shapeSystemFor } from './shapes.js';
import { stripActive } from '../../look/appearance.js';
import { readableNumbers } from '../../look/contrast.js';
import { BODIES, bodyMaterialId, presetsOf } from '../materials/bodies.js';
import { bodyImageSettingsOf } from '../materials/body-image.js';
import { detailSettingsOf } from '../materials/details.js';
import { labelInkOf } from '../materials/inks.js';
import { hookSettingOf } from '../materials/hooks.js';
import { settingDefaults } from '../materials/defaults.js';
import { FACE_VALUES, facePackOf, faceSystemId } from './faces.js';
import { fontFamilyOf } from './fonts.js';
import {
  coinPackOf,
  coinSystemId,
  iconPackOf,
  iconSystemId,
  pipPackOf,
  pipSystemId,
} from './icons.js';

const pct = (v) => Math.round(v * 100);

export const DIGIT_INK = 0.62;
export const INK_PER_EM = 0.72;

let offsets = false;
export const useFontOffset = (on) => {
  const changed = offsets !== !!on;
  offsets = !!on;
  return changed;
};

export function fontOffsetOf(numbers) {
  const y = numbers?.offsetY;
  if (!offsets || typeof y !== 'number' || !Number.isFinite(y) || y === 0) return 0;
  const size = typeof numbers.size === 'number' && numbers.size > 0 ? numbers.size : 1;
  return Math.round(((-y * INK_PER_EM) / (DIGIT_INK * size)) * 1000) / 1000 || 0;
}

export const FONT_SCALE = Object.freeze({
  d2: 1,
  d4: 1,
  d6: 1.3,
  d8: 1.1,
  d10: 1,
  d12: 1.1,
  d14: 0.5,
  d16: 0.5,
  d20: 1,
  d24: 1,
  d30: 0.75,
  d3: 1.3,
  d5: 1,
  d7: 0.5,
  df: 2,
  d100: 0.75,
  d1000: 0.55,
  d10000: 0.45,
});

export const V1_NUMBER_FIT = Object.freeze({ d8: 0.64, d10: 0.75, d20: 0.76, d100: 0.75 });

export const LOOK_VERSION = 3;
export const INK_GLOW = 0.35;

export function fontScaleOf(size) {
  const s = typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : 1;
  return Object.fromEntries(
    Object.entries(FONT_SCALE).map(([type, v]) => [
      type,
      Math.round(v * (V1_NUMBER_FIT[type] ?? 1) * s * 1000) / 1000,
    ]),
  );
}

export function materialSettingsOf(a) {
  const b = a.body;
  if (b.type === 'jelly')
    return typeof b.color2 === 'string'
      ? { roughness: pct(b.roughness), glow: true, color2: b.color2 }
      : { roughness: pct(b.roughness) };
  if (b.type === 'resin') {
    const i = a.interior;
    return {
      inside: i.type,
      shape: i.shape,
      inclusion: i.inclusion,
      insideColor: i.colors[0],
      ...(i.type === 'eye' ? { irisColor: i.colors[0] } : {}),
      insideColor2: i.colors[1],
      density: pct(i.density),
      bubble: !!i.bubble,
      sand: !!i.sand,
      motion: i.motion !== false,
      extra: i.extra,
      extraColor: i.extraColor,
      extraDensity: pct(i.extraDensity),
      ...(i.coat ? { coat: i.coat, coatColor: i.coatColors[0], coatColor2: i.coatColors[1], coatColor3: i.coatColors[2] } : {}),
      roughness: pct(b.roughness),
    };
  }
  const s = { roughness: pct(b.roughness) };
  if (b.type !== 'opaque') s.color2 = b.color2;
  if (presetsOf(b.type).length)
    s.preset = presetsOf(b.type).includes(b.preset) ? b.preset : presetsOf(b.type)[0];
  if (BODIES[b.type]?.finishes)
    s.finish = BODIES[b.type].finishes.includes(b.finish) ? b.finish : 'polished';
  if (b.type === 'iridescent') s.streaks = b.streaks !== false;
  return s;
}

const V1_OUTLINE = 0.8;
const outlineWidthOf = (w) => Math.round((w / V1_OUTLINE) * 10) / 10;
export const BOLD_WIDTH = 0.6;
export const boldWidthOf = (weight) =>
  typeof weight === 'number' && weight > 0 ? Math.round(weight * BOLD_WIDTH * 10) / 10 : 0;

export function dsnLook(a) {
  const readable = readableNumbers(a);
  const hollow = a.numbers.fill === 'outline';
  const lined = !!a.numbers.outline && a.numbers.outlineWidth > 0;
  const bold = hollow ? 0 : boldWidthOf(a.numbers.weight);
  const width =
    !hollow && lined ? outlineWidthOf(a.numbers.outlineWidth) + bold : bold > 0 ? bold : 1;
  const ink = a.numbers.hidden ? null : labelInkOf(a.numbers.fill);
  const fontScale = fontScaleOf(a.numbers.size);
  const fontOffset = fontOffsetOf(a.numbers);
  return {
    colorset: 'custom',
    system: edgeSystemId(a),
    texture: 'none',
    font: fontFamilyOf(a.numbers.font),
    fontScale,
    ...(fontOffset ? { fontOffset } : {}),
    diceColor: a.body.color,
    edgeColor: a.body.color,
    labelColor: hollow ? a.body.color : readable.fill,
    outlineColor: hollow
      ? readable.fill
      : lined
        ? a.numbers.outline
        : bold > 0
          ? readable.fill
          : 'none',
    ...(width === 1 ? {} : { outlineWidth: width }),
    ...(ink ? { labelInk: ink } : {}),
    ...(ink === 'glowing'
      ? {
          labelInkSettings: {
            strength: Math.round((a.numbers.inkGlow ?? 1) * INK_GLOW * 100) / 100,
          },
        }
      : {}),
    material: bodyMaterialId(a.body.type),
    ...(a.numbers.depth > 0 && !a.numbers.hidden ? {} : { labelRelief: false }),
    materialSettings: {
      ...materialSettingsOf(a),
      ...detailSettingsOf(a, readable, stripActive(a)),
      ...bodyImageSettingsOf(a),
      ...hookSettingOf(a.material),
    },
  };
}

export const UNSET = Object.freeze({
  textureRelief: true,
  labelRelief: true,
  outlineWidth: 1,
  labelInk: 'auto',
  fontOffset: 0,
});

/** A look with every field set, for the places where DsN merges it over another look. */
export const solidLook = (look) => ({
  ...UNSET,
  ...look,
  labelInkSettings: look.labelInkSettings ?? {},
  fontScale: look.fontScale ?? { ...FONT_SCALE },
  materialSettings: { ...settingDefaults(look.material), ...look.materialSettings },
});

const ROLL_NAMES = {
  labelColor: 'foreground',
  diceColor: 'background',
  outlineColor: 'outline',
  edgeColor: 'edge',
};

/** A look as a roll's own `options.appearance`, where DsN names the colors differently. */
export const rollLook = (look) =>
  Object.fromEntries(Object.entries(solidLook(look)).map(([k, v]) => [ROLL_NAMES[k] ?? k, v]));

export function dieFontScaleOf(look, type) {
  const size = look?.fontScale?.[type];
  const base = FONT_SCALE[type];
  if (typeof size !== 'number' || !Number.isFinite(size) || !base) return null;
  const pct = Math.round((size / base) * 100);
  return pct === 100 ? null : pct;
}

const sizeMark = (font, pct) => (pct && font ? `${font}, dicer-size-${pct}` : font);

export function sizedRollLook(look, type, { colorset = false } = {}) {
  const out = rollLook(look);
  const pct = dieFontScaleOf(out, type);
  delete out.colorset;
  if (colorset) delete out.fontScale;
  else {
    out.fontScale = { ...FONT_SCALE, ...out.fontScale };
    out.font = sizeMark(out.font, pct);
  }
  return out;
}

export function sizeOnlyLook(look, type) {
  const pct = dieFontScaleOf(look, type);
  if (!pct) return null;
  const out = { fontScale: { ...FONT_SCALE, [type]: look.fontScale[type] } };
  if (typeof look.font === 'string' && look.font && look.font !== 'auto') {
    out.font = sizeMark(look.font, pct);
    if (look.fontOffset) out.fontOffset = look.fontOffset;
  }
  return out;
}

export function namesColorset(die, colorsets = globalThis.game?.dice3d?.exports?.COLORSETS) {
  const o = die?.options ?? {};
  return [o.type, o.flavor, die?.flavor].some(
    (v) => typeof v === 'string' && !!colorsets && Object.hasOwn(colorsets, v),
  );
}

let looks = new WeakMap();
/** A theme's look can change without the theme: an add-on may register its material later. */
export const forgetLooks = () => void (looks = new WeakMap());

export function dsnAppearance(theme) {
  let out = looks.get(theme);
  if (!out) looks.set(theme, (out = buildAppearance(theme)));
  return structuredClone(out);
}

function buildAppearance(theme) {
  const out = { global: dsnLook(theme.appearance) };
  for (const [type, a] of Object.entries(theme.perType ?? {})) out[type] = dsnLook(a);
  const pack = iconPackOf(theme.perType?.d20 ?? theme.appearance);
  if (pack) out.d20 = { ...(out.d20 ?? out.global), system: iconSystemId(pack) };
  const pips = pipPackOf(theme.perType?.d6 ?? theme.appearance);
  if (pips) out.d6 = { ...(out.d6 ?? out.global), system: pipSystemId(pips) };
  const coin = coinPackOf(theme.perType?.d2 ?? theme.appearance);
  if (coin) out.d2 = { ...(out.d2 ?? out.global), system: coinSystemId(coin) };
  for (const type of Object.keys(FACE_VALUES)) {
    const pack = facePackOf(theme.perType?.[type] ?? theme.appearance);
    if (pack?.faces[type]) out[type] = { ...(out[type] ?? out.global), system: faceSystemId(pack) };
  }
  for (const type of Object.keys(ALT_SHAPES)) {
    const system = shapeSystemFor(theme.perType?.[type] ?? theme.appearance, type);
    if (system) out[type] = { ...(out[type] ?? out.global), system };
  }
  return out;
}
