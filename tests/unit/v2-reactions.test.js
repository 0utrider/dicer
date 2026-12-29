import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES, normalizeTheme } from '../../src/themes/themes.js';
import { trailClass } from '../../src/v2/effects/classes.js';
import {
  CELEBRATION_ID,
  celebrationClass,
  celebrationReaction,
  celebrationsFor,
  createReactions,
  landingClass,
  lookKey,
  registerReactions,
  sceneBeside,
  THEME_TRAIL_ID,
  themeIndex,
  themeOf,
  themeReplaces,
} from '../../src/v2/effects/reactions.js';
import { registerBodies } from '../../src/v2/materials/bodies.js';
import { settingDefaults } from '../../src/v2/materials/defaults.js';
import { registerResin } from '../../src/v2/materials/resin.js';
import { DAMAGE_THEMES } from '../../src/v2/themes/damage.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import { DiceMaterial, DiceSFX } from '../helpers/dsn-api.js';

const theme = (id) => BUILTIN_THEMES.find((t) => t.id === id);

function board() {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    dicefactory: { baseScale: 0.04 },
  };
}

function dieOf(box, look, { asRoll = false, filled = false } = {}) {
  const parent = new THREE.Group();
  box.scene.add(parent);
  const geometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0.035, 0, 0, 0, 0.02, 0, 0, 0, 0.01], 3),
  );
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial());
  parent.add(mesh);
  const own = filled
    ? { ...settingDefaults(look.material), ...look.materialSettings }
    : look.materialSettings;
  const settings = Object.fromEntries(Object.entries(own).reverse());
  const appearance = {
    material: look.material,
    materialSettings: settings,
    background: asRoll ? look.diceColor.toUpperCase() : look.diceColor,
    foreground: look.labelColor,
  };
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
  };
  return mesh;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('v2 theme celebrations as material reactions', () => {
  const index = themeIndex();

  it('knows a die`s theme when DsN fills its settings with every default', () => {
    const box = board();
    for (const t of BUILTIN_THEMES.filter((x) => x.rules.length)) {
      const look = dsnAppearance(t);
      const type = Object.keys(look).find((k) => k !== 'global') ?? 'd20';
      const die = dieOf(box, look[type] ?? look.global, { filled: true });
      expect(themeOf(die, type, index)?.id, t.id).toBe(t.id);
    }
  });

  it('reads each Dicer material`s setting defaults', () => {
    const resin = settingDefaults('dicer.body-resin');
    expect(resin).toMatchObject({
      inside: expect.any(String),
      hollow: false,
      noNumbers: false,
      strip: 'body',
    });
    expect(Object.hasOwn(resin, 'irisColor')).toBe(true);
    expect(Object.keys(settingDefaults('dicer.body-metal')).length).toBeGreaterThan(3);
    expect(settingDefaults('plastic')).toEqual({});
    expect(settingDefaults(undefined)).toEqual({});
  });

  it('knows a die`s theme from the look DsN drew it with, on any client', () => {
    const box = board();
    for (const t of BUILTIN_THEMES.filter((x) => x.rules.length)) {
      const look = dsnAppearance(t);
      const type = Object.keys(look).find((k) => k !== 'global') ?? 'd20';
      expect(themeOf(dieOf(box, look[type] ?? look.global), type, index)?.id, t.id).toBe(t.id);
    }
    const gold = dsnAppearance(theme('gold-polished')).global;
    expect(themeOf(dieOf(box, gold, { asRoll: true }), 'd20', index)?.id).toBe('gold-polished');
    expect(themeOf(dieOf(box, { ...gold, diceColor: '#123456' }), 'd20', index)).toBeNull();
    expect(
      themeOf(
        dieOf(box, { ...gold, materialSettings: { ...gold.materialSettings, roughness: 99 } }),
        'd20',
        index,
      ),
    ).toBeNull();
    expect(themeOf({ die: {} }, 'd20', index)).toBeNull();
    expect(
      themeOf({ die: { appearance: { colorset: 'x', system: 'standard' } } }, 'd20', index),
    ).toBeNull();
    expect(
      lookKey({ material: 'm', materialSettings: { b: 1, a: 2 }, dice: '#AA0000', label: '#fff' }),
    ).toBe(
      lookKey({ material: 'm', materialSettings: { a: 2, b: 1 }, dice: '#aa0000', label: '#FFF' }),
    );
  });

  it('gives a die type with its own look that look`s theme only', () => {
    const box = board();
    const celestial = dsnAppearance(theme('celestial'));
    expect(themeOf(dieOf(box, celestial.d20), 'd20', index)?.id).toBe('celestial');
    expect(themeOf(dieOf(box, celestial.global), 'd6', index)?.id).toBe('celestial');
    expect(themeOf(dieOf(box, celestial.global), 'd20', index)).toBeNull();
  });

  it('picks a theme`s celebration by die type and result, with v1`s rule matching', () => {
    const gold = theme('gold-polished');
    expect(celebrationsFor(gold, 'd20', 20).map((r) => r.effect.id)).toEqual(['light-burst']);
    expect(celebrationsFor(gold, 'd20', 19)).toEqual([]);
    expect(celebrationsFor(gold, 'd12', 20)).toEqual([]);
    expect(celebrationsFor(theme('obsidian'), 'd20', 1).map((r) => r.effect.id)).toEqual([
      'shatter',
    ]);
    expect(celebrationsFor(theme('galaxy-nebula'), 'd20', 20)[0].effect).toMatchObject({
      id: 'glow-pulse',
      color: '#c04dff',
    });
  });

  const voices = { effectSound: vi.fn((sound) => (sound ? `fx/${sound.builtin}.ogg` : null)) };
  async function celebrate(box, dice, result = 20) {
    const Celebration = celebrationClass(DiceSFX, { finder: { index }, voices });
    const sfx = new Celebration(box, dice);
    dice.die.result = result;
    return { sfx, played: await sfx.play() };
  }

  it('is a reaction of every Dicer material: an add-on`s theme may wear any of them', () => {
    const made = [];
    const dice3d = { addMaterial: (m) => made.push(m) };
    const react = celebrationReaction(DiceSFX, { voices });
    registerBodies(dice3d, DiceMaterial, react);
    registerResin(dice3d, DiceMaterial, react);
    expect(made.length).toBeGreaterThan(5);
    for (const m of made)
      expect(
        m.reactions.map((r) => [r.formula, r.moment, r.specialEffect.id]),
        m.id,
      ).toEqual([
        ['d*', 'result', CELEBRATION_ID],
        ['d*', 'throw', THEME_TRAIL_ID],
      ]);
    expect(new Set(made.flatMap((m) => m.reactions.map((r) => r.specialEffect))).size).toBe(2);
  });

  it('knows the theme whatever DsN`s "Material special effects" checkbox says', () => {
    const box = board();
    const look = dsnAppearance(theme('gold-polished')).global;
    for (const reactions of [true, false]) {
      const materialSettings = { ...look.materialSettings, reactions };
      expect(themeOf(dieOf(box, { ...look, materialSettings }), 'd20', index)?.id).toBe(
        'gold-polished',
      );
    }
  });

  it('plays the celebration of the theme with its sound, and ends with it', async () => {
    const box = board();
    let t = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    const look = dsnAppearance(theme('galaxy-nebula')).global;
    for (const result of [7, null]) {
      const { sfx, played } = await celebrate(box, dieOf(box, look), result);
      expect(played).toBe(false);
      expect(sfx.sounds).toEqual([]);
    }
    expect((await celebrate(box, dieOf(box, { ...look, diceColor: '#123456' }))).played).toBe(
      false,
    );
    const dice = dieOf(box, look);
    const { sfx, played } = await celebrate(box, dice);
    expect(played).toBe(true);
    const [rule] = celebrationsFor(theme('galaxy-nebula'), 'd20', 20);
    expect(sfx.sounds).toEqual(rule.sound ? [`fx/${rule.sound.builtin}.ogg`] : []);
    sfx.render();
    t += 16;
    sfx.render();
    expect(dice.material.userData.uniforms.uFxTint.value.w).toBeGreaterThan(0);
    expect(sfx.destroyed).toBe(false);
    t += 60000;
    sfx.render();
    expect(sfx.destroyed).toBe(true);
    expect(dice.material.userData.uniforms.uFxTint.value.w).toBe(0);
  });

  it('puts the die back when DsN clears the board mid celebration', async () => {
    const box = board();
    let t = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => t);
    const dice = dieOf(box, dsnAppearance(theme('galaxy-nebula')).global);
    const { sfx } = await celebrate(box, dice);
    sfx.render();
    t += 16;
    sfx.render();
    expect(dice.material.userData.uniforms.uFxTint.value.w).toBeGreaterThan(0);
    sfx.destroy();
    expect(sfx.destroyed).toBe(true);
    expect(dice.material.userData.uniforms.uFxTint.value.w).toBe(0);
  });

  it('draws nothing in Foundry`s Photosensitivity Mode, but keeps the sound', async () => {
    const box = board();
    const get = vi.fn(() => true);
    vi.stubGlobal('game', { settings: { get } });
    expect(celebrationClass(DiceSFX, { finder: { index } }).IGNORE_PHOTOSENSITIVE_MODE).toBe(true);
    const gold = theme('gold-polished');
    const dice = dieOf(box, dsnAppearance(gold).global);
    const { sfx, played } = await celebrate(box, dice);
    expect(get).toHaveBeenCalledWith('core', 'photosensitiveMode');
    expect(played).toBe(false);
    expect(sfx.sounds).toEqual([`fx/${gold.rules[0].sound.builtin}.ogg`]);
    const reactions = createReactions({ getBox: () => box });
    expect(reactions.play(dice, { id: 'light-burst' })).toBe(false);
  });

  describe('an add-on`s rules', () => {
    const make = (rules, extra = {}) =>
      normalizeTheme(
        {
          id: `pack.${extra.slug ?? 'a'}`,
          name: 'A',
          appearance: {
            body: { type: 'opaque', color: '#123456' },
            numbers: { fill: 'paint' },
            ...extra.appearance,
          },
          rules,
        },
        'addon',
      );
    const finderOf = (...themes) => ({ index: themeIndex(themes) });
    const files = { effectSound: (sound) => sound?.src ?? null };
    async function land(finder, t, { result = 4, type = 'd6', role = 'basic' } = {}) {
      const box = board();
      const dice = dieOf(box, dsnAppearance(t).global);
      Object.assign(dice.die, { type, result, role });
      const Celebration = celebrationClass(DiceSFX, { finder, voices: files });
      const sfx = new Celebration(box, dice);
      const volumes = [];
      sfx.playSound = (src, volume) => volumes.push([src, volume]);
      return { played: await sfx.play(), volumes, dice, box };
    }

    it('a theme`s own nat 20 and nat 1 rules stand in for the default effects', () => {
      const t = make([
        {
          id: 'dicer.nat20',
          die: 'd20',
          result: { kind: 'value', value: 20 },
          sound: { src: 'a.ogg' },
        },
      ]);
      const replaced = themeReplaces(finderOf(t));
      const dice = dieOf(board(), dsnAppearance(t).global);
      Object.assign(dice.die, { type: 'd20', result: 20 });
      expect(replaced(dice, 'celebrate')).toBe(true);
      expect(replaced(dice, 'fumble')).toBe(false);
      expect(replaced(dice, 'light-burst')).toBe(false);
      dice.die.result = 19;
      expect(replaced(dice, 'celebrate')).toBe(false);
    });

    it('a rule with another id leaves the default effect', () => {
      const t = make([
        {
          id: 'big-crit',
          die: 'd20',
          result: { kind: 'value', value: 20 },
          sound: { src: 'a.ogg' },
        },
      ]);
      const dice = dieOf(board(), dsnAppearance(t).global);
      Object.assign(dice.die, { type: 'd20', result: 20 });
      expect(themeReplaces(finderOf(t))(dice, 'celebrate')).toBe(false);
    });

    it('plays a landing`s own sound file at its volume, with no effect', async () => {
      const t = make([{ id: 'land', sound: { src: 'modules/pack/x.ogg', volume: 0.4 } }]);
      const { played, volumes } = await land(finderOf(t), t);
      expect(volumes).toEqual([['modules/pack/x.ogg', 0.4]]);
      expect(played).toBe(false);
    });

    it('takes the theme set for the damage type when several share one look', async () => {
      const plain = make([{ id: 'l', sound: { src: 'a.ogg' } }]);
      const copy = make([{ id: 'l', sound: { src: 'b.ogg' } }], { slug: 'b' });
      const finder = finderOf(plain, copy);
      DAMAGE_THEMES.set('slashing', 'pack.b');
      try {
        expect((await land(finder, plain)).volumes[0][0]).toBe('a.ogg');
        expect((await land(finder, plain, { role: 'slashing' })).volumes[0][0]).toBe('b.ogg');
      } finally {
        DAMAGE_THEMES.clear();
      }
    });

    it('hands Animater a rule`s moment once per roll, from the active GM', async () => {
      const moment = vi.fn();
      const user = { id: 'gm' };
      const modules = new Map([['animater', { active: true, api: { moment } }]]);
      const t = make([{ id: 'm', moment: { kind: 'pulse', heard: '', colour: '#ff0000' } }]);
      vi.stubGlobal('game', { user, users: { activeGM: { id: 'other' } }, modules });
      await land(finderOf(t), t);
      expect(moment).not.toHaveBeenCalled();
      game.users.activeGM = user;
      await land(finderOf(t), t);
      await land(finderOf(t), t);
      expect(moment.mock.calls).toEqual([
        [{ kind: 'pulse', where: 'screen', colour: '#ff0000', heard: '' }],
      ]);
    });

    it('draws a look`s own trail, and only that one', async () => {
      const t = make([], { appearance: { trail: { element: 'void', colors: ['#4a1866'] } } });
      const plain = make([], {
        slug: 'b',
        appearance: { body: { type: 'opaque', color: '#aa0000' } },
      });
      const material = new DiceMaterial('x', 'x');
      celebrationReaction(DiceSFX, { finder: finderOf(t, plain) })(material);
      const Trail = material.reactions[1].specialEffect;
      const Role = trailClass(DiceSFX, 'role');
      const box = board();
      const start = async (Class, theme, role) => {
        const dice = dieOf(box, dsnAppearance(theme).global);
        dice.die.role = role;
        const sfx = new Class(box, dice);
        return { sfx, dice, played: await sfx.play() };
      };
      expect((await start(Trail, plain, 'fire')).played).toBe(false);
      const own = await start(Trail, t, 'basic');
      expect(own.played).toBe(true);
      const role = new Role(box, own.dice);
      own.dice.die.role = 'fire';
      await role.play();
      role.render();
      expect(role.destroyed).toBe(true);
    });
  });

  it('an effect played from the module API keeps DsN drawing while it runs', () => {
    const box = board();
    let t = 1000;
    const reactions = createReactions({ getBox: () => box, now: () => t });
    const dice = dieOf(box, dsnAppearance(theme('galaxy-nebula')).global);
    expect(reactions.play(dice, { id: 'glow-pulse' })).toBe(true);
    expect(dice.userData.animated).toBe(true);
    reactions.onFrame();
    t += 60000;
    reactions.onFrame();
    expect(reactions.running).toBe(0);
    expect(dice.userData.animated).toBeUndefined();
    expect(dice.material.userData.uniforms.uFxTint.value.w).toBe(0);
  });

  it('advances once per frame however many dice call the frame event', () => {
    const box = board();
    const t = 1000;
    const reactions = createReactions({ getBox: () => box, now: () => t });
    const dice = dieOf(box, dsnAppearance(theme('gold-polished')).global);
    const update = vi.fn(() => true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(reactions.play(dice, { id: 'no-such-effect' })).toBe(false);
    expect(reactions.play(dice, { id: 'light-burst' })).toBe(true);
    void update;
    reactions.onFrame();
    const running = reactions.running;
    reactions.onFrame();
    reactions.onFrame();
    expect(reactions.running).toBe(running);
  });

  it('stops a die`s effects when it leaves the board, and leaves an animated die animated', () => {
    const box = board();
    const reactions = createReactions({ getBox: () => box, now: () => 1000 });
    const dice = dieOf(box, dsnAppearance(theme('galaxy-nebula')).global);
    const other = dieOf(box, dsnAppearance(theme('gold-polished')).global);
    dice.userData.animated = true;
    reactions.play(dice, { id: 'glow-pulse' });
    reactions.play(other, { id: 'light-burst' });
    expect(reactions.running).toBe(2);
    reactions.onDespawn({ dice });
    expect(reactions.running).toBe(1);
    expect(dice.userData.animated).toBe(true);
    expect(dice.material.userData.uniforms.uFxTint.value.w).toBe(0);
    reactions.onDespawn({ dice: other });
    expect(other.userData.animated).toBeUndefined();
  });

  it('listens to the frame and despawn events, returning nothing to Hooks.call', () => {
    const hooks = { on: vi.fn() };
    const reactions = {
      onFrame: vi.fn(() => true),
      onDespawn: vi.fn(() => true),
    };
    expect(registerReactions(hooks, reactions)).toBe(reactions);
    expect(hooks.on.mock.calls.map(([name]) => name)).toEqual([
      'diceSoNiceDiceFrame',
      'diceSoNiceDiceDespawn',
    ]);
    for (const [, fn] of hooks.on.mock.calls) expect(fn({})).toBeUndefined();
    expect(reactions.onFrame).toHaveBeenCalledTimes(1);
  });
});

