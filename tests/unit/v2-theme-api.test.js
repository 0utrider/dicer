import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADDON_FONTS } from '../../src/api/addon-fonts.js';
import { BROWSER_TABS, SHOW_IN_ALL, STUBS } from '../../src/api/addon-registry.js';
import { PET_ACCESSORIES } from '../../src/api/pet-accessories.js';
import { MATERIALS, PROVIDERS } from '../../src/api/theme-registry.js';
import { ADDON_THEMES, MISSING } from '../../src/themes/themes.js';
import { createThemeApi } from '../../src/v2/api/theme-api.js';
import { HOOK_SETTING, hookSettingOf, markHook, runHook } from '../../src/v2/materials/hooks.js';
import { createBodyMaterial } from '../../src/v2/materials/bodies.js';
import { DSN } from '../../src/v2/themes/apply.js';
import { dressRoll } from '../../src/v2/themes/actors.js';
import { browserContext } from '../../src/v2/themes/browser.js';
import { createChoice, registerChoice } from '../../src/v2/themes/choice.js';
import { acceptThemeIds, createDamageThemes, DAMAGE_THEMES } from '../../src/v2/themes/damage.js';
import { dsnAppearance, forgetLooks, LOOK_VERSION } from '../../src/v2/themes/dsn-look.js';
import { loadThemeFonts } from '../../src/v2/themes/fonts.js';
import { themeById } from '../../src/v2/themes/library.js';
import { carryThemes } from '../../src/v2/themes/migrate.js';
import { DiceMaterial } from '../helpers/dsn-api.js';
import { flagDoc, hookBus, settle } from '../helpers/v2-world.js';

const MOD = 'my-pack';
const theme = (slug, color = '#203020', extra = {}) => ({
  id: `${MOD}.${slug}`,
  name: slug,
  appearance: { body: { type: 'opaque', color }, numbers: { fill: 'paint' } },
  ...extra,
});

let world;

function setup({ dsn, dicer } = {}) {
  const hooks = hookBus();
  const values = new Map([
    ['theme', 'default'],
    ['worldThemes', []],
  ]);
  const user = flagDoc(
    'u1',
    { dicer: dicer ?? {}, [DSN]: dsn ?? {} },
    { onUpdate: (doc, change) => hooks.callAll('updateUser', doc, change), isGM: true },
  );
  const choice = createChoice({
    getUser: () => user,
    setTimer: (fn) => setTimeout(fn, 1),
    clearTimer: clearTimeout,
  });
  const settings = {
    get: (_m, key) => values.get(key),
    set: async (_m, key, value) => {
      values.set(key, value);
      if (key === 'theme') choice.onSetting(value);
    },
  };
  const modules = new Map([
    [MOD, { id: MOD, active: true, title: 'My Pack' }],
    ['dicer', { id: 'dicer', active: true, title: 'Dicer' }],
  ]);
  vi.stubGlobal('Hooks', hooks);
  vi.stubGlobal('game', {
    user,
    users: [user],
    actors: [],
    modules,
    settings,
    socket: { emit: vi.fn() },
  });
  registerChoice(choice, hooks);
  const roles = new Map([['fire', { id: 'fire', defaults: { global: { colorset: 'fire' } } }]]);
  const dice3d = {
    getRole: (id) => roles.get(id),
    addRole: vi.fn((r) => {
      const old = roles.get(r.id);
      const defaults = structuredClone(old?.defaults ?? {});
      for (const [k, v] of Object.entries(r.defaults)) defaults[k] = { ...defaults[k], ...v };
      roles.set(r.id, { ...old, ...r, defaults });
    }),
    addDamageTypeDefaults: vi.fn(),
  };
  const damage = createDamageThemes(dice3d);
  const onMaterial = vi.fn();
  const api = createThemeApi({ hooks, choice, damage, onMaterial });
  world = { api, choice, dice3d, damage, hooks, user, values, onMaterial, roles };
  return world;
}

