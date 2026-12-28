import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiceMaterial } from '../../tests/helpers/dsn-api.js';
import {
  applySettings,
  BRUSHED_ANISOTROPY,
  bodyGlsl,
  createBodyMaterial,
  METAL_FINISHES,
  patchBodyShader,
} from '../../src/v2/materials/bodies.js';
import {
  flags,
  lookOf,
  registerInsideMotion,
  registerInsideSettings,
  resinGlsl,
} from '../../src/v2/materials/resin.js';
import { materialSettingsOf } from '../../src/v2/themes/dsn-look.js';
import { normalizeAppearance } from '../../src/look/appearance.js';

const physical = () => ({
  uniforms: {},
  vertexShader: THREE.ShaderLib.physical.vertexShader,
  fragmentShader: THREE.ShaderLib.physical.fragmentShader,
});

const withSettings = (values) =>
  vi.stubGlobal('game', { settings: { get: (_m, key) => values[key] } });

afterEach(() => vi.unstubAllGlobals());

describe('v2 metal finishes brushed and antique', () => {
  it('offers all six of v1`s metal finishes', () => {
    expect([...METAL_FINISHES].sort()).toEqual(
      ['antique', 'brushed', 'mirror', 'patina', 'polished', 'worn'].sort(),
    );
    const finish = createBodyMaterial(DiceMaterial, 'metal').settings.find(
      (s) => s.id === 'finish',
    );
    expect(Object.keys(finish.options)).toEqual([...METAL_FINISHES]);
  });

  it('keeps a theme`s brushed or antique finish instead of polishing it', () => {
    for (const finish of ['brushed', 'antique']) {
      const a = normalizeAppearance({ body: { type: 'metal', finish } });
      expect(materialSettingsOf(a).finish).toBe(finish);
    }
  });

  it('brushes the metal: v1`s grooves, rougher grooves and a stretched highlight', () => {
    const glsl = bodyGlsl('metal', 'brushed');
    expect(glsl.defines).toEqual(['DICER_BRUSHED']);
    const f = patchBodyShader(physical(), glsl).fragmentShader;
    expect(f).toContain('float dcLines( float x )');
    expect(f).toContain('diffuseColor.rgb *= 1.0 + 0.35 * dcBrush;');
    expect(f).toContain('roughnessFactor + 0.2 * dcBrush');
    const at = (s) => f.indexOf(s);
    expect(at('#include <normal_fragment_begin>')).toBeLessThan(at('dcAnisoT'));
    expect(f).toMatch(/#ifdef USE_ANISOTROPY\s+#ifdef DICER_BRUSHED/);
    const mat = new THREE.MeshPhysicalMaterial();
    applySettings('metal', mat, { finish: 'brushed' });
    expect(mat.anisotropy).toBe(BRUSHED_ANISOTROPY);
    applySettings('metal', mat, { finish: 'polished' });
    expect(mat.anisotropy).toBe(0);
  });

  it('ages the metal: grime in the recesses in the second colour, tarnish on the faces', () => {
    const glsl = bodyGlsl('metal', 'antique');
    expect(glsl.defines).toEqual(['DICER_ANTIQUE']);
    expect(glsl.noise).toBe(true);
    const f = patchBodyShader(physical(), glsl).fragmentShader;
    expect(f).toContain('float dcFbm3(');
    expect(f).toContain('uBodyColor2 * 0.3, dcCav');
    expect(f).toContain('mix( roughnessFactor, 0.85, dcCav )');
    const color2 = createBodyMaterial(DiceMaterial, 'metal').settings.find(
      (s) => s.id === 'color2',
    );
    expect(color2.showIf.finish).toContain('antique');
  });
});

describe('v2 inside switches (v1 interiors and insideMotion)', () => {
  const swirl = () => lookOf('resin', { inside: 'swirl' });

  it('draws insides and moves them when nothing is set', () => {
    expect(flags()).toMatchObject({ interiors: true, insideMotion: true });
    const g = resinGlsl(swirl());
    expect(g.defines).toContain('#define DICER_INTERIOR');
    expect(g.live).toBe(true);
  });

  it('keeps the insides still when living insides are off', () => {
    withSettings({ insideMotion: false });
    const g = resinGlsl(swirl());
    expect(g.defines).toContain('#define DICER_INTERIOR');
    expect(g.live).toBe(false);
  });

  it('draws clear resin with no inside when interiors are off', () => {
    withSettings({ interiors: false });
    const g = resinGlsl(swirl());
    expect(g.defines).not.toContain('#define DICER_INTERIOR');
    expect(g.live).toBe(false);
    expect(g.uniforms.uInteriorColors).toBeUndefined();
  });

  it('registers both as client settings with v1`s names, on init', () => {
    const settings = { register: vi.fn() };
    registerInsideSettings(settings);
    expect(settings.register.mock.calls.map(([m, k]) => `${m}.${k}`)).toEqual([
      'dicer.interiors',
      'dicer.insideMotion',
    ]);
    for (const [, key, s] of settings.register.mock.calls)
      expect(s).toMatchObject({
        name: `DICER.Settings.${key}.Name`,
        hint: `DICER.Settings.${key}.Hint`,
        scope: 'client',
        config: true,
        type: Boolean,
        default: true,
        requiresReload: true,
      });
    const hooks = { on: vi.fn(), once: vi.fn() };
    registerInsideMotion(hooks);
    expect(hooks.once.mock.calls[0][0]).toBe('init');
  });
});
