import { edgeOf, meshOf } from './edges.js';
import { cropImage, splitCrop } from '../../render/image-crop.js';
import { BUILTIN_THEMES } from '../../themes/themes.js';
import { GROUP } from '../sounds/register.js';
import { iconPackFont, isRounded } from './icons.js';
import { FONTS, fontFamilyOf } from './fonts.js';

const DSN_IMAGE = /\.(png|jpg|jpeg|gif|webp)$/i;
const PICTURE = /\.(png|jpg|jpeg|gif|webp|svg|avif)$/i;
const SVG = /\.svg$/i;
export const PICTURE_SIZE = 512;
const pathOf = (url) => url.replace(/[?#].*$/, '');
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

const usable = (url) => typeof url === 'string' && PICTURE.test(pathOf(url));

export const drawsAsIs = (url) => DSN_IMAGE.test(url);

export function pictureSizeOf(url, width, height, crop = null) {
  if (crop) return [crop[2], crop[3]];
  const w = width > 0 ? width : 0;
  const h = height > 0 ? height : 0;
  if (!w || !h) return [PICTURE_SIZE, PICTURE_SIZE];
  if (!SVG.test(pathOf(url))) return [w, h];
  const s = PICTURE_SIZE / Math.max(w, h);
  return [Math.round(w * s), Math.round(h * s)];
}

export const asDsnLabel = (dataUrl) => `${dataUrl}#.png`;

function loadPicture(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`dicer: cannot load the face picture ${src}`));
    img.src = src;
  });
}

export async function rasterisePicture(url, load = loadPicture) {
  const { src, crop } = splitCrop(url);
  const img = await load(src);
  if (crop) return asDsnLabel(cropImage(img, crop).toDataURL('image/png'));
  const [w, h] = pictureSizeOf(src, img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(img, 0, 0, w, h);
  return asDsnLabel(canvas.toDataURL('image/png'));
}

export function dsnLabels(type, labels, rasterise = rasterisePicture) {
  if (labels.every((l) => !usable(l) || drawsAsIs(l))) return labels;
  return Promise.all(
    labels.map((l, i) =>
      !usable(l) || drawsAsIs(l)
        ? l
        : Promise.resolve(rasterise(l)).catch((err) => {
            console.warn(err);
            return defaultLabel(type, FACE_VALUES[type][i]);
          }),
    ),
  );
}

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
  return { faces, font, rounded: isRounded(a), ...(edgeOf(a) ? { edge: edgeOf(a) } : {}) };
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
  rasterise = rasterisePicture,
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
    system.setMesh?.(meshOf(pack));
    dice3d.addSystem(system);
    for (const [type, labels] of Object.entries(pack.faces)) {
      const add = (ready) =>
        dice3d.addDicePreset({ type, labels: ready, system: id, font: iconPackFont(pack) });
      const ready = dsnLabels(type, labels, rasterise);
      if (Array.isArray(ready)) add(ready);
      else
        ready
          .then(add)
          .catch((err) => console.error(`dicer: cannot add the ${type} face pictures`, err));
    }
    ids.push(id);
  }
  return ids;
}
