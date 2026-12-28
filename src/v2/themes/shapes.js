import { ALT_SHAPES, getShape } from '../../core/dice-shapes.js';
import { GROUP } from '../sounds/register.js';
import { isRounded } from './icons.js';

export const SHAPE_TYPES = Object.freeze(
  Object.entries(ALT_SHAPES).flatMap(([type, list]) => list.map((shape) => `${type}${shape}`)),
);

const LABELS = Object.freeze({
  d4: ['1', '2', '3', '4'],
  d6: ['1', '2', '3', '4', '5', '6'],
  d8: ['1', '2', '3', '4', '5', '6', '7', '8'],
  d10: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
});

export const shapeName = (shapeType) => `dicer.${shapeType}`;
export const shapeSystemId = (rounded = true) => `dicer-shapes${rounded ? '' : '-sharp'}`;
export const SHAPES_SINCE = '7.1.0';
const dsnVersion = () => globalThis.game?.modules?.get('dice-so-nice')?.version;
const parts = (v) =>
  String(v ?? '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);

export function canDrawShapes(version = dsnVersion()) {
  if (!version) return false;
  const have = parts(version);
  const need = parts(SHAPES_SINCE);
  for (let i = 0; i < need.length; i++) {
    if ((have[i] ?? 0) !== need[i]) return (have[i] ?? 0) > need[i];
  }
  return true;
}

export function turnsBetween(shape) {
  const angle = {};
  shape.faces.forEach((face, i) => {
    const value = shape.values[i];
    if (!value) return;
    const c = [0, 0, 0];
    for (const k of face) shape.vertices[k].forEach((x, j) => (c[j] += x));
    angle[value] = Math.atan2(c[2], c[0]);
  });
  const values = Object.keys(angle)
    .map(Number)
    .sort((a, b) => a - b);
  const turns = {};
  for (const a of values)
    for (const b of values)
      if (a < b) turns[`${a},${b}`] = [0, ((angle[b] - angle[a]) * 180) / Math.PI, 0];
  return turns;
}

export function shapeBundle(shapeType) {
  const shape = getShape(shapeType);
  return {
    name: shapeName(shapeType),
    type: 'ConvexPolyhedron',
    vertices: shape.vertices.map((v) => [...v]),
    faces: shape.faces.map((f) => [...f]),
    faceValues: [...shape.values],
    rotationCombinations: turnsBetween(shape),
    labelUp: [...(shape.labelUp ?? [0, 1, 0])],
  };
}

const baseOf = (shapeType) => /^d\d+/.exec(shapeType)[0];

let ready = false;
export const shapesReady = () => ready;

const registered = new WeakSet();

export function registerShapeSystems(
  dice3d,
  DiceSystem,
  localize = (k) => globalThis.game?.i18n?.localize(k) ?? k,
  version = dsnVersion(),
) {
  if (!canDrawShapes(version) || !dice3d?.addDiceShape) return false;
  if (registered.has(dice3d)) return true;
  for (const shapeType of SHAPE_TYPES) dice3d.addDiceShape(shapeBundle(shapeType));
  for (const rounded of [true, false]) {
    const id = shapeSystemId(rounded);
    const system = new DiceSystem(id, localize('DICER.V2.Shapes'), 'default', GROUP);
    system.setMesh?.(rounded ? 'rounded' : 'chamfered');
    dice3d.addSystem(system);
    for (const shapeType of SHAPE_TYPES) {
      const type = baseOf(shapeType);
      dice3d.addDicePreset({ type, labels: [...LABELS[type]], system: id }, shapeName(shapeType));
    }
  }
  registered.add(dice3d);
  ready = true;
  return true;
}

export function shapeSystemFor(a, type) {
  if (!ready || !ALT_SHAPES[type]?.includes(a?.shapes?.[type])) return null;
  return shapeSystemId(isRounded(a));
}

export const resetShapes = () => void (ready = false);
