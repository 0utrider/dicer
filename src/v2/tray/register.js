import { chosenRef } from '../../compat/user-looks.js';
import { formulaFromCounts } from '../../hand/chunk/tray-dice.js';
import { dock, setTrayServices, tintOf } from '../../ui/chat-tray.js';
import { askTrayPick } from '../../ui/tray-pick.js';
import { handAllowed } from '../rolls/hand.js';
import { applyAppearance, DSN } from '../themes/apply.js';
import { openThemeBrowser } from '../themes/browser.js';
import { dsnAppearance } from '../themes/dsn-look.js';
import { themeById } from '../themes/library.js';
import { themePicture } from '../themes/pictures.js';
import { handAvailable } from './modes.js';

const MODULE = 'dicer';
const TINT_DICE = Object.freeze(['d2', 'd4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100', 'dF']);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function lookTints(user) {
  const flag = user?.getFlag?.(DSN, 'appearance');
  const own = isObj(flag) ? flag : {};
  const base = isObj(own.global) ? own.global : { diceColor: String(user?.color ?? '') };
  const out = {};
  for (const die of TINT_DICE) {
    const look = isObj(own[die.toLowerCase()]) ? { ...base, ...own[die.toLowerCase()] } : base;
    const t = tintOf({ body: { color: look.diceColor }, numbers: { color: look.labelColor } });
    if (t) out[die] = t;
  }
  return Object.keys(out).length ? out : null;
}

export async function assignDie(user, type, theme, socket = globalThis.game?.socket) {
  const look = structuredClone(user.getFlag(DSN, 'appearance') ?? {});
  if (theme) {
    const whole = dsnAppearance(theme);
    look[type] = whole[type] ?? whole.global;
  } else delete look[type];
  await applyAppearance(Object.keys(look).length ? look : null, user, socket);
  const refs = { ...(user.getFlag(MODULE, 'appearance') ?? {}) };
  if (theme) refs[type] = chosenRef(theme.id);
  else delete refs[type];
  await user.unsetFlag(MODULE, 'appearance');
  if (Object.keys(refs).length) await user.setFlag(MODULE, 'appearance', refs);
}

const allowedSetting = (game) => {
  try {
    return game.settings.get(MODULE, 'handRollsAllowed');
  } catch {
    return 'all';
  }
};

export function canThrowByHand({ game = globalThis.game } = {}) {
  return (
    !!game?.dice3d?.box && handAvailable({ game }) && handAllowed(game.user, allowedSetting(game))
  );
}

export async function postHandThrow(
  { counts = {}, modifier = 0, mode, formula } = {},
  { Roll = globalThis.foundry?.dice?.Roll?.defaultImplementation } = {},
) {
  const rolled = formula || formulaFromCounts(counts, modifier);
  if (!rolled || !Roll) return null;
  return new Roll(rolled).toMessage(
    { flags: { [DSN]: { interactive: true } } },
    mode ? { messageMode: mode } : {},
  );
}

export function v2TrayServices(
  choice,
  { getUser = () => globalThis.game?.user, canThrow = () => canThrowByHand() } = {},
) {
  return {
    canThrow,
    throwTray: (picked) => postHandThrow(picked),
    tints: () => lookTints(getUser()),
    async assign(target, id) {
      const theme = id ? themeById(id, getUser()) : null;
      if (target === 'default') return theme ? choice.use(theme) : choice.clear();
      const type = String(target).replace(/^die:/, '');
      return assignDie(getUser(), type, theme);
    },
    browse: () => openThemeBrowser(),
    thumbnail: (theme, die) => themePicture(theme, die && die !== 'all' ? die : 'd20', 48),
  };
}

export function registerChatTraySetting(settings = globalThis.game.settings) {
  settings.register(MODULE, 'chatTray', {
    name: 'DICER.Settings.chatTray.Name',
    hint: 'DICER.Settings.chatTray.Hint',
    scope: 'user',
    config: true,
    type: Boolean,
    default: true,
  });
}

export function registerChatTray(choice, hooks = globalThis.Hooks) {
  setTrayServices(v2TrayServices(choice));
  for (const name of ['renderChatInput', 'renderChatLog'])
    hooks.on(name, (_app, el) => void dock(el));
  hooks.once('ready', () => void askTrayPick());
}