describe('v2 a scene picked beside an effect', () => {
  it('plays the scene next to the effect, with its text', () => {
    expect(sceneBeside({ id: 'sparkles', scene: 'scene-meteor', sceneText: 'Boom' })).toEqual({
      id: 'scene-meteor',
      sceneText: 'Boom',
    });
    expect(sceneBeside({ id: 'sparkles', scene: 'scene-meteor' })).toEqual({ id: 'scene-meteor' });
    expect(sceneBeside({ id: 'scene-meteor' })).toBeNull();
    expect(sceneBeside({ id: 'sparkles', scene: 'nope' })).toBeNull();
    expect(sceneBeside(null)).toBeNull();
  });

  it('counts a rule whose only part is a scene beside an unknown effect', () => {
    const t = {
      rules: theme('gold-polished').rules.map((r) => ({
        ...r,
        effect: { id: 'gone', scene: 'scene-meteor' },
      })),
    };
    expect(celebrationsFor(t, 'd20', 20)).toHaveLength(1);
  });
});

describe('v2 a die in its player`s colour', () => {
  it('keeps its theme, and so its celebrations, when only its body colour changed', () => {
    const box = board();
    const idx = themeIndex();
    const gold = dsnAppearance(theme('gold-polished')).global;
    const users = [{ color: { css: '#284BCC' } }];
    const blue = { ...gold, diceColor: '#284bcc' };
    expect(themeOf(dieOf(box, blue), 'd20', idx, users)?.id).toBe('gold-polished');
    expect(themeOf(dieOf(box, blue), 'd20', idx, [])).toBeNull();
    expect(themeOf(dieOf(box, { ...blue, labelColor: '#123456' }), 'd20', idx, users)).toBeNull();
  });
});

