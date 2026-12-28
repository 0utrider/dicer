// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { colorsOf, decorate } from '../../src/ui/manual-entry.js';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import {
  dieKeyOf,
  manualLook,
  registerManualForm,
  registerManualFormSetting,
} from '../../src/v2/rolls/manual-form.js';

const user = (appearance, color = '#3366cc') => ({
  color,
  getFlag: (scope, key) => (scope === 'dice-so-nice' && key === 'appearance' ? appearance : null),
});

const resolver = () => {
  const el = document.createElement('div');
  el.innerHTML =
    '<label class="die-input" data-method="manual" data-denomination="d20"><input type="number"></label>';
  return el;
};

const themed = (dicer, dsn) => ({
  color: '#3366cc',
  getFlag: (scope, key) =>
    key !== 'appearance' ? null : scope === 'dicer' ? dicer : scope === 'dice-so-nice' ? dsn : null,
});
const theme = BUILTIN_THEMES.find((t) => t.id !== 'default' && t.appearance?.body?.color);
const find = (id) => BUILTIN_THEMES.find((t) => t.id === id) ?? null;

describe('v2 typed-in results as big dice', () => {
  it('draws the dice in the player`s Dicer theme while they wear it', () => {
    const wearing = themed({ global: { theme: theme.id } }, dsnAppearance(theme));
    expect(manualLook(wearing, 20, { find })).toBe(theme.perType?.d20 ?? theme.appearance);
    const changed = themed({ global: { theme: theme.id } }, { global: { diceColor: '#010203' } });
    expect(manualLook(changed, 20, { find }).body.color).toBe('#010203');
    const oneDie = themed({ d20: { theme: theme.id } }, { global: { diceColor: '#010203' } });
    expect(manualLook(oneDie, 20, { find })).toBe(theme.perType?.d20 ?? theme.appearance);
    expect(manualLook(oneDie, 6, { find }).body.color).toBe('#010203');
  });

  it('colours each die as the player`s Dice So Nice look, die type by die type', () => {
    const me = user({
      global: { diceColor: '#112233', labelColor: '#ffffff' },
      d20: { diceColor: '#aa0000' },
    });
    expect(colorsOf(manualLook(me, 6))).toMatchObject({ body: '#112233', text: '#ffffff' });
    expect(colorsOf(manualLook(me, 20)).body).toBe('#aa0000');
    expect(dieKeyOf(3)).toBe('df');
  });

  it('keeps the numbers readable, and uses the player`s colour with no saved look', () => {
    const dark = colorsOf(
      manualLook(user({ global: { diceColor: '#112233', labelColor: '#223344' } }), 8),
    );
    expect(dark.text).not.toBe('#223344');
    expect(colorsOf(manualLook(user(null), 8)).body).toBe('#3366cc');
    expect(manualLook(user(null, null), 8)).toBeNull();
  });

  it('draws the dice when Foundry`s entry window has a typed-in die and the setting is on', async () => {
    const on = vi.fn();
    const draw = vi.fn();
    let enabled = true;
    const game = {
      user: user({ global: { diceColor: '#112233' } }),
      settings: { get: () => enabled },
    };
    registerManualForm({ on }, { game: () => game, load: async () => draw });
    const [name, handler] = on.mock.calls[0];
    expect(name).toBe('renderRollResolver');
    const el = resolver();
    handler({}, el);
    await Promise.resolve();
    await Promise.resolve();
    expect(draw).toHaveBeenCalledWith({}, el, expect.any(Function));
    expect(draw.mock.calls[0][2](20).body.color).toBe('#112233');
    draw.mockClear();
    handler({}, document.createElement('div'));
    enabled = false;
    handler({}, el);
    await Promise.resolve();
    await Promise.resolve();
    expect(draw).not.toHaveBeenCalled();
  });

  it('puts a die shape on each typed-in die', () => {
    const el = resolver();
    decorate(null, el, (faces) => manualLook(user({ global: { diceColor: '#112233' } }), faces));
    const label = el.querySelector('label');
    expect(label.classList.contains('dicer-manual-die')).toBe(true);
    expect(label.style.getPropertyValue('--dicer-manual-body')).toBe('#112233');
  });

  it('registers Dicer 1`s setting under its old key', () => {
    const register = vi.fn();
    registerManualFormSetting({ register });
    expect(register).toHaveBeenCalledWith(
      'dicer',
      'manualDiceForm',
      expect.objectContaining({ scope: 'user', type: Boolean, default: true }),
    );
  });
});
