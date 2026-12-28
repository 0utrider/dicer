import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { dsnAppearance } from '../../src/v2/themes/dsn-look.js';
import {
  carryThemes,
  DONE_FLAG,
  ownLook,
  PROFILE,
  profileName,
  SAVED_FLAG,
  saveOwnThemes,
  saveProfile,
  saveWorldThemes,
  WORLD_FLAG,
} from '../../src/v2/themes/migrate.js';

const look = (id) => dsnAppearance(BUILTIN_THEMES.find((t) => t.id === id));
const ref = (theme) => ({ theme, appearance: null, colorset: null, look: null, system: null });

function setup(v1, dsn = {}) {
  const flags = { dicer: v1 ? { appearance: v1 } : {}, 'dice-so-nice': dsn };
  const user = {
    id: 'u1',
    flags,
    getFlag: (s, k) => flags[s]?.[k],
    setFlag: vi.fn(async (s, k, v) => {
      const old = flags[s][k];
      flags[s][k] = old && typeof old === 'object' ? { ...old, ...v } : v;
    }),
    unsetFlag: vi.fn(async (s, k) => void delete flags[s][k]),
  };
  const notify = vi.fn();
  const socket = { emit: vi.fn() };
  return { user, dsn, notify, run: () => carryThemes({ user, socket, notify }) };
}

describe('carrying a Dicer 1 theme into DsN', () => {
  it('makes the picked theme the DsN look, once', async () => {
    const t = setup({ global: { ...ref('verdant'), chosen: true } });
    expect(await t.run()).toBe(true);
    expect(t.dsn.appearance).toEqual(look('verdant'));
    expect(t.dsn.saved).toEqual({ appearance: true, sfx: false });
    expect(t.dsn.saves).toBeUndefined();
    expect(t.notify.mock.calls).toEqual([['Carried', { name: 'Verdant' }]]);
    t.dsn.appearance = { global: { material: 'metal' } };
    expect(await t.run()).toBe(false);
    expect(t.dsn.appearance).toEqual({ global: { material: 'metal' } });
  });

  it('reads the older `look` id and a deliberate default', async () => {
    const old = setup({ global: { look: 'jade-marble' } });
    await old.run();
    expect(old.dsn.appearance).toEqual(look('jade-marble'));
    const chosen = setup({ global: { ...ref('default'), chosen: true } });
    await chosen.run();
    expect(chosen.dsn.appearance).toEqual(look('default'));
  });

  it('keeps the earlier DsN look and the other profiles', async () => {
    const before = { global: { material: 'metal' }, d6: { colorset: 'fire' } };
    const t = setup({ global: ref('verdant') }, { appearance: before, saves: { Mine: { a: 1 } } });
    await t.run();
    expect(t.dsn.appearance).toEqual(look('verdant'));
    expect(t.dsn.saves).toEqual({ Mine: { a: 1 }, [PROFILE]: { appearance: before } });
    expect(t.notify).toHaveBeenCalledWith('CarriedProfile', { profile: PROFILE });
  });

  it('carries the themes picked per die type', async () => {
    const t = setup({ global: ref('verdant'), d20: ref('celestial'), d10: ref('obsidian') });
    await t.run();
    expect(t.dsn.appearance).toEqual({
      ...look('verdant'),
      d20: look('celestial').d20,
      d10: look('obsidian').global,
    });
  });

  it('puts a die type theme over the DsN look when no main theme was picked', async () => {
    const before = { global: { material: 'metal' } };
    const t = setup({ global: ref('default'), d6: ref('verdant') }, { appearance: before });
    await t.run();
    expect(t.dsn.appearance).toEqual({ ...before, d6: look('verdant').global });
  });

  it('leaves the DsN look alone when nothing can be carried', async () => {
    for (const global of [
      ref('default'),
      { ...ref('verdant'), colorset: 'fire' },
      { appearance: 'not a look' },
      ref('user.u1.mine'),
    ]) {
      const t = setup({ global }, { appearance: { global: { material: 'metal' } } });
      expect(await t.run()).toBe(false);
      expect(t.dsn).toEqual({ appearance: { global: { material: 'metal' } } });
      expect(t.user.getFlag('dicer', DONE_FLAG)).toBe(true);
      expect(t.notify).toHaveBeenCalledTimes(global.theme === 'user.u1.mine' ? 1 : 0);
    }
  });

  it('does not replace a Dicer theme already picked in Dicer 2', async () => {
    const t = setup({ global: ref('verdant') }, { appearance: look('obsidian') });
    expect(await t.run()).toBe(false);
    expect(t.dsn.appearance).toEqual(look('obsidian'));
  });

  it('writes nothing for a player who never used Dicer 1', async () => {
    const t = setup(null);
    expect(await t.run()).toBe(false);
    expect(t.user.setFlag).not.toHaveBeenCalled();
  });

  it('tries again next time when saving fails', async () => {
    const t = setup({ global: ref('verdant') });
    t.user.setFlag.mockRejectedValueOnce(new Error('offline'));
    await expect(t.run()).rejects.toThrow('offline');
    expect(await t.run()).toBe(true);
    expect(t.dsn.appearance).toEqual(look('verdant'));
  });
});

