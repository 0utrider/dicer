// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { addDsnButton } from '../../src/v2/themes/dsn-button.js';

const localize = (key) => key;
const page = (inner) => {
  const element = document.createElement('form');
  element.innerHTML = inner;
  return element;
};
const MENU = '<nav class="tabs vertical"><a data-tab="general"></a><a data-tab="data"></a></nav>';

describe("Dicer's button in 3D Dice Settings", () => {
  it('stands under the entries of Dice So Nice and over those of other modules', () => {
    const element = page(MENU);
    const nav = element.querySelector('nav');
    nav.insertAdjacentHTML('beforeend', '<button class="theirs"></button>');
    const button = addDsnButton({}, element, vi.fn(), { localize });
    expect(button.previousElementSibling.dataset.tab).toBe('data');
    expect(button.nextElementSibling.className).toBe('theirs');
    expect(button.type).toBe('button');
  });

  it('is added once', () => {
    const element = page(MENU);
    addDsnButton({}, element, vi.fn(), { localize });
    expect(addDsnButton({}, element, vi.fn(), { localize })).toBeNull();
    expect(element.querySelectorAll('.dicer-dsn-button')).toHaveLength(1);
  });

  it('is left out of the actor and role windows, which have no menu', () => {
    expect(addDsnButton({}, page('<div></div>'), vi.fn(), { localize })).toBeNull();
  });

  it('opens the themes for your dice, or for the actor whose dice are shown', () => {
    const element = page(MENU);
    const app = {};
    const open = vi.fn();
    const button = addDsnButton(app, element, open, { localize });
    button.click();
    expect(open).toHaveBeenLastCalledWith({ target: 'default' });
    app.lookDocument = { documentName: 'Actor', id: 'a1', isOwner: true };
    button.click();
    expect(open).toHaveBeenLastCalledWith({ target: 'actor:a1' });
    app.lookDocument.isOwner = false;
    button.click();
    expect(open).toHaveBeenLastCalledWith({ target: 'default' });
  });
});
