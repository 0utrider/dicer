import { afterEach, describe, expect, it, vi } from 'vitest';
import { DELAY, FLAG, HIDDEN } from '../../src/stats/recorder.js';
import {
  addStatsTool,
  registerRollStats,
  registerStatsSettings,
  statsTool,
} from '../../src/v2/stats/register.js';

function hooks() {
  const on = new Map();
  return { on: (name, fn) => on.set(name, fn), fire: (name, ...args) => on.get(name)?.(...args) };
}

function user(id, { isGM = false } = {}) {
  const flags = {};
  return {
    id,
    isGM,
    getFlag: (_scope, key) => flags[key],
    setFlag: vi.fn(async (_scope, key, value) => void (flags[key] = value)),
    flags,
  };
}

const d20 = (value) => ({ dice: [{ faces: 20, results: [{ result: value, active: true }] }] });
const message = (author, values, extra = {}) => ({
  isRoll: true,
  author,
  rolls: values.map(d20),
  flavor: 'Attack',
  whisper: [],
  blind: false,
  isContentVisible: true,
  ...extra,
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('v2 roll stats', () => {
  it('counts the d20s of my own public rolls into my stats flag, as Dicer 1 did', async () => {
    vi.useFakeTimers();
    const me = user('me');
    const h = hooks();
    const store = { rollStats: true };
    registerRollStats(h, {
      getSetting: (k) => store[k],
      setSetting: vi.fn(),
      currentUser: () => me,
      isActiveGM: () => false,
    });
    h.fire('createChatMessage', message(me, [20, 7]));
    h.fire('createChatMessage', message(user('other'), [1]));
    await vi.advanceTimersByTimeAsync(DELAY + 10);
    expect(me.setFlag).toHaveBeenCalledTimes(1);
    const [scope, key, rec] = me.setFlag.mock.calls[0];
    expect([scope, key]).toEqual(['dicer', FLAG]);
    expect(JSON.stringify(rec)).toContain('20');
  });

  it('counts nothing when the GM turned roll stats off', async () => {
    vi.useFakeTimers();
    const me = user('me');
    const h = hooks();
    registerRollStats(h, {
      getSetting: (k) => (k === 'rollStats' ? false : undefined),
      setSetting: vi.fn(),
      currentUser: () => me,
      isActiveGM: () => false,
    });
    h.fire('createChatMessage', message(me, [20]));
    await vi.advanceTimersByTimeAsync(DELAY + 10);
    expect(me.setFlag).not.toHaveBeenCalled();
  });

  it('puts the Roll stats tool with the token tools, unless the player hid it', () => {
    const controls = { tokens: { tools: {} } };
    expect(addStatsTool(controls, () => true)).toBe(true);
    expect(controls.tokens.tools.dicerStats).toMatchObject({
      name: 'dicerStats',
      button: true,
      icon: 'fa-solid fa-chart-column',
    });
    const hidden = { tokens: { tools: {} } };
    expect(addStatsTool(hidden, (k) => (k === 'statsTool' ? false : true))).toBe(false);
    expect(hidden.tokens.tools).toEqual({});
    expect(addStatsTool({}, () => true)).toBe(false);
    expect(typeof statsTool().onChange).toBe('function');
  });

  it('registers Dicer 1`s settings by the same names, and the Roll stats window in the settings', () => {
    const registered = new Map();
    const menus = new Map();
    class ApplicationV2 {}
    vi.stubGlobal('foundry', { applications: { api: { ApplicationV2 } } });
    registerStatsSettings({
      register: (scope, key, cfg) => registered.set(`${scope}.${key}`, cfg),
      registerMenu: (scope, key, cfg) => menus.set(`${scope}.${key}`, cfg),
    });
    expect([...registered.keys()]).toEqual([
      'dicer.rollStats',
      'dicer.statsTool',
      'dicer.rollStatsSession',
      `dicer.${HIDDEN}`,
    ]);
    expect(registered.get('dicer.rollStats')).toMatchObject({ scope: 'world', default: true });
    expect(registered.get(`dicer.${HIDDEN}`)).toMatchObject({ scope: 'client', config: false });
    expect(menus.get('dicer.rollStatsWindow')).toMatchObject({ restricted: false });
    expect(menus.get('dicer.rollStatsWindow').type.prototype).toBeInstanceOf(ApplicationV2);
  });
});
