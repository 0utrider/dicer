import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { normalizeAppearance } from '../../src/look/appearance.js';
import { getShape } from '../../src/core/dice-shapes.js';
import { dsnAppearance, forgetLooks } from '../../src/v2/themes/dsn-look.js';
import {
  canDrawShapes,
  registerShapeSystems,
  resetShapes,
  shapeBundle,
  shapeSystemFor,
  SHAPE_TYPES,
  turnsBetween,
} from '../../src/v2/themes/shapes.js';

class DiceSystem {
  constructor(id, name) {
    Object.assign(this, { id, name });
  }
  setMesh(mesh) {
    this.mesh = mesh;
  }
}

const dice3dWith = () => ({
  addDiceShape: vi.fn(),
  addSystem: vi.fn(),
  addDicePreset: vi.fn(),
});

function themed(shapes, radius = 0.5) {
  const theme = structuredClone(BUILTIN_THEMES[0]);
  theme.id = 'shapes-test';
  delete theme.perType;
  const a = normalizeAppearance({ ...theme.appearance, shapes });
  a.edges.radius = radius;
  theme.appearance = a;
  return theme;
}

afterEach(() => {
  resetShapes();
  forgetLooks();
});

describe('v2 crystal and bullet dice', () => {
  it('knows the four shapes of Dicer 1', () => {
    expect(SHAPE_TYPES).toEqual(['d4crystal', 'd6bullet', 'd8crystal', 'd10crystal']);
  });

  it('draws them only on a Dice So Nice that can, from 7.1.0 on', () => {
    expect(canDrawShapes(undefined)).toBe(false);
    expect(canDrawShapes('7.0.1')).toBe(false);
    expect(canDrawShapes('6.9.9')).toBe(false);
    expect(canDrawShapes('7.1.0')).toBe(true);
    expect(canDrawShapes('7.1')).toBe(true);
    expect(canDrawShapes('7.2.3')).toBe(true);
    expect(canDrawShapes('8.0.0')).toBe(true);
  });

  it('registers nothing on a Dice So Nice that cannot draw them', () => {
    const dice3d = dice3dWith();
    expect(registerShapeSystems(dice3d, DiceSystem, (k) => k, '7.0.1')).toBe(false);
    expect(dice3d.addDiceShape).not.toHaveBeenCalled();
    expect(dice3d.addSystem).not.toHaveBeenCalled();
    expect(dice3d.addDicePreset).not.toHaveBeenCalled();
  });

  it('registers each shape once, with a rounded and a sharp dice set', () => {
    const dice3d = dice3dWith();
    expect(registerShapeSystems(dice3d, DiceSystem, (k) => k, '7.1.0')).toBe(true);
    expect(dice3d.addDiceShape.mock.calls.map(([b]) => b.name)).toEqual([
      'dicer.d4crystal',
      'dicer.d6bullet',
      'dicer.d8crystal',
      'dicer.d10crystal',
    ]);
    const systems = dice3d.addSystem.mock.calls.map(([s]) => [s.id, s.mesh]);
    expect(systems).toEqual([
      ['dicer-shapes', 'rounded'],
      ['dicer-shapes-sharp', 'chamfered'],
    ]);
    const presets = dice3d.addDicePreset.mock.calls.map(([p, shape]) => [p.system, p.type, shape]);
    expect(presets).toHaveLength(8);
    expect(presets).toContainEqual(['dicer-shapes', 'd10', 'dicer.d10crystal']);
    expect(presets).toContainEqual(['dicer-shapes-sharp', 'd6', 'dicer.d6bullet']);
    const d10 = dice3d.addDicePreset.mock.calls.find(([p]) => p.type === 'd10')[0];
    expect(d10.labels).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
    registerShapeSystems(dice3d, DiceSystem, (k) => k, '7.1.0');
    expect(dice3d.addDiceShape).toHaveBeenCalledTimes(4);
  });

  it('gives Dice So Nice the shape with its caps as blank faces', () => {
    const bundle = shapeBundle('d8crystal');
    const shape = getShape('d8crystal');
    expect(bundle).toMatchObject({ type: 'ConvexPolyhedron', labelUp: [0, 1, 0] });
    expect(bundle.faceValues).toEqual(shape.values);
    expect(bundle.faceValues.filter((v) => v > 0).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    expect(bundle.faceValues).toContain(0);
    expect(bundle.vertices).toEqual(shape.vertices);
    expect(bundle.vertices).not.toBe(shape.vertices);
  });

  it('turns a die about its long axis from one face to another', () => {
    const shape = getShape('d6bullet');
    const turns = turnsBetween(shape);
    expect(Object.keys(turns)).toHaveLength(15);
    const centre = (value) => {
      const face = shape.faces[shape.values.indexOf(value)];
      const c = [0, 0, 0];
      for (const k of face) shape.vertices[k].forEach((x, j) => (c[j] += x));
      return Math.atan2(c[2], c[0]);
    };
    const [x, y, z] = turns['2,5'];
    expect([x, z]).toEqual([0, 0]);
    expect(y).toBeCloseTo(((centre(5) - centre(2)) * 180) / Math.PI, 9);
  });

  it('puts a look`s crystal or bullet dice on the shapes dice set once it is registered', () => {
    const theme = themed({ d4: 'crystal', d8: 'crystal' });
    expect(dsnAppearance(theme).d8?.system).not.toBe('dicer-shapes');
    forgetLooks();
    registerShapeSystems(dice3dWith(), DiceSystem, (k) => k, '7.1.0');
    const look = dsnAppearance(theme);
    expect(look.d4.system).toBe('dicer-shapes');
    expect(look.d8.system).toBe('dicer-shapes');
    expect(look.d6?.system).not.toBe('dicer-shapes');
    expect(look.d10?.system).not.toBe('dicer-shapes');
  });

  it('uses the sharp shapes for a look without rounded edges', () => {
    registerShapeSystems(dice3dWith(), DiceSystem, (k) => k, '7.1.0');
    expect(shapeSystemFor({ shapes: { d6: 'bullet' }, edges: { radius: 0 } }, 'd6')).toBe(
      'dicer-shapes-sharp',
    );
    expect(shapeSystemFor({ shapes: { d6: 'classic' }, edges: { radius: 0.5 } }, 'd6')).toBe(null);
    expect(shapeSystemFor({ shapes: { d6: 'crystal' }, edges: { radius: 0.5 } }, 'd6')).toBe(null);
  });
});
