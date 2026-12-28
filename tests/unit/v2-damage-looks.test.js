import { describe, expect, it, vi } from 'vitest';
import {
  BUILTIN_PREFIX,
  DAMAGE_THEMES,
  LANDING_ID,
  builtinDamageMap,
  builtinDamageTheme,
  createDamageThemes,
  landingLines,
  landingOf,
} from '../../src/v2/themes/damage.js';
import { DAMAGE_THEMES as DAMAGE_THEMES_V1 } from '../../src/effects/damage-themes.js';

const fakeDice3d = () => {
  const roles = new Map([
    ['fire', { id: 'fire', defaults: { global: { colorset: 'fire' } }, customizable: true }],
  ]);
  return {
    roles,
    getRole: (id) => roles.get(id),
    addRole: vi.fn((role) => roles.set(role.id, { ...roles.get(role.id), ...role })),
  };
};

describe('Dicer`s built-in damage looks', () => {
  it('maps every PF2e and dnd5e damage type to a built-in look, untyped left alone', () => {
    const map = builtinDamageMap();
    expect(map.get('fire')).toBe(`${BUILTIN_PREFIX}fire`);
    expect(map.get('void')).toBe(`${BUILTIN_PREFIX}void`);
    expect(map.get('necrotic')).toBe(`${BUILTIN_PREFIX}void`);
    expect(map.get('slashing')).toBe(`${BUILTIN_PREFIX}physical`);
    expect(map.has('untyped')).toBe(false);
  });

  it('builds a theme with the elemental inside for fire, cold and electricity', () => {
    expect(builtinDamageTheme(`${BUILTIN_PREFIX}fire`).appearance.interior.type).toBe('fire');
    expect(builtinDamageTheme(`${BUILTIN_PREFIX}cold`).appearance.interior.type).toBe('frost');
    expect(builtinDamageTheme(`${BUILTIN_PREFIX}acid`).appearance.interior.type).toBe('liquid');
    expect(builtinDamageTheme('fire')).toBeNull();
    expect(builtinDamageTheme(`${BUILTIN_PREFIX}nope`)).toBeNull();
  });

  it('tunes five looks so they read on Dice So Nice as they did in Dicer 1', () => {
    const look = (key) => builtinDamageTheme(`${BUILTIN_PREFIX}${key}`).appearance;
    expect(look('physical').body).toMatchObject({ color: '#b4bbc3', finish: 'polished', roughness: 0.2 });
    expect(look('physical').edges.strip).toMatchObject({ style: 'paint', color: '#4a5057', strength: 0.5 });
    expect(look('vitality').numbers).toMatchObject({ fill: 'gold', color: '#b8892a', contrast: false });
    expect(look('precision').body).toMatchObject({ type: 'marble', color: '#4a0606', color2: '#e31c1c' });
    expect(look('electricity').body.color).toBe('#6a68c8');
    expect(look('electricity').interior.type).toBe('storm');
    expect(look('fire').numbers).toMatchObject({ color: '#fff0c8', outline: '#1a0602' });
    expect(look('acid')).toBe(DAMAGE_THEMES_V1.acid.appearance);
  });

  it('dresses Dice So Nice`s roles and adds a role for a type it lacks', () => {
    const dice3d = fakeDice3d();
    const damage = createDamageThemes(dice3d, {
      find: () => null,
      defaults: new Map([
        ['fire', `${BUILTIN_PREFIX}fire`],
        ['electricity', `${BUILTIN_PREFIX}electricity`],
      ]),
    });
    damage.refresh();
    const fire = dice3d.roles.get('fire');
    expect(fire.customizable).toBe(true);
    expect(fire.defaults.global.colorset).not.toBe('fire');
    const spark = dice3d.roles.get('electricity');
    expect(spark.detectors).toEqual({ types: ['electricity'] });
    expect(spark.optional).toBe(true);
  });

  it('lets an add-on`s look win over the built-in one, and gives it back on null', () => {
    const dice3d = fakeDice3d();
    const own = {
      id: 'mod.fire',
      appearance: builtinDamageTheme(`${BUILTIN_PREFIX}void`).appearance,
    };
    const damage = createDamageThemes(dice3d, {
      find: (id) => (id === 'mod.fire' ? own : null),
      defaults: new Map([['fire', `${BUILTIN_PREFIX}fire`]]),
    });
    damage.refresh();
    const builtIn = structuredClone(dice3d.roles.get('fire').defaults);
    damage.set({ fire: 'mod.fire' });
    expect(dice3d.roles.get('fire').defaults).not.toEqual(builtIn);
    damage.set({ fire: null });
    expect(dice3d.roles.get('fire').defaults).toEqual(builtIn);
  });

  it('lands each type through one Dicer line, cold and ice together', () => {
    const lines = landingLines();
    const fire = lines.filter((l) => l.roles.includes('fire'));
    expect(fire).toEqual([
      {
        id: 'landing-fire',
        diceType: '*',
        roles: ['fire'],
        onResult: ['*'],
        specialEffect: LANDING_ID,
        options: { type: 'fire' },
      },
    ]);
    expect(lines.find((l) => l.roles.includes('ice')).roles).toEqual(['cold', 'ice']);
  });

  it('lands with the effect and sound of the look a type wears, physical types with their own sound', () => {
    DAMAGE_THEMES.clear();
    expect(landingOf('fire')).toEqual({
      effect: expect.objectContaining({ id: 'embers' }),
      sound: 'blaze',
    });
    expect(landingOf('slashing').sound).toBe('hack');
    expect(landingOf('acid').effect.color).toBe('#7dff2a');
  });

  it('lands nothing of Dicer`s when an add-on theme dresses the type (#33)', () => {
    const find = (id) => (id === 'my-module.fire' ? { id, appearance: {} } : null);
    DAMAGE_THEMES.set('fire', 'my-module.fire');
    expect(landingOf('fire', { find })).toBeNull();
    DAMAGE_THEMES.set('fire', 'my-module.not-registered');
    expect(landingOf('fire', { find }).sound).toBe('blaze');
    DAMAGE_THEMES.set('slashing', 'cold');
    expect(landingOf('slashing', { find }).sound).toBe('hack');
    DAMAGE_THEMES.set('fire', `${BUILTIN_PREFIX}cold`);
    expect(landingOf('fire', { find }).effect).toEqual(landingOf('cold', { find }).effect);
    DAMAGE_THEMES.clear();
  });

  it('keeps Dicer`s look for an id that finds no theme, and takes Dicer 1 ids (#34)', () => {
    const dice3d = fakeDice3d();
    const damage = createDamageThemes(dice3d, { find: () => null, defaults: builtinDamageMap() });
    damage.refresh();
    const look = () => JSON.stringify(dice3d.roles.get('fire').defaults);
    const dicer = look();
    damage.set({ fire: 'my-module.not-registered' });
    expect(look()).toBe(dicer);
    damage.set({ fire: 'fire' });
    expect(look()).toBe(dicer);
    damage.set({ fire: 'cold' });
    expect(look()).not.toBe(dicer);
    damage.set({ fire: null });
    expect(look()).toBe(dicer);
    DAMAGE_THEMES.clear();
  });
});
