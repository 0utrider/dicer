import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ELEMENTS } from '../../src/effects/elements.js';
import { EFFECT_IDS } from '../../src/effects/effect-ids.js';
import {
  damageTypeOf,
  defaultLines,
  effectClass,
  effectName,
  EFFECTS,
  fxUniforms,
  pictureOf,
  registerEffects,
  SCENE_GROUP,
  sfxId,
  shake,
  SPARKS_ID,
  sparksClass,
  SPARK_STRENGTH,
  TRAIL_ID,
  trailClass,
  v1Die,
} from '../../src/v2/effects/classes.js';
import {
  scalePoolSizes,
  stageOf,
  stageScale,
  V1_D6_EDGE,
  registerStageSweep,
  SWEEP_HOOKS,
  sweepStages,
} from '../../src/v2/effects/stage.js';
import { TIERS } from '../../src/render/quality.js';
import { SCENES, meshBorrow } from '../../src/v2/effects/scenes.js';
import { SCENE_CATALOG } from '../../src/effects/library/scene-catalog.js';
import { DiceSFX } from '../helpers/dsn-api.js';
import { existsSync } from 'node:fs';
import { dualityTrailClass } from '../../src/v2/themes/duality.js';

const EDGE = 0.04;

function board() {
  const scene = new THREE.Scene();
  return {
    scene,
    camera: new THREE.PerspectiveCamera(),
    dicefactory: { baseScale: EDGE },
  };
}

function dieMesh(
  box,
  { role = 'basic', result = 20, at = [0.2, 0.03, -0.1], radius = 0.035 } = {},
) {
  const parent = new THREE.Group();
  parent.position.set(...at);
  box.scene.add(parent);
  const geometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute([radius, 0, 0, 0, radius / 2, 0, 0, 0, radius / 3], 3),
  );
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial());
  parent.add(mesh);
  box.scene.updateMatrixWorld(true);
  mesh.die = { type: 'd20', result, role, isolateMaterial: vi.fn(() => mesh.material) };
  return mesh;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('v2 effect stage: v1 effects (one die edge = 1) in DsN`s scene (metres)', () => {
  it('scales a group in the dice scene by DsN`s d6 edge over v1`s', () => {
    const box = board();
    const stage = stageOf(box);
    expect(stageScale(box)).toBeCloseTo(EDGE / V1_D6_EDGE, 12);
    expect(stage.group.parent).toBe(box.scene);
    expect(stage.group.scale.x).toBeCloseTo(EDGE / V1_D6_EDGE, 12);
    expect(stageOf(box)).toBe(stage);
    const p = stage.toStage(new THREE.Vector3(EDGE, 0, 0));
    expect(p.x).toBeCloseTo(V1_D6_EDGE, 9);
  });

  it('follows a new dice size and a rebuilt scene', () => {
    const box = board();
    const stage = stageOf(box);
    box.dicefactory.baseScale = EDGE * 2;
    box.scene = new THREE.Scene();
    stageOf(box);
    expect(stage.group.parent).toBe(box.scene);
    expect(stage.scale).toBeCloseTo((EDGE * 2) / V1_D6_EDGE, 12);
  });

  it('draws particles at the stage`s scale: their size is not part of the model matrix', () => {
    const box = board();
    const stage = stageOf(box);
    const pool = stage.particles;
    expect(pool.layers.length).toBe(2);
    for (const { material, mesh } of pool.layers) {
      expect(mesh.parent).toBe(stage.group);
      expect(material.vertexShader).toContain('uniform float uDcStage;');
      expect(material.vertexShader).toContain('uDcStage * aSize * mix(');
      expect(material.uniforms.uDcStage.value).toBeCloseTo(stage.scale, 12);
    }
    expect(() =>
      scalePoolSizes(
        { layers: [{ material: { vertexShader: 'void main() {}', uniforms: {} } }] },
        { value: 1 },
      ),
    ).toThrow(/size line/);
  });

  it('ticks the particle clock once per frame however many effects run', () => {
    const stage = stageOf(board());
    const update = vi.spyOn(stage.particles, 'update');
    stage.tick(1000);
    stage.tick(1000);
    stage.tick(1016);
    expect(update).toHaveBeenCalledTimes(2);
  });
});