beforeEach(() => forgetLooks());
afterEach(() => {
  for (const map of [ADDON_THEMES, ADDON_FONTS, MATERIALS, PROVIDERS, STUBS, SHOW_IN_ALL])
    map.clear();
  for (const map of [BROWSER_TABS, PET_ACCESSORIES, DAMAGE_THEMES]) map.clear();
  MISSING.hook = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('v2 theme API: themes', () => {
  it('registers, lists, reads and removes a module`s themes, and says so', async () => {
    const { api, hooks } = setup();
    expect(api.registerTheme(theme('one'), { moduleId: MOD })).toBe(true);
    expect(hooks.fired).toContain('dicer.themesChanged');
    expect(api.listThemes(MOD).map((t) => t.id)).toEqual([`${MOD}.one`]);
    expect(await api.getTheme(`${MOD}.one`)).toMatchObject({ name: 'one', forModule: MOD });
    expect(await api.getTheme('default')).toMatchObject({ id: 'default' });
    expect(await api.getTheme('nope')).toBeNull();
    expect(api.unregisterTheme(`${MOD}.one`)).toBe(true);
    expect(api.unregisterTheme(`${MOD}.one`)).toBe(false);
  });

  it('refuses a theme that is not the module`s, and a module that is not here', () => {
    const { api } = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(api.registerTheme({ ...theme('x'), id: 'other.x' }, { moduleId: MOD })).toBe(false);
    expect(api.registerTheme(theme('x'), { moduleId: 'gone' })).toBe(false);
    expect(api.registerTheme(theme('x'))).toBe(false);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(ADDON_THEMES.size).toBe(0);
  });

  it('loads a stub when it is needed, once', async () => {
    const { api } = setup();
    const load = vi.fn(async () => theme('late'));
    expect(api.registerThemeStub(MOD, { id: `${MOD}.late`, name: 'Late', load })).toBe(true);
    const [a, b] = await Promise.all([api.getTheme(`${MOD}.late`), api.getTheme(`${MOD}.late`)]);
    expect(a).toEqual(b);
    expect(load).toHaveBeenCalledTimes(1);
    expect(STUBS.size).toBe(0);
  });

  it('loads at once the stub a player already wears', async () => {
    const { api } = setup({ dicer: { appearance: { global: { theme: `${MOD}.late` } } } });
    const load = vi.fn(async () => theme('late'));
    api.registerThemeStub(MOD, { id: `${MOD}.late`, name: 'Late', load });
    await settle(5);
    expect(themeById(`${MOD}.late`)?.name).toBe('late');
  });

  it('lists the world`s and the player`s own copies of a module`s theme', () => {
    const { api, values } = setup({
      dicer: { themes: [{ ...theme('mine'), id: 'user.u1.mine', forModule: MOD }] },
    });
    values.set('worldThemes', [{ ...theme('w'), id: 'world.w', forModule: MOD }]);
    expect(api.listThemesFor(MOD).map((t) => t.source)).toEqual(['world', 'user']);
    expect(api.listThemesFor('other')).toEqual([]);
  });
});

describe('v2 theme API: fonts', () => {
  it('keeps the fonts add-ons offer', () => {
    const { api, hooks } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const file = `modules/${MOD}/fonts/A B.woff2`;
    expect(api.registerFont(MOD, { id: `${MOD}.a`, label: ' A ', file })).toBe(true);
    expect(api.listFonts(MOD)).toEqual([{ id: `${MOD}.a`, moduleId: MOD, label: 'A', file }]);
    expect(api.registerFont(MOD, { id: `${MOD}.b`, label: 'B', file: 'javascript:x' })).toBe(false);
    expect(api.unregisterFont(`${MOD}.a`)).toBe(true);
    expect(hooks.fired.filter((n) => n === 'dicer.fontsChanged').length).toBe(2);
  });

  it('loads a theme`s font file once, under the family its look names', async () => {
    const font = `file:modules/${MOD}/fonts/Big Font.woff2`;
    const t = { appearance: { numbers: { font } }, perType: {} };
    const added = [];
    class FontFace {
      constructor(family, src) {
        Object.assign(this, { family, src, load: async () => this });
      }
    }
    const config = { fontDefinitions: {} };
    const options = {
      config,
      FontFace,
      fonts: { add: (f) => added.push(f) },
      route: (p) => `/${p}`,
    };
    expect(await loadThemeFonts([t, t], options)).toBe(true);
    expect(await loadThemeFonts([t], options)).toBe(false);
    expect(added.map((f) => [f.family, f.src])).toEqual([
      ['Dicer xmy-pack-Big-Font', `url("/modules/${MOD}/fonts/Big%20Font.woff2")`],
    ]);
    expect(config.fontDefinitions['Dicer xmy-pack-Big-Font'].editor).toBe(true);
  });

  it('loads a theme`s font file through Foundry, so Dice So Nice`s font list keeps it (issue 37)', async () => {
    const font = `file:modules/${MOD}/fonts/Other.woff2`;
    const t = { appearance: { numbers: { font } }, perType: {} };
    const loadFont = vi.fn(async () => true);
    const added = [];
    const options = {
      config: { fontDefinitions: {} },
      FontFace: class {},
      fonts: { add: (f) => added.push(f) },
      route: (p) => `/${p}`,
      fontConfig: { loadFont },
    };
    expect(await loadThemeFonts([t], options)).toBe(true);
    expect(loadFont).toHaveBeenCalledWith('Dicer xmy-pack-Other', {
      editor: true,
      fonts: [{ urls: [`/modules/${MOD}/fonts/Other.woff2`] }],
    });
    expect(added).toEqual([]);
  });
});

describe('v2 theme API: animated materials', () => {
  const material = (run) => ({ cacheKey: `${MOD}-leds`, beforeShaderCompile: run });
  const shader = () => ({ uniforms: {}, vertexShader: 'v', fragmentShader: 'f' });

  it('goes with the theme`s look as a material setting, on every die type', () => {
    const { api, onMaterial } = setup();
    const run = vi.fn();
    const t = theme('led', '#111111', { perType: { d20: { body: { type: 'metal' } } } });
    expect(api.registerTheme(t, { moduleId: MOD, material: material(run) })).toBe(true);
    const look = dsnAppearance(themeById(t.id));
    for (const part of Object.values(look)) expect(part.materialSettings.addon).toBe(`${MOD}-leds`);
    expect(onMaterial).toHaveBeenCalled();
    const made = createBodyMaterial(DiceMaterial, 'opaque').settings.find(
      (s) => s.id === HOOK_SETTING,
    );
    expect(made.options[`${MOD}-leds`]).toBe('led');
    expect(made.showIf[HOOK_SETTING]).toContain(`${MOD}-leds`);
    api.unregisterTheme(t.id);
    expect(hookSettingOf(`${MOD}-leds`)).toEqual({});
    expect(made.options[`${MOD}-leds`]).toBeUndefined();
    expect(made.showIf[HOOK_SETTING]).toEqual([]);
  });

  it('runs with a clock and the die`s position, and keeps the die drawing', () => {
    const { api } = setup();
    const run = vi.fn((s) => (s.fragmentShader += '\nmine'));
    expect(api.registerMaterial(MOD, material(run))).toBe(`${MOD}-leds`);
    const appearance = { materialSettings: { addon: `${MOD}-leds` } };
    const time = { value: 3 };
    const s = shader();
    expect(runHook(s, 'mat', 'd20', appearance, { uniforms: { time } })).toBe(true);
    expect(s.uniforms.uTime).toBe(time);
    expect(s.fragmentShader).toBe(
      'uniform float uTime;\n#define vDicerPosition vLocalPos\nf\nmine',
    );
    expect(run).toHaveBeenCalledWith(s, 'mat', { themeId: MOD, dieType: 'd20' });
    const mat = { userData: {} };
    markHook(mat, appearance);
    expect(mat.userData).toEqual({ dicerHook: true, animated: true });
    const plain = { userData: {} };
    markHook(plain, { ...appearance, isGhost: true });
    expect(plain.userData).toEqual({ dicerHook: false });
  });

  it('leaves the die whole when a hook throws, and warns once', () => {
    const { api } = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    api.registerMaterial(MOD, {
      cacheKey: `${MOD}-bad`,
      beforeShaderCompile(s) {
        s.fragmentShader = 'half';
        throw new Error('no');
      },
    });
    const s = shader();
    for (let i = 0; i < 2; i++)
      expect(runHook(s, null, 'd6', { materialSettings: { addon: `${MOD}-bad` } }, {})).toBe(false);
    expect([s.vertexShader, s.fragmentShader]).toEqual(['v', 'f']);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('refuses a material that is not the module`s', () => {
    const { api } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(api.registerMaterial(MOD, { cacheKey: 'x', beforeShaderCompile() {} })).toBeNull();
    expect(api.registerMaterial(MOD, { cacheKey: `${MOD}-x` })).toBeNull();
  });
});

describe('v2 theme API: the player`s dice', () => {
  const OWN = { global: { material: 'metal', diceColor: '#abcdef' } };
  const names = (id) => ({ global: { theme: id, chosen: true } });
  const look = (id) => dsnAppearance(themeById(id));
  async function ready(options) {
    const w = setup(options);
    w.api.registerTheme(theme('a', '#aa0000'), { moduleId: MOD });
    w.api.registerTheme(theme('b', '#0000bb'), { moduleId: MOD });
    w.choice.start();
    return w;
  }
  const dsn = () => world.user.flags[DSN].appearance;
  const until = (check) => vi.waitFor(check, { timeout: 2000, interval: 5 });

  it('puts the current look of a chosen theme on once after Dicer changed how it looks', async () => {
    const w = setup({ dicer: { appearance: names(`${MOD}.a`) } });
    w.api.registerTheme(theme('a', '#aa0000'), { moduleId: MOD });
    const old = structuredClone(look(`${MOD}.a`));
    old.global.outlineColor = '#123456';
    await w.user.setFlag(DSN, 'appearance', old);
    w.choice.start();
    await until(() => expect(w.user.getFlag('dicer', 'lookVersion')).toBe(LOOK_VERSION));
    expect(dsn()).toEqual(look(`${MOD}.a`));
    await w.user.setFlag(DSN, 'appearance', old);
    w.choice.start();
    await settle();
    expect(dsn().global.outlineColor).toBe('#123456');
  });

  it('setUserDefault puts a theme on, and default takes it off', async () => {
    const { api, user, values } = await ready();
    expect(api.getUserDefault()).toBe('default');
    expect(await api.setUserDefault(`${MOD}.a`)).toBe(true);
    expect(dsn()).toEqual(look(`${MOD}.a`));
    expect(user.flags.dicer.appearance.global).toMatchObject({ theme: `${MOD}.a`, chosen: true });
    expect(values.get('theme')).toBe(`${MOD}.a`);
    expect(api.getUserDefault()).toBe(`${MOD}.a`);
    expect(await api.setUserDefault('no.such')).toBe(false);
    expect(await api.setUserDefault('default')).toBe(true);
    expect(dsn()).toBeUndefined();
    expect(api.getUserDefault()).toBe('default');
  });

  it('follows the Dicer 1 flag an add-on writes, and gives the player`s own look back after', async () => {
    const { user, values } = await ready({ dsn: { appearance: OWN } });
    await user.setFlag('dicer', 'appearance', names(`${MOD}.a`));
    await until(() => expect(dsn()).toEqual(look(`${MOD}.a`)));
    await world.choice.settled();
    await user.setFlag('dicer', 'appearance', names(`${MOD}.b`));
    await until(() => expect(dsn()).toEqual(look(`${MOD}.b`)));
    await world.choice.settled();
    expect(user.flags.dicer.ownLook).toEqual({ look: OWN, theme: `${MOD}.b` });
    await user.setFlag('dicer', 'appearance', { global: { theme: 'default', chosen: null } });
    await game.settings.set('dicer', 'theme', 'default');
    await until(() => expect(dsn()).toEqual(OWN));
    await world.choice.settled();
    expect(user.flags.dicer.ownLook).toBeUndefined();
    expect(values.get('theme')).toBe('default');
  });

  it('a theme set for a moment, with the flag deleted in between, leaves no trace', async () => {
    const { user } = await ready();
    await world.api.setUserDefault(`${MOD}.a`);
    const before = structuredClone(user.flags.dicer.appearance);
    await user.update({ dicer: { appearance: { '-=global': null } } });
    await user.update({ dicer: { appearance: names(`${MOD}.b`) } });
    await until(() => expect(dsn()).toEqual(look(`${MOD}.b`)));
    await world.choice.settled();
    await user.update({ dicer: { appearance: { '-=global': null } } });
    await user.update({ dicer: { appearance: before } });
    await until(() => expect(dsn()).toEqual(look(`${MOD}.a`)));
    await world.choice.settled();
    expect(world.api.getUserDefault()).toBe(`${MOD}.a`);
  });

  it('forgets the theme when the player changes their dice in DsN', async () => {
    const { api, user, values } = await ready();
    await api.setUserDefault(`${MOD}.a`);
    await user.setFlag(DSN, 'appearance', { global: { diceColor: '#123456' } });
    await until(() => expect(values.get('theme')).toBe('default'));
    expect(user.flags.dicer.appearance.global.theme).toBe('default');
    expect(dsn().global.diceColor).toBe('#123456');
  });

  it('puts on a named theme once its module registers it', async () => {
    const w = setup();
    w.choice.start();
    await w.user.setFlag('dicer', 'appearance', names(`${MOD}.a`));
    await settle(30);
    expect(dsn()).toBeUndefined();
    w.api.registerTheme(theme('a', '#aa0000'), { moduleId: MOD });
    w.choice.onThemes();
    await until(() => expect(dsn()).toEqual(look(`${MOD}.a`)));
    await world.choice.settled();
  });

  it('a GM sets another player`s dice; a player cannot', async () => {
    const { api } = await ready();
    const other = flagDoc('u2');
    expect(await api.setUserDefault(`${MOD}.b`, other)).toBe(true);
    expect(other.flags[DSN].appearance).toEqual(look(`${MOD}.b`));
    expect(api.getUserDefault(other)).toBe(`${MOD}.b`);
    game.user.isGM = false;
    expect(await api.setUserDefault(`${MOD}.a`, other)).toBe(false);
  });

  it('a roll made at once after the change already wears the theme', async () => {
    const { user } = await ready();
    await user.setFlag('dicer', 'appearance', names(`${MOD}.a`));
    const die = { faces: 20, denomination: 'd20', options: {} };
    const dice3d = { DiceFactory: { detectRole: () => 'basic' } };
    dressRoll(null, { roll: { dice: [die] }, user }, { dice3d });
    expect(die.options.appearance.background).toBe('#aa0000');
    await until(() => expect(dsn()).toEqual(look(`${MOD}.a`)));
    const later = { faces: 20, denomination: 'd20', options: {} };
    dressRoll(null, { roll: { dice: [later] }, user }, { dice3d });
    expect(Object.keys(later.options.appearance)).toEqual(['fontScale', 'font']);
    expect(later.options.appearance.fontScale.d20).toBe(0.76);
  });
});

describe('v2 theme API: actors and rolls', () => {
  const dice3d = {
    DiceFactory: { detectRole: ({ options }) => (options.flavor ? 'fire' : 'basic') },
  };
  const roll = (dice, actor) => {
    dressRoll('m1', { roll: { dice }, user: null }, { dice3d, actorOf: () => actor });
    return dice.map((d) => d.options.appearance);
  };
  const die = (options = {}) => ({ faces: 20, denomination: 'd20', options });

  it('sets, reads and clears a character`s theme, complete for every die type', async () => {
    const { api } = setup();
    api.registerTheme(theme('a', '#aa0000'), { moduleId: MOD });
    const actor = flagDoc('a1');
    expect(api.hasActorChoice(actor)).toBe(false);
    expect(await api.setActorTheme(actor, `${MOD}.a`)).toBe(true);
    const look = actor.flags[DSN].appearance;
    expect(Object.keys(look)).toEqual(expect.arrayContaining(['global', 'd4', 'd20', 'd100']));
    expect(look.d6).toMatchObject({ diceColor: '#aa0000', labelInk: 'auto', outlineWidth: 1 });
    expect(look.d6.materialSettings).toMatchObject({ addon: 'none', hollow: false });
    expect(api.getActorTheme(actor)).toBe(`${MOD}.a`);
    expect(await api.setActorTheme(actor, 'default', { ifUnset: true })).toBe(false);
    expect(await api.clearActorTheme(actor)).toBe(true);
    expect(api.getActorTheme(actor)).toBeNull();
    actor.isOwner = false;
    expect(await api.setActorTheme(actor, `${MOD}.a`)).toBe(false);
  });

  it('dresses a character without a choice as a module says; role dice get only its number size', () => {
    const { api } = setup();
    api.registerTheme(theme('a', '#aa0000'), { moduleId: MOD });
    expect(api.registerDefaultProvider(MOD, (x) => (x.id === 'a1' ? `${MOD}.a` : null))).toBe(true);
    const actor = flagDoc('a1');
    expect(api.getActorTheme(actor)).toBe(`${MOD}.a`);
    const own = { colorset: 'fire' };
    const [basic, fire, set] = roll(
      [die(), die({ flavor: 'fire' }), die({ appearance: own })],
      actor,
    );
    expect(basic).toMatchObject({ background: '#aa0000', labelInk: 'auto' });
    expect(basic.diceColor).toBeUndefined();
    expect(Object.keys(fire)).toEqual(['fontScale', 'font']);
    expect(set).toBe(own);
    expect(roll([die()], flagDoc('a2'))).toEqual([undefined]);
  });

  it('reads a character`s Dicer 1 theme', () => {
    const { api } = setup();
    api.registerTheme(theme('a', '#aa0000'), { moduleId: MOD });
    const actor = flagDoc('a1', { dicer: { appearance: { global: { theme: `${MOD}.a` } } } });
    expect(api.getActorTheme(actor)).toBe(`${MOD}.a`);
    expect(roll([die()], actor)[0].background).toBe('#aa0000');
  });

  it('turns a Dicer look on one die into DsN`s, once, keeping what the add-on put beside it', () => {
    setup();
    const d = die({ appearance: { ...theme('x', '#00aa00').appearance, heroMark: 'x' } });
    const [first] = roll([d], null);
    expect(first).toMatchObject({ background: '#00aa00', heroMark: 'x' });
    expect(first.materialSettings.reactions).toBe(false);
    expect(first.body).toBeUndefined();
    expect(roll([d], null)[0]).toBe(first);
  });
});

describe('v2 theme API: damage types', () => {
  it('dresses a type in a theme, also one that comes later, and gives the old look back', () => {
    const { api, damage, roles } = setup();
    api.setDamageThemes({ fire: `${MOD}.fire` });
    expect(roles.get('fire').defaults.global).toEqual({ colorset: 'fire' });
    api.registerTheme(theme('fire', '#ff2200'), { moduleId: MOD });
    damage.refresh();
    expect(roles.get('fire').defaults.global).toMatchObject({
      colorset: 'custom',
      diceColor: '#ff2200',
    });
    api.setDamageThemes({ fire: null });
    const back = roles.get('fire').defaults.global;
    expect(back.colorset).toBe('fire');
    expect(back.diceColor).toBeNull();
    expect(back.materialSettings).toBeNull();
  });

  it('makes a role for a type DsN has none of', () => {
    const { api, dice3d } = setup();
    api.registerTheme(theme('slash'), { moduleId: MOD });
    api.setDamageThemes({ slashing: `${MOD}.slash` });
    expect(dice3d.addRole.mock.calls[0][0]).toMatchObject({
      id: 'slashing',
      label: 'Slashing',
      detectors: { types: ['slashing'] },
    });
  });

  it('takes theme ids through DsN`s addDamageTypeDefaults, and hands it the rest', () => {
    const { api, damage, dice3d, roles } = setup();
    const own = dice3d.addDamageTypeDefaults;
    api.registerTheme(theme('fire', '#ff2200'), { moduleId: MOD });
    acceptThemeIds(dice3d, damage);
    dice3d.addDamageTypeDefaults({ fire: `${MOD}.fire`, cold: { colorset: 'ice' } });
    expect(roles.get('fire').defaults.global.diceColor).toBe('#ff2200');
    expect(own).toHaveBeenCalledExactlyOnceWith({ cold: { colorset: 'ice' } });
  });
});

describe('v2 theme browser with add-ons', () => {
  it('has the add-ons` tabs, sections, badges and stubs', () => {
    const { api } = setup();
    api.registerTheme(theme('a', '#aa0000', { badge: 'Shiny' }), { moduleId: MOD });
    api.registerTheme(theme('hidden'), { moduleId: MOD, showInAll: false });
    const load = async () => theme('late');
    const preview = 'modules/my-pack/late.webp';
    api.registerThemeStub(MOD, { id: `${MOD}.late`, name: 'Late', preview, load });
    api.registerBrowserTab(MOD, {
      id: `${MOD}.tab`,
      label: 'Mine',
      icon: 'fa-solid fa-gift',
      filter: (t) => t.moduleId === MOD,
      sort: (a, b) => a.name.localeCompare(b.name),
      sections: (t) => (t.name === 'Late' ? 'Later' : 'Now'),
    });
    const localize = (k) => k;
    const all = browserContext({ localize });
    expect(all.filters.map((f) => f.id)).toEqual(['all', 'builtin', `${MOD}.tab`]);
    const ids = all.cards.map((c) => c.id);
    expect(ids).toContain(`${MOD}.a`);
    expect(ids).not.toContain(`${MOD}.hidden`);
    expect(all.cards.find((c) => c.id === `${MOD}.a`)).toMatchObject({
      sourceLabel: 'Shiny',
      showBadge: true,
    });
    const mine = browserContext({ filter: `${MOD}.tab`, localize, inUse: `${MOD}.a` });
    expect(mine.cards.map((c) => [c.id, c.section, c.isDefault])).toEqual([
      [`${MOD}.a`, 'Now', true],
      [`${MOD}.hidden`, '', false],
      [`${MOD}.late`, 'Later', false],
    ]);
    expect(mine.cards[1].sourceLabel).toBe('My Pack');
    expect(mine.cards[2]).toMatchObject({ stub: true, preview, dice: [] });
    expect(mine.detail.id).toBe(`${MOD}.a`);
    expect(browserContext({ query: 'zzz', localize }).noMatch).toBe(true);
    api.unregisterBrowserTab(`${MOD}.tab`);
    expect(browserContext({ filter: `${MOD}.tab`, localize }).filter).toBe('all');
  });
});

describe('carrying an add-on`s Dicer 1 theme', () => {
  it('waits for the module to register it', async () => {
    const { api, user, hooks } = setup({
      dicer: { appearance: { global: { theme: `${MOD}.a`, chosen: true } } },
    });
    const notify = vi.fn();
    const carried = carryThemes({ user, socket: null, notify });
    await settle(5);
    expect(user.flags[DSN].appearance).toBeUndefined();
    api.registerTheme(theme('a', '#aa0000'), { moduleId: MOD });
    expect(await carried).toBe(true);
    expect(user.flags[DSN].appearance.global.diceColor).toBe('#aa0000');
    expect(notify.mock.calls).toEqual([['Carried', { name: 'a' }]]);
    expect(hooks.fired).toContain('dicer.themesChanged');
  });

  it('does not wait for a module that is off, and says what is missing', async () => {
    const { user } = setup({
      dicer: { appearance: { global: { theme: 'gone.a', chosen: true } } },
    });
    const notify = vi.fn();
    expect(await carryThemes({ user, socket: null, notify })).toBe(false);
    expect(notify.mock.calls).toEqual([['NotCarried', {}]]);
  });

  it('carries the player`s own Dicer 1 theme', async () => {
    const own = { ...theme('mine', '#00bb00'), id: 'user.u1.mine' };
    const { user } = setup({
      dicer: { themes: [own], appearance: { global: { theme: own.id, chosen: true } } },
    });
    expect(await carryThemes({ user, socket: null, notify: vi.fn() })).toBe(true);
    expect(user.flags[DSN].appearance.global.diceColor).toBe('#00bb00');
  });
});

describe('v2 a theme the player wears is changed', () => {
  const ours = (color) => ({
    id: 'world.ours',
    name: 'Ours',
    appearance: { body: { type: 'opaque', color }, numbers: { fill: 'paint' } },
  });

  async function wearing() {
    const w = setup();
    w.values.set('worldThemes', [ours('#203020')]);
    w.choice.start({ named: null });
    await w.choice.use(themeById('world.ours'));
    await settle(5);
    return w;
  }

  it('puts the changed theme on the dice', async () => {
    const w = await wearing();
    expect(w.user.getFlag(DSN, 'appearance').global.diceColor).toBe('#203020');
    w.values.set('worldThemes', [ours('#aa3300')]);
    w.choice.onThemes();
    await settle(5);
    await w.choice.settled();
    expect(w.user.getFlag(DSN, 'appearance').global.diceColor).toBe('#aa3300');
  });

  it('leaves dice the player changed themselves', async () => {
    const w = await wearing();
    const mine = structuredClone(w.user.getFlag(DSN, 'appearance'));
    mine.global.diceColor = '#0000ff';
    await w.user.unsetFlag(DSN, 'appearance');
    await w.user.setFlag(DSN, 'appearance', mine);
    await settle(5);
    w.values.set('worldThemes', [ours('#aa3300')]);
    w.choice.onThemes();
    await settle(5);
    await w.choice.settled();
    expect(w.user.getFlag(DSN, 'appearance').global.diceColor).toBe('#0000ff');
  });
});

describe('v2 number size on the table', () => {
  const dice3d = {
    DiceFactory: { detectRole: ({ options }) => (options.flavor ? 'fire' : 'basic') },
  };
  const d = (faces = 20, options = {}) => ({ faces, denomination: `d${faces}`, options });

  it('gives each die the number size of the player`s look, which Dice So Nice does not read', () => {
    const user = flagDoc('u1', {
      [DSN]: {
        appearance: {
          global: { fontScale: { d20: 0.65, d6: 0.845 } },
          d4: { fontScale: { d4: 1.2 } },
        },
      },
    });
    const dice = [d(20), d(6), d(4), d(8), d(20, { flavor: 'fire' }), d(20, { colorset: 'fire' })];
    dressRoll(null, { roll: { dice }, user }, { dice3d });
    expect(dice.map((x) => x.options.appearance?.fontScale?.[`d${x.faces}`] ?? null)).toEqual([
      0.65,
      0.845,
      1.2,
      null,
      0.65,
      null,
    ]);
  });

  it('leaves dice of a look at its usual size alone', () => {
    const user = flagDoc('u1', { [DSN]: { appearance: { global: { diceColor: '#000000' } } } });
    const die = d(20);
    dressRoll(null, { roll: { dice: [die] }, user }, { dice3d });
    expect(die.options.appearance).toBeUndefined();
  });

  it('sizes a character`s theme for every die, d4 included', () => {
    const actor = flagDoc('a1', {
      [DSN]: { appearance: { global: { fontScale: { d4: 0.5, d20: 0.5 } } } },
    });
    const dice = [d(20), d(4)];
    dressRoll('m1', { roll: { dice }, user: null }, { dice3d, actorOf: () => actor });
    expect(dice.map((x) => x.options.appearance.fontScale[`d${x.faces}`])).toEqual([0.5, 0.5]);
  });
});

describe('themes whose interior is not drawn', () => {
  it('warns when a body other than resin has an interior', async () => {
    const { warnHiddenInsides } = await import('../../src/v2/api/theme-api.js');
    const { normalizeTheme } = await import('../../src/themes/themes.js');
    const raw = {
      id: 'p.confetti',
      name: 'Confetti',
      appearance: { body: { type: 'opaque', color: '#ffffff' }, interior: { type: 'glitter' } },
    };
    const warn = vi.fn();
    expect(warnHiddenInsides(raw, normalizeTheme(raw, 'addon'), warn)).toBe(true);
    expect(warn.mock.calls[0][0]).toContain('opaque');
    const resin = {
      ...raw,
      appearance: { ...raw.appearance, body: { type: 'resin', color: '#ffffff' } },
    };
    expect(warnHiddenInsides(resin, normalizeTheme(resin, 'addon'), warn)).toBe(false);
  });
});
