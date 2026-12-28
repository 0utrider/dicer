import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  _resetEdges,
  edgeOf,
  edgeSystemId,
  meshOf,
  registerEdgeMeshes,
  reround,
  roundingOf,
} from '../../src/v2/themes/edges.js';
import { iconSystemId, pipSystemId } from '../../src/v2/themes/icons.js';

function roundedCube(inradius, rho, steps = 3) {
  const position = [];
  const normal = [];
  const push = (p, n) => {
    position.push(...p);
    normal.push(...n);
  };
  const c = inradius - rho;
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [1, -1]) {
      const n = [0, 0, 0];
      n[axis] = sign;
      for (const [u, v] of [[-c, -c], [c, -c], [c, c], [-c, c]]) {
        const p = [0, 0, 0];
        p[axis] = sign * inradius;
        p[(axis + 1) % 3] = u;
        p[(axis + 2) % 3] = v;
        push(p, n);
      }
    }
  for (let i = 1; i < steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    const n = [Math.cos(t), Math.sin(t), 0];
    push([c + rho * n[0], c + rho * n[1], 0], n);
  }
  return { position: Float32Array.from(position), normal: Float32Array.from(normal) };
}

class System {
  constructor(id, name, mode, group) {
    Object.assign(this, { id, name, mode, group });
  }
  setMesh(name) {
    this.mesh = name;
    return this;
  }
}

afterEach(() => _resetEdges());

describe('rounded edges per step', () => {
  it('finds the inradius and the rounding of a rounded die', () => {
    const { position, normal } = roundedCube(50, 10);
    const found = roundingOf(position, normal);
    expect(found.inradius).toBeCloseTo(50, 3);
    expect(found.rho).toBeCloseTo(10, 3);
  });

  it('rounds a die more or less, its faces kept on their planes', () => {
    const { position, normal } = roundedCube(50, 10);
    expect(reround(position, normal, 1.5)).toBe(true);
    const again = roundingOf(position, normal);
    expect(again.inradius).toBeCloseTo(50, 3);
    expect(again.rho).toBeCloseTo(15, 3);
  });

  it('leaves a mesh it cannot read as it is', () => {
    const position = Float32Array.from([0, 0, 1, 0, 1, 0, 1, 0, 0]);
    const normal = Float32Array.from([0, 0, 1, 0, 1, 0, 1, 0, 0]);
    expect(reround(position, normal, 2)).toBe(false);
    expect([...position]).toEqual([0, 0, 1, 0, 1, 0, 1, 0, 0]);
  });

  it('keeps the two Dice So Nice meshes until the steps are registered', () => {
    expect(edgeSystemId({ edges: { radius: 0 } })).toBe('standard');
    expect(edgeSystemId({ edges: { radius: 1 } })).toBe('rounded');
    expect(meshOf({ rounded: true, edge: 'round' })).toBe('rounded');
    expect(edgeOf({ edges: { radius: 0.75 } })).toBeNull();
  });

  it('registers a mesh and a system per step on a Dice So Nice that takes meshes', () => {
    const systems = [];
    const dice3d = {
      addMeshVariant: vi.fn((name, base, move) => {
        expect(base).toBe('rounded');
        const { position, normal } = roundedCube(50, 10);
        move(position, normal, 'd6');
        return ['d6', 'd20'];
      }),
      addSystem: (s) => systems.push(s),
    };
    expect(registerEdgeMeshes(dice3d, System, (k) => k)).toEqual(['crisp', 'round', 'very-round']);
    expect(systems.map((s) => [s.id, s.mesh])).toEqual([
      ['dicer-edges-crisp', 'dicer.edges-crisp'],
      ['dicer-edges-round', 'dicer.edges-round'],
      ['dicer-edges-very-round', 'dicer.edges-very-round'],
    ]);
    expect(edgeSystemId({ edges: { radius: 0.25 } })).toBe('dicer-edges-crisp');
    expect(edgeSystemId({ edges: { radius: 0.5 } })).toBe('rounded');
    expect(edgeSystemId({ edges: { radius: 0 } })).toBe('standard');
    expect(meshOf({ rounded: true, edge: 'very-round' })).toBe('dicer.edges-very-round');
    expect(meshOf({ rounded: false })).toBe('chamfered');
    expect(iconSystemId({ crit: 'crown', rounded: true, edge: 'round' })).toBe('dicer-icons-crown-none-serif-round');
    expect(pipSystemId({ rounded: true })).toBe('dicer-pips-serif');
    expect(pipSystemId({ rounded: false })).toBe('dicer-pips-serif-sharp');
  });

  it('does nothing on a Dice So Nice without addMeshVariant', () => {
    expect(registerEdgeMeshes({}, System)).toEqual([]);
  });
});