describe('v2 effects as DsN effect classes (DsN 5.6)', () => {
  it('shows a DsN die to a v1 effect: its place and size in stage units, its role as a damage type', () => {
    const box = board();
    const stage = stageOf(box);
    const mesh = dieMesh(box, { role: 'ice' });
    const die = v1Die(mesh, stage);
    expect(die.outer.position.x).toBeCloseTo(0.2 / stage.scale, 9);
    expect(die.inner.geometry.boundingSphere.radius).toBeCloseTo(0.035 / stage.scale, 5);
    expect(die.inner.getWorldScale(new THREE.Vector3()).toArray()).toEqual([1, 1, 1]);
    expect([die.type, die.value, die.damageType]).toEqual(['d20', 20, 'cold']);
    die.outer.visible = false;
    expect(mesh.visible).toBe(false);
    mesh.parent.position.x = 0.4;
    box.scene.updateMatrixWorld(true);
    die.sync();
    expect(die.outer.position.x).toBeCloseTo(0.4 / stage.scale, 9);
    expect(v1Die(mesh, stage, { real: true }).inner).toBe(mesh);
    expect(damageTypeOf(dieMesh(box))).toBeNull();
  });

  it('draws an effect in the colour its special effect line names', async () => {
    const box = board();
    let ctx = null;
    const mod = {
      id: 'tinted',
      defaults: { color: '#ff0000' },
      start: (c) => ((ctx = c), { update: () => true }),
    };
    const Cls = effectClass(DiceSFX, mod, 'Tinted');
    await new Cls(box, dieMesh(box), { color: '#8b3cff' }).play();
    expect(ctx.color.getHexString()).toBe('8b3cff');
    await new Cls(box, dieMesh(box), { color: 7 }).play();
    expect(ctx.color.getHexString()).toBe('ff0000');
  });

  it('runs a v1 effect module from play to its end, then stops it once', async () => {
    const box = board();
    const mesh = dieMesh(box);
    let ctx = null;
    const handle = { update: vi.fn((now) => now < 2000), stop: vi.fn() };
    const mod = {
      id: 'test-fx',
      defaults: { color: '#ff0000', intensity: 2, duration: 500 },
      start: vi.fn((c) => ((ctx = c), handle)),
    };
    const Cls = effectClass(DiceSFX, mod, 'Test');
    expect([Cls.id, Cls.specialEffectName, Cls.group]).toEqual(['Dicer.test-fx', 'Test', 'Dicer']);
    const sfx = new Cls(box, mesh);
    expect(await sfx.play()).toBe(true);
    expect(ctx.scene).toBe(stageOf(box).group);
    expect(ctx.camera).toBe(box.camera);
    expect(ctx.position.x).toBeCloseTo(0.2 / stageOf(box).scale, 9);
    expect([ctx.color.getHexString(), ctx.intensity, ctx.duration, ctx.tier]).toEqual([
      'ff0000',
      2,
      500,
      TIERS.high,
    ]);
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(1000);
    sfx.render();
    expect(sfx.destroyed).toBe(false);
    now.mockReturnValue(2500);
    sfx.render();
    expect(sfx.destroyed).toBe(true);
    sfx.destroy();
    expect(handle.stop).toHaveBeenCalledTimes(1);
  });

  it('shows nothing, and tells DsN so, when a v1 effect cannot start', async () => {
    const box = board();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const starts = [
      () => null,
      () => ({}),
      () => {
        throw new Error('no');
      },
    ];
    for (const start of starts) {
      const sfx = new (effectClass(DiceSFX, { id: 'x', start }, 'X'))(box, dieMesh(box));
      expect(await sfx.play()).toBe(false);
      expect(sfx.destroyed).toBe(true);
    }
  });

  it('plays Dicer 1`s fanfare with a celebration and its fizzle with a fumble, unless sounds are off or a theme takes over', async () => {
    const box = board();
    const start = () => ({ update: () => true, stop() {} });
    const voices = { effectSound: vi.fn((s) => `fx/${s.builtin}.ogg`) };
    const sounds = async (id, opts) => {
      const sfx = new (effectClass(DiceSFX, { id, start }, id, opts))(box, dieMesh(box));
      await sfx.play();
      return sfx.sounds;
    };
    expect(await sounds('celebrate', { voices })).toEqual(['fx/fanfare.ogg']);
    expect(await sounds('fumble', { voices })).toEqual(['fx/fizzle.ogg']);
    expect(await sounds('embers', { voices })).toEqual([]);
    expect(await sounds('celebrate', { voices, replaced: () => true })).toEqual([]);
    expect(await sounds('celebrate', { voices: { effectSound: () => null } })).toEqual([]);
  });

  it('gives a die effect the die`s own uniforms only on a Dicer material', () => {
    const box = board();
    const mesh = dieMesh(box);
    expect(fxUniforms(mesh)).toBeNull();
    expect(mesh.die.isolateMaterial).not.toHaveBeenCalled();
    mesh.material.userData.uniforms = { uFxTint: { value: new THREE.Vector4() } };
    expect(fxUniforms(mesh)).toBe(mesh.material.userData.uniforms);
  });

  it('starts every v1 effect of the library on a DsN die without throwing', async () => {
    const box = board();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const mod of Object.values(EFFECTS)) {
      const mesh = dieMesh(box, { role: 'fire' });
      mesh.material.userData.uniforms = {
        uFxTint: { value: new THREE.Vector4() },
        uFxFlare: { value: new THREE.Vector3() },
      };
      const sfx = new (effectClass(DiceSFX, mod, mod.id))(box, mesh);
      await sfx.play();
      if (!sfx.destroyed) {
        sfx.render();
        sfx.destroy();
      }
      expect(sfx.destroyed, mod.id).toBe(true);
    }
    expect(warn.mock.calls.map((c) => c[0])).toEqual([]);
  });

  it('trails a die in its damage type`s element, until it rests and its trail has faded', async () => {
    const box = board();
    const Trail = trailClass(DiceSFX, 'Trail');
    expect(Trail.id).toBe(TRAIL_ID);
    const plain = new Trail(box, dieMesh(box));
    expect(await plain.play()).toBe(true);
    expect(plain.die.damageType).toBe('force');
    const mesh = dieMesh(box, { role: 'fire' });
    const trail = new Trail(box, mesh);
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(0);
    expect(await trail.play()).toBe(true);
    const flight = vi.spyOn(stageOf(box).trailFx, 'flight');
    for (let t = 16; t <= 320; t += 16) {
      now.mockReturnValue(t);
      mesh.parent.position.x += 0.01;
      box.scene.updateMatrixWorld(true);
      trail.render();
    }
    expect(trail.destroyed).toBe(false);
    expect(flight).toHaveBeenCalledTimes(20);
    expect(flight.mock.calls[0][0][0].damageType).toBe('fire');
    now.mockReturnValue(320 + 700);
    trail.render();
    const fading = stageOf(box).tick(320 + 700);
    expect(trail.destroyed).toBe(!fading);
    mesh.parent.position.x += 0.01;
    box.scene.updateMatrixWorld(true);
    now.mockReturnValue(320 + 716);
    trail.render();
    expect(flight).toHaveBeenCalledTimes(20);
    now.mockReturnValue(320 + 700 + 4100);
    trail.render();
    expect(trail.destroyed).toBe(true);
    expect(stageOf(box).tick(320 + 700 + 4200)).toBe(false);
  });

  it('moves every stage clock on at each roll, so particles left from the last roll fade instead of freezing', () => {
    const box = board();
    const tick = vi.spyOn(stageOf(box), 'tick');
    sweepStages(5000);
    expect(tick).toHaveBeenCalledWith(5000);
    const hooks = { on: vi.fn() };
    registerStageSweep(hooks);
    expect(hooks.on.mock.calls.map(([name]) => name)).toEqual([...SWEEP_HOOKS]);
    tick.mockRestore();
  });

  it('clears what is left of its trail when Dice So Nice ends it early', async () => {
    const box = board();
    const Trail = trailClass(DiceSFX, 'Trail');
    const trail = new Trail(box, dieMesh(box, { role: 'fire' }));
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(0);
    await trail.play();
    const stage = stageOf(box);
    const tick = vi.spyOn(stage, 'tick').mockReturnValue(true);
    const clear = vi.spyOn(stage, 'clear');
    trail.destroy();
    expect([trail.destroyed, clear.mock.calls.length]).toEqual([true, 1]);
    tick.mockRestore();
  });

  it('sparks where a die hits the table hard, by the strength of DsN`s hit', async () => {
    const box = board();
    const stage = stageOf(box);
    const Sparks = sparksClass(DiceSFX, 'Sparks');
    expect([Sparks.id, Sparks.group]).toEqual([SPARKS_ID, 'Dicer']);
    const impact = vi.spyOn(stage.impactFx, 'impact');
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(0);
    const at = (kind, strength) => ({ kind, position: new THREE.Vector3(EDGE, 0, 0), strength });
    const play = async (hit) => {
      const sfx = new Sparks(box, dieMesh(box));
      sfx.hit = hit;
      return [await sfx.play(), sfx];
    };
    expect((await play(null))[0]).toBe(false);
    expect((await play(at('dice', 1)))[0]).toBe(false);
    expect((await play(at('table', SPARK_STRENGTH - 0.05)))[0]).toBe(false);
    expect((await play(at('table', undefined)))[0]).toBe(false);
    expect(impact).not.toHaveBeenCalled();
    const [played, sfx] = await play(at('table', 1));
    expect(played).toBe(true);
    const hit = impact.mock.calls[0][0];
    expect(hit.speed).toBeCloseTo(stage.impactFx.minSpeed / SPARK_STRENGTH, 6);
    expect(hit.position.x).toBeCloseTo(V1_D6_EDGE, 9);
    expect((await play(at('table', SPARK_STRENGTH)))[0]).toBe(true);
    expect(impact.mock.calls[1][0].speed).toBeCloseTo(stage.impactFx.minSpeed, 6);
    now.mockReturnValue(500);
    sfx.render();
    expect(sfx.destroyed).toBe(true);
  });

  it('gives every effect its own picture in the Dice So Nice list, and ships it', () => {
    const dice3d = { addSFXMode: vi.fn(), addSFXDefaults: vi.fn() };
    registerEffects(dice3d, DiceSFX);
    const classes = [
      ...dice3d.addSFXMode.mock.calls.map(([cls]) => cls),
      dualityTrailClass(DiceSFX),
    ];
    const pictures = classes.map((cls) => cls.picture);
    expect(pictures[0]).toBe(pictureOf(Object.keys(EFFECTS)[0]));
    expect(new Set(pictures.slice(0, -1)).size).toBe(pictures.length - 1);
    for (const url of pictures) {
      expect(url).toMatch(/^modules\/dicer\/assets\/sfx\/[\w-]+\.webp$/);
      expect(existsSync(url.replace('modules/dicer/', '')), url).toBe(true);
    }
  });

  it('registers every v1 effect, the trail and the sparks, and default lines for players who never saved theirs', () => {
    const dice3d = { addSFXMode: vi.fn(), addSFXDefaults: vi.fn() };
    const ids = registerEffects(dice3d, DiceSFX);
    expect(ids).toEqual([...Object.keys(EFFECTS).map(sfxId), TRAIL_ID, SPARKS_ID]);
    expect(Object.keys(EFFECTS).sort()).toEqual([...EFFECT_IDS, ...Object.keys(SCENES)].sort());
    expect(dice3d.addSFXMode).toHaveBeenCalledTimes(ids.length);
    for (const [cls] of dice3d.addSFXMode.mock.calls) expect(cls.prototype).toBeInstanceOf(DiceSFX);
    const [lines] = dice3d.addSFXDefaults.mock.calls[0];
    expect(lines).toEqual(defaultLines().map(({ id: _id, ...line }) => line));
    for (const line of lines) {
      expect(ids).toContain(line.specialEffect);
      expect(line.options?.isGlobal).toBeUndefined();
    }
    expect(lines).toContainEqual({
      diceType: 'd20',
      onResult: ['20'],
      specialEffect: 'Dicer.celebrate',
    });
    expect(lines).toContainEqual({
      diceType: '*',
      roles: ['fire'],
      onResult: ['*'],
      specialEffect: TRAIL_ID,
    });
    expect(lines).toContainEqual({
      diceType: 'd20',
      roles: ['cold'],
      onResult: ['20'],
      specialEffect: 'Dicer.burst-frost',
    });
    expect(lines).toContainEqual({ diceType: '*', onResult: ['*'], specialEffect: SPARKS_ID });
    // DsN 7 reads the moment from the class, not from the line
    expect(lines.filter((l) => 'moment' in l || 'role' in l)).toEqual([]);
    const classes = new Map(dice3d.addSFXMode.mock.calls.map(([cls]) => [cls.id, cls]));
    expect(classes.get(TRAIL_ID).moments).toEqual(['throw']);
    expect(classes.get(SPARKS_ID).moments).toEqual(['collide']);
    for (const l of lines.filter((x) => x.specialEffect.startsWith('Dicer.burst-')))
      expect(ELEMENTS).toContain(l.specialEffect.slice('Dicer.burst-'.length));
  });

  it('offers its lines as an effects pack every player gets, when Dice So Nice has packs', () => {
    const dice3d = { addSFXMode: vi.fn(), addSFXDefaults: vi.fn(), addSFXPack: vi.fn() };
    registerEffects(dice3d, DiceSFX);
    expect(dice3d.addSFXDefaults).not.toHaveBeenCalled();
    const [pack] = dice3d.addSFXPack.mock.calls[0];
    expect(pack).toMatchObject({ id: 'dicer.effects', package: 'dicer', enabledByDefault: true });
    expect(pack.lines).toEqual(defaultLines());
    const ids = pack.lines.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('trail-psychic');
  });

  it('shakes DsN`s 3D layer, adds to its transform and leaves it as it was', () => {
    const canvas = { animate: vi.fn() };
    vi.stubGlobal('game', { dice3d: { canvas } });
    shake(1, 300);
    const [frames, options] = canvas.animate.mock.calls[0];
    expect(options).toEqual({ duration: 300, composite: 'add' });
    expect(frames.every((f) => /^translate\(\S+px, \S+px\)$/.test(f.transform))).toBe(true);
    expect(frames.at(-1).transform).toBe('translate(0px, 0px)');
    shake(0, 300);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    shake(1, 300);
    expect(canvas.animate).toHaveBeenCalledTimes(1);
    vi.stubGlobal('game', {});
    expect(() => shake(1, 300)).not.toThrow();
  });

  it('names an effect from its translation, else from its id', () => {
    expect(effectName('glow-pulse', (k) => k)).toBe('Glow Pulse');
    expect(effectName('trail', () => 'Elemental trail')).toBe('Elemental trail');
  });
});

