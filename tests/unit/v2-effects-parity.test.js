import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeRule } from '../../src/effects/rules.js';
import { normalizeTheme as theme } from '../../src/themes/themes.js';
import { shake, sparksClass, v1Die, effectContext } from '../../src/v2/effects/classes.js';
import { dieFacts, rollerName } from '../../src/v2/effects/context.js';
import { createMacroRunner } from '../../src/v2/effects/macros.js';
import {
  celebrationClass,
  celebrationReaction,
  insideElementOf,
  keptRulesClass,
  keptRulesOf,
  registerKeptRules,
  themeIndex,
} from '../../src/v2/effects/reactions.js';
import {
  convertRule,
  isDefaultRule,
  migrateRules,
  needsKeptLine,
  planRules,
  selectionOf,
} from '../../src/v2/effects/rules-migration.js';
import { focusGain, KEPT_ID, registerEffectSettings } from '../../src/v2/effects/settings.js';
import { stageOf } from '../../src/v2/effects/stage.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import { DiceMaterial, DiceSFX } from '../helpers/dsn-api.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const rule = (raw) => normalizeRule(raw, 'world', () => {});

function board() {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    dicefactory: { baseScale: 0.04 },
  };
}

function meshOf(box, appearance, die = {}) {
  const parent = new THREE.Group();
  box.scene.add(parent);
  const geometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0.035, 0, 0, 0, 0.02, 0, 0, 0, 0.01], 3),
  );
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial());
  parent.add(mesh);
  mesh.material.userData.uniforms = {
    uFxTint: { value: new THREE.Vector4() },
    uFxFlare: { value: new THREE.Vector3() },
  };
  mesh.die = {
    type: 'd20',
    result: 20,
    role: 'basic',
    appearance,
    isolateMaterial: () => mesh.material,
    ...die,
  };
  return mesh;
}

const looks = (t) => {
  const a = dsnAppearance(t).global;
  return {
    material: a.material,
    materialSettings: a.materialSettings,
    background: a.diceColor,
    foreground: a.labelColor,
  };
};

function stubGame({ messages = {}, user = 'u1', settings = {}, users = {} } = {}) {
  vi.stubGlobal('game', {
    user: { id: user },
    users: { get: (id) => users[id], activeGM: null },
    messages: { get: (id) => messages[id] },
    settings: {
      get: (scope, key) => (scope === 'dicer' && key in settings ? settings[key] : undefined),
    },
  });
}

const pf2eTheme = (rules) =>
  theme(
    {
      id: 'pack.crit',
      name: 'Crit',
      appearance: { body: { type: 'opaque', color: '#204060' }, numbers: { fill: 'paint' } },
      rules,
    },
    'addon',
  );

