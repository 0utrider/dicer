// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  groupSettings,
  registerSettingsGroups,
  SETTING_GROUPS,
} from '../../src/v2/settings/groups.js';

const settingRow = (key) =>
  `<div class="form-group"><label>${key}</label><div class="form-fields"><input name="dicer.${key}"></div></div>`;
const menuRow = (key) =>
  `<div class="form-group"><label>${key}</label><div class="form-fields"><button data-key="dicer.${key}"></button></div></div>`;

function page(keys, menus = []) {
  const root = document.createElement('div');
  root.innerHTML =
    '<input type="search">' +
    `<section data-category="dicer">${menus.map(menuRow).join('')}${keys.map(settingRow).join('')}</section>`;
  return root;
}

const localize = (k) => k.split('.').pop();

describe('Dicer 2 settings in folding groups', () => {
  it('puts every row in its group, menus too, with a count', () => {
    const root = page(['quality', 'interiors', 'screenShake', 'chatTray'], ['themeBrowser', 'pet']);
    const ids = groupSettings(null, root, { localize });
    expect(ids).toEqual(['looks', 'rolling', 'effects', 'graphics', 'pets']);
    const graphics = root.querySelector('[data-group="graphics"]');
    expect([...graphics.querySelectorAll('input')].map((i) => i.name)).toEqual([
      'dicer.quality',
      'dicer.interiors',
    ]);
    expect(graphics.querySelector('summary small').textContent).toBe('2');
    expect(graphics.querySelector('summary').textContent).toContain('graphics');
    expect(root.querySelector('[data-group="pets"] [data-key="dicer.pet"]')).not.toBeNull();
    expect(graphics.open).toBe(false);
  });

  it('skips groups with nothing on the page, as for a player', () => {
    const ids = groupSettings(null, page(['chatTray']), { localize });
    expect(ids).toEqual(['rolling']);
  });

  it('leaves unlisted settings where they were and does not group twice', () => {
    const root = page(['quality', 'somethingNew']);
    groupSettings(null, root, { localize });
    const section = root.querySelector('section');
    expect(section.lastElementChild.querySelector('[name="dicer.somethingNew"]')).not.toBeNull();
    expect(groupSettings(null, root, { localize })).toEqual([]);
    expect(section.querySelectorAll('.dicer-settings-group')).toHaveLength(1);
  });

  it('keeps a group open across renders and unfolds all while searching', () => {
    const first = page(['quality', 'chatTray']);
    groupSettings(null, first, { localize });
    const graphics = first.querySelector('[data-group="graphics"]');
    graphics.querySelector('summary').dispatchEvent(new Event('click'));
    const again = page(['quality', 'chatTray']);
    groupSettings(null, again, { localize });
    expect(again.querySelector('[data-group="graphics"]').open).toBe(true);
    expect(again.querySelector('[data-group="rolling"]').open).toBe(false);
    const search = again.querySelector('input[type="search"]');
    search.value = 'bar';
    search.dispatchEvent(new Event('input'));
    expect(again.querySelector('[data-group="rolling"]').open).toBe(true);
    search.value = '';
    search.dispatchEvent(new Event('input'));
    expect(again.querySelector('[data-group="rolling"]').open).toBe(false);
    again.querySelector('[data-group="graphics"] summary').dispatchEvent(new Event('click'));
    const third = page(['quality']);
    groupSettings(null, third, { localize });
    expect(third.querySelector('[data-group="graphics"]').open).toBe(false);
  });

  it('lists each setting once', () => {
    const keys = SETTING_GROUPS.flatMap((g) => g.keys);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('groups on every settings render and never throws', () => {
    const hooks = { on: vi.fn() };
    registerSettingsGroups(hooks);
    const [name, fn] = hooks.on.mock.calls[0];
    expect(name).toBe('renderSettingsConfig');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => fn(null, { querySelector: () => { throw new Error('x'); } })).not.toThrow();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
