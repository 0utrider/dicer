import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { BODY_TYPES, createBodyMaterial } from '../../src/v2/materials/bodies.js';
import { createResinMaterial, RESIN_TYPES } from '../../src/v2/materials/resin.js';
import { matching, themeInUse, useTheme } from '../../src/v2/themes/browser.js';
import {
  dsnAppearance,
  dsnLook,
  INK_GLOW,
  materialSettingsOf,
} from '../../src/v2/themes/dsn-look.js';
import { pictureQueue, pictureSize, themePicture } from '../../src/v2/themes/pictures.js';
import { DiceMaterial } from '../helpers/dsn-api.js';

const theme = (id) => BUILTIN_THEMES.find((t) => t.id === id);
const MATERIALS = new Map(
  [
    ...BODY_TYPES.map((t) => createBodyMaterial(DiceMaterial, t)),
    ...RESIN_TYPES.map((t) => createResinMaterial(DiceMaterial, t)),
  ].map((m) => [m.id, m]),
);

describe('v2 themes as DsN looks (DsN 5.9)', () => {
  it('sets every field of a DsN appearance part, so a theme never mixes with the player`s look', () => {
    for (const t of BUILTIN_THEMES)
      for (const part of Object.values(dsnAppearance(t))) {
        expect(
          Object.keys(part)
            .filter(
              (k) => !['labelInk', 'labelInkSettings', 'labelRelief', 'fontScale', 'outlineWidth'].includes(k),
            )
            .sort(),
        ).toEqual([
          'colorset',
          'diceColor',
          'edgeColor',
          'font',
          'labelColor',
          'material',
          'materialSettings',
          'outlineColor',
          'system',
          'texture',
        ]);
        expect(part.colorset).toBe('custom');
        expect(part.diceColor).toMatch(/^#[0-9a-f]{6}$/);
        expect(part.labelColor).toMatch(/^#[0-9a-f]{6}$/);
      }
  });

  it('gives every built-in theme a registered Dicer material, with settings that material has', () => {
    for (const t of BUILTIN_THEMES)
      for (const part of Object.values(dsnAppearance(t))) {
        const material = MATERIALS.get(part.material);
        expect(material, `${t.id}: ${part.material}`).toBeDefined();
        const known = Object.fromEntries(material.settings.map((s) => [s.id, s]));
        for (const [id, value] of Object.entries(part.materialSettings)) {
          expect(known[id], `${t.id}: ${part.material} has no setting ${id}`).toBeDefined();
          if (known[id].options)
            expect(Object.keys(known[id].options), `${t.id}: ${id}`).toContain(value);
          if (known[id].type === 'range') expect(value).toBeGreaterThanOrEqual(0);
        }
      }
  });

  it('maps the body, its style and its inside', () => {
    expect(dsnLook(theme('verdant').appearance)).toMatchObject({
      material: 'dicer.body-gem',
      diceColor: '#1f8a5a',
      materialSettings: { preset: 'malachite', color2: '#0a3a24' },
    });
    const storm = materialSettingsOf(theme('stormcaller').appearance);
    expect(storm).toMatchObject({
      inside: 'nebula',
      insideColor: '#6cf0ff',
      insideColor2: '#7a5cff',
      density: 70,
      roughness: 4,
    });
    expect(materialSettingsOf(theme('olympus-heights').appearance)).toMatchObject({
      finish: 'patina',
      roughness: 47,
    });
    expect(materialSettingsOf(theme('silver-brushed').appearance).finish).toBe('brushed');
    expect(dsnLook(theme('jelly-belly').appearance).material).toBe('dicer.body-jelly');
  });

  it('gives a theme`s own die types their part', () => {
    const a = dsnAppearance(theme('celestial'));
    expect(a.global.material).toBe('dicer.body-pearl');
    expect(a.d20).toMatchObject({
      material: 'dicer.body-resin',
      diceColor: '#0a1030',
      materialSettings: { inside: 'shape', extra: 'glitter' },
    });
    expect(Object.keys(dsnAppearance(theme('obsidian')))).toEqual(['global']);
  });
});

describe('v2 theme pictures (DsN 5.9)', () => {
  it('asks DsN for the die in the theme`s look, at the screen`s pixel size', async () => {
    const dice3d = { renderDieImage: vi.fn(async () => 'data:image/webp;base64,AAAA') };
    expect(pictureSize(96, 1.5)).toBe(144);
    expect(await themePicture(theme('verdant'), 'd12', 96, dice3d)).toBe(
      'data:image/webp;base64,AAAA',
    );
    expect(dice3d.renderDieImage).toHaveBeenCalledWith('d12', dsnAppearance(theme('verdant')), {
      size: pictureSize(96),
    });
  });

  it('has no picture when the 3D dice are hidden or DsN fails, without throwing', async () => {
    expect(
      await themePicture(theme('verdant'), 'd20', 96, { renderDieImage: async () => null }),
    ).toBeNull();
    expect(await themePicture(theme('verdant'), 'd20', 96, {})).toBeNull();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      await themePicture(theme('verdant'), 'd20', 96, {
        renderDieImage: async () => {
          throw new Error('empty die picture');
        },
      }),
    ).toBeNull();
    warn.mockRestore();
  });

  it('draws a list one picture at a time, in order, and stops between two pictures', async () => {
    const asked = [];
    let release;
    const picture = (t, die) => {
      asked.push(`${t}:${die}`);
      return new Promise((r) => (release = () => r(`url-${t}`)));
    };
    const shown = [];
    const stop = pictureQueue(
      [
        ['a', 'd20', 96],
        ['b', 'd20', 96],
        ['c', 'd20', 96],
      ],
      (job, url) => shown.push(url),
      picture,
    );
    await Promise.resolve();
    expect(asked).toEqual(['a:d20']);
    release();
    await new Promise((r) => setTimeout(r));
    expect(shown).toEqual(['url-a']);
    expect(asked).toEqual(['a:d20', 'b:d20']);
    stop();
    release();
    await new Promise((r) => setTimeout(r));
    expect(shown).toEqual(['url-a']);
    expect(asked).toEqual(['a:d20', 'b:d20']);
  });
});

describe('v2 theme browser', () => {
  const user = () => {
    const flags = {};
    return {
      id: 'u1',
      flags,
      getFlag: (scope, key) => flags[`${scope}.${key}`],
      setFlag: vi.fn(async (scope, key, value) => void (flags[`${scope}.${key}`] = value)),
      unsetFlag: vi.fn(async (scope, key) => void delete flags[`${scope}.${key}`]),
    };
  };

  it('saves a theme as the player`s DsN look, as DsN`s own window does', async () => {
    const u = user();
    u.flags['dice-so-nice.appearance'] = {
      global: { material: 'metal' },
      d6: { colorset: 'fire' },
    };
    u.flags['dice-so-nice.saved'] = { appearance: false, sfx: true };
    const socket = { emit: vi.fn() };
    await useTheme(theme('verdant'), u, socket);
    expect(u.unsetFlag).toHaveBeenCalledWith('dice-so-nice', 'appearance');
    expect(u.flags['dice-so-nice.appearance']).toEqual(dsnAppearance(theme('verdant')));
    expect(u.flags['dice-so-nice.saved']).toEqual({ appearance: true, sfx: true });
    expect(socket.emit).toHaveBeenCalledWith('module.dice-so-nice', { type: 'update', user: 'u1' });
  });

  it('knows which theme the player uses, until they change their look', async () => {
    const u = user();
    expect(themeInUse(u.getFlag('dice-so-nice', 'appearance'))).toBeNull();
    await useTheme(theme('celestial'), u, null);
    const saved = JSON.parse(JSON.stringify(u.getFlag('dice-so-nice', 'appearance')));
    expect(themeInUse(saved)).toBe('celestial');
    saved.global.diceColor = '#123456';
    expect(themeInUse(saved)).toBeNull();
  });

  it('still knows the theme after DsN`s settings window saves the look again', () => {
    const saved = {
      global: {
        labelColor: '#b38723',
        diceColor: '#f2eff6',
        outlineColor: 'none',
        edgeColor: '#f2eff6',
        texture: 'none',
        material: 'dicer.body-pearl',
        font: 'Dicer Serif',
        colorset: 'custom',
        system: 'rounded',
        labelInk: 'metal',
        materialSettings: {
          color2: '#b9d4f2',
          roughness: 25,
          hollow: false,
          noNumbers: false,
          glowColor: '#ffffff',
          glowIntensity: 0,
          strip: 'body',
          stripColor: '#ffffff',
          stripStrength: 100,
          stripWidth: 10,
        },
      },
      d20: {
        system: 'rounded',
        colorset: 'custom',
        texture: 'none',
        material: 'dicer.body-resin',
        font: 'Dicer Serif',
        labelColor: '#f2f4f8',
        labelColorSelector: '#f2f4f8',
        diceColor: '#0a1030',
        diceColorSelector: '#0a1030',
        outlineColor: 'none',
        outlineColorSelector: 'none',
        edgeColor: '#0a1030',
        edgeColorSelector: '#0a1030',
        labelInk: 'metal',
        materialSettings: {
          inside: 'shape',
          insideColor: '#ffd24a',
          irisColor: '#8a4dff',
          insideColor2: '#fff3c4',
          density: 60,
          motion: true,
          shape: 'star',
          inclusion: 'flower',
          bubble: false,
          sand: false,
          extra: 'glitter',
          extraColor: '#ffffff',
          extraDensity: 50,
          roughness: 5,
          hollow: false,
          noNumbers: false,
          glowColor: '#ffffff',
          glowIntensity: 0,
          strip: 'body',
          stripColor: '#ffffff',
          stripStrength: 100,
          stripWidth: 10,
        },
      },
    };
    expect(themeInUse(saved)).toBe('celestial');
    const quiet = structuredClone(saved);
    quiet.global.materialSettings.reactions = false;
    expect(themeInUse(quiet)).toBe('celestial');
    const changed = JSON.parse(JSON.stringify(saved));
    changed.d20.materialSettings.stripWidth = 20;
    expect(themeInUse(changed)).toBeNull();
    const relief = JSON.parse(JSON.stringify(saved));
    relief.global.labelRelief = false;
    expect(themeInUse(relief)).toBeNull();
    const inked = JSON.parse(JSON.stringify(saved));
    inked.d20.labelInk = 'holographic';
    expect(themeInUse(inked)).toBeNull();
    const unset = JSON.parse(JSON.stringify(saved));
    unset.global.outlineWidth = 1;
    expect(themeInUse(unset)).toBe('celestial');
    const wide = JSON.parse(JSON.stringify(saved));
    wide.global.outlineWidth = 2;
    expect(themeInUse(wide)).toBeNull();
    const extra = JSON.parse(JSON.stringify(saved));
    extra.d6 = extra.global;
    expect(themeInUse(extra)).toBeNull();
  });

  it('keeps a theme with no ink in use when DsN saves its ink as auto', () => {
    const t = BUILTIN_THEMES.find((x) => x.id === 'against-the-grain');
    const look = dsnAppearance(t);
    expect('labelInk' in look.global).toBe(false);
    const saved = JSON.parse(JSON.stringify(look));
    saved.global.labelInk = 'auto';
    expect(themeInUse(saved)).toBe(t.id);
    saved.global.labelInk = 'dicer.enamel';
    expect(themeInUse(saved)).toBeNull();
  });

  it('compares a glowing theme`s ink strength, with DsN`s default 1', () => {
    const edge = BUILTIN_THEMES.find((x) => x.id === 'edgelight');
    const at1 = {
      ...edge.appearance,
      numbers: { ...edge.appearance.numbers, inkGlow: 1 / INK_GLOW },
    };
    const t = { ...edge, appearance: at1 };
    const saved = JSON.parse(JSON.stringify(dsnAppearance(t)));
    expect(themeInUse(saved, [t])).toBe(t.id);
    delete saved.global.labelInkSettings;
    expect(themeInUse(saved, [t])).toBe(t.id);
    const plain = JSON.parse(JSON.stringify(dsnAppearance(edge)));
    delete plain.global.labelInkSettings;
    expect(themeInUse(plain, [edge])).toBeNull();
    saved.global.labelInkSettings = { strength: 2 };
    expect(themeInUse(saved)).toBeNull();
    const other = JSON.parse(
      JSON.stringify(dsnAppearance(BUILTIN_THEMES.find((x) => x.id === 'gold-polished'))),
    );
    other.global.labelInkSettings = {};
    expect(themeInUse(other)).toBe('gold-polished');
  });

  it('searches by name', () => {
    expect(matching(BUILTIN_THEMES, '  ').length).toBe(BUILTIN_THEMES.length);
    expect(matching(BUILTIN_THEMES, 'MOON').map((t) => t.id)).toEqual(['pearl-moon', 'blood-moon']);
  });
});

describe('v2 number size and pip, coin dice', () => {
  it('scales every die`s numbers by the theme`s number size, from Dicer 1`s sizes', async () => {
    const { fontScaleOf, FONT_SCALE } = await import('../../src/v2/themes/dsn-look.js');
    expect(fontScaleOf(1)).toEqual(fontScaleOf(undefined));
    expect(fontScaleOf(1).d6).toBe(FONT_SCALE.d6);
    expect(fontScaleOf(1).d12).toBe(FONT_SCALE.d12);
    expect(fontScaleOf(1).d20).toBe(0.76);
    expect(fontScaleOf(1).d8).toBe(0.704);
    expect(fontScaleOf(1).d10).toBe(0.75);
    expect(fontScaleOf(1).d100).toBe(0.563);
    const big = fontScaleOf(1.2);
    expect(big.d20).toBe(0.912);
    expect(big.d6).toBe(1.56);
    expect(Object.keys(big)).toEqual(Object.keys(FONT_SCALE));
  });

  it('knows a theme with bigger numbers is in use, also once Dice So Nice drops the size, and not once the sizes differ', () => {
    const theme = BUILTIN_THEMES.find((t) => t.appearance.numbers.size !== 1);
    const look = dsnAppearance(theme);
    expect(look.global.fontScale).toBeDefined();
    expect(themeInUse(look, [theme])).toBe(theme.id);
    const plain = structuredClone(look);
    for (const part of Object.values(plain)) delete part.fontScale;
    expect(themeInUse(plain, [theme])).toBe(theme.id);
    const other = structuredClone(look);
    for (const part of Object.values(other)) part.fontScale = { ...part.fontScale, d20: 0.4 };
    expect(themeInUse(other, [theme])).toBeNull();
  });

  it('wears the pip d6 and coin d2 dice systems of the themes that use them', () => {
    const theme = structuredClone(BUILTIN_THEMES[0]);
    theme.id = 'pips-test';
    theme.appearance.numbers.pips = true;
    theme.appearance.numbers.coin = 'sun-moon';
    const look = dsnAppearance(theme);
    expect(look.d6.system).toMatch(/^dicer-pips-/);
    expect(look.d2.system).toMatch(/^dicer-coin-sun-moon-/);
    expect(look.global.system).not.toMatch(/^dicer-/);
  });

  it('adds the pip and coin dice systems once, with glyph labels from the icon font', async () => {
    const { registerIconSystems, pipLabels, coinLabels } =
      await import('../../src/v2/themes/icons.js');
    const theme = structuredClone(BUILTIN_THEMES[0]);
    theme.appearance.numbers.pips = true;
    theme.appearance.numbers.coin = 'heads-tails';
    const presets = [];
    const dice3d = { addSystem: vi.fn(), addDicePreset: (p) => presets.push(p) };
    class DiceSystem {
      constructor(id, name) {
        Object.assign(this, { id, name });
      }
    }
    const ids = registerIconSystems(dice3d, DiceSystem, [theme], (k) => k);
    expect(registerIconSystems(dice3d, DiceSystem, [theme], (k) => k)).toEqual([]);
    const pips = presets.find((p) => p.type === 'd6');
    const coin = presets.find((p) => p.type === 'd2');
    expect(pips.labels).toEqual(pipLabels());
    expect(pips.labels.map((c) => c.charCodeAt(0))).toEqual([
      0xe010, 0xe011, 0xe012, 0xe013, 0xe014, 0xe015,
    ]);
    expect(coin.labels).toEqual(coinLabels({ coin: 'heads-tails' }));
    expect(pips.font).toMatch(/Dicer Icons$/);
    expect(ids.some((id) => id.startsWith('dicer-pips-'))).toBe(true);
  });
});

describe('v2 bold numbers', () => {
  const base = () =>
    structuredClone(BUILTIN_THEMES.find((t) => t.appearance.body.type !== 'resin').appearance);

  it('thickens the numbers with an outline in their own colour, by the theme`s weight', () => {
    const a = base();
    a.numbers.weight = 1;
    delete a.numbers.outline;
    a.numbers.fill = 'paint';
    const look = dsnLook(a);
    expect(look.outlineColor).toBe(look.labelColor);
    expect(look.outlineWidth).toBe(0.6);
  });

  it('keeps thin numbers as they are, and leaves an outlined theme`s outline alone', () => {
    const a = base();
    a.numbers.weight = -0.5;
    delete a.numbers.outline;
    a.numbers.fill = 'paint';
    expect(dsnLook(a).outlineColor).toBe('none');
    a.numbers.weight = 1;
    a.numbers.outline = '#000000';
    a.numbers.outlineWidth = 0.8;
    expect(dsnLook(a).outlineColor).toBe('#000000');
  });
});
