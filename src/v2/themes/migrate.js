import { readUserLooks, isNeverChose } from '../../compat/user-looks.js';
import { DIE_TYPES, normalizeTheme } from '../../themes/themes.js';
import { applyAppearance, DSN, themeInUse } from './apply.js';
import { dsnAppearance } from './dsn-look.js';
import { loadTheme, THEMES_HOOK, userThemes, worldThemes } from './library.js';

const MODULE = 'dicer';
export const DONE_FLAG = 'v1ThemeCarried';
export const PROFILE = 'Before Dicer 2';
export const SAVED_FLAG = 'v1ThemesSaved';
export const WORLD_FLAG = 'worldThemesSaved';
export const OWN_LOOK = 'dicer.v1-look';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const NONE = Object.freeze({ themes: new Map(), missing: [] });
const WAIT_MS = 30000;

/** The theme ids a player's Dicer 1 picks name. */
function namedIds(looks) {
  const refs = [...DIE_TYPES.map((type) => looks[type])];
  if (!isNeverChose(looks.global)) refs.push(looks.global);
  return [...new Set(refs.map(idOf).filter(Boolean))];
}

function idOf(ref) {
  if (!ref || isObj(ref.appearance) || (typeof ref.colorset === 'string' && ref.colorset))
    return null;
  const id = ref.theme || ref.look;
  return typeof id === 'string' && id ? id : null;
}

export function ownLook(ref, name = 'Dicer 1') {
  if (!isObj(ref?.appearance)) return null;
  return normalizeTheme({ id: OWN_LOOK, name, appearance: ref.appearance }, 'user', () => {});
}

async function findThemes(ids, user) {
  const themes = new Map();
  for (const id of ids) {
    const theme = await loadTheme(id, user);
    if (theme) themes.set(id, theme);
  }
  return { themes, missing: ids.filter((id) => !themes.has(id)) };
}

const fromActiveModule = (id) =>
  id.includes('.') && !!globalThis.game?.modules?.get(id.split('.')[0])?.active;

/** Themes come from other modules after the world is ready: waits for the ones these ids name. */
export async function waitForThemes(
  ids,
  user,
  { hooks = globalThis.Hooks, ms = WAIT_MS, comes = fromActiveModule } = {},
) {
  let found = ids.length ? await findThemes(ids, user) : NONE;
  if (!found.missing.some(comes)) return found;
  await new Promise((done) => {
    const timer = setTimeout(finish, ms);
    const hook = hooks.on(THEMES_HOOK, () => void look());
    function finish() {
      clearTimeout(timer);
      hooks.off(THEMES_HOOK, hook);
      done();
    }
    async function look() {
      found = await findThemes(ids, user);
      if (!found.missing.some(comes)) finish();
    }
  });
  return found;
}

/** What a player had picked in Dicer 1, as a DsN look; `current` is their DsN look, kept under the dice they had not picked for. */
export function carriedLook(looks, themes, current = {}, ownName = undefined) {
  const pick = (ref) => themes.get(idOf(ref)) ?? ownLook(ref, ownName);
  const main = isNeverChose(looks.global) ? null : pick(looks.global);
  const own = main ? dsnAppearance(main) : {};
  for (const type of DIE_TYPES) {
    const theme = pick(looks[type]);
    if (!theme) continue;
    const look = dsnAppearance(theme);
    own[type] = look[type] ?? look.global;
  }
  if (!Object.keys(own).length) return { appearance: null, theme: null };
  return { appearance: main ? own : { ...current, ...own }, theme: main };
}

/** Once per player: their Dicer 1 theme becomes their DsN look. The DsN look they had is kept as a DsN profile. */
export async function carryThemes({
  user = game.user,
  socket = game.socket,
  notify = (key, data) => ui.notifications.info(game.i18n.format(`DICER.V2.Themes.${key}`, data)),
  wait = waitForThemes,
  ownName = globalThis.game?.i18n?.localize('DICER.V2.Themes.OwnLook'),
} = {}) {
  if (!user || user.getFlag(MODULE, DONE_FLAG)) return false;
  // read before the wait: an add-on may set a theme of its own meanwhile
  const looks = structuredClone(readUserLooks(user, { fill: false }));
  if (!Object.keys(looks).length) return false;
  const { themes, missing } = await wait(namedIds(looks), user);
  const current = user.getFlag(DSN, 'appearance');
  const hasLook = isObj(current) && Object.keys(current).length > 0;
  const { appearance, theme } = carriedLook(looks, themes, hasLook ? current : {}, ownName);
  const apply = appearance && !themeInUse(current);
  if (apply) {
    if (hasLook && !user.getFlag(DSN, 'saves')?.[PROFILE])
      await user.setFlag(DSN, 'saves', { [PROFILE]: { appearance: structuredClone(current) } });
    await applyAppearance(appearance, user, socket);
  }
  await user.setFlag(MODULE, DONE_FLAG, true);
  if (apply) {
    if (theme) notify('Carried', { name: theme.name });
    if (hasLook) notify('CarriedProfile', { profile: PROFILE });
  }
  if (missing.length) notify('NotCarried', {});
  return !!apply;
}

export const profileName = (theme) => `Dicer: ${theme.name}`.replaceAll('.', '\u2024');

async function writeSaves(user, saves) {
  const Replace = globalThis.foundry?.data?.operators?.ForcedReplacement;
  await user.setFlag(DSN, 'saves', Replace ? Replace.create(saves) : saves);
}

export async function saveProfile(theme, user = globalThis.game?.user) {
  const name = profileName(theme);
  const saves = structuredClone(user.getFlag(DSN, 'saves') ?? {});
  saves[name] = { appearance: dsnAppearance(theme) };
  await writeSaves(user, saves);
  return name;
}

export async function saveOwnThemes({
  user = game.user,
  notify = (key, data) => ui.notifications.info(game.i18n.format(`DICER.V2.Themes.${key}`, data)),
} = {}) {
  if (!user || user.getFlag(MODULE, SAVED_FLAG)) return 0;
  const saves = structuredClone(user.getFlag(DSN, 'saves') ?? {});
  let added = 0;
  for (const theme of userThemes(user)) {
    const name = profileName(theme);
    if (Object.hasOwn(saves, name)) continue;
    saves[name] = { appearance: dsnAppearance(theme) };
    added++;
  }
  if (added) await writeSaves(user, saves);
  await user.setFlag(MODULE, SAVED_FLAG, true);
  if (added) notify('SavedProfiles', { count: added });
  return added;
}

export async function saveWorldThemes({
  user = globalThis.game?.user,
  themes = worldThemes(),
  notify = (key, data) => ui.notifications.info(game.i18n.format(`DICER.V2.Themes.${key}`, data)),
} = {}) {
  if (!user) return 0;
  const done = user.getFlag(MODULE, WORLD_FLAG) ?? {};
  const fresh = themes.filter((theme) => !done[theme.id]);
  if (!fresh.length) return 0;
  const saves = structuredClone(user.getFlag(DSN, 'saves') ?? {});
  const names = [];
  for (const theme of fresh) {
    const name = profileName(theme);
    if (Object.hasOwn(saves, name)) continue;
    saves[name] = { appearance: dsnAppearance(theme) };
    names.push(name);
  }
  if (names.length) await writeSaves(user, saves);
  await user.setFlag(MODULE, WORLD_FLAG, Object.fromEntries(fresh.map((t) => [t.id, true])));
  if (names.length) notify('SavedWorldProfiles', { names: names.join(', ') });
  return names.length;
}
