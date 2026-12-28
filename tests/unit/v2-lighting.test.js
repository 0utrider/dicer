import { readFileSync } from 'node:fs';
import { FloatType, Vector3 } from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { describe, expect, it, vi } from 'vitest';
import {
  bake,
  directionOf,
  encodeHdr,
  OUT,
  radiance,
  rgbe,
  studioPanels,
  SUN,
  SUN_OUT,
  sunPanels,
} from '../../scripts/bake-studio-hdr.mjs';
import {
  defaultToStudio,
  registerLighting,
  STUDIO_ENVIRONMENT,
  STUDIO_FLAG,
  SUN_ENVIRONMENT,
  v1Lighting,
} from '../../src/v2/lighting.js';

const parse = (buf) =>
  new HDRLoader()
    .setDataType(FloatType)
    .parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

describe('v2 studio lighting (DsN 5.3)', () => {
  it('registers the studio environment under a dicer id', () => {
    const dice3d = { addEnvironment: vi.fn() };
    expect(registerLighting(dice3d)).toBe('dicer.studio');
    expect(dice3d.addEnvironment).toHaveBeenCalledWith({
      id: 'dicer.studio',
      name: 'DICER.V2.Ambiance.studio',
      group: 'Dicer',
      src: 'modules/dicer/assets/lighting/dicer-studio.hdr',
    });
  });

  it('registers a sunlit environment beside it, named as Dicer 1`s Sunlight', () => {
    const dice3d = { addEnvironment: vi.fn() };
    registerLighting(dice3d);
    expect(dice3d.addEnvironment).toHaveBeenCalledWith({
      id: 'dicer.sun',
      name: 'DICER.Settings.diceLighting.Choices.sun',
      group: 'Dicer',
      src: 'modules/dicer/assets/lighting/dicer-sun.hdr',
    });
    expect(SUN_ENVIRONMENT.src.endsWith(SUN_OUT)).toBe(true);
  });

  it('the sunlit file is the studio warmed, with a low bright sun in place of the key light', () => {
    const { width, height, data } = parse(readFileSync(SUN_OUT));
    expect([width, height]).toEqual([1024, 512]);
    const at = (dir) => {
      const d = dir.clone().normalize();
      const u = Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5;
      const v = Math.asin(d.y) / Math.PI + 0.5;
      const k = (Math.floor((1 - v) * height) * width + Math.floor(u * width)) * 4;
      return [data[k], data[k + 1], data[k + 2]];
    };
    const sun = at(new Vector3(...SUN.at));
    expect(sun[0]).toBeGreaterThan(15);
    expect(sun[2]).toBeLessThan(sun[0]);
    const up = at(new Vector3(0, 1, 0));
    expect(up[2]).toBeLessThan(up[0]);
    const studio = studioPanels();
    const warm = sunPanels(studio);
    expect(warm.panels.map((p) => p.name)).not.toContain('key');
    expect(warm.panels.map((p) => p.name)).toContain('sun');
    expect(radiance(new Vector3(0, -1, 0), warm)[2]).toBeLessThan(
      radiance(new Vector3(0, -1, 0), studio)[2],
    );
  });

  it('registers the environment before anything else, synchronously, in diceSoNiceReady', async () => {
    const order = [];
    const dice3d = {
      addEnvironment: () => order.push('environment'),
      addImpactSounds: () => order.push('sounds'),
      addSurface: () => {},
      addMaterial: () => Promise.resolve(),
    };
    vi.stubGlobal('Hooks', { once: vi.fn(), on: vi.fn() });
    const { onDiceSoNiceReady } = await import('../../src/v2/main.js');
    expect(onDiceSoNiceReady(dice3d)).toBeUndefined();
    expect(order[0]).toBe('environment');
  });

  it('the shipped file is the studio, readable by three`s HDRLoader (what DsN uses)', () => {
    const { width, height, data } = parse(readFileSync(OUT));
    expect([width, height]).toEqual([1024, 512]);
    const at = (u, v) => {
      const i = Math.floor(u * width);
      const j = Math.floor((1 - v) * height);
      const k = (j * width + i) * 4;
      return [data[k], data[k + 1], data[k + 2]];
    };
    const studio = studioPanels();
    const up = radiance(new Vector3(0, 1, 0), studio);
    expect(at(0.5, 0.999)[0]).toBeCloseTo(up[0], 1);
    const key = new Vector3(-6, 4, 2).normalize();
    const u = Math.atan2(key.z, key.x) / (2 * Math.PI) + 0.5;
    const v = Math.asin(key.y) / Math.PI + 0.5;
    expect(at(u, v)[0]).toBeGreaterThan(5);
    expect(at(0.5, 0.001)[0]).toBeCloseTo(radiance(new Vector3(0, -1, 0), studio)[0], 1);
  });

  it('directionOf inverts three`s equirect mapping', () => {
    for (const [u, v] of [
      [0.1, 0.2],
      [0.7, 0.9],
      [0.5, 0.5],
    ]) {
      const d = directionOf(u, v);
      expect(d.length()).toBeCloseTo(1, 9);
      expect(Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5).toBeCloseTo(u, 9);
      expect(Math.asin(d.y) / Math.PI + 0.5).toBeCloseTo(v, 9);
    }
  });

  it('round-trips a bake through RGBE within RGBE precision', () => {
    const w = 16;
    const px = bake(w);
    const { data } = parse(encodeHdr(px, w, w / 2));
    for (let i = 0; i < px.length / 3; i++)
      for (let c = 0; c < 3; c++)
        expect(Math.abs(data[i * 4 + c] - px[i * 3 + c])).toBeLessThanOrEqual(
          px[i * 3 + c] / 64 + 1e-6,
        );
  });

  it('rgbe keeps the largest mantissa below 256', () => {
    expect(rgbe(0, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(rgbe(1, 1, 1)).toEqual([128, 128, 128, 129]);
    expect(rgbe(10, 0, 0)[0]).toBeLessThan(256);
  });
});

describe("Dicer's studio lighting as a player's first Ambiance", () => {
  function player(settings) {
    const flags = { dicer: {}, 'dice-so-nice': settings ? { settings } : {} };
    return {
      flags,
      getFlag: (s, k) => flags[s]?.[k],
      setFlag: vi.fn(async (s, k, v) => {
        const old = flags[s][k];
        flags[s][k] = old && typeof old === 'object' ? { ...old, ...v } : v;
      }),
    };
  }

  it('sets it once for a player who never picked one, keeping their other settings', async () => {
    const fresh = player(null);
    expect(await defaultToStudio(fresh)).toBe(true);
    expect(fresh.flags['dice-so-nice'].settings).toEqual({ ambiance: 'dicer.studio' });
    const kept = player({ ambiance: 'foyer_1k', scale: 80 });
    expect(await defaultToStudio(kept)).toBe(true);
    expect(kept.flags['dice-so-nice'].settings).toEqual({ ambiance: 'dicer.studio', scale: 80 });
    kept.flags['dice-so-nice'].settings.ambiance = 'foyer_1k';
    expect(await defaultToStudio(kept)).toBe(false);
    expect(kept.flags['dice-so-nice'].settings.ambiance).toBe('foyer_1k');
    expect(kept.flags.dicer[STUDIO_FLAG]).toBe(true);
  });

  it('gives a player who had Dicer 1`s Sunlight the sunlit Ambiance instead', async () => {
    const storage = new Map([['dicer.diceLighting', '"sun"']]);
    const store = { getItem: (k) => storage.get(k) ?? null };
    expect(v1Lighting(store)).toBe('sun');
    expect(v1Lighting({ getItem: () => '{bad' })).toBeNull();
    expect(v1Lighting(undefined)).toBeNull();
    const fresh = player(null);
    expect(await defaultToStudio(fresh, store)).toBe(true);
    expect(fresh.flags['dice-so-nice'].settings).toEqual({ ambiance: 'dicer.sun' });
  });

  it('leaves an Ambiance the player picked', async () => {
    const t = player({ ambiance: 'shanghai_bund_1k' });
    expect(await defaultToStudio(t)).toBe(false);
    expect(t.flags['dice-so-nice'].settings.ambiance).toBe('shanghai_bund_1k');
    expect(t.flags.dicer[STUDIO_FLAG]).toBe(true);
  });
});
