// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { browserContext, removeTheme } from '../../src/v2/themes/browser.js';
import { dsnAppearance, sizedRollLook } from '../../src/v2/themes/dsn-look.js';
import {
  editorServices,
  lookRoll,
  lookSystems,
  picturePreview,
  throwLook,
} from '../../src/v2/themes/editor.js';
import { iconSystemId } from '../../src/v2/themes/icons.js';

class FakeRoll {
  constructor(formula) {
    this.formula = formula;
    this.dice = formula.split(' + ').map((t) => ({ faces: Number(t.slice(2)), options: {} }));
  }
  async evaluate() {
    return this;
  }
}

const theme = BUILTIN_THEMES.find((t) => t.perType?.d20) ?? BUILTIN_THEMES[0];

describe('v2 theme editor', () => {
  it('throws one of each die in the edited look, each with its die type`s look', async () => {
    const showForRoll = vi.fn();
    const user = { id: 'me' };
    expect(
      await throwLook(theme, { game: { dice3d: { showForRoll }, user }, Roll: FakeRoll }),
    ).toBe(true);
    const [roll, who, synced] = showForRoll.mock.calls[0];
    expect(roll.formula).toBe('1d4 + 1d6 + 1d8 + 1d10 + 1d12 + 1d20');
    const look = dsnAppearance(theme);
    const d20 = roll.dice.find((d) => d.faces === 20);
    expect(d20.options.appearance).toEqual(
      sizedRollLook({ ...look.global, ...look.d20, colorset: 'custom' }, 'd20'),
    );
    expect(d20.options.appearance.labelInk).toBeDefined();
    expect(d20.options.appearance.background).toBe(look.d20?.diceColor ?? look.global.diceColor);
    expect(d20.options.appearance).not.toHaveProperty('diceColor');
    expect([who, synced]).toEqual([user, false]);
    expect(await throwLook(theme, { game: {}, Roll: FakeRoll })).toBe(false);
    expect(lookRoll(theme, FakeRoll).roll.dice).toHaveLength(6);
  });

  it('throws the numbers at the size of the look, and never the ink of the player`s own dice', async () => {
    const showForRoll = vi.fn();
    const small = structuredClone(theme);
    small.appearance.numbers = { ...small.appearance.numbers, size: 0.65 };
    delete small.perType;
    await throwLook(small, { game: { dice3d: { showForRoll }, user: {} }, Roll: FakeRoll });
    const [roll] = showForRoll.mock.calls[0];
    for (const die of roll.dice) {
      const fit = { 8: 0.64, 10: 0.75, 20: 0.76 }[die.faces] ?? 1;
      const type = `d${die.faces}`;
      const base = { 6: 1.3, 8: 1.1, 12: 1.1 }[die.faces] ?? 1;
      expect(die.options.appearance.fontScale[type]).toBeCloseTo(base * 0.65 * fit, 3);
      expect(die.options.appearance.font).toMatch(/, dicer-size-\d+$/);
      expect(die.options.appearance).not.toHaveProperty('colorset');
      expect(typeof die.options.appearance.labelInk).toBe('string');
    }
  });

  it('previews the edited look as a Dice So Nice picture, the latest edit winning', async () => {
    const renderDieImage = vi.fn(async (die) => `data:${die}`);
    const drawn = [];
    const canvas = {
      width: 200,
      height: 200,
      getContext: () => ({ clearRect() {}, drawImage: (img) => drawn.push(img.src) }),
    };
    const makeImage = () => {
      const img = {};
      Object.defineProperty(img, 'src', {
        set(v) {
          this._src = v;
          queueMicrotask(() => this.onload());
        },
        get() {
          return this._src;
        },
      });
      return img;
    };
    const onFrame = vi.fn();
    const maker = picturePreview({
      dice3d: () => ({ renderDieImage }),
      fonts: async () => false,
      makeImage,
    });
    const handle = maker.preview(canvas, theme, 'd20', { onFrame });
    handle.update(theme, 'd6');
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(drawn).toEqual(['data:d6']);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(renderDieImage.mock.calls[1][2]).toEqual({ size: 200 });
    handle.stop();
    expect(handle.active).toBe(false);
  });

  it('adds the dice systems of an unsaved look before its picture, and turns up the face asked for', async () => {
    const renderDieImage = vi.fn(async () => 'data:x');
    const systems = vi.fn();
    const canvas = {
      width: 64,
      height: 64,
      getContext: () => ({ clearRect() {}, drawImage() {} }),
    };
    const makeImage = () => {
      const img = {};
      Object.defineProperty(img, 'src', {
        set() {
          queueMicrotask(() => img.onload());
        },
      });
      return img;
    };
    const api = { renderDieImage };
    const handle = picturePreview({
      dice3d: () => api,
      fonts: async () => false,
      makeImage,
      systems,
    }).preview(canvas, theme, 'd20');
    handle.update(theme, 'd20', { face: 1 });
    await new Promise((r) => setTimeout(r, 0));
    expect(systems).toHaveBeenCalledWith(theme, api);
    expect(renderDieImage.mock.calls.at(-1)[2]).toEqual({ size: 64, face: 1 });
  });

  it('shows a live die Dice So Nice turns, over the canvas, when it can', async () => {
    const stage = document.createElement('div');
    const canvas = document.createElement('canvas');
    stage.append(canvas);
    const live = { update: vi.fn(async () => {}), dispose: vi.fn() };
    const createDiePreview = vi.fn(async () => live);
    const renderDieImage = vi.fn(async () => 'data:x');
    const systems = vi.fn();
    const onFrame = vi.fn();
    const api = { createDiePreview, renderDieImage };
    const handle = picturePreview({ dice3d: () => api, fonts: async () => false, systems }).preview(
      canvas,
      theme,
      'd20',
      { onFrame },
    );
    await new Promise((r) => setTimeout(r, 0));
    const box = stage.querySelector('.dicer-live-die');
    expect(box?.previousElementSibling).toBe(canvas);
    expect(createDiePreview.mock.calls[0].slice(0, 2)).toEqual([box, 'd20']);
    expect(onFrame).toHaveBeenCalledTimes(1);
    handle.update(theme, 'd6', { face: 3 });
    await new Promise((r) => setTimeout(r, 0));
    expect(live.update.mock.calls.at(-1)[0]).toBe('d6');
    expect(systems).toHaveBeenCalledWith(theme, api);
    expect(renderDieImage).not.toHaveBeenCalled();
    handle.stop();
    expect(live.dispose).toHaveBeenCalled();
    expect(stage.querySelector('.dicer-live-die')).toBeNull();
  });

  it('falls back to pictures when Dice So Nice shows no live die', async () => {
    const stage = document.createElement('div');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    canvas.getContext = () => ({ clearRect() {}, drawImage() {} });
    stage.append(canvas);
    const renderDieImage = vi.fn(async () => 'data:x');
    const makeImage = () => {
      const img = {};
      Object.defineProperty(img, 'src', {
        set() {
          queueMicrotask(() => img.onload());
        },
      });
      return img;
    };
    const api = { createDiePreview: vi.fn(async () => null), renderDieImage };
    picturePreview({
      dice3d: () => api,
      fonts: async () => false,
      makeImage,
      systems: () => {},
    }).preview(canvas, theme, 'd20');
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(stage.querySelector('.dicer-live-die')).toBeNull();
    expect(renderDieImage).toHaveBeenCalled();
  });

  it('registers a crit and fumble pair no saved theme uses, once', () => {
    const look = structuredClone(BUILTIN_THEMES[0]);
    look.appearance.numbers = {
      ...look.appearance.numbers,
      icons: { crit: 'crown', fumble: 'broken-shield' },
      font: 'sans',
    };
    delete look.perType;
    const added = [];
    const dice3d = { addSystem: (s) => added.push(s.id), addDicePreset() {} };
    class System {
      constructor(id) {
        this.id = id;
      }
    }
    lookSystems(look, dice3d, System);
    lookSystems(look, dice3d, System);
    const id = iconSystemId({
      crit: 'crown',
      fumble: 'broken-shield',
      font: 'sans',
      rounded: (look.appearance.edges?.radius ?? 0) > 0,
    });
    expect(added.filter((x) => x === id)).toHaveLength(1);
    expect(() => lookSystems(look, {})).not.toThrow();
  });

  it('offers only the metal finishes Dice So Nice draws', () => {
    expect(editorServices().finishes).toEqual([
      'polished',
      'mirror',
      'brushed',
      'antique',
      'patina',
      'worn',
    ]);
  });
});

