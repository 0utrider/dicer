import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { normalizeAppearance } from '../../src/look/appearance.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import { faceLabels, facePackOf, registerFaceSystems } from '../../src/v2/themes/faces.js';

function themed(faces) {
  const theme = structuredClone(BUILTIN_THEMES[0]);
  theme.id = 'faces-test';
  theme.name = 'Faces';
  delete theme.perType;
  theme.appearance = normalizeAppearance({ ...theme.appearance, faces });
  return theme;
}

class DiceSystem {
  constructor(id, name) {
    Object.assign(this, { id, name });
  }
}

describe('v2 face images', () => {
  it('shows a picked image on its face and the number on the others', () => {
    expect(faceLabels('d6', { 6: 'art/six.webp' })).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      'art/six.webp',
    ]);
    expect(faceLabels('d10', { 1: 'a.png' }).at(-1)).toBe('0');
    expect(faceLabels('d100', { 100: 'a.png' }).at(-1)).toBe('a.png');
    expect(faceLabels('d100', { 10: 'a.png' }).at(-1)).toBe('00');
  });

  it('keeps the numbers for images Dice So Nice cannot draw, and a coin needs both its sides', () => {
    expect(faceLabels('d6', { 6: 'art/six.svg' })).toBeNull();
    expect(faceLabels('dc', { 1: 'heads.png' })).toBeNull();
    expect(faceLabels('dc', { 0: 't.png', 1: 'h.png' })).toEqual(['t.png', 'h.png']);
    expect(facePackOf(normalizeAppearance({}))).toBeNull();
  });

  it('puts the dice with images on their own dice system, and leaves the others alone', () => {
    const theme = themed({ d20: { 20: 'art/crit.webp', 1: 'art/fumble.png' } });
    const look = dsnAppearance(theme);
    expect(look.d20.system).toMatch(/^dicer-faces-/);
    expect(look.d6).toBeUndefined();
    expect(look.global.system).not.toMatch(/^dicer-faces-/);
  });

  it('adds each face image system once, with a preset for each die that has images', () => {
    const theme = themed({ d20: { 20: 'art/crit.webp' }, d6: { 1: 'art/one.png' } });
    const presets = [];
    const dice3d = { addSystem: vi.fn(), addDicePreset: (p) => presets.push(p) };
    const ids = registerFaceSystems(dice3d, DiceSystem, [theme], (k) => k);
    expect(ids).toHaveLength(1);
    expect(registerFaceSystems(dice3d, DiceSystem, [theme], (k) => k)).toEqual([]);
    expect(presets.map((p) => p.type).sort()).toEqual(['d20', 'd6']);
    expect(presets.find((p) => p.type === 'd20').labels[19]).toBe('art/crit.webp');
    expect(dice3d.addSystem.mock.calls[0][0].name).toBe('DICER.Appearance.Faces.Title: Faces');
    expect(dsnAppearance(theme).d20.system).toBe(ids[0]);
  });
});