describe('v2 theme rules see the whole roll', () => {
  const crit = pf2eTheme([
    { id: 'crit', die: 'd20', outcome: 'critical-success', sound: { src: 'crit.ogg' } },
    { id: 'atk', die: 'd20', context: { formula: '1d20+7' }, sound: { src: 'formula.ogg' } },
    { id: 'me', die: 'd20', context: { userId: 'u2', actorId: 'a1' }, sound: { src: 'who.ogg' } },
  ]);
  const finder = { index: themeIndex([crit]) };
  const voices = { effectSound: (s) => s?.src ?? null };

  async function land(result, message) {
    stubGame({ messages: { m1: message } });
    const box = board();
    const mesh = meshOf(box, looks(crit), { result });
    const Celebration = celebrationClass(DiceSFX, { finder, voices, macro: null });
    const sfx = new Celebration(box, mesh, { _messageId: 'm1' });
    await sfx.play();
    return sfx.sounds;
  }

  it('plays a PF2e critical on a 19 that crits, from the message', async () => {
    const message = {
      author: { id: 'u1' },
      flags: { pf2e: { context: { outcome: 'criticalSuccess', type: 'attack-roll' } } },
      rolls: [{ formula: '1d20+12', options: {} }],
      speaker: {},
    };
    expect(await land(19, message)).toEqual(['crit.ogg']);
    message.flags.pf2e.context.outcome = 'success';
    expect(await land(19, message)).toEqual([]);
  });

  it('matches the formula, the roller and the actor', async () => {
    const message = {
      author: { id: 'u2' },
      rolls: [{ formula: '1d20+7', options: {} }],
      speaker: { actor: 'a1' },
    };
    expect(await land(11, message)).toEqual(['formula.ogg', 'who.ogg']);
    message.author.id = 'u3';
    expect(await land(11, message)).toEqual(['formula.ogg']);
  });

  it('runs a theme rule`s macro once per roll, on the roller`s client only', async () => {
    const execute = vi.fn();
    const fromUuid = vi.fn(async () => ({ execute }));
    let macrosOn = true;
    const game = () => ({
      user: { id: 'u1' },
      settings: { get: (_s, k) => (k === 'triggerMacros' ? macrosOn : undefined) },
    });
    const run = createMacroRunner({ game, fromUuid, now: () => 0 });
    const r = { id: 'x', macro: 'Macro.abc' };
    const die = { userId: 'u1', value: 20, dsnType: 'd20' };
    expect(run(r, die, { messageId: 'm' })).toBe(true);
    expect(run(r, die, { messageId: 'm' })).toBe(false);
    expect(run(r, { ...die, userId: 'u2' }, { messageId: 'n' })).toBe(false);
    macrosOn = false;
    expect(run(r, die, { messageId: 'o' })).toBe(false);
    await new Promise((res) => setTimeout(res, 0));
    expect(fromUuid).toHaveBeenCalledWith('Macro.abc');
    expect(execute).toHaveBeenCalledWith({ dicer: { value: 20, type: 'd20', ruleId: 'x' } });
  });

  it('hands the celebration`s macros to the runner with the roll`s facts', async () => {
    const t = pf2eTheme([{ id: 'mac', die: 'd20', macro: 'Macro.m' }]);
    stubGame({ messages: { m1: { author: { id: 'u1' }, rolls: [] } } });
    const box = board();
    const macro = vi.fn();
    const Celebration = celebrationClass(DiceSFX, {
      finder: { index: themeIndex([t]) },
      macro,
    });
    await new Celebration(box, meshOf(box, looks(t), { result: 3 }), { _messageId: 'm1' }).play();
    expect(macro).toHaveBeenCalledTimes(1);
    const [r, die, where] = macro.mock.calls[0];
    expect(r.id).toBe('mac');
    expect(die).toMatchObject({ userId: 'u1', value: 3, dsnType: 'd20' });
    expect(where).toEqual({ messageId: 'm1', source: 'pack.crit' });
  });

  it('reads a d100 once, on its tens die, and a system`s tagged result', () => {
    const tens = {
      die: { type: 'd100', result: 40 },
      notation: { compositeType: 'd100', compositeResult: 47 },
    };
    const units = {
      die: { type: 'd10', result: 7 },
      notation: { compositeType: 'd100', compositeResult: 47 },
    };
    expect(dieFacts(tens)).toMatchObject({ type: 'd100', value: 47, faces: 100 });
    expect(dieFacts(units)).toBeNull();
    const hope = dieFacts({
      die: { type: 'd12', result: 9 },
      notation: {
        options: { owner: 'u5', sfx: { id: 'daggerheart-duality-trigger', result: 'hope' } },
      },
    });
    expect(hope.userId).toBe('u5');
    expect(hope.tagged).toMatchObject({ type: 'daggerheart-duality-trigger', label: 'hope' });
  });

  it('names the roller on a crit scene`s card, from the die`s message', () => {
    stubGame({
      messages: { m: { author: { id: 'u7', name: 'Ada' } } },
      users: { u7: { name: 'Ada' } },
    });
    const box = board();
    const mesh = meshOf(box, {});
    const die = v1Die(mesh, stageOf(box), { messageId: 'm' });
    expect(die.fx).toEqual([{ user: 'u7' }]);
    expect(rollerName(mesh, 'm')).toBe('Ada');
  });
});

