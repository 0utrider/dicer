import { BROWSER_TABS, inAll, STUBS, stubView, tabEntries } from '../../api/addon-registry.js';
import { applyAppearance, DSN, themeInUse, useTheme } from './apply.js';
import { userTheme } from './choice.js';
import { themeFontsLoaded } from './fonts.js';
import { loadTheme, themeById, themesFor, userThemes, worldThemes } from './library.js';
import { PICTURE_TYPES, pictureQueue } from './pictures.js';
import { openEditor, throwLook } from './editor.js';
import { saveProfile } from './migrate.js';
import { actorTheme } from './actors.js';
import {
  assignTarget,
  clearTarget,
  DEFAULT_TARGET,
  ownedActors,
  parseTarget,
  targetContext,
} from './targets.js';

export { applyAppearance, themeInUse, useTheme };

const APP_ID = 'dicer-theme-browser';
const CARD_SIZE = 96;
const DETAIL_SIZE = 220;
const DIE_SIZE = 56;
const FILTERS = Object.freeze({
  all: 'DICER.Themes.Filter_all',
  builtin: 'DICER.Themes.Source.builtin',
  world: 'DICER.Themes.Source.world',
  user: 'DICER.Themes.Source.user',
});

export const matching = (themes, query) => {
  const q = query.trim().toLowerCase();
  return q ? themes.filter((t) => t.name.toLowerCase().includes(q)) : themes;
};

const isPath = (icon) => /[/.]/.test(icon);

/** The gallery as the window and the add-ons that extend it read it: Dicer 1's context, by the same names. */
export function browserContext({
  themes = [...themesFor(), ...[...STUBS.values()].map(stubView)],
  filter: wanted = 'all',
  query = '',
  selected = null,
  inUse = null,
  isGM = globalThis.game?.user?.isGM === true,
  localize = (k) => globalThis.game?.i18n?.localize(k) ?? k,
  moduleTitle = (id) => globalThis.game?.modules?.get(id)?.title ?? id,
} = {}) {
  const filter = Object.hasOwn(FILTERS, wanted) || BROWSER_TABS.has(wanted) ? wanted : 'all';
  const found = matching(themes, query);
  const all = found.filter((t) => t.source !== 'addon' || inAll(t));
  const tabs = [...BROWSER_TABS.values()].map((tab) => ({ tab, entries: tabEntries(tab, found) }));
  const own = tabs.find(({ tab }) => tab.id === filter)?.entries;
  const shown =
    own ??
    (filter === 'all' ? all : found.filter((t) => t.source === filter)).map((theme) => ({ theme }));
  const chosen = [selected, inUse].find((id) => shown.some((e) => e.theme.id === id));
  const selectedId = chosen ?? shown[0]?.theme.id ?? null;
  let heading = '';
  const cards = shown.map(({ theme: t, section }) => {
    const starts = (section ?? '') !== heading;
    heading = section ?? '';
    return {
      id: t.id,
      name: t.name,
      source: t.source,
      sourceLabel:
        t.source === 'addon' ? t.badge || moduleTitle(t.moduleId) : localize(FILTERS[t.source]),
      showBadge: t.source !== 'builtin',
      section: starts ? heading : '',
      preview: t.preview ?? '',
      stub: !!t.stub,
      swatch: t.appearance?.body?.color ?? '#444',
      credit: t.author ? localize('DICER.Themes.By').replace('{name}', t.author) : '',
      selected: t.id === selectedId,
      isDefault: t.id === inUse,
      slotCount: 0,
      dice: t.stub ? [] : PICTURE_TYPES,
      canEdit: t.source === 'user' || (t.source === 'world' && isGM),
      canCopy: !t.stub,
    };
  });
  const tabFilters = Object.entries(FILTERS)
    .map(([id, key]) => ({
      id,
      label: localize(key),
      active: id === filter,
      count: id === 'all' ? all.length : found.filter((t) => t.source === id).length,
      any: id === 'all' || id === 'builtin' || themes.some((t) => t.source === id),
    }))
    .filter((f) => f.any)
    .concat(
      tabs.map(({ tab, entries }) => ({
        id: tab.id,
        label: localize(tab.label),
        active: tab.id === filter,
        count: entries.length,
        iconClass: tab.icon && !isPath(tab.icon) ? tab.icon : '',
        iconSrc: tab.icon && isPath(tab.icon) ? tab.icon : '',
      })),
    );
  return {
    filter,
    filters: tabFilters,
    query,
    cards,
    hasCards: cards.length > 0,
    noMatch: cards.length === 0 && query.trim() !== '',
    detail: cards.find((c) => c.selected) ?? null,
  };
}