describe('carrying a Dicer 1 look that was never saved as a theme', () => {
  it('makes the look itself the DsN look', async () => {
    const mine = structuredClone(BUILTIN_THEMES.find((t) => t.id === 'verdant').appearance);
    mine.body.color = '#123abc';
    const t = setup({ global: { appearance: mine, chosen: true } });
    expect(await t.run()).toBe(true);
    expect(t.dsn.appearance).toEqual(dsnAppearance(ownLook({ appearance: mine })));
    expect(t.dsn.appearance.global.diceColor).toBe('#123abc');
  });

  it('carries a single die`s own look under the dice look kept', async () => {
    const mine = structuredClone(BUILTIN_THEMES.find((t) => t.id === 'verdant').appearance);
    const before = { global: { material: 'metal' } };
    const t = setup({ d20: { appearance: mine } }, { appearance: before });
    await t.run();
    expect(t.dsn.appearance.global).toEqual(before.global);
    expect(t.dsn.appearance.d20).toEqual(dsnAppearance(ownLook({ appearance: mine })).global);
  });
});

describe('saving the themes a player made in Dicer 1 as DsN profiles', () => {
  const made = (id, name) => ({
    ...structuredClone(BUILTIN_THEMES.find((t) => t.id === 'verdant')),
    id,
    name,
  });

  function player(themes, saves) {
    const t = setup(null, saves ? { saves } : {});
    t.user.flags.dicer.themes = themes;
    return t;
  }

  it('adds one profile per theme, once, and keeps the profiles there', async () => {
    const t = player([made('user.u1.mine', 'Mine'), made('user.u1.dr', 'Dr. Green')], {
      Old: { appearance: { global: {} } },
    });
    expect(await saveOwnThemes({ user: t.user, notify: t.notify })).toBe(2);
    expect(Object.keys(t.dsn.saves)).toEqual(['Old', 'Dicer: Mine', 'Dicer: Dr\u2024 Green']);
    expect(t.dsn.saves['Dicer: Mine'].appearance.global.material).toBeTruthy();
    expect(t.user.flags.dicer[SAVED_FLAG]).toBe(true);
    expect(t.notify).toHaveBeenCalledWith('SavedProfiles', { count: 2 });
    expect(await saveOwnThemes({ user: t.user, notify: t.notify })).toBe(0);
  });

  it('never overwrites a profile of the same name', async () => {
    const own = { appearance: { global: { material: 'metal' } } };
    const t = player([made('user.u1.mine', 'Mine')], { [profileName({ name: 'Mine' })]: own });
    expect(await saveOwnThemes({ user: t.user, notify: t.notify })).toBe(0);
    expect(t.dsn.saves['Dicer: Mine']).toBe(own);
    expect(t.notify).not.toHaveBeenCalled();
  });
});

describe("saving the world's themes as DsN profiles", () => {
  const world = (id, name) => ({
    ...structuredClone(BUILTIN_THEMES.find((t) => t.id === 'verdant')),
    id,
    name,
  });

  it('gives each player a profile per world theme, and only new themes later', async () => {
    const t = setup(null, { saves: { Old: { appearance: { global: {} } } } });
    const first = [world('world.a', 'Ashes')];
    expect(await saveWorldThemes({ user: t.user, themes: first, notify: t.notify })).toBe(1);
    expect(Object.keys(t.dsn.saves)).toEqual(['Old', 'Dicer: Ashes']);
    expect(t.dsn.saves['Dicer: Ashes'].appearance).toEqual(dsnAppearance(first[0]));
    expect(t.notify).toHaveBeenCalledWith('SavedWorldProfiles', { names: 'Dicer: Ashes' });
    delete t.dsn.saves['Dicer: Ashes'];
    expect(await saveWorldThemes({ user: t.user, themes: first, notify: t.notify })).toBe(0);
    expect(t.dsn.saves['Dicer: Ashes']).toBeUndefined();
    const more = [...first, world('world.b', 'Brine')];
    expect(await saveWorldThemes({ user: t.user, themes: more, notify: t.notify })).toBe(1);
    expect(Object.keys(t.dsn.saves)).toEqual(['Old', 'Dicer: Brine']);
    expect(t.user.flags.dicer[WORLD_FLAG]).toEqual({ 'world.a': true, 'world.b': true });
  });

  it('never overwrites a profile of the same name', async () => {
    const own = { appearance: { global: { material: 'metal' } } };
    const t = setup(null, { saves: { 'Dicer: Ashes': own } });
    const themes = [world('world.a', 'Ashes')];
    expect(await saveWorldThemes({ user: t.user, themes, notify: t.notify })).toBe(0);
    expect(t.dsn.saves['Dicer: Ashes']).toBe(own);
    expect(t.notify).not.toHaveBeenCalled();
    expect(t.user.flags.dicer[WORLD_FLAG]).toEqual({ 'world.a': true });
  });
});

describe('saving one theme as a DsN profile', () => {
  it('writes it beside the other profiles and updates its own', async () => {
    const t = setup(null, { saves: { Old: { appearance: { global: {} } } } });
    const theme = BUILTIN_THEMES.find((x) => x.id === 'verdant');
    expect(await saveProfile(theme, t.user)).toBe('Dicer: Verdant');
    expect(t.dsn.saves['Dicer: Verdant'].appearance).toEqual(look('verdant'));
    t.dsn.saves['Dicer: Verdant'] = { appearance: { global: { material: 'metal' } } };
    await saveProfile(theme, t.user);
    expect(Object.keys(t.dsn.saves)).toEqual(['Old', 'Dicer: Verdant']);
    expect(t.dsn.saves['Dicer: Verdant'].appearance).toEqual(look('verdant'));
  });
});
