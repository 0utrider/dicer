const MODULE = 'dicer';
const DSN = 'dice-so-nice';
const DSN_METHOD = 'dice-so-nice';
export const TYPED_FLAG = 'typedDice';

const read = (game, module, key, fallback) => {
  try {
    return game.settings.get(module, key) ?? fallback;
  } catch {
    return fallback;
  }
};

const diced = (message, from = 0) =>
  (message?.rolls ?? []).slice(from).filter((roll) => roll?.dice?.length);

export function allTyped(message, methods = {}, from = 0) {
  const rolls = diced(message, from);
  return (
    rolls.length > 0 &&
    rolls.every((roll) =>
      roll.dice.every(
        (term) => term.method !== DSN_METHOD && methods[term.method]?.interactive === true,
      ),
    )
  );
}

export function animates(message, game) {
  const hide = read(game, DSN, 'hide3dDiceOnSecretRolls', false);
  const ghost = String(read(game, DSN, 'showGhostDice', '0'));
  const author = message.author;
  const ghosts =
    ghost === '1' ||
    (ghost === '2' && game.user?.id === author?.id && hide) ||
    (ghost === '3' && !author?.isGM && hide);
  return !!message.isContentVisible || ghosts || !hide;
}

export function showsTyped(message, { game, CONFIG, from = 0 }) {
  if (!message?.isRoll || message.flags?.[MODULE]?.[TYPED_FLAG] !== true) return false;
  if (read(game, DSN, 'disabledForManualRolls', true) !== true) return false;
  if (!game.dice3d || game.dice3d.messageHookDisabled) return false;
  if (message.flags?.[DSN]?.persistent || message.flags?.[DSN]?.skip) return false;
  const table = message.flags?.core?.RollTable;
  if (
    table &&
    !(read(game, DSN, 'animateRollTable', false) && (game.tables?.get(table)?.displayRoll ?? true))
  )
    return false;
  if (!allTyped(message, CONFIG?.Dice?.fulfillment?.methods ?? {}, from)) return false;
  return animates(message, game);
}

export function registerTypedDice(hooks = globalThis.Hooks, { mode, env = () => globalThis }) {
  hooks.on('preCreateChatMessage', (message) => {
    try {
      const { game, CONFIG } = env();
      if (mode() !== 'manual' || !allTyped(message, CONFIG?.Dice?.fulfillment?.methods ?? {}))
        return;
      if (message.author && (message.author.id ?? message.author) !== game.user?.id) return;
      message.updateSource({ [`flags.${MODULE}.${TYPED_FLAG}`]: true });
    } catch (err) {
      console.warn('dicer: cannot mark the typed roll', err);
    }
  });
  hooks.on('diceSoNiceMessagePreProcess', (messageId, interception) => {
    try {
      if (!interception || interception.willTrigger3DRoll) return;
      const { game, CONFIG } = env();
      const message = game.messages?.get(messageId);
      if (showsTyped(message, { game, CONFIG })) interception.willTrigger3DRoll = true;
    } catch (err) {
      console.warn('dicer: cannot show the typed roll', err);
    }
  });
}