describe('damage landing', () => {
  const landed = async (landing, role = 'fire', options = {}) => {
    const box = board();
    const dice = dieOf(box, dsnAppearance(theme('galaxy-nebula')).global);
    dice.die.role = role;
    const voices = { effectSound: (s) => `fx/${s.builtin}.ogg` };
    const Landing = landingClass(DiceSFX, { voices, landing });
    const sfx = new Landing(box, dice, options);
    const play = vi.spyOn(sfx, 'playSound');
    return { played: await sfx.play(options), sounds: play.mock.calls.map((c) => c[0]), sfx };
  };

  it('plays the landing of the look the type wears', async () => {
    const landing = vi.fn(() => ({ effect: { id: 'embers' }, sound: 'blaze' }));
    const { sounds, sfx } = await landed(landing, 'fire', { type: 'fire' });
    expect(landing).toHaveBeenCalledWith('fire');
    expect(sounds).toEqual(['fx/blaze.ogg']);
    sfx.destroy();
  });

  it('plays nothing when an add-on theme dresses the type, and reads ice as cold', async () => {
    const landing = vi.fn(() => null);
    const { played, sounds } = await landed(landing, 'ice');
    expect(landing).toHaveBeenCalledWith('cold');
    expect(played).toBe(false);
    expect(sounds).toEqual([]);
  });
});
