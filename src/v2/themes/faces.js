import { BUILTIN_THEMES } from '../../themes/themes.js';
import { GROUP } from '../sounds/register.js';
import { iconPackFont, isRounded } from './icons.js';
import { FONTS, fontFamilyOf } from './fonts.js';

const DSN_IMAGE = /\.(png|jpg|jpeg|gif|webp)$/i;
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

export const FACE_VALUES = Object.freeze({
  d2: range(2),
  d4: range(4),
  d6: range(6),
  d8: range(8),
  d10: range(10),
  d12: range(12),
  d20: range(20),
  d100: range(10).map((v) => v * 10),
  df: [-1, 0, 1],
  dc: [0, 1],
});

function defaultLabel(type, v) {
  if (type === 'd10' && v === 10) return '0';
  if (type === 'd100') return v === 100 ? '00' : String(v);
  if (type === 'df') return ['\u2212', ' ', '+'][v + 1];
  return String(v);
}

const usable = (url) => typeof url === 'string' && DSN_IMAGE.test(url);

export function faceLabels(type, images) {
  const values = FACE_VALUES[type];
  if (!values || !images) return null;
  const labels = values.map((v) => (usable(images[v]) ? images[v] : defaultLabel(type, v)));
  if (!labels.some(usable)) return null;
  if (type === 'dc' && !labels.every(usable)) return null;
  return labels;
}

export function facePackOf(a) {
  const faces = {};
  for (const [type, images] of Object.entries(a?.faces ?? {})) {
    const labels = faceLabels(type, images);
    if (labels) faces[type] = labels;
  }
  if (!Object.keys(faces).length) return null;
  const own = a.numbers?.font;
  const font = Object.hasOwn(FONTS, own) || /^(file|css):/.test(own ?? '') ? own : 'serif';
  return { faces, font, rounded: isRounded(a) };
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export const faceSystemId = (pack) => `dicer-faces-${hash(JSON.stringify(pack))}`;

export function faceCombos(themes = BUILTIN_THEMES) {
  const combos = new Map();
  for (const theme of themes)
    for (const a of [theme.appearance, ...Object.values(theme.perType ?? {})]) {
      const pack = facePackOf(a);
      if (pack) combos.set(faceSystemId(pack), { pack, name: theme.name });
    }
  return combos;
}

const registered = new WeakMap();

export function registerFaceSystems(
  dice3d,
  DiceSystem,
  themes = BUILTIN_THEMES,
  localize = (k) => globalThis.game?.i18n?.localize(k) ?? k,
) {
  const known = registered.get(dice3d) ?? new Set();
  registered.set(dice3d, known);
  const ids = [];
  for (const [id, { pack, name }] of faceCombos(themes)) {
    if (known.has(id)) continue;
    known.add(id);
    const title = typeof name === 'string' && name ? name : fontFamilyOf(pack.font);
    const system = new DiceSystem(
      id,
      `${localize('DICER.Appearance.Faces.Title')}: ${title}`,
      'default',
      GROUP,
    );
    system.setMesh?.(pack.rounded ? 'rounded' : 'chamfered');
    dice3d.addSystem(system);
    for (const [type, labels] of Object.entries(pack.faces))
      dice3d.addDicePreset({ type, labels, system: id, font: iconPackFont(pack) });
    ids.push(id);
  }
  return ids;
}
