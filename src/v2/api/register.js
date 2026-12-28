import { ADDON_THEMES, BUILTIN_THEMES } from '../../themes/themes.js';
import { userTheme } from '../themes/choice.js';
import {
  acceptThemeIds,
  builtinDamageMap,
  createDamageThemes,
  landingLines,
} from '../themes/damage.js';
import { forgetLooks } from '../themes/dsn-look.js';
import { offerLines } from '../effects/packs.js';
import { loadThemeFonts } from '../themes/fonts.js';
import { registerFaceSystems } from '../themes/faces.js';
import { registerIconSystems } from '../themes/icons.js';
import { tableThemes, themeById, THEMES_HOOK } from '../themes/library.js';
import { themeOf } from '../effects/reactions.js';
import { createThemeApi } from './theme-api.js';

const REST_MS = 50;

export function damageLooksOn(settings = globalThis.game?.settings) {
  try {
    return settings.get('dicer', 'damageLooks') !== false;
  } catch {
    return true;
  }
}

/** How loud the pets answer this player's rolls: the theme they wear decides. */
export const petVolumeOf = (theme) => theme?.pets?.volume ?? 1;
export const petVolumeOfUser = (user) => petVolumeOf(user && themeById(userTheme(user), user));
export const petVolumeOfDie = (finder) => (dice, type) =>
  petVolumeOf(themeOf(dice, type, finder.index));

/**
 * Sets the API on the module once DsN is ready, and keeps what depends on the themes up to date as
 * add-ons register them. Add-ons register many in a row: only what the next one could need is done
 * at once.
 */
export function registerThemeApi(
  dice3d,
  DiceSystem,
  { module, choice, finder, refreshBrowser = () => {}, hooks = globalThis.Hooks } = {},
) {
  const builtin = damageLooksOn();
  const damage = createDamageThemes(dice3d, { defaults: builtin ? builtinDamageMap() : new Map() });
  acceptThemeIds(dice3d, damage);
  if (builtin) {
    damage.refresh();
    offerLines(dice3d, {
      id: 'damage',
      name: 'DICER.V2.Effects.DamagePack',
      art: 'burst-fire',
      lines: landingLines(),
    });
  }
  let timer = null;
  let redraw = false;

  const drawAgain = () => {
    try {
      dice3d.DiceFactory?.disposeCachedMaterials();
    } catch (err) {
      console.warn('dicer: cannot renew the dice materials', err);
    }
  };
  async function rest() {
    timer = null;
    if (redraw) drawAgain();
    redraw = false;
    damage.refresh();
    choice.onThemes();
    refreshBrowser();
    if (await loadThemeFonts(tableThemes())) {
      drawAgain();
      refreshBrowser();
    }
  }
  const later = () => {
    timer ??= setTimeout(() => {
      rest().catch((err) => console.error('dicer: cannot take in the changed themes', err));
    }, REST_MS);
  };
  const onThemes = () => {
    forgetLooks();
    finder.forget();
    registerIconSystems(dice3d, DiceSystem, tableThemes());
    registerFaceSystems(dice3d, DiceSystem, tableThemes());
    later();
  };
  hooks.on(THEMES_HOOK, onThemes);
  hooks.on('updateUser', (_user, changes) => {
    if (changes?.flags?.dicer && 'themes' in changes.flags.dicer) hooks.callAll(THEMES_HOOK);
  });

  const api = createThemeApi({
    hooks,
    choice,
    damage,
    onMaterial() {
      redraw = true;
      later();
    },
  });
  if (tableThemes().length > BUILTIN_THEMES.length + ADDON_THEMES.size) onThemes();
  if (!module) return api;
  module.api = Object.assign(module.api ?? {}, api);
  return module.api;
}