describe('v2 elemental insides', () => {
  const resin = (inside) => ({ material: 'dicer.body-resin', materialSettings: { inside } });

  it('knows the element of a fire, lava, frost or storm inside', () => {
    const box = board();
    expect(insideElementOf(meshOf(box, resin('fire')))).toBe('fire');
    expect(insideElementOf(meshOf(box, resin('storm')))).toBe('storm');
    expect(insideElementOf(meshOf(box, resin('glitter')))).toBeNull();
    expect(insideElementOf(meshOf(box, { material: 'dicer.body-metal' }))).toBeNull();
    expect(insideElementOf({ die: {} })).toBeNull();
  });

  it('trails a die with an elemental inside, with no trail of its own look', async () => {
    const material = new DiceMaterial('x', 'x');
    celebrationReaction(DiceSFX, { finder: { index: new Map() } })(material);
    const Trail = material.reactions[1].specialEffect;
    const box = board();
    expect(await new Trail(box, meshOf(box, resin('lava'))).play()).toBe(true);
    expect(await new Trail(box, meshOf(box, resin('liquid'))).play()).toBe(false);
  });

  async function crit(appearance, die = {}, settings = {}) {
    stubGame({ settings });
    const box = board();
    const Celebration = celebrationClass(DiceSFX, { finder: { index: new Map() }, macro: null });
    const sfx = new Celebration(box, meshOf(box, appearance, die));
    await sfx.play();
    const ids = sfx.running.map((r) => r.id);
    sfx.destroy();
    return ids;
  }

  it('bursts a natural 20 on a d20 with an elemental inside, attack or not', async () => {
    expect(await crit(resin('frost'))).toEqual(['burst-frost']);
    expect(await crit(resin('frost'), { result: 19 })).toEqual([]);
    expect(await crit(resin('frost'), { type: 'd12', result: 20 })).toEqual([]);
    expect(await crit(resin('frost'), { role: 'dicer-attack' })).toEqual(['burst-frost']);
    expect(await crit(resin('frost'), { role: 'fire' })).toEqual([]);
    expect(await crit(resin('frost'), {}, { elementalCritBursts: false })).toEqual([]);
  });
});

