import {
  isNeverChose,
  mirrorLookSetting,
  neverChoseRef,
  readUserLooks,
  shouldMirror,
} from '../../compat/user-looks.js';
import { applyAppearance, DSN, lostScale, themeInUse, useTheme, wears } from './apply.js';
import { LOOK_VERSION } from './dsn-look.js';
import { loadTheme, themeById, themesFor } from './library.js';

const MODULE = 'dicer';
export const OWN_LOOK_FLAG = 'ownLook';
export const LOOK_VERSION_FLAG = 'lookVersion';
const SETTLE_MS = 400;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const lookOf = (user) => {
  const look = user?.getFlag?.(DSN, 'appearance');
  return isObj(look) && Object.keys(look).length ? look : null;
};

/** The theme id a user's `dicer.appearance` flag names, or null when they chose none. */
export function chosenId(user) {
  const ref = readUserLooks(user, { fill: false }).global;
  if (!ref || isNeverChose(ref)) return null;
  const id = ref.theme || ref.look;
  return typeof id === 'string' && id ? id : null;
}

/** The theme a user's dice are now: what their DsN look is, whoever set it. */
export function userTheme(user = globalThis.game?.user) {
  const look = lookOf(user);
  if (!look) return null;
  const id = chosenId(user);
  const chosen = id && themeById(id, user);
  if (chosen && wears(chosen, look)) return id;
  return themeInUse(look, themesFor(user));
}

const CHANGE_MS = 3000;
const changes = new Map();

/** A theme just set in a user's flag, while DsN does not have its look yet: a roll may come at once. */
export function changedTheme(user, now = Date.now()) {
  if (!user || now - (changes.get(user.id) ?? -Infinity) > CHANGE_MS) return null;
  const id = chosenId(user);
  const theme = id && themeById(id, user);
  return theme && !wears(theme, lookOf(user)) ? theme : null;
}

/**
 * Keeps two records of a player's choice the same: DsN's look, which draws the dice, and Dicer 1's
 * `dicer.appearance` flag and `theme` setting, which add-ons read and write. A look the player made
 * themselves is kept aside while a theme an add-on set is on, and comes back after it.
 */
