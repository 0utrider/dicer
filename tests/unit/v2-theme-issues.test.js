import { describe, expect, it, vi } from 'vitest';
import { normalizeAppearance } from '../../src/look/appearance.js';
import { lostScale, wears } from '../../src/v2/themes/apply.js';
import { dressRoll, roleSlot } from '../../src/v2/themes/actors.js';
import { registerThemeSettings } from '../../src/v2/themes/choice.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';

const DSN = 'dice-so-nice';
const doc = (id, flags = {}) => ({ id, getFlag: (scope, key) => flags[scope]?.[key] });

describe('issue 29: one user changing their theme', () => {
  it('ignores theme changes made by another user', () => {
    const registered = {};
    const settings = {
      register: (mod, key, def) => (registered[key] = def),
      get: () => 'some.theme',
    };
    const choice = { onSetting: vi.fn() };
    globalThis.game = { user: { id: 'me' } };
    registerThemeSettings(choice, settings);
    registered.theme.onChange('some.theme', {}, 'someone-else');
    expect(choice.onSetting).not.toHaveBeenCalled();
    registered.theme.onChange('some.theme', {}, 'me');
    expect(choice.onSetting).toHaveBeenCalledWith('some.theme');
    delete globalThis.game;
  });
});

describe('issue 30: saving 3D Dice Settings keeps the worn theme', () => {
  const theme = BUILTIN_THEMES.find((t) => t.appearance.numbers.size !== 1);

  it('still wears the theme when the number size was dropped, and gives it back', () => {
    const look = dsnAppearance(theme);
    const saved = structuredClone(look);
    for (const part of Object.values(saved)) delete part.fontScale;
    expect(wears(theme, saved)).toBe(true);
    const patch = lostScale(theme, saved);
    expect(patch.global.fontScale).toEqual(look.global.fontScale);
    expect(lostScale(theme, look)).toBeNull();
  });
});

describe('issue 31: number size on dice with a role', () => {
  const dice3dFor = (roles) => ({
    getRole: (id) => roles[id],
    DiceFactory: { detectRole: ({ options }) => options.flavor ?? 'basic' },
  });
  const worn = doc('u1', {
    [DSN]: { appearance: { global: { fontScale: { d20: 0.65, d6: 0.845 } } } },
  });

  it('uses the role look first, then the player look for that role', () => {
    const dice3d = dice3dFor({
      fire: { customizable: true, defaults: { global: { fontScale: { d6: 1.3 } } } },
    });
    expect(roleSlot('fire', 'd6', { dice3d, world: {} }).fontScale.d6).toBe(1.3);
    const player = doc('u1', {
      [DSN]: { roleAppearance: { fire: { d6: { fontScale: { d6: 0.65 } } } } },
    });
    expect(roleSlot('fire', 'd6', { dice3d, user: player, world: {} }).fontScale.d6).toBe(0.65);
    expect(roleSlot('basic', 'd6', { dice3d, world: {} })).toBeNull();
  });

  it('sizes damage dice from their role look, and from the worn look when the role has none', () => {
    const dice3d = dice3dFor({
      fire: { defaults: { global: { fontScale: { d6: 0.975 } } } },
      acid: { defaults: {} },
    });
    const die = (flavor) => ({ faces: 6, denomination: 'd6', options: { flavor } });
    const dice = [die('fire'), die('acid')];
    globalThis.game = { settings: { get: () => ({}) } };
    dressRoll(null, { roll: { dice }, user: worn }, { dice3d });
    delete globalThis.game;
    expect(dice.map((d) => d.options.appearance?.dieFontScale)).toEqual([75, 65]);
  });
});

describe('issue 32: theme numbers outside their limits', () => {
  it('go to the nearest limit', () => {
    const size = (v) => normalizeAppearance({ numbers: { size: v } }).numbers.size;
    expect([0.5, 0.6, 1.4, 1.6].map(size)).toEqual([0.6, 0.6, 1.4, 1.4]);
  });
});
