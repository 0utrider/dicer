import { REACTIONS_SETTING, settingDefaults } from '../materials/defaults.js';
import { INK_SETTING_DEFAULTS } from '../materials/inks.js';
import { dsnAppearance, fontScaleOf, UNSET } from './dsn-look.js';
import { refreshDsnWindows } from './dsn-window.js';
import { themesFor } from './library.js';
import { isShiftColorset, savedAppearance, shiftTheme } from './shift.js';

export const DSN = 'dice-so-nice';

const equal = (a, b) =>
  typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b;

function sameSettings(defaults, a = {}, b = {}) {
  const x = { ...defaults, ...a };
  const y = { ...defaults, ...b };
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every(
    (k) => k === REACTIONS_SETTING || equal(x[k], y[k]),
  );
}

const plain = (c) => (isShiftColorset(c) ? 'custom' : c);
const sameColorset = (a, b) => equal(plain(a), plain(b));

function sameLook(theme, mine) {
  if (!theme || !mine) return false;
  for (const [key, value] of Object.entries(theme)) {
    if (key === 'materialSettings') {
      if (!sameSettings(settingDefaults(theme.material), value, mine.materialSettings))
        return false;
    } else if (key === 'labelInkSettings') continue;
    else if (key === 'fontScale') continue;
    else if (key === 'colorset' && sameColorset(value, mine[key])) continue;
    else if (!(key in UNSET) && !equal(value, mine[key])) return false;
  }
  const scale = (look) => JSON.stringify(look.fontScale ?? fontScaleOf(1));
  if (mine.fontScale !== undefined && scale(theme) !== scale(mine)) return false;
  const ink = INK_SETTING_DEFAULTS[theme.labelInk] ?? {};
  return (
    Object.entries(UNSET).every(([k, unset]) => equal(theme[k] ?? unset, mine[k] ?? unset)) &&
    sameSettings(ink, theme.labelInkSettings, mine.labelInkSettings)
  );
}

const same = (theme, mine) =>
  [...new Set([...Object.keys(theme), ...Object.keys(mine)])].every((scope) =>
    sameLook(theme[scope], mine[scope]),
  );

/** The id of the theme these dice are, exactly. Some themes share a look: `prefer` wins then. */
export function themeInUse(appearance, themes = themesFor(), prefer = null) {
  if (!appearance) return null;
  const fits = (t) => same(dsnAppearance(t), appearance);
  const first = prefer && themes.find((t) => t.id === prefer);
  if (first && fits(first)) return first.id;
  return themes.find(fits)?.id ?? null;
}

export function lostScale(theme, appearance) {
  const patch = {};
  for (const [scope, slot] of Object.entries(dsnAppearance(theme))) {
    const mine = appearance?.[scope];
    if (slot?.fontScale && mine && typeof mine === 'object' && mine.fontScale === undefined)
      patch[scope] = { fontScale: slot.fontScale };
  }
  return Object.keys(patch).length ? patch : null;
}

/** Whether the main look is this theme's; single dice may have been changed since. */
export const wears = (theme, appearance) =>
  sameLook(dsnAppearance(theme).global, appearance?.global);

export async function applyAppearance(appearance, user = game.user, socket = game.socket) {
  await user.unsetFlag(DSN, 'appearance');
  if (appearance) await user.setFlag(DSN, 'appearance', appearance);
  const saved = user.getFlag(DSN, 'saved') ?? {};
  await user.setFlag(DSN, 'saved', { appearance: !!appearance, sfx: !!saved.sfx });
  socket?.emit(`module.${DSN}`, { type: 'update', user: user.id });
  refreshDsnWindows(user);
}

export async function useTheme(theme, user, socket) {
  await shiftTheme(theme);
  return applyAppearance(savedAppearance(theme), user, socket);
}
