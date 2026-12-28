// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { buttonChoices, registerChoices } from '../../src/v2/materials/choices.js';

function dialog(material = 'dicer.body-resin') {
  const root = document.createElement('div');
  root.innerHTML = `<form><div data-materialsettings="${material}"><div class="form-group"><label>Inside</label>
    <div class="form-fields"><select name="inside"><option value="none">Empty</option>
    <option value="nebula" selected>Nebula</option><option value="shape">Shape</option></select></div></div></div></form>`;
  document.body.append(root);
  return root;
}
const pressed = (root) =>
  [...root.querySelectorAll('.dicer-choices button.active')].map((b) => b.dataset.value);

describe("Dicer's material settings in Dice So Nice", () => {
  it('shows a dropdown as buttons that set it, as the theme editor does', () => {
    const root = dialog();
    const select = root.querySelector('select');
    const changed = vi.fn();
    root.addEventListener('change', changed);
    expect(buttonChoices(root)).toBe(1);
    expect(select.style.display).toBe('none');
    expect([...root.querySelectorAll('.dicer-choices button')].map((b) => b.textContent)).toEqual([
      'Empty',
      'Nebula',
      'Shape',
    ]);
    expect(pressed(root)).toEqual(['nebula']);
    root.querySelector('button[data-value="shape"]').click();
    expect(select.value).toBe('shape');
    expect(changed).toHaveBeenCalledTimes(1);
    expect(pressed(root)).toEqual(['shape']);
    expect(buttonChoices(root)).toBe(0);
  });

  it('follows a value set without an event, such as Reset to Default', async () => {
    const root = dialog();
    buttonChoices(root);
    root.querySelector('select').value = 'none';
    root.dispatchEvent(new Event('click'));
    await new Promise((r) => setTimeout(r));
    expect(pressed(root)).toEqual(['none']);
  });

  it('turns the dropdowns Reset to Default puts back into buttons too', async () => {
    const root = dialog();
    buttonChoices(root);
    const box = root.querySelector('[data-materialsettings]');
    box.innerHTML =
      '<select name="inside"><option value="none" selected>Empty</option><option value="glitter">Glitter</option></select>';
    await new Promise((r) => setTimeout(r));
    expect(root.querySelectorAll('.dicer-choices')).toHaveLength(1);
    expect(pressed(root)).toEqual(['none']);
  });

  it("leaves the windows of Dice So Nice's own materials alone", () => {
    const root = dialog('glass');
    expect(buttonChoices(root)).toBe(0);
    expect(root.querySelector('select').style.display).toBe('');
  });

  it('runs on every dialog Foundry draws', () => {
    const hooks = { on: vi.fn() };
    registerChoices(hooks);
    const root = dialog();
    hooks.on.mock.calls[0][1]({}, root);
    expect(hooks.on.mock.calls[0][0]).toBe('renderDialogV2');
    expect(root.querySelector('.dicer-choices')).not.toBeNull();
  });
});