/** What Duplicate starts from: the theme itself, as the editor looks up no module's theme by its id. */
export const copyBase = (id) => themeById(id) ?? id;

let ThemeBrowser = null;

export function themeBrowserClass() {
  if (ThemeBrowser) return ThemeBrowser;
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

  ThemeBrowser = class DicerThemeBrowser extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: APP_ID,
      tag: 'div',
      classes: ['dicer-theme-browser'],
      window: { title: 'DICER.Themes.Title', icon: 'fa-solid fa-dice-d20', resizable: true },
      position: { width: 900, height: 680 },
      actions: {
        filter: DicerThemeBrowser.#onFilter,
        select: DicerThemeBrowser.#onSelect,
        openPet: () => void game.modules.get('dicer')?.api?.openPet?.(),
        openSettings: () => void openDsnSettings(),
        use: DicerThemeBrowser.#onUse,
        create: () => void openEditor({ onSave: refreshThemeBrowser }),
        edit: (_e, t) => void openEditor({ themeId: t.dataset.theme, onSave: afterEdit }),
        copy: (_e, t) => void openEditor({ base: copyBase(t.dataset.theme), onSave: refreshThemeBrowser }),
        remove: DicerThemeBrowser.#onRemove,
        throw: DicerThemeBrowser.#onThrow,
        saveProfile: DicerThemeBrowser.#onSaveProfile,
        useFor: DicerThemeBrowser.#onUseFor,
        clearTarget: DicerThemeBrowser.#onClearTarget,
        exportThemes: DicerThemeBrowser.#onExport,
        exportOne: DicerThemeBrowser.#onExportOne,
        importThemes: DicerThemeBrowser.#onImport,
      },
    };

    static PARTS = {
      body: {
        template: 'modules/dicer/templates/v2-theme-browser.hbs',
        scrollable: ['.dicer-theme-grid'],
      },
    };

    #selected = null;
    #query = '';
    #filter = 'all';
    #urls = new Map();
    #stop = null;
    #target = DEFAULT_TARGET;

    focusTarget(target) {
      const parsed = parseTarget(target);
      this.#target = parsed ? String(target) : DEFAULT_TARGET;
      if (parsed?.kind !== 'actor') return;
      const actor = ownedActors().find((a) => a.id === parsed.key);
      const id = actor && actorTheme(actor);
      if (id && themeById(id)) {
        this.#filter = 'all';
        this.#query = '';
        this.#selected = id;
      }
    }

    async _prepareContext() {
      const context = browserContext({
        filter: this.#filter,
        query: this.#query,
        selected: this.#selected,
        inUse: userTheme(game.user),
      });
      this.#filter = context.filter;
      this.#selected = context.detail?.id ?? null;
      const theme = context.detail ? themeById(context.detail.id) : null;
      const targeting = targetContext(theme, this.#target);
      this.#target = targeting.value;
      const exportWorld = this.#filter === 'world';
      return {
        ...context,
        targeting,
        exportLabel: exportWorld ? 'DICER.V2.ThemeUi.ExportWorld' : 'DICER.Themes.ExportMine',
        hidden: !game.dice3d?.renderDieImage,
      };
    }

    _onRender() {
      const place = this.element.querySelector('select[name=dicerTarget]');
      place?.addEventListener('change', () => {
        this.#target = place.value;
        this.render();
      });
      const file = this.element.querySelector('input.dicer-theme-file');
      file?.addEventListener('change', async () => {
        const chosen = file.files?.[0];
        file.value = '';
        if (chosen) await this.#importFile(chosen);
      });
      const search = this.element.querySelector('input[name=dicerThemeSearch]');
      search?.addEventListener('input', () => {
        this.#query = search.value;
        this.render().then(() => {
          const again = this.element.querySelector('input[name=dicerThemeSearch]');
          again?.focus();
          again?.setSelectionRange(again.value.length, again.value.length);
        });
      });
      this.#loadPictures();
    }

    async #loadPictures() {
      this.#stop?.();
      let stopped = false;
      this.#stop = () => void (stopped = true);
      await themeFontsLoaded();
      if (stopped || !this.element?.isConnected) return;
      const themes = new Map(themesFor().map((t) => [t.id, t]));
      const jobs = [];
      for (const img of this.element.querySelectorAll('img.dicer-thumb[data-die]')) {
        const theme = themes.get(img.dataset.theme);
        if (!theme) continue;
        const job = [theme, img.dataset.die || 'd20', Number(img.dataset.size) || CARD_SIZE];
        const made = this.#urls.get(DicerThemeBrowser.#key(job));
        if (made?.theme === theme) DicerThemeBrowser.#show(img, made.url);
        else jobs.push([job, img]);
      }
      jobs.sort(
        (a, b) =>
          Number(!!b[1].closest('.dicer-theme-detail')) -
          Number(!!a[1].closest('.dicer-theme-detail')),
      );
      const imgs = new Map(jobs.map(([job, img]) => [job, img]));
      this.#stop = pictureQueue(
        jobs.map(([job]) => job),
        (job, url) => {
          if (!url) return;
          this.#urls.set(DicerThemeBrowser.#key(job), { theme: job[0], url });
          DicerThemeBrowser.#show(imgs.get(job), url);
        },
      );
    }

    static #key = ([theme, die, size]) => `${theme.id}|${die}|${size}`;

    static #show(img, url) {
      if (!img?.isConnected) return;
      img.src = url;
      img.hidden = false;
      img.closest('.dicer-stage, .dicer-die')?.classList.add('has-thumb');
    }

    static #onFilter(_event, target) {
      this.#filter = target.dataset.filter;
      this.render();
    }

    static async #onSelect(_event, target) {
      const id = target.closest('[data-theme]')?.dataset.theme ?? null;
      this.#selected = id;
      const stub = STUBS.get(id);
      this.render();
      if (stub && !(await loadTheme(id)))
        ui.notifications.warn(game.i18n.format('DICER.V2.Themes.LoadFailed', { name: stub.name }));
    }

    static async #onUse(_event, target) {
      const theme = await loadTheme(target.dataset.theme);
      if (!theme) return;
      await pick(theme);
      ui.notifications.info(game.i18n.format('DICER.V2.Themes.Applied', { name: theme.name }));
      this.render();
    }

    static async #onThrow(_event, target) {
      const theme = await loadTheme(target.dataset.theme);
      if (theme) await throwLook(theme);
    }

    static async #onSaveProfile(_event, target) {
      const theme = await loadTheme(target.dataset.theme);
      if (!theme) return;
      const name = await saveProfile(theme, game.user);
      ui.notifications.info(game.i18n.format('DICER.V2.Themes.ProfileSaved', { name }));
    }

    static async #onUseFor(_event, target) {
      const theme = await loadTheme(target.dataset.theme);
      if (!theme) return;
      const ok = await assignTarget(this.#target, theme, { useDefault: pick });
      if (!ok) return void ui.notifications.warn(game.i18n.localize('DICER.Themes.NotAllowed'));
      ui.notifications.info(
        game.i18n.format('DICER.V2.ThemeUi.UsedFor', {
          name: theme.name,
          target: targetContext(null, this.#target).label,
        }),
      );
      this.render();
    }

    static async #onClearTarget() {
      const ok = await clearTarget(this.#target);
      if (!ok) return void ui.notifications.warn(game.i18n.localize('DICER.Themes.NotAllowed'));
      ui.notifications.info(game.i18n.localize('DICER.Themes.Cleared'));
      this.render();
    }

    static async #onExport() {
      const world = this.#filter === 'world';
      const themes = world ? worldThemes() : userThemes(game.user);
      if (!themes.length)
        return void ui.notifications.warn(
          game.i18n.localize(
            world ? 'DICER.V2.ThemeUi.NoWorldThemes' : 'DICER.Themes.NothingToExport',
          ),
        );
      const { exportToFile } = await import('./files.js');
      exportToFile(themes, world ? 'world' : 'user');
    }

    static async #onExportOne(_event, target) {
      const theme = await loadTheme(target.dataset.theme);
      if (!theme) return;
      const { exportToFile } = await import('./files.js');
      exportToFile([theme], theme.source);
    }

    static #onImport() {
      this.element.querySelector('input.dicer-theme-file')?.click();
    }

    async #importFile(file) {
      try {
        const { importText } = await import('./files.js');
        const text = await foundry.utils.readTextFromFile(file);
        const { themes, warnings, profiles, refused } = await importText(text);
        if (refused)
          return void ui.notifications.warn(game.i18n.localize('DICER.Themes.StoredUnusable'));
        const summary = `${game.i18n.localize('DICER.Themes.Imported')} ${themes.length}`;
        const saved = profiles.length
          ? ` ${game.i18n.format('DICER.V2.ThemeUi.ImportedProfiles', { names: profiles.join(', ') })}`
          : '';
        if (warnings.length) ui.notifications.warn(`${summary}.${saved} ${warnings.join(' ')}`);
        else ui.notifications.info(`${summary}.${saved}`);
        if (themes.length) {
          this.#filter = 'user';
          this.#query = '';
          this.#selected = themes[0].id;
        }
      } catch (err) {
        ui.notifications.error(
          `${game.i18n.localize('DICER.Themes.ImportFailed')} ${err?.message ?? err}`,
        );
      }
      this.render();
    }

    static async #onRemove(_event, target) {
      const id = target.dataset.theme;
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: 'DICER.Themes.Delete' },
        content: `<p>${game.i18n.localize('DICER.Themes.ConfirmDelete')}</p>`,
      });
      if (!ok) return;
      await removeTheme(id);
      if (this.#selected === id) this.#selected = null;
      this.render();
    }

    _onClose(options) {
      this.#stop?.();
      super._onClose?.(options);
    }
  };
  ThemeBrowser.SIZES = { CARD_SIZE, DETAIL_SIZE, DIE_SIZE };
  return ThemeBrowser;
}