describe('v2 theme browser editing', () => {
  const mine = { ...BUILTIN_THEMES[0], id: 'user.mine', name: 'Mine', source: 'user' };
  const world = { ...BUILTIN_THEMES[0], id: 'world.ours', name: 'Ours', source: 'world' };

  it('lets players edit their own themes, the GM the world`s, and anyone copy any', () => {
    const cards = (isGM) =>
      Object.fromEntries(
        browserContext({
          themes: [BUILTIN_THEMES[0], mine, world],
          isGM,
          localize: (k) => k,
        }).cards.map((c) => [c.id, c]),
      );
    const player = cards(false);
    expect(player['user.mine'].canEdit).toBe(true);
    expect(player['world.ours'].canEdit).toBe(false);
    expect(player[BUILTIN_THEMES[0].id].canEdit).toBe(false);
    expect(player[BUILTIN_THEMES[0].id].canCopy).toBe(true);
    expect(cards(true)['world.ours'].canEdit).toBe(true);
  });

  it('deletes a player`s own theme, and a world theme only for the GM', async () => {
    const flags = { themes: [{ id: 'user.mine' }, { id: 'user.other' }] };
    const settings = { worldThemes: [{ id: 'world.ours' }] };
    const game = (isGM) => ({
      user: {
        isGM,
        getFlag: (_m, k) => flags[k],
        setFlag: async (_m, k, v) => void (flags[k] = v),
      },
      settings: {
        get: (_m, k) => settings[k],
        set: async (_m, k, v) => void (settings[k] = v),
      },
    });
    expect(await removeTheme('user.mine', { game: game(false) })).toBe('user');
    expect(flags.themes).toEqual([{ id: 'user.other' }]);
    expect(await removeTheme('world.ours', { game: game(false) })).toBeNull();
    expect(await removeTheme('world.ours', { game: game(true) })).toBe('world');
    expect(settings.worldThemes).toEqual([]);
  });
});