export function createChoice({
  getUser = () => globalThis.game?.user,
  getSettings = () => globalThis.game?.settings,
  getSocket = () => globalThis.game?.socket,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  let queue = Promise.resolve();
  let started = false;
  let timer = null;
  let flagSet = false;
  let waiting = null; // a named theme no module has registered yet
  let followed = null; // the theme the flag named last
  let worn = null;

  const run = (job) => {
    const done = queue.then(job);
    queue = done.catch((err) => console.error('dicer: cannot change the dice theme', err));
    return done;
  };
  const setting = async (id) => {
    const settings = getSettings();
    if (settings.get(MODULE, 'theme') !== id) await settings.set(MODULE, 'theme', id);
  };
  const kept = () => getUser().getFlag(MODULE, OWN_LOOK_FLAG);
  const forget = async () => {
    if (kept() !== undefined) await getUser().unsetFlag(MODULE, OWN_LOOK_FLAG);
  };
  async function record(id) {
    followed = id;
    if (chosenId(getUser()) !== id) await mirrorLookSetting(getUser(), id);
    await setting(id);
  }
  async function clearRecord() {
    followed = null;
    if (chosenId(getUser()))
      await getUser().setFlag(MODULE, 'appearance', { global: neverChoseRef() });
    await setting('default');
  }

  /** The flag changed: an add-on set a theme, or took it away. */
  async function followFlag() {
    const user = getUser();
    const id = chosenId(user);
    const last = followed;
    const own = kept();
    const look = lookOf(user);
    if (!id) {
      followed = null;
      if (own === undefined) return;
      if (themeById(own.theme, user) && wears(themeById(own.theme, user), look))
        await applyAppearance(own.look, user, getSocket());
      await forget();
      return;
    }
    const theme = await loadTheme(id, user);
    waiting = theme ? null : id;
    if (!theme) return;
    followed = id;
    if (wears(theme, look)) {
      worn = theme;
      return;
    }
    if (own?.look && wears(theme, own.look)) {
      await applyAppearance(own.look, user, getSocket());
      await forget();
      return;
    }
    if (own !== undefined) await user.setFlag(MODULE, OWN_LOOK_FLAG, { theme: id });
    else if (!last || themeInUse(look, themesFor(user), last) !== last)
      await user.setFlag(MODULE, OWN_LOOK_FLAG, { look: structuredClone(look), theme: id });
    await useTheme(theme, user, getSocket());
    worn = theme;
  }

  async function followUpdate() {
    const user = getUser();
    const id = chosenId(user);
    if (!worn || id !== worn.id) return;
    const now = themeById(id, user);
    if (!now || now === worn) return;
    const look = lookOf(user);
    if (themeInUse(look, [now]) === now.id) {
      worn = now;
      return;
    }
    if (themeInUse(look, [worn]) !== worn.id) {
      worn = null;
      return;
    }
    await useTheme(now, user, getSocket());
    worn = now;
  }

  /** The player changed their dice in DsN: they no longer wear the theme the flag names. */
  async function followLook() {
    if (flagSet) return; // a theme was set meanwhile: that decides
    const user = getUser();
    const id = chosenId(user);
    const theme = id && themeById(id, user);
    if (!theme) return;
    if (wears(theme, lookOf(user))) {
      const patch = lostScale(theme, lookOf(user));
      if (patch) await user.setFlag(DSN, 'appearance', patch);
      return;
    }
    await clearRecord();
    await forget();
  }

  function settle() {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      const flag = flagSet;
      flagSet = false;
      run(flag ? followFlag : followLook).catch(() => {});
    }, SETTLE_MS);
  }

  return {
    /** After the Dicer 1 theme was carried over; a choice made before this is followed now. */
    start({ named = chosenId(getUser()), changed = false } = {}) {
      started = true;
      followed = named;
      const theme = named && themeById(named, getUser());
      worn = theme && wears(theme, lookOf(getUser())) ? theme : null;
      const user = getUser();
      if (user && (user.getFlag(MODULE, LOOK_VERSION_FLAG) ?? 1) < LOOK_VERSION)
        run(async () => {
          if (theme && !worn && !changed) {
            await useTheme(theme, user, getSocket());
            worn = theme;
          }
          await user.setFlag(MODULE, LOOK_VERSION_FLAG, LOOK_VERSION);
        }).catch(() => {});
      if (changed) this.follow();
    },
    follow() {
      flagSet = true;
      settle();
    },
    /** The themes changed: the one the flag names may be here now. */
    onThemes() {
      if (started && waiting && themeById(waiting, getUser())) this.follow();
      else if (started && worn) run(followUpdate).catch(() => {});
    },
    /** The player's own pick. */
    use: (theme) =>
      run(async () => {
        await useTheme(theme, getUser(), getSocket());
        worn = theme;
        await record(theme.id);
        await forget();
      }),
    /** No theme: the look the player had before one was set for them, else DsN's own dice. */
    clear: () =>
      run(async () => {
        const user = getUser();
        const own = kept();
        if (own !== undefined || userTheme(user))
          await applyAppearance(own?.look ?? null, user, getSocket());
        await clearRecord();
        await forget();
      }),
    onUserChanged(user, changed) {
      const mine = changed?.flags?.[MODULE] ?? {};
      const chose = ['appearance', '-=appearance'].some((k) => k in mine);
      if (chose) changes.set(user.id, Date.now());
      if (!started || user.id !== getUser()?.id) return;
      if (chose && chosenId(user) !== followed) this.follow();
      else if (
        changed?.flags?.[DSN] &&
        Object.keys(changed.flags[DSN]).some((k) => /appearance$/.test(k))
      )
        settle();
    },
    /** The `theme` setting changed on its own, as Dicer 1's settings page and some macros did. */
    onSetting(id) {
      if (!started || typeof id !== 'string' || !id) return;
      const user = getUser();
      if (chosenId(user) === id || !shouldMirror(user, id) || !themeById(id, user)) return;
      if (id === 'default' && !chosenId(user)) return;
      run(() => mirrorLookSetting(user, id)).catch(() => {});
    },
    settled: () => queue,
  };
}

export function registerChoice(choice, hooks = globalThis.Hooks) {
  hooks.on('updateUser', (user, changed) => void choice.onUserChanged(user, changed));
  return choice;
}

export function registerThemeSettings(choice, settings = globalThis.game.settings) {
  settings.register(MODULE, 'theme', {
    scope: 'user',
    config: false,
    type: String,
    default: 'default',
    onChange: (id, options, userId) => {
      if (userId && userId !== globalThis.game?.user?.id) return;
      if (settings.get(MODULE, 'theme') !== id) return;
      choice.onSetting(id);
    },
  });
  settings.register(MODULE, 'worldThemes', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
    onChange: () => globalThis.Hooks?.callAll('dicer.themesChanged'),
  });
}
