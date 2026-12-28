import { readUserLooks } from '../../compat/user-looks.js';
import { wears } from '../themes/apply.js';
import { themeById } from '../themes/library.js';

const MODULE = 'dicer';
const DSN = 'dice-so-nice';
const HEX = /^#[0-9a-f]{6}$/i;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hex = (v) => (typeof v === 'string' && HEX.test(v) ? v : null);

export function dieKeyOf(faces) {
  return faces === 3 ? 'df' : `d${faces}`;
}

const refId = (ref) => (isObj(ref) ? ref.theme || ref.look || null : null);

export function themeLook(user, faces, { find = themeById } = {}) {
  try {
    const key = dieKeyOf(faces);
    const looks = readUserLooks(user, { fill: false });
    const own = refId(looks[key]);
    const id = own ?? refId(looks.global);
    const theme = id ? find(id, user) : null;
    if (!isObj(theme?.appearance)) return null;
    if (!own && !wears(theme, user?.getFlag?.(DSN, 'appearance'))) return null;
    const look = theme.perType?.[key];
    return isObj(look) ? look : theme.appearance;
  } catch {
    return null;
  }
}

export function manualLook(user, faces, options) {
  const themed = themeLook(user, faces, options);
  if (themed) return themed;
  const flag = user?.getFlag?.(DSN, 'appearance');
  const own = isObj(flag) ? flag : {};
  const base = isObj(own.global) ? own.global : {};
  const die = own[dieKeyOf(faces)];
  const look = isObj(die) ? { ...base, ...die } : base;
  const body = hex(look.diceColor) ?? hex(user?.color);
  if (!body) return null;
  const ink = hex(look.labelColor) ?? '#ffffff';
  return {
    body: { type: 'plastic', color: body, color2: body },
    interior: { type: 'none', colors: [] },
    numbers: { color: ink },
    glow: { intensity: 0, color: ink },
  };
}

const enabled = (game) => {
  try {
    return game.settings.get(MODULE, 'manualDiceForm') !== false;
  } catch {
    return false;
  }
};

export function registerManualFormSetting(settings = globalThis.game.settings) {
  settings.register(MODULE, 'manualDiceForm', {
    name: 'DICER.Settings.manualDiceForm.Name',
    hint: 'DICER.V2.Rolling.DiceFormHint',
    scope: 'user',
    config: true,
    type: Boolean,
    default: true,
  });
}

export function registerManualForm(
  hooks = globalThis.Hooks,
  {
    game = () => globalThis.game,
    load = () => import('../../ui/manual-entry.js').then((m) => m.decorate),
  } = {},
) {
  hooks.on('renderRollResolver', (app, el) => {
    try {
      const g = game();
      if (!enabled(g) || !el?.querySelector?.('[data-method="manual"]')) return;
      const lookOf = (faces) => manualLook(g.user, faces);
      load()
        .then((decorate) => decorate(app, el, lookOf))
        .catch((err) => console.warn('dicer: cannot draw the dice entry window', err));
    } catch (err) {
      console.warn('dicer: cannot draw the dice entry window', err);
    }
  });
}
