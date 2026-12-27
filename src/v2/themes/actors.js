import { chosenRef } from '../../compat/user-looks.js';
import { REACTIONS_SETTING } from '../materials/defaults.js';
import { flagChoice, named, providedTheme } from '../../api/theme-registry.js';
import { normalizeAppearance } from '../../look/appearance.js';
import { DSN, themeInUse, wears } from './apply.js';
import { changedTheme } from './choice.js';
import {
  dieFontScaleOf,
  dsnAppearance,
  dsnLook,
  rollLook,
  sizedRollLook,
  solidLook,
} from './dsn-look.js';
import { themeById, themesFor } from './library.js';

const MODULE = 'dicer';
const DICE = Object.freeze(['d2', 'd4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100', 'dc', 'df']);
const DICER_FIELDS = new Set([
  ...['body', 'bodyImage', 'interior', 'numbers', 'edges', 'glow', 'shapes', 'faces', 'facesTint'],
  ...['trail', 'light', 'material'],
]);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const flagOf = (actor, scope) => {
  try {
    return actor?.getFlag?.(scope, 'appearance') ?? actor?.flags?.[scope]?.appearance;
  } catch {
    return actor?.flags?.[scope]?.appearance;
  }
};
const ownLook = (actor) => {
  const look = flagOf(actor, DSN);
  return isObj(look) && Object.keys(look).length ? look : null;
};
const refOf = (actor) => {
  const f = flagOf(actor, MODULE);
  const ref = isObj(f?.global) ? f.global : f;
  return named(ref) ? ref : null;
};

export const hasActorChoice = (actor) => !!ownLook(actor) || flagChoice(flagOf(actor, MODULE));

export function actorTheme(actor) {
  if (!actor) return null;
  const look = ownLook(actor);
  const ref = refOf(actor);
  const id = typeof ref?.theme === 'string' && ref.theme ? ref.theme : null;
  if (look) {
    const theme = id && themeById(id);
    return theme && wears(theme, look) ? id : themeInUse(look, themesFor());
  }
  if (id) return id;
  return hasActorChoice(actor) ? null : providedTheme(actor);
}

export async function setActorTheme(actor, theme) {
  const look = dsnAppearance(theme);
  // DsN merges an actor's look over the player's, die type by die type: every one is named here
  const whole = { global: solidLook(look.global) };
  for (const type of DICE) whole[type] = solidLook(look[type] ?? look.global);
  if (flagOf(actor, DSN)) await actor.unsetFlag(DSN, 'appearance');
  await actor.setFlag(DSN, 'appearance', whole);
  await actor.setFlag(MODULE, 'appearance', { global: chosenRef(theme.id) });
}

export async function clearActorTheme(actor) {
  if (flagOf(actor, DSN)) await actor.unsetFlag(DSN, 'appearance');
  await actor.unsetFlag(MODULE, 'appearance');
}

/** The theme of an actor whose choice DsN does not know: one made in Dicer 1, or an add-on's default. */
function defaultTheme(actor) {
  if (!actor || ownLook(actor)) return null;
  const id = refOf(actor)?.theme ?? (hasActorChoice(actor) ? null : providedTheme(actor));
  return id ? themeById(id) : null;
}

const isDicerLook = (a) => isObj(a) && (isObj(a.body) || isObj(a.numbers));

/** A Dicer look on one die, as DsN reads it. What an add-on put beside the look stays with it. */
function convertLook(raw) {
  const a = normalizeAppearance(raw);
  const out = Object.fromEntries(Object.entries(raw).filter(([key]) => !DICER_FIELDS.has(key)));
  Object.assign(out, rollLook(dsnLook(a)));
  // a look alone is not its theme: the theme's celebrations stay away, unless it has a trail to draw
  if (!a.trail) out.materialSettings[REACTIONS_SETTING] = false;
  return out;
}

function dieType(die) {
  const d = String(die.denomination ?? '').toLowerCase();
  return d && d !== 'd' && !/^d?\d+$/.test(d) ? `d${d}` : `d${die.faces}`;
}

function isBasic(die, dice3d) {
  try {
    const role = dice3d.DiceFactory.detectRole({
      options: die.options ?? {},
      termModifiers: die.modifiers ?? [],
      termDenomination: die.denomination,
    });
    return role === 'basic';
  } catch {
    return !die.options?.flavor;
  }
}

/** Dresses a roll on this screen just before DsN draws it; nothing is saved. */
export function dressRoll(
  messageId,
  context,
  {
    dice3d = globalThis.game?.dice3d,
    actorOf = (id) => {
      const speaker = globalThis.game?.messages?.get(id)?.speaker;
      return speaker ? globalThis.ChatMessage?.getSpeakerActor?.(speaker) : null;
    },
  } = {},
) {
  const dice = (context?.dsnRoll ?? context?.roll)?.dice ?? [];
  if (!dice.length) return;
  const actor = messageId ? actorOf(messageId) : null;
  const theme = defaultTheme(actor) ?? (ownLook(actor) ? null : changedTheme(context.user));
  const look = theme && dsnAppearance(theme);
  const worn = ownLook(actor) ?? userLookOf(context.user);
  for (const die of dice) {
    const own = die.options?.appearance;
    const type = dieType(die);
    // a die may name a whole Dicer look, as Dicer 1 let it
    if (isDicerLook(own)) die.options.appearance = sizedRollLook(convertLook(own), type);
    else if (own || die.options?.colorset || !isBasic(die, dice3d)) continue;
    else if (look) {
      die.options ??= {};
      die.options.appearance = sizedRollLook(look[type] ?? look.global, type);
    } else {
      const pct = dieFontScaleOf(isObj(worn?.[type]) ? worn[type] : worn?.global, type);
      if (pct) {
        die.options ??= {};
        die.options.appearance = { dieFontScale: pct };
      }
    }
  }
}

const userLookOf = (user) => {
  const look = user?.getFlag?.(DSN, 'appearance');
  return isObj(look) ? look : null;
};

export function registerActorThemes(hooks = globalThis.Hooks) {
  hooks.on('diceSoNiceRollStart', (messageId, context) => {
    try {
      dressRoll(messageId, context);
    } catch (err) {
      console.error('dicer: cannot dress a roll', err);
    }
  });
}
