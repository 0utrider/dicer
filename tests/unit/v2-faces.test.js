import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { normalizeAppearance } from '../../src/look/appearance.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import {
  asDsnLabel,
  dsnLabels,
  faceLabels,
  facePackOf,
  pictureSizeOf,
  PICTURE_SIZE,
  rasterisePicture,
  registerFaceSystems,
} from '../../src/v2/themes/faces.js';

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

  it('keeps the numbers for files that are not pictures, and a coin needs both its sides', () => {
    expect(faceLabels('d6', { 6: 'art/six.txt' })).toBeNull();
    expect(faceLabels('d6', { 6: 'art/six.svg' }).at(-1)).toBe('art/six.svg');
    expect(faceLabels('d6', { 6: 'art/six.avif?v=2' }).at(-1)).toBe('art/six.avif?v=2');
    expect(faceLabels('d6', { 6: 'sheet.png#xywh=0,0,64,64' }).at(-1)).toBe(
      'sheet.png#xywh=0,0,64,64',
    );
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

  it('hands Dice So Nice the pictures it draws as they are, and rasterises the others', async () => {
    const plain = ['1', 'a.png', 'b.webp'];
    expect(dsnLabels('d6', plain, vi.fn())).toBe(plain);
    const rasterise = vi.fn(async (url) => asDsnLabel(`data:image/png;base64,${url.length}`));
    const out = await dsnLabels(
      'd6',
      ['1', 'a.svg', 'b.png?v=1', 'c.png#xywh=0,0,8,8', 'd.avif', 'e.png'],
      rasterise,
    );
    expect(rasterise.mock.calls.map(([u]) => u)).toEqual([
      'a.svg',
      'b.png?v=1',
      'c.png#xywh=0,0,8,8',
      'd.avif',
    ]);
    for (const l of out.slice(1, 5)) expect(l).toMatch(/^data:image\/png;base64,\d+#\.png$/);
    expect(out.at(-1)).toBe('e.png');
    for (const l of out.slice(1, 5)) expect(l).toMatch(/\.(png|jpg|jpeg|gif|webp)$/i);
  });

  it('shows the number on a face whose picture does not load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const out = await dsnLabels('d10', [...'123456789'.split(''), 'x.svg'], () =>
      Promise.reject(new Error('no')),
    );
    expect(out.at(-1)).toBe('0');
    warn.mockRestore();
  });

  it('sizes a picture: an atlas frame at its own size, an svg at a sharp size, others as they are', () => {
    expect(pictureSizeOf('a.png', 300, 200, [0, 0, 64, 32])).toEqual([64, 32]);
    expect(pictureSizeOf('a.png', 300, 200)).toEqual([300, 200]);
    expect(pictureSizeOf('a.svg', 100, 50)).toEqual([PICTURE_SIZE, PICTURE_SIZE / 2]);
    expect(pictureSizeOf('a.svg?x=1', 0, 0)).toEqual([PICTURE_SIZE, PICTURE_SIZE]);
  });

  it('crops an atlas frame out of its sheet', async () => {
    const drawImage = vi.fn();
    const canvas = {
      getContext: () => ({ drawImage }),
      toDataURL: () => 'data:image/png;base64,AAAA',
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    const img = { naturalWidth: 256, naturalHeight: 256 };
    const load = vi.fn(async () => img);
    expect(await rasterisePicture('sheet.png?v=3#xywh=10,20,30,40', load)).toBe(
      'data:image/png;base64,AAAA#.png',
    );
    expect(load).toHaveBeenCalledWith('sheet.png?v=3');
    expect(drawImage).toHaveBeenCalledWith(img, 10, 20, 30, 40, 0, 0, 30, 40);
    expect([canvas.width, canvas.height]).toEqual([30, 40]);
    await rasterisePicture('icon.svg', async () => ({ naturalWidth: 24, naturalHeight: 24 }));
    expect([canvas.width, canvas.height]).toEqual([PICTURE_SIZE, PICTURE_SIZE]);
    vi.unstubAllGlobals();
  });

  it('adds a die`s preset once its pictures are rasterised', async () => {
    const theme = themed({ d20: { 20: 'art/crit.svg' } });
    const presets = [];
    const dice3d = { addSystem: vi.fn(), addDicePreset: (p) => presets.push(p) };
    const ids = registerFaceSystems(
      dice3d,
      DiceSystem,
      [theme],
      (k) => k,
      async () => asDsnLabel('data:image/png;base64,QQ'),
    );
    expect(ids).toHaveLength(1);
    expect(presets).toEqual([]);
    await new Promise((r) => setTimeout(r, 0));
    expect(presets[0].labels[19]).toBe('data:image/png;base64,QQ#.png');
    expect(presets[0].system).toBe(ids[0]);
  });
});
