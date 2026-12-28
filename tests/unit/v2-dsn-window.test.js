import { afterEach, describe, expect, it, vi } from 'vitest';
import { refreshDsnWindows, registerDsnWindows } from '../../src/v2/themes/dsn-window.js';
import { applyAppearance, DSN } from '../../src/v2/themes/apply.js';
import { flagDoc, hookBus } from '../helpers/v2-world.js';

const hooks = hookBus();
registerDsnWindows(hooks);
const opened = [];

/** What Dice So Nice's DiceConfig keeps of its state, with the look on screen in `form`. */
function openWindow(document, { role = 'basic', saved, form = saved() } = {}) {
  const scope = { document, roleBuffers: { [role]: form }, built: { [role]: 'x' } };
  const app = {
    rendered: true,
    element: { isConnected: true, querySelector: () => ({}) },
    systemSettingsDialogList: [],
    lookDocument: document,
    currentRole: role,
    _scopes: new Map([[document, scope]]),
    _undoSteps: [],
    _undoBase: null,
    form,
    _undoState: () => ({ document, role: app.currentRole, look: app.form, buffers: {} }),
    _getRoleBuffer: (r) => (scope.roleBuffers[r] ??= saved()),
    _rebuildAppearanceTabs: vi.fn(async (look) => void (app.form = look)),
    onApply: vi.fn(),
    _recordUndo: vi.fn((before) => app._undoSteps.push(before)),
    scope,
  };
  hooks.callAll('renderDiceConfig', app);
  opened.push(app);
  return app;
}

afterEach(async () => {
  for (const app of opened.splice(0)) app.rendered = false;
  await refreshDsnWindows({});
});

describe('open 3D Dice Settings windows', () => {
  const user = () => flagDoc('u1', { [DSN]: { appearance: { global: { colorset: 'old' } } } });
  const look = (u) => () => structuredClone(u.getFlag(DSN, 'appearance'));

  it('show a look as soon as Dicer writes it, and can undo to the one before', async () => {
    const u = user();
    const app = openWindow(u, { saved: look(u) });
    await applyAppearance({ global: { colorset: 'new' } }, u, null);
    await refreshDsnWindows({});
    expect(app.form.global.colorset).toBe('new');
    expect(app._rebuildAppearanceTabs).toHaveBeenCalledTimes(1);
    expect(app.onApply).toHaveBeenCalledTimes(1);
    expect(app._undoSteps[0].look.global.colorset).toBe('old');
  });

  it('reach every window, not only the last one opened', async () => {
    const u = user();
    const a = openWindow(u, { saved: look(u) });
    const b = openWindow(u, { saved: look(u) });
    await refreshDsnWindows(u);
    expect(a._rebuildAppearanceTabs).toHaveBeenCalled();
    expect(b._rebuildAppearanceTabs).toHaveBeenCalled();
  });

  it('leave the dice of a roll type on screen and read the basic dice again later', async () => {
    const u = user();
    const app = openWindow(u, { role: 'damage', saved: look(u) });
    app.scope.roleBuffers.basic = { global: { colorset: 'old' } };
    app.scope.built.basic = 'x';
    app._undoSteps.push({ document: u, role: 'damage', buffers: { basic: {}, damage: {} } });
    await refreshDsnWindows(u);
    expect(app._rebuildAppearanceTabs).not.toHaveBeenCalled();
    expect(app.scope.roleBuffers).not.toHaveProperty('basic');
    expect(app.scope.roleBuffers).toHaveProperty('damage');
    expect(app.scope.built).not.toHaveProperty('basic');
    expect(app._undoSteps[0].buffers).toEqual({ damage: {} });
  });

  it('leave the windows of other users and actors alone', async () => {
    const app = openWindow(user(), { saved: () => ({}) });
    await refreshDsnWindows(user());
    expect(app._rebuildAppearanceTabs).not.toHaveBeenCalled();
    expect(app.scope.roleBuffers).toHaveProperty('basic');
  });

  it('skip one that another window took off the page', async () => {
    const u = user();
    const app = openWindow(u, { saved: look(u) });
    app.element.isConnected = false;
    await refreshDsnWindows(u);
    expect(app._rebuildAppearanceTabs).not.toHaveBeenCalled();
  });

  it('wait for a save under way', async () => {
    const u = user();
    const app = openWindow(u, { saved: look(u) });
    let done;
    app._saving = new Promise((r) => (done = r));
    const refreshed = refreshDsnWindows(u);
    await new Promise((r) => setTimeout(r));
    expect(app._rebuildAppearanceTabs).not.toHaveBeenCalled();
    done();
    await refreshed;
    expect(app._rebuildAppearanceTabs).toHaveBeenCalledTimes(1);
  });

  it('stay as they were on a Dice So Nice without these methods, and Dicer goes on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const u = user();
    const app = openWindow(u, { saved: look(u) });
    delete app._scopes;
    await refreshDsnWindows(u);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
