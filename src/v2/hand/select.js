const MODULE = 'dicer';
const SETTING = 'handSelectAll';
const STEP = 100;
const TRIES = 40;
const STABLE = 3;

const wait0 = (fn, ms) => globalThis.setTimeout(fn, ms);

export function guestsOf(list, messageId, userId) {
  return (list ?? []).filter(
    (m) => m?.userData?.guestPendingId === messageId && m.userData.reservedForUserId === userId,
  );
}

export function selectGuests(box, messageId, userId) {
  const manager = box?.persistentDiceManager;
  const ids = manager?.selectedPersistentDiceIds;
  if (!(ids instanceof Set)) return 0;
  let added = 0;
  for (const mesh of guestsOf(box.persistentDiceList, messageId, userId)) {
    if (ids.has(mesh.id)) continue;
    ids.add(mesh.id);
    added++;
  }
  if (added) manager.onSelectionChanged?.();
  return added;
}

export function selectAllOn(game) {
  try {
    return game?.settings?.get(MODULE, SETTING) !== false;
  } catch {
    return true;
  }
}

export function createHandSelect({ game: given, wait = wait0 } = {}) {
  const watching = new Set();
  const watch = (messageId) => {
    const game = given ?? globalThis.game;
    if (!messageId || watching.has(messageId) || !selectAllOn(game)) return;
    watching.add(messageId);
    let tries = 0;
    let last = -1;
    let same = 0;
    const tick = () => {
      const box = game.dice3d?.box;
      const count = guestsOf(box?.persistentDiceList, messageId, game.user?.id).length;
      selectGuests(box, messageId, game.user?.id);
      same = count && count === last ? same + 1 : 0;
      last = count;
      if (++tries < TRIES && same < STABLE) wait(tick, STEP);
      else watching.delete(messageId);
    };
    tick();
  };
  return { watch };
}

export function registerHandSelectSetting(settings = globalThis.game?.settings) {
  settings?.register(MODULE, SETTING, {
    name: 'DICER.V2.Hand.SelectAll.Name',
    hint: 'DICER.V2.Hand.SelectAll.Hint',
    scope: 'client',
    config: true,
    type: Boolean,
    default: true,
  });
}

export function registerHandSelect(hooks = globalThis.Hooks, select = createHandSelect()) {
  hooks.on('diceSoNicePendingThrowOpened', (id) => select.watch(id));
  hooks.on('diceSoNicePendingSlotsBound', (id) => select.watch(id));
  return select;
}
