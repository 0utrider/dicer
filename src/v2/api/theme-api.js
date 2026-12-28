import { BROWSER_TABS, loadStub, metaOf, SHOW_IN_ALL, STUBS } from '../../api/addon-registry.js';
import { ADDON_FONTS } from '../../api/addon-fonts.js';
import {
  ACCESSORIES_HOOK,
  PET_ACCESSORIES,
  PET_ACCESSORY_SLOTS,
} from '../../api/pet-accessories.js';
import { MATERIALS, PROVIDERS } from '../../api/theme-registry.js';
import { chosenRef, neverChoseRef, readUserLooks } from '../../compat/user-looks.js';
import { normalizeAppearance } from '../../look/appearance.js';
import { ADDON_THEMES, normalizeTheme } from '../../themes/themes.js';
import { offerHook, withdrawHook } from '../materials/hooks.js';
import { actorTheme, clearActorTheme, hasActorChoice, setActorTheme } from '../themes/actors.js';
import { applyAppearance, useTheme } from '../themes/apply.js';
import { userTheme } from '../themes/choice.js';
import { DAMAGE_THEMES } from '../themes/damage.js';
import {
  loadTheme,
  themeById,
  THEMES_HOOK,
  userThemes,
  watchStubs,
  worldThemes,
} from '../themes/library.js';

const MODULE = 'dicer';
export const FONTS_HOOK = 'dicer.fontsChanged';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;
const refuse = (what, needs, id) => {
  console.warn(`Dicer | ${what}: ${needs}`, id);
  return false;
};
const hiddenInside = (raw, a) =>
  isObj(raw?.interior) &&
  isStr(raw.interior.type) &&
  raw.interior.type !== 'none' &&
  a?.body?.type !== 'resin';
export function warnHiddenInsides(raw, t, warn = console.warn) {
  const looks = [[raw.appearance, t.appearance]];
  for (const [type, a] of Object.entries(t.perType ?? {})) looks.push([raw.perType?.[type], a]);
  const types = looks.filter(([r, a]) => hiddenInside(r, a)).map(([, a]) => a.body.type);
  if (types.length)
    warn(
      `Dicer | registerTheme: the interior of "${t.id}" is not drawn, only resin bodies show one (this theme's body: ${[...new Set(types)].join(', ')})`,
    );
  return types.length > 0;
}
const copyOf = (t) => ({
  id: t.id,
  name: t.name,
  appearance: t.appearance,
  perType: t.perType ?? {},
  ...(t.forModule && { forModule: t.forModule }),
});

/**
 * Dicer's API for other modules (THEME-API.md). `choice` changes this player's own dice, `damage`
 * the damage types' dice; `onMaterial` hears that dice already drawn may be out of date.
 */
