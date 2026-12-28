import { describe, expect, it, vi } from 'vitest';
import {
  BUILTIN_PREFIX,
  builtinDamageMap,
  builtinDamageTheme,
  createDamageThemes,
  landingLines,
} from '../../src/v2/themes/damage.js';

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

  it('lands each type with its effect and sound, physical types with their own sound', () => {
    const lines = landingLines();
    const fire = lines.filter((l) => l.roles.includes('fire'));
    expect(fire.map((l) => l.specialEffect)).toEqual(['Dicer.embers', 'PlaySoundCustom']);
    expect(fire[1].options.path).toMatch(/fx\/blaze\.ogg$/);
    const cold = lines.find((l) => l.roles.includes('ice'));
    expect(cold.roles).toEqual(['cold', 'ice']);
    const slash = lines.filter((l) => l.roles.includes('slashing'));
    expect(slash).toHaveLength(1);
    expect(slash[0].options.path).toMatch(/fx\/hack\.ogg$/);
    const acid = lines.find((l) => l.roles.includes('acid') && l.specialEffect === 'Dicer.smoke');
    expect(acid.options.color).toBe('#7dff2a');
  });
});
