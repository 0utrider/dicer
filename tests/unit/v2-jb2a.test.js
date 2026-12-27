import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createJb2a, registerJb2a, stageCamera } from '../../src/v2/effects/jb2a.js';

function game({ active = 'JB2A_DnD5e', on = true } = {}) {
  return {
    modules: new Map(active ? [[active, { active: true }]] : []),
    settings: {
      get: (scope, key) => {
        if (scope === 'dicer' && key === 'jb2aEffects') return on;
        throw new Error('not registered');
      },
    },
  };
}

const builtin = { id: 'celebrate', defaults: { color: '#ffd700' }, start: vi.fn() };

describe('v2 JB2A effects', () => {
  it('plays an effect with JB2A`s videos when JB2A is active, passing the theme rule`s own file', () => {
    const inner = { start: vi.fn(() => ({ update: () => true })) };
    const player = { moduleFor: vi.fn(() => inner), preload: vi.fn() };
    const j = createJb2a({ getGame: () => game(), makePlayer: () => player });
    const mod = j.moduleFor(builtin, { jb2a: 'x/custom.webm' });
    expect(mod).not.toBe(builtin);
    expect(player.moduleFor).toHaveBeenCalledWith('celebrate', builtin, { file: 'x/custom.webm' });
    const scene = new THREE.Group();
    scene.scale.setScalar(0.5);
    scene.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(40, 1.5);
    camera.position.set(0, 2, 0);
    mod.start({ scene, camera, position: new THREE.Vector3() });
    const ctx = inner.start.mock.calls[0][0];
    expect(ctx.camera.position.y).toBeCloseTo(4, 9);
    expect([ctx.camera.fov, ctx.camera.aspect]).toEqual([40, 1.5]);
  });

  it('keeps the built-in effect without JB2A, with the player`s switch off, or with no JB2A file for it', () => {
    const player = { moduleFor: vi.fn(() => null), preload: vi.fn() };
    expect(
      createJb2a({ getGame: () => game({ active: null }), makePlayer: () => player }).moduleFor(
        builtin,
      ),
    ).toBe(builtin);
    expect(
      createJb2a({ getGame: () => game({ on: false }), makePlayer: () => player }).moduleFor(
        builtin,
      ),
    ).toBe(builtin);
    expect(player.moduleFor).not.toHaveBeenCalled();
    expect(createJb2a({ getGame: () => game(), makePlayer: () => player }).moduleFor(builtin)).toBe(
      builtin,
    );
  });

  it('prefers JB2A`s patreon module, and loads its videos once the world is ready', () => {
    const player = { moduleFor: vi.fn(), preload: vi.fn() };
    const make = vi.fn(() => player);
    const j = createJb2a({ getGame: () => game({ active: 'jb2a_patreon' }), makePlayer: make });
    expect(j.source()).toEqual({ moduleId: 'jb2a_patreon', location: 'modules' });
    j.preload();
    j.preload();
    expect(make).toHaveBeenCalledTimes(1);
    expect(player.preload).toHaveBeenCalledTimes(2);
  });

  it('leaves a camera alone when there is no stage to measure it in', () => {
    const camera = { fov: 50 };
    expect(stageCamera(camera, null)).toBe(camera);
  });

  it('registers the player`s JB2A switch by Dicer 1`s name', () => {
    const register = vi.fn();
    const once = vi.fn();
    registerJb2a({ register }, { once });
    expect(register).toHaveBeenCalledWith(
      'dicer',
      'jb2aEffects',
      expect.objectContaining({ scope: 'user', default: true }),
    );
    expect(once.mock.calls[0][0]).toBe('ready');
  });
});