describe('v2 crit scenes', () => {
  it('offers every Dicer 1 crit scene and the random one as Dice So Nice effects', () => {
    expect(Object.keys(SCENES).sort()).toEqual(
      [...SCENE_CATALOG.map((s) => s.id), 'scene-random'].sort(),
    );
    for (const id of Object.keys(SCENES)) expect(EFFECTS[id]).toBe(SCENES[id]);
  });

  it('lends the scene the landed die, and puts it back exactly', () => {
    const scene = new THREE.Scene();
    const body = new THREE.Group();
    body.position.set(4, 1, -2);
    body.quaternion.setFromEuler(new THREE.Euler(0.3, 0.2, 0.1));
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    body.add(mesh);
    scene.add(body);
    scene.updateMatrixWorld(true);
    const stage = { scale: 2, toStage: (w, out) => out.copy(w).divideScalar(2) };
    const borrow = meshBorrow(mesh, stage);
    expect(borrow.moving).toBe(true);
    expect(borrow.rest.position.toArray()).toEqual([2, 0.5, -1]);
    expect(meshBorrow(mesh, stage).moving).toBe(false);
    borrow.pose(new THREE.Vector3(1, 3, 0), new THREE.Quaternion());
    borrow.hide(true);
    expect(body.position.toArray()).toEqual([2, 6, 0]);
    expect(mesh.visible).toBe(false);
    borrow.restore();
    expect(body.position.toArray()).toEqual([4, 1, -2]);
    expect(body.quaternion.x).toBeCloseTo(
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.2, 0.1)).x,
    );
    expect(mesh.visible).toBe(true);
    expect(meshBorrow(mesh, stage).moving).toBe(true);
  });

  it('puts the scenes under their own heading in Dice So Nice`s effect list, named without a prefix', () => {
    expect(effectName('scene-banana-peel', (k) => k)).toBe('Banana Peel');
    const dice3d = { addSFXMode: vi.fn(), addSFXDefaults: vi.fn() };
    registerEffects(dice3d, DiceSFX);
    const groups = new Map(dice3d.addSFXMode.mock.calls.map(([cls]) => [cls.id, cls.group]));
    expect(groups.get(sfxId('scene-meteor'))).toBe(SCENE_GROUP);
    expect(groups.get(sfxId('burst-fire'))).toBe('Dicer');
    expect(groups.get(TRAIL_ID)).toBe('Dicer');
    expect([...groups.values()].filter((g) => g === SCENE_GROUP)).toHaveLength(
      Object.keys(SCENES).length,
    );
  });
});