describe('v2 Dicer 1 trigger rules', () => {
  const hasRole = (id) => ['fire', 'ice', 'dicer-attack'].includes(id);

  it('says which rules a Dice So Nice line can hold', () => {
    expect(
      selectionOf(
        rule({ id: 'a', die: 'd20', result: { kind: 'value', value: 20 }, sound: { src: 'a' } }),
      ),
    ).toEqual({
      diceType: 'd20',
      onResult: ['20'],
    });
    expect(
      selectionOf(
        rule({
          id: 'a',
          result: { kind: 'range', from: 3, to: 5 },
          context: { damageType: 'cold' },
          sound: { src: 'a' },
        }),
        hasRole,
      ),
    ).toEqual({ diceType: '*', onResult: ['3', '4', '5'], roles: ['ice'] });
    expect(
      selectionOf(rule({ id: 'a', context: { role: 'attack' }, sound: { src: 'a' } })),
    ).toMatchObject({
      roles: ['dicer-attack'],
    });
    for (const raw of [
      { outcome: 'critical-success' },
      { context: { formula: '/d20/' } },
      { context: { actorId: 'x' } },
      { context: { damageType: 'acid' } },
      { result: { kind: 'label', label: 'x' } },
      { die: 'd6crystal' },
    ])
      expect(
        selectionOf(rule({ id: 'a', sound: { src: 'a' }, ...raw }), hasRole),
        JSON.stringify(raw),
      ).toBeNull();
  });

  it('turns an effect, its colour, a scene and a sound into lines; keeps a macro and a moment', () => {
    const { lines, rest } = convertRule(
      rule({
        id: 'r',
        die: 'd20',
        result: { kind: 'max' },
        effect: { id: 'sparkles', color: '#ff0000', scene: 'scene-meteor' },
        sound: { builtin: 'chime' },
        macro: 'Macro.x',
      }),
      hasRole,
    );
    expect(lines.map((l) => [l.specialEffect, l.options])).toEqual([
      ['Dicer.sparkles', { color: '#ff0000' }],
      ['Dicer.scene-meteor', {}],
      ['PlaySoundCustom', { path: 'modules/dicer/assets/sounds/dsn/fx/chime.ogg' }],
    ]);
    expect(lines[0]).toMatchObject({ diceType: 'd20', onResult: ['max'] });
    expect(rest).toMatchObject({ macro: 'Macro.x', effect: null, sound: null });
    for (const effect of [
      { id: 'sparkles', intensity: 1.5 },
      { id: 'sparkles', jb2a: 'x.webm' },
      { id: 'nope' },
    ])
      expect(convertRule(rule({ id: 'r', effect }), hasRole).lines).toEqual([]);
    expect(convertRule(rule({ id: 'r', moment: { kind: 'pulse' } }), hasRole).lines).toEqual([]);
  });

  it('leaves the untouched natural 20 and natural 1 to Dicer`s own lines', () => {
    expect(
      isDefaultRule(
        rule({
          id: 'dicer.nat20',
          name: 'Natural 20',
          die: 'd20',
          result: { kind: 'value', value: 20 },
          effect: { id: 'celebrate' },
          sound: { builtin: 'fanfare' },
        }),
      ),
    ).toBe(true);
    expect(isDefaultRule(rule({ id: 'dicer.nat20', die: 'd20', effect: { id: 'sparkles' } }))).toBe(
      false,
    );
  });

  it('puts world rules on the GM`s list for everyone, a player`s on theirs, the rest with Dicer', () => {
    const saved = { getFlag: () => ({ sfx: true }) };
    const unsaved = { getFlag: () => undefined };
    const gm = { id: 'gm', doc: saved, rules: [] };
    const ann = {
      id: 'ann',
      doc: saved,
      rules: [rule({ id: 'p', die: 'd6', sound: { src: 's' } })],
    };
    const bob = {
      id: 'bob',
      doc: unsaved,
      rules: [rule({ id: 'q', die: 'd6', sound: { src: 's' } })],
    };
    const world = [
      rule({ id: 'w', name: 'W', die: 'd20', effect: { id: 'sparkles' } }),
      rule({ id: 'o', name: 'O', outcome: 'critical-success', effect: { id: 'sparkles' } }),
      rule({ id: 'a', name: 'A', context: { userId: 'ann' }, effect: { id: 'sparkles' } }),
    ];
    const plan = planRules({ world, users: [gm, ann, bob], gm, hasRole });
    expect(plan.adds.get(gm)).toEqual([
      {
        diceType: 'd20',
        onResult: ['*'],
        specialEffect: 'Dicer.sparkles',
        options: { isGlobal: true },
      },
    ]);
    expect(plan.adds.get(ann).map((l) => [l.specialEffect, l.options])).toEqual([
      ['Dicer.sparkles', {}],
      ['PlaySoundCustom', { path: 's' }],
    ]);
    expect(plan.kept.world.map((r) => r.id)).toEqual(['o']);
    expect(plan.kept.users).toEqual({ bob: [bob.rules[0]] });
    expect(plan.moved).toBe(3);
    expect(plan.names).toEqual(['O', 'q']);
  });

  it('migrates once, on the GM`s first start with Dice So Nice', async () => {
    const values = new Map([['dicer.triggersMigrated', false]]);
    const user = (id, sfx, triggers) => {
      const flags = {
        'dice-so-nice': {
          saved: sfx ? { sfx: true } : undefined,
          sfxList: sfx
            ? [{ diceType: 'd4', onResult: ['4'], specialEffect: 'PlayAnimationBright' }]
            : undefined,
        },
        dicer: { triggers },
      };
      return {
        id,
        name: id,
        flags,
        getFlag: (scope, key) => flags[scope]?.[key],
        setFlag: vi.fn(async (scope, key, value) => void (flags[scope][key] = value)),
      };
    };
    const gm = user('gm', true, undefined);
    const ann = user('ann', false, [
      { id: 'p', die: 'd6', formula: 'x', context: { formula: '2d6' }, sound: { src: 's' } },
    ]);
    const world = [
      {
        id: 'w',
        name: 'W',
        die: 'd20',
        result: { kind: 'value', value: 20 },
        effect: { id: 'sparkles' },
        macro: 'Macro.z',
      },
    ];
    const game = {
      user: { id: 'gm', isGM: true },
      users: [gm, ann],
      modules: new Map([['dice-so-nice', { active: true }]]),
      settings: {
        storage: new Map([
          [
            'world',
            { getItem: (key) => (key === 'dicer.worldTriggers' ? JSON.stringify(world) : null) },
          ],
        ]),
        get: (scope, key) => values.get(`${scope}.${key}`),
        set: vi.fn(async (scope, key, value) => values.set(`${scope}.${key}`, value)),
      },
    };
    expect(needsKeptLine(game)).toBe(true);
    const done = await migrateRules(game, { getRole: () => null });
    expect(done).toEqual({ moved: 1, kept: ['p'] });
    expect(gm.flags['dice-so-nice'].sfxList.map((l) => l.specialEffect)).toEqual([
      'PlayAnimationBright',
      'Dicer.sparkles',
      KEPT_ID,
    ]);
    expect(ann.setFlag).not.toHaveBeenCalled();
    const kept = values.get('dicer.keptTriggers');
    expect(kept.world.map((r) => [r.id, r.macro, r.effect])).toEqual([['w', 'Macro.z', null]]);
    expect(kept.users.ann.map((r) => r.id)).toEqual(['p']);
    expect(values.get('dicer.triggersMigrated')).toBe(true);
    expect(needsKeptLine(game)).toBe(true);
    expect(await migrateRules(game)).toBeNull();
  });

  it('plays the kept rules of the world and of the roller', async () => {
    const kept = {
      world: [rule({ id: 'w', outcome: 'critical-failure', sound: { src: 'w.ogg' } })],
      users: { u1: [rule({ id: 'u', die: 'd20', sound: { src: 'u.ogg' } })] },
    };
    stubGame({
      messages: {
        m: {
          author: { id: 'u1' },
          flags: { pf2e: { context: { outcome: 'criticalFailure' } } },
          rolls: [],
        },
      },
    });
    const Kept = keptRulesClass(DiceSFX, {
      voices: { effectSound: (s) => s?.src ?? null },
      rulesOf: keptRulesOf(() => kept),
      macro: null,
    });
    const box = board();
    const sfx = new Kept(box, meshOf(box, {}, { result: 2 }), { _messageId: 'm' });
    expect(await sfx.play()).toBe(false);
    expect(sfx.sounds).toEqual(['w.ogg', 'u.ogg']);
    const made = [];
    const defaults = [];
    registerKeptRules(
      { addSFXMode: (c) => made.push(c.id), addSFXDefaults: (l) => defaults.push(...l) },
      DiceSFX,
      { withLine: true },
    );
    expect(made).toEqual([KEPT_ID]);
    expect(defaults).toEqual([{ diceType: '*', onResult: ['*'], specialEffect: KEPT_ID }]);
  });
});