let pick = (theme) => useTheme(theme);

const ownList = (list) => (Array.isArray(list) ? list : []);

export async function removeTheme(id, { game: g = globalThis.game } = {}) {
  const mine = ownList(g.user.getFlag('dicer', 'themes'));
  if (mine.some((t) => t?.id === id)) {
    await g.user.setFlag(
      'dicer',
      'themes',
      mine.filter((t) => t?.id !== id),
    );
    return 'user';
  }
  if (!g.user.isGM) return null;
  const world = ownList(g.settings.get('dicer', 'worldThemes'));
  if (!world.some((t) => t?.id === id)) return null;
  await g.settings.set(
    'dicer',
    'worldThemes',
    world.filter((t) => t?.id !== id),
  );
  return 'world';
}

function openDsnSettings() {
  const Menu = game.settings.menus.get(`${DSN}.${DSN}`)?.type;
  if (Menu) new Menu().render({ force: true });
}

const openWindow = () => foundry.applications.instances.get(APP_ID);

export function openThemeBrowser({ target } = {}) {
  const App = themeBrowserClass();
  const open = openWindow() ?? new App();
  if (target) open.focusTarget(target);
  open.render({ force: true });
  return open;
}

/** Draws an open window again after the themes changed. */
export const refreshThemeBrowser = () => void (openWindow()?.rendered && openWindow().render());

export async function afterEdit(id, mode, { load = loadTheme, use = pick, refresh = refreshThemeBrowser } = {}) {
  refresh();
  if (mode !== 'update') return;
  const theme = await load(id);
  if (!theme) return;
  await use(theme);
  refresh();
}

export function registerThemeBrowser(settings = game.settings, use = pick) {
  pick = use;
  settings.registerMenu('dicer', 'themeBrowser', {
    name: 'DICER.V2.Themes.Menu',
    label: 'DICER.V2.Themes.MenuLabel',
    hint: 'DICER.V2.Themes.MenuHint',
    icon: 'fa-solid fa-dice-d20',
    type: themeBrowserClass(),
    restricted: false,
  });
}
