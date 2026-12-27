/**
 * PF2e Toolbelt's Target Helper saves (lazy hand chunk). Toolbelt rolls a save without a chat
 * message, then has the active GM's client show its die on every screen (animateRoll) from a bare
 * copy of the die, which no longer says it was thrown by hand or by physics. On the roller's own
 * screen that die has already been thrown. Toolbelt's hooks fire on the roller's client, with the
 * real roll, before the copy is shown: a thrown save is noted there and its copy skipped once.
 */
import { isHandRoll } from '../gate-hand.js';
import { HAND_GRACE_MS, handThrows, within } from './resolve.js';

const saves = new Map(); // token id -> {values, landed} of this user's last thrown save for it
const valuesOf = (roll) => roll?.dice?.[0]?.results?.map((r) => r.result).join();

/** Notes a save (`shown`: the roll whose die Toolbelt shows), or forgets the token's last one. */
function note(target, roll, shown = roll) {
  if (!target?.id) return;
  if (!isHandRoll(roll)) return void saves.delete(target.id);
  saves.set(target.id, { values: valuesOf(shown), landed: handThrows.get(roll.options.dicerHand.id)?.landed });
}

globalThis.Hooks?.on('pf2e-toolbelt.rollSave', ({ roll, target }) => note(target, roll));
globalThis.Hooks?.on('pf2e-toolbelt.rerollSave', ({ oldRoll, newRoll, keptRoll, target }) => {
  // The reroll is a clone: a mark it shares with the first roll is that roll's, not its own.
  const own = newRoll?.options?.dicerHand?.id !== oldRoll?.options?.dicerHand?.id;
  note(target, own ? newRoll : null, keptRoll);
});

/**
 * When `roll` (shown for `speaker`'s token in the name of `authorId`) is the save this user
 * just threw: a promise of true once those dice have landed. Else null.
 */
export function ownSave(roll, { authorId, speaker, messageID }) {
  const save = messageID == null && authorId === globalThis.game?.user?.id ? saves.get(speaker?.token) : null;
  if (!save || save.values !== valuesOf(roll)) return null;
  saves.delete(speaker.token);
  return within(Promise.resolve(save.landed), HAND_GRACE_MS).then(
    () => true,
    () => true,
  );
}
