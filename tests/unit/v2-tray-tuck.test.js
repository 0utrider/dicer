// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AWAY,
  createPullTab,
  setTrayShow,
  TRAY_ID,
  trayShow,
  tuckButton,
} from '../../src/v2/tray/tuck.js';

function fakeGame({ table = { enabled: true, show: 'always' }, win = {}, own = {} } = {}) {
  const values = new Map([
    ['tableTray', table],
    ['trayWindow', win],
  ]);
  const flags = { settings: { ...own } };
  return {
    values,
    flags,
    settings: {
      get: (_m, key) => values.get(key),
      set: vi.fn(async (_m, key, value) => values.set(key, value)),
    },
    user: {
      getFlag: (_m, key) => flags[key],
      setFlag: vi.fn(async (_m, key, value) => (flags[key] = { ...flags[key], ...value })),
    },
    i18n: { localize: (k) => k },
    dice3d: { _applyRollArea: vi.fn() },
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('tucking the Dice So Nice table tray away', () => {
  it('reads what this player sees, as Dice So Nice does', () => {
    expect(trayShow({ game: fakeGame() })).toBe('always');
    expect(trayShow({ game: fakeGame({ table: { enabled: false } }) })).toBe('off');
    expect(trayShow({ game: fakeGame({ win: { state: 'closed' } }) })).toBe('off');
    expect(
      trayShow({ game: fakeGame({ win: { state: 'open' }, own: { trayShow: 'rolling' } }) }),
    ).toBe('rolling');
  });

  it("tucks the player's own tray, and brings back the table's", async () => {
    const game = fakeGame({ win: { position: { left: 1 } } });
    await setTrayShow('rolling', { game });
    expect(game.flags.settings.trayShow).toBe('rolling');
    expect(game.values.get('trayWindow')).toEqual({ position: { left: 1 }, state: 'open' });
    expect(trayShow({ game })).toBe('rolling');
    await setTrayShow('always', { game });
    expect(game.values.get('trayWindow').state).toBe('follow');
    expect(trayShow({ game })).toBe('always');
  });

  it('follows the table when the table already slides in only during rolls', async () => {
    const game = fakeGame({ table: { enabled: true, show: 'rolling' }, win: { state: 'open' } });
    await setTrayShow('rolling', { game });
    expect(game.values.get('trayWindow').state).toBe('follow');
    expect(game.user.setFlag).not.toHaveBeenCalled();
  });

  it('puts a tuck button in the tray header while the tray is always shown', async () => {
    const game = fakeGame();
    const tray = document.createElement('div');
    tray.innerHTML =
      '<header class="window-header"><span class="dsn-tray-controls"></span></header>';
    const button = tuckButton(tray, { game });
    expect(button.parentElement.className).toBe('dsn-tray-controls');
    expect(button.hidden).toBe(false);
    expect(tuckButton(tray, { game })).toBe(button);
    button.click();
    await vi.waitFor(() => expect(game.flags.settings.trayShow).toBe('rolling'));
    expect(tuckButton(tray, { game }).hidden).toBe(true);
  });

  it('shows a pull tab only while a tucked tray is out of sight', async () => {
    const game = fakeGame({ win: { state: 'open' }, own: { trayShow: 'rolling' } });
    const tray = document.createElement('div');
    tray.id = TRAY_ID;
    document.body.append(tray);
    const pull = createPullTab({ game, doc: document });
    expect(pull.paint()).toBe(false);
    tray.classList.add(AWAY);
    expect(pull.paint()).toBe(true);
    expect(pull.element.hidden).toBe(false);
    pull.element.click();
    await vi.waitFor(() => expect(trayShow({ game })).toBe('always'));
    expect(pull.paint()).toBe(false);
    expect(pull.element.hidden).toBe(true);
  });
});
