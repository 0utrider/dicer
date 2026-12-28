import { GHOST_APPEARANCE } from '../../compat/colorset-map.js';
import { normalizeTheme } from '../../themes/themes.js';
import { REACTIONS_SETTING } from '../materials/defaults.js';
import { dsnAppearance, sizedRollLook } from './dsn-look.js';

const MODULE = 'dicer';
export const THEMED_SETTING = 'themedGhostDice';

let ghostTheme = null;
const theme = () =>
  (ghostTheme ??= normalizeTheme(
    { id: 'dicer.ghost', name: 'Ghost', appearance: GHOST_APPEARANCE },
    'builtin',
    () => {},
  ));

function dieType(die) {
  const d = String(die.denomination ?? '').toLowerCase();
  return d && d !== 'd' && !/^d?\d+$/.test(d) ? `d${d}` : `d${die.faces}`;
}

export function ghostLook(type) {
  const look = dsnAppearance(theme());
  const out = sizedRollLook(look[type] ?? look.global, type);
  out.materialSettings = { ...out.materialSettings, [REACTIONS_SETTING]: false };
  return out;
}

export const isGhost = (context) => !!(context?.dsnRoll?.ghost || context?.roll?.ghost);

export function dressGhost(context, { themed = false } = {}) {
  if (themed || !isGhost(context)) return false;
  const rolls = [context.roll, context.dsnRoll].filter(Boolean);
  const seen = new Set();
  for (const roll of rolls)
    for (const die of roll.dice ?? []) {
      if (seen.has(die)) continue;
      seen.add(die);
      die.options ??= {};
      die.options.appearance = ghostLook(dieType(die));
    }
  return seen.size > 0;
}

const themedOn = (settings) => {
  try {
    return settings?.get(MODULE, THEMED_SETTING) === true;
  } catch {
    return false;
  }
};

export function registerGhostSetting(settings = globalThis.game.settings) {
  settings.register(MODULE, THEMED_SETTING, {
    name: 'DICER.Settings.themedGhostDice.Name',
    hint: 'DICER.V2.ThemeUi.ThemedGhostHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
  });
}

export function registerGhosts(
  hooks = globalThis.Hooks,
  getSettings = () => globalThis.game?.settings,
) {
  hooks.on('diceSoNiceRollStart', (_messageId, context) => {
    try {
      dressGhost(context, { themed: themedOn(getSettings()) });
    } catch (err) {
      console.error('dicer: cannot dress ghost dice', err);
    }
  });
}
