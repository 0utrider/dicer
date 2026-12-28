import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  _resetEdges,
  decodeMesh,
  edgeMeshesOf,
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
      for (const [u, v] of [
        [-c, -c],
        [c, -c],
        [c, c],
        [-c, c],
      ]) {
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

  it('registers a system per step and a mesh per shape and step on a Dice So Nice that takes meshes', async () => {
    const systems = [];
    const meshes = [];
    const dice3d = { addDiceMesh: (m) => meshes.push(m), addSystem: (s) => systems.push(s) };
    const { keys, ready } = registerEdgeMeshes(dice3d, System, {
      localize: (k) => k,
      load: async () => ({ d6: VENDORED.d6, d2: VENDORED.d2 }),
      forget: vi.fn(),
    });
    expect(keys).toEqual(['crisp', 'round', 'very-round']);
    expect(systems.map((s) => [s.id, s.mesh])).toEqual([
      ['dicer-edges-crisp', 'dicer.edges-crisp'],
      ['dicer-edges-round', 'dicer.edges-round'],
      ['dicer-edges-very-round', 'dicer.edges-very-round'],
    ]);
    expect(await ready).toEqual(keys);
    expect(meshes.map((m) => `${m.shape} ${m.name}`)).toEqual([
      'd6 dicer.edges-crisp',
      'd6 dicer.edges-round',
      'd6 dicer.edges-very-round',
      'd2 dicer.edges-crisp',
      'd2 dicer.edges-round',
      'd2 dicer.edges-very-round',
    ]);
    expect(edgeSystemId({ edges: { radius: 0.25 } })).toBe('dicer-edges-crisp');
    expect(edgeSystemId({ edges: { radius: 0.5 } })).toBe('rounded');
    expect(edgeSystemId({ edges: { radius: 0 } })).toBe('standard');
    expect(meshOf({ rounded: true, edge: 'very-round' })).toBe('dicer.edges-very-round');
    expect(meshOf({ rounded: false })).toBe('chamfered');
    expect(iconSystemId({ crit: 'crown', rounded: true, edge: 'round' })).toBe(
      'dicer-icons-crown-none-serif-round',
    );
    expect(pipSystemId({ rounded: true })).toBe('dicer-pips-serif');
    expect(pipSystemId({ rounded: false })).toBe('dicer-pips-serif-sharp');
  });

  it('puts the steps back on the rounded die when the meshes cannot be loaded', async () => {
    const systems = [];
    const forget = vi.fn();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const dice3d = { addDiceMesh: vi.fn(), addSystem: (s) => systems.push(s) };
    const { ready } = registerEdgeMeshes(dice3d, System, {
      localize: (k) => k,
      load: async () => {
        throw new Error('404');
      },
      forget,
    });
    expect(await ready).toEqual([]);
    expect(systems.map((s) => s.mesh)).toEqual(['rounded', 'rounded', 'rounded']);
    expect(edgeSystemId({ edges: { radius: 0.25 } })).toBe('rounded');
    expect(dice3d.addDiceMesh).not.toHaveBeenCalled();
    expect(forget).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it('does nothing on a Dice So Nice without addDiceMesh', () => {
    expect(registerEdgeMeshes({ addMeshVariant: vi.fn() }, System).keys).toEqual([]);
  });
});

const VENDORED = JSON.parse(
  readFileSync(new URL('../../assets/meshes/dice-so-nice/rounded.json', import.meta.url), 'utf8'),
).meshes;

describe('the rounded meshes of Dice So Nice', () => {
  it('has every shape of the rounded mesh, with a layout', () => {
    expect(Object.keys(VENDORED)).toEqual([
      'd2',
      'd4',
      'd6',
      'd8',
      'd10',
      'd12',
      'd14',
      'd16',
      'd20',
      'd24',
      'd30',
    ]);
    for (const data of Object.values(VENDORED)) expect(data.layout.faces.length).toBeGreaterThan(1);
  });

  it('decodes into arrays addDiceMesh takes', () => {
    const m = decodeMesh(VENDORED.d6);
    expect(m.position.length).toBe(m.normal.length);
    expect(m.uv.length).toBe((m.position.length / 3) * 2);
    expect(Math.max(...m.index)).toBeLessThan(m.position.length / 3);
    expect(Math.min(...m.uv)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...m.uv)).toBeLessThanOrEqual(1);
  });

  it('rounds each step by its ratio and keeps the texture of the rounded die', () => {
    const base = decodeMesh(VENDORED.d20);
    const { rho } = roundingOf(base.position, base.normal);
    const steps = edgeMeshesOf({ d20: VENDORED.d20 });
    expect(steps.map((m) => m.name)).toEqual([
      'dicer.edges-crisp',
      'dicer.edges-round',
      'dicer.edges-very-round',
    ]);
    for (const [i, ratio] of [4 / 7, 9 / 7, 11 / 7].entries()) {
      expect(roundingOf(steps[i].position, steps[i].normal).rho / rho).toBeCloseTo(ratio, 2);
      expect(steps[i].uv).toBe(steps[0].uv);
      expect(steps[i].layout).toBe(VENDORED.d20.layout);
    }
  });

  it('keeps a shape whose rounding it cannot read as the rounded die', () => {
    const base = decodeMesh(VENDORED.d30);
    for (const step of edgeMeshesOf({ d30: VENDORED.d30 }))
      expect(step.position).toEqual(base.position);
  });
});