describe('v2 effect switches', () => {
  it('registers Dicer 1`s effect switches per player, and the world`s macro switch', () => {
    const register = vi.fn();
    registerEffectSettings({ register });
    const scopes = Object.fromEntries(register.mock.calls.map(([, k, o]) => [k, o.scope]));
    expect(scopes).toMatchObject({
      screenShake: 'user',
      impactEffects: 'user',
      insideFlare: 'user',
      elementalTrails: 'user',
      elementalCritBursts: 'user',
      quietWhenUnfocused: 'user',
      triggerMacros: 'world',
      keptTriggers: 'world',
    });
  });

  it('shakes nothing and sparks nothing when switched off', async () => {
    const layer = { animate: vi.fn() };
    stubGame({ settings: { screenShake: false } });
    shake(1, 300, layer);
    expect(layer.animate).not.toHaveBeenCalled();
    stubGame({ settings: { impactEffects: false } });
    const Sparks = sparksClass(DiceSFX, 'sparks');
    const box = board();
    const sfx = new Sparks(box, meshOf(box, {}));
    sfx.hit = { position: new THREE.Vector3(), kind: 'table', strength: 2 };
    expect(await sfx.play()).toBe(false);
  });

  it('hands effects the player`s inside flare switch', () => {
    stubGame({ settings: { insideFlare: false } });
    const box = board();
    const stage = stageOf(box);
    const mesh = meshOf(box, {});
    const ctx = effectContext({ box, dicemesh: mesh }, { id: 'x' }, stage, v1Die(mesh, stage));
    expect(ctx.setting('insideFlare')).toBe(false);
  });

  it('quiets Dicer`s own sounds while the window has no focus', () => {
    stubGame({ settings: {} });
    expect(focusGain(game, { hasFocus: () => false })).toBe(0.25);
    expect(focusGain(game, { hasFocus: () => true })).toBe(1);
    stubGame({ settings: { quietWhenUnfocused: false } });
    expect(focusGain(game, { hasFocus: () => false })).toBe(1);
  });
});
