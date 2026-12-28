import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeAppearance } from '../../src/look/appearance.js';
import {
  dsnAppearance,
  forgetLooks,
  sizeOnlyLook,
  useFontOffset,
} from '../../src/v2/themes/dsn-look.js';
import { themeInUse, wears } from '../../src/v2/themes/apply.js';
import {
  colorsetOf,
  createShifts,
  registerShifts,
  savedAppearance,
  SHIFT_CATEGORY,
  shiftColorsetId,
  themeColorsets,
} from '../../src/v2/themes/shift.js';

const theme = (id, numbers, extra = {}) => ({
  id,
  name: `Theme ${id}`,
  appearance: normalizeAppearance({ numbers }),
  ...extra,
});

describe('themes with shifted numbers', () => {
  beforeEach(() => {
    useFontOffset(true);
    forgetLooks();
  });
  afterEach(() => {
    useFontOffset(false);
    forgetLooks();
  });

  it('makes a visible Dicer colorset that carries the look', () => {
    const t = theme('user.abc.my theme', { offsetY: 0.2 });
    const { sets, ids } = themeColorsets(t);
    expect(sets).toHaveLength(1);
    const [set] = sets;
    const look = dsnAppearance(t).global;
    expect(set.name).toBe('dicer.user.abc.my-theme');
    expect(ids.global).toBe(set.name);
    expect(set).toMatchObject({
      category: SHIFT_CATEGORY,
      description: 'Theme user.abc.my theme',
      foreground: look.labelColor,
      background: look.diceColor,
      material: look.material,
      font: look.font,
      fontOffset: look.fontOffset,
    });
    expect(set).not.toHaveProperty('visibility');
    expect(set.fontOffset).toBeCloseTo(-0.232, 3);
  });

  it('leaves centred themes and old Dice So Nice alone', () => {
    expect(themeColorsets(theme('c', { offsetY: 0 })).sets).toEqual([]);
    useFontOffset(false);
    forgetLooks();
    const t = theme('s', { offsetY: 0.2 });
    expect(themeColorsets(t).sets).toEqual([]);
    expect(savedAppearance(t)).toEqual(dsnAppearance(t));
  });

  it('saves the colorset with an explicit material, ink and font', () => {
    const t = theme('s', { offsetY: 0.2 });
    const saved = savedAppearance(t).global;
    const look = dsnAppearance(t).global;
    expect(saved.colorset).toBe(shiftColorsetId('s'));
    expect(saved.material).toBe(look.material);
    expect(saved.font).toBe(look.font);
    expect(saved.labelInk).toBeTruthy();
    expect(saved.materialSettings).toEqual(look.materialSettings);
  });

  it('shares the colorset with die types that look the same, and gives others their own', () => {
    const t = theme(
      'p',
      { offsetY: 0.2 },
      {
        perType: {
          d20: normalizeAppearance({ numbers: { offsetY: 0.2 }, body: { color: '#ff0000' } }),
        },
      },
    );
    const { sets, ids } = themeColorsets(t);
    expect(ids.global).toBe('dicer.p');
    expect(ids.d20).toBe('dicer.p.d20');
    expect(sets.map((s) => s.name)).toEqual(['dicer.p', 'dicer.p.d20']);
    expect(sets[1].description).toBe('Theme p (d20)');
  });

  it('still knows the theme a player wears through its colorset', () => {
    const shiftedTheme = theme('s', { offsetY: 0.2 });
    const centred = theme('c', { offsetY: 0 });
    const mine = savedAppearance(shiftedTheme);
    expect(themeInUse(mine, [centred, shiftedTheme])).toBe('s');
    expect(wears(shiftedTheme, mine)).toBe(true);
    expect(themeInUse(savedAppearance(centred), [shiftedTheme, centred])).toBe('c');
  });

  it('does not take a look with another material for the theme', () => {
    const t = theme('s', { offsetY: 0.2 });
    const mine = savedAppearance(t);
    mine.global = { ...mine.global, material: 'glass' };
    expect(themeInUse(mine, [t])).toBe(null);
  });

  it('keeps the offset on dice whose numbers are resized at roll time', () => {
    const look = dsnAppearance(theme('s', { offsetY: 0.2 })).global;
    const sized = sizeOnlyLook(look, 'd20');
    expect(sized.font).toMatch(/dicer-size-/);
    expect(sized.fontOffset).toBe(look.fontOffset);
  });

  it('adds each colorset once, and again when it changes', async () => {
    const addColorset = vi.fn(() => Promise.resolve());
    const shifts = createShifts({ addColorset });
    const t = theme('s', { offsetY: 0.2 });
    await shifts.themes([t]);
    await shifts.themes([t]);
    expect(addColorset).toHaveBeenCalledTimes(1);
    await shifts.themes([theme('s', { offsetY: -0.2 })]);
    expect(addColorset).toHaveBeenCalledTimes(2);
  });

  it('rebuilds a worn colorset whose theme is gone from the saved look', async () => {
    const addColorset = vi.fn(() => Promise.resolve());
    const shifts = createShifts({ addColorset });
    const worn = savedAppearance(theme('gone', { offsetY: 0.2 }));
    const user = { getFlag: () => worn };
    await shifts.table([], [user]);
    expect(addColorset).toHaveBeenCalledTimes(1);
    expect(addColorset.mock.calls[0][0]).toMatchObject({
      name: 'dicer.gone',
      fontOffset: worn.global.fontOffset,
      foreground: worn.global.labelColor,
    });
    expect(colorsetOf({ labelColor: '#fff' }, 'x', 'x')).toBe(null);
  });

  it('follows theme and appearance changes', async () => {
    const addColorset = vi.fn(() => Promise.resolve());
    const on = {};
    const hooks = { on: (name, fn) => (on[name] = fn) };
    let list = [];
    const { ready } = registerShifts(
      { addColorset },
      { hooks, themes: () => list, users: () => [] },
    );
    await ready;
    expect(addColorset).not.toHaveBeenCalled();
    list = [theme('s', { offsetY: 0.2 })];
    on['dicer.themesChanged']();
    await Promise.resolve();
    expect(addColorset).toHaveBeenCalledTimes(1);
    const worn = savedAppearance(theme('w', { offsetY: 0.1 }));
    on.updateUser({ getFlag: () => worn }, { flags: { 'dice-so-nice': { appearance: worn } } });
    await Promise.resolve();
    expect(addColorset).toHaveBeenCalledTimes(2);
    list = [theme('s', { offsetY: 0.3 })];
    on.updateSetting({ key: 'dicer.worldThemes' });
    await Promise.resolve();
    expect(addColorset).toHaveBeenCalledTimes(3);
  });

  it('does not break on a colorset nobody can read', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const shifts = createShifts({ addColorset: () => Promise.reject(new Error('no')) });
    await shifts.themes([theme('s', { offsetY: 0.2 })]);
    await shifts.themes([{ id: 'bad' }]);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
