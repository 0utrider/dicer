import { afterEach, describe, expect, it } from 'vitest';
import { normalizeAppearance } from '../../src/look/appearance.js';
import { dsnLook, fontOffsetOf, useFontOffset } from '../../src/v2/themes/dsn-look.js';
import { themeInUse } from '../../src/v2/themes/apply.js';

const look = (numbers) => normalizeAppearance({ numbers });

describe('vertical position of the numbers', () => {
  afterEach(() => useFontOffset(false));

  it('is left out on a Dice So Nice without font offsets', () => {
    useFontOffset(false);
    expect(fontOffsetOf({ offsetY: 0.2, size: 1 })).toBe(0);
    expect(dsnLook(look({ offsetY: 0.2 }))).not.toHaveProperty('fontOffset');
  });

  it('turns face units up into a share of the font size down', () => {
    useFontOffset(true);
    expect(fontOffsetOf({ offsetY: 0.1, size: 1 })).toBeCloseTo(-0.116, 3);
    expect(fontOffsetOf({ offsetY: -0.1, size: 1 })).toBeCloseTo(0.116, 3);
    expect(fontOffsetOf({ offsetY: 0.1, size: 2 })).toBeCloseTo(-0.058, 3);
    expect(dsnLook(look({ offsetY: 0.1 })).fontOffset).toBeCloseTo(-0.116, 3);
  });

  it('adds nothing for centred numbers', () => {
    useFontOffset(true);
    expect(dsnLook(look({ offsetY: 0 }))).not.toHaveProperty('fontOffset');
  });

  it('reports whether the setting changed', () => {
    expect(useFontOffset(true)).toBe(true);
    expect(useFontOffset(true)).toBe(false);
  });

  it('keeps a saved look without an offset matching a centred theme', () => {
    useFontOffset(true);
    const theme = { id: 't', appearance: look({ offsetY: 0 }) };
    const shifted = { id: 's', appearance: look({ offsetY: 0.2 }) };
    const mine = { global: { ...dsnLook(theme.appearance) } };
    expect(themeInUse(mine, [shifted, theme])).toBe('t');
  });
});