export function createThemeApi({
  hooks = globalThis.Hooks,
  modules = () => globalThis.game?.modules,
  choice,
  damage,
  onMaterial = () => {},
} = {}) {
  const fire = (name) => {
    try {
      hooks?.callAll?.(name);
    } catch (err) {
      console.error(`dicer: a listener of ${name} failed`, err);
    }
  };
  const changed = () => fire(THEMES_HOOK);
  const isModule = (id) => isStr(id) && !!modules()?.get?.(id);
  const owns = (id, moduleId) =>
    isStr(id) &&
    id.length > moduleId.length + 1 &&
    (id.startsWith(`${moduleId}-`) || id.startsWith(`${moduleId}.`));

  function setShowInAll(id, rule) {
    if (typeof rule === 'boolean' || typeof rule === 'function') SHOW_IN_ALL.set(id, rule);
    else SHOW_IN_ALL.delete(id);
  }

  function dropMaterials(match) {
    for (const [id, m] of MATERIALS)
      if (match(m, id)) {
        MATERIALS.delete(id);
        withdrawHook(id);
      }
  }

  function addMaterial(moduleId, material, themeId = moduleId, label = null) {
    const id = isObj(material) ? material.cacheKey : null;
    if (
      !isModule(moduleId) ||
      !owns(id, moduleId) ||
      id.length > 64 ||
      typeof material.beforeShaderCompile !== 'function'
    ) {
      refuse(
        'registerMaterial',
        'needs an installed moduleId, a cacheKey starting with "<moduleId>-" or "<moduleId>." (64 characters at most) and a beforeShaderCompile function',
        id,
      );
      return null;
    }
    MATERIALS.set(id, {
      cacheKey: id,
      moduleId,
      themeId,
      run: (shader, mat, about) => material.beforeShaderCompile(shader, mat, about),
    });
    offerHook(id, label ?? id.slice(moduleId.length + 1).replace(/[-_.]+/g, ' '));
    onMaterial(id);
    return id;
  }

  /** Stubs a stored choice names load at once, so no roll meets one that has not. */
  let preloading = false;
  function preloadStubs() {
    if (preloading) return;
    preloading = true;
    queueMicrotask(() => {
      preloading = false;
      const ids = new Set(DAMAGE_THEMES.values());
      const slots = (doc) => {
        for (const ref of Object.values(readUserLooks(doc, { fill: false }))) ids.add(ref.theme);
      };
      for (const user of globalThis.game?.users ?? []) slots(user);
      for (const actor of globalThis.game?.actors ?? []) slots(actor);
      for (const id of ids) if (STUBS.has(id)) loadStub(id, { hooks });
    });
  }

  return {
    registerTheme(theme, { moduleId, showInAll, material } = {}) {
      if (
        !isModule(moduleId) ||
        !isObj(theme) ||
        !isStr(theme.id) ||
        !theme.id.startsWith(`${moduleId}.`)
      )
        return refuse(
          'registerTheme',
          'the id must start with "<moduleId>." of an installed module',
          theme?.id,
        );
      let raw = theme;
      if (material !== undefined) {
        const id = addMaterial(moduleId, material, theme.id, isStr(theme.name) ? theme.name : null);
        if (!id) return false;
        const tag = (a) => (isObj(a) ? { ...a, material: id } : a);
        raw = { ...theme, appearance: tag(theme.appearance) };
        if (isObj(theme.perType))
          raw.perType = Object.fromEntries(
            Object.entries(theme.perType).map(([type, a]) => [type, tag(a)]),
          );
        dropMaterials((m, key) => m.themeId === theme.id && key !== id);
      }
      const t = normalizeTheme(raw, 'addon');
      if (!t) return false;
      warnHiddenInsides(raw, t);
      if (material === undefined) dropMaterials((m) => m.themeId === t.id);
      STUBS.delete(t.id);
      ADDON_THEMES.set(
        t.id,
        Object.freeze({ ...t, ...metaOf(theme), moduleId, forModule: moduleId }),
      );
      setShowInAll(t.id, showInAll);
      changed();
      return true;
    },
    unregisterTheme(id) {
      dropMaterials((m) => m.themeId === id);
      const stubbed = STUBS.delete(id);
      const had = ADDON_THEMES.delete(id) || stubbed;
      SHOW_IN_ALL.delete(id);
      if (had) changed();
      return had;
    },
    listThemes: (moduleId) =>
      [...ADDON_THEMES.values()]
        .filter((t) => !moduleId || t.moduleId === moduleId)
        .map((t) => structuredClone(t)),
    async getTheme(id, user = globalThis.game?.user) {
      const theme = isStr(id) ? await loadTheme(id, user) : null;
      return theme ? structuredClone(copyOf(theme)) : null;
    },
    listThemesFor(moduleId, user = globalThis.game?.user) {
      if (!isStr(moduleId)) return [];
      return [...worldThemes(), ...userThemes(user)]
        .filter((t) => t.forModule === moduleId)
        .map((t) => structuredClone({ ...copyOf(t), source: t.source }));
    },
    registerThemeStub(moduleId, stub) {
      if (
        !isModule(moduleId) ||
        !isObj(stub) ||
        !isStr(stub.id) ||
        !stub.id.startsWith(`${moduleId}.`) ||
        !isStr(stub.name) ||
        typeof stub.load !== 'function'
      )
        return refuse(
          'registerThemeStub',
          'needs an installed moduleId, an id starting with "<moduleId>.", a name and a load function',
          stub?.id,
        );
      if (ADDON_THEMES.has(stub.id)) return false;
      const { id, name, load } = stub;
      STUBS.set(id, { id, moduleId, name, ...metaOf(stub), load, loading: null, failed: false });
      setShowInAll(id, stub.showInAll);
      watchStubs();
      changed();
      preloadStubs();
      return true;
    },
    registerBrowserTab(moduleId, tab) {
      if (
        !isModule(moduleId) ||
        !isObj(tab) ||
        !owns(tab.id, moduleId) ||
        tab.id.includes(' ') ||
        !isStr(tab.label) ||
        typeof tab.filter !== 'function'
      )
        return refuse(
          'registerBrowserTab',
          'needs an installed moduleId, an id starting with "<moduleId>-" or "<moduleId>.", a label and a filter function',
          tab?.id,
        );
      const fn = (f) => (typeof f === 'function' ? f : undefined);
      BROWSER_TABS.set(tab.id, {
        id: tab.id,
        moduleId,
        label: tab.label,
        icon: isStr(tab.icon) ? tab.icon : '',
        filter: tab.filter,
        sort: fn(tab.sort),
        sections: fn(tab.sections),
      });
      changed();
      return true;
    },
    unregisterBrowserTab(id) {
      const had = BROWSER_TABS.delete(id);
      if (had) changed();
      return had;
    },
    registerFont(moduleId, font) {
      const value = `file:${font?.file}`;
      if (
        !isModule(moduleId) ||
        !isObj(font) ||
        !isStr(font.id) ||
        !font.id.startsWith(`${moduleId}.`) ||
        !isStr(font.label?.trim?.()) ||
        !isStr(font.file) ||
        normalizeAppearance({ numbers: { font: value } }).numbers.font !== value
      )
        return refuse(
          'registerFont',
          'needs an installed moduleId, an id starting with "<moduleId>.", a label and a usable font file path',
          font?.id,
        );
      const { id, file } = font;
      ADDON_FONTS.set(id, { id, moduleId, label: font.label.trim(), file });
      fire(FONTS_HOOK);
      return true;
    },
    unregisterFont(id) {
      const had = ADDON_FONTS.delete(id);
      if (had) fire(FONTS_HOOK);
      return had;
    },
    listFonts: (moduleId) =>
      [...ADDON_FONTS.values()]
        .filter((f) => !moduleId || f.moduleId === moduleId)
        .map((f) => ({ ...f })),
    registerMaterial(moduleId, material) {
      const id = addMaterial(moduleId, material);
      if (id) changed(); // a look already registered may name it
      return id;
    },
    registerPetAccessory(moduleId, accessory) {
      const a = isObj(accessory) ? accessory : {};
      const slot = a.slot ?? 'head';
      if (
        !isModule(moduleId) ||
        !owns(a.id, moduleId) ||
        !isStr(a.model) ||
        !/\.(glb|gltf)$/i.test(a.model) ||
        !PET_ACCESSORY_SLOTS.includes(slot)
      )
        return refuse(
          'registerPetAccessory',
          'needs an installed moduleId, an id starting with "<moduleId>-" or "<moduleId>.", a .glb model and the slot "head"',
          a.id,
        );
      PET_ACCESSORIES.delete(a.id); // registered again, it is the latest and wins its slot
      PET_ACCESSORIES.set(a.id, {
        id: a.id,
        moduleId,
        slot,
        model: a.model,
        scale: Number.isFinite(a.scale) && a.scale > 0 ? a.scale : 1,
        offset: isObj(a.offset) ? { ...a.offset } : null,
        tilt: isObj(a.tilt) ? { ...a.tilt } : null,
        bone: isStr(a.bone) ? a.bone : null,
        kinds: isObj(a.kinds) ? { ...a.kinds } : null,
        when: typeof a.when === 'function' ? a.when : null,
      });
      fire(ACCESSORIES_HOOK);
      return true;
    },
    unregisterPetAccessory(id) {
      const had = PET_ACCESSORIES.delete(id);
      if (had) fire(ACCESSORIES_HOOK);
      return had;
    },
    getUserDefault: (user = globalThis.game?.user) => userTheme(user) ?? 'default',
    async setUserDefault(themeId, user = globalThis.game?.user) {
      const me = globalThis.game?.user;
      if (!user || !me || !isStr(themeId) || (user !== me && !me.isGM)) return false;
      if (themeId === 'default') {
        if (user === me) await choice.clear();
        else {
          if (userTheme(user)) await applyAppearance(null, user);
          await user.setFlag(MODULE, 'appearance', { global: neverChoseRef() });
        }
        return true;
      }
      const theme = await loadTheme(themeId, user);
      if (!theme) return false;
      if (user === me) await choice.use(theme);
      else {
        await useTheme(theme, user);
        await user.setFlag(MODULE, 'appearance', { global: chosenRef(theme.id) });
      }
      return true;
    },
    hasActorChoice,
    getActorTheme: actorTheme,
    async setActorTheme(actor, themeId, { ifUnset = false } = {}) {
      if (!actor?.isOwner || (ifUnset && hasActorChoice(actor))) return false;
      const theme = await loadTheme(themeId);
      if (!theme) return false;
      await setActorTheme(actor, theme);
      return true;
    },
    async clearActorTheme(actor) {
      if (!actor?.isOwner) return false;
      await clearActorTheme(actor);
      return true;
    },
    registerDefaultProvider(moduleId, fn) {
      if (!isModule(moduleId) || typeof fn !== 'function') return false;
      PROVIDERS.set(moduleId, fn);
      changed();
      return true;
    },
    setDamageThemes: (map) => damage.set(map),
    /** DsN prepares dice itself; kept so an add-on for Dicer 1 can go on calling it. */
    warmThemes: (ids) =>
      Array.isArray(ids) ? ids.filter((id) => isStr(id) && themeById(id)).length : 0,
  };
}
