const DSN = 'dice-so-nice';
const METHOD = 'dice-so-nice';
const DICE_SETTING = 'diceConfiguration';
export const PHYSICS = 'dicerPhysics';
export const FAIR = Object.freeze([4, 6, 8, 10, 12, 20, 100]);
export const CLEAR_MS = 1500;
export const handDice = new WeakSet();
export const TABLE_FLAG = 'tableDice';

const idsOf = (meshes) => meshes.map((m) => m.userData?.persistentId).filter(Boolean);

async function remember(user, ids, add) {
  const had = user?.getFlag?.('dicer', TABLE_FLAG) ?? [];
  const next = add ? [...new Set([...had, ...ids])] : had.filter((id) => !ids.includes(id));
  if (next.length === had.length && next.every((id, i) => id === had[i])) return;
  await user.setFlag('dicer', TABLE_FLAG, next);
}

export async function sweepLeftovers(
  game,
  { wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {},
) {
  const user = game.user;
  const ids = user?.getFlag?.('dicer', TABLE_FLAG) ?? [];
  if (!ids.length) return 0;
  const saved = user.getFlag(DSN, 'persistentDice');
  if (Array.isArray(saved) && saved.some((d) => ids.includes(d.persistentId)))
    await user.setFlag(
      DSN,
      'persistentDice',
      saved.filter((d) => !ids.includes(d.persistentId)),
    );
  await wait(3000);
  game.dice3d?.persistent?.remove?.(ids);
  await user.unsetFlag('dicer', TABLE_FLAG);
  return ids.length;
}

export const throwable = (term) =>
  /^d\d+$/.test(String(term?.denomination ?? '')) &&
  !term.constructor?._dsnCustomTerm &&
  FAIR.includes(term.faces) &&
  Number.isInteger(term.number) &&
  term.number > term.results.length;

export function needOf(terms) {
  const need = new Map();
  for (const t of terms) need.set(t.faces, (need.get(t.faces) ?? 0) + t.number - t.results.length);
  return need;
}

export const complete = (need, got) =>
  [...need].every(([faces, count]) => (got.get(faces)?.length ?? 0) >= count);

export function methodOf(term, { game = globalThis.game, CONFIG = globalThis.CONFIG } = {}) {
  const config = game.settings.get('core', DICE_SETTING) ?? {};
  return config[term.denomination] || config.default || CONFIG.Dice.fulfillment.defaultMethod;
}

let waiting = null;
export const catching = () => !!waiting;

export function catchThrow(message, user) {
  if (!waiting || message?.flags?.[DSN]?.persistent !== true) return false;
  if ((message.author?.id ?? message.author) !== user?.id) return false;
  for (const roll of message.rolls ?? [])
    for (const term of roll.dice ?? []) {
      const list = waiting.got.get(term.faces) ?? [];
      list.push(...term.results.filter((r) => r.active !== false).map((r) => r.result));
      waiting.got.set(term.faces, list);
    }
  if (complete(waiting.need, waiting.got)) waiting.done(waiting.got);
  return true;
}

async function spawnDie(persistent, faces, randomID) {
  if (faces !== 100) return [await persistent.spawn(`d${faces}`)];
  const linkGroupId = randomID();
  const tens = await persistent.spawn('d100', null, { linkGroupId, digitPlace: 0 });
  const units = await persistent.spawn('d10', null, {
    linkGroupId,
    linkGroupSecondary: true,
    digitPlace: 1,
  });
  return [tens, units];
}

function select(dice3d, meshes) {
  try {
    const manager = dice3d.box?.persistentDiceManager;
    if (!manager?.selectedPersistentDiceIds) return;
    for (const mesh of meshes) manager.selectedPersistentDiceIds.add(mesh.id);
    manager.onSelectionChanged?.();
  } catch (err) {
    console.warn('dicer: cannot pick up the dice to throw', err);
  }
}

function askAuto(game, onAuto) {
  const Dialog = globalThis.foundry?.applications?.api?.DialogV2;
  if (!Dialog) return null;
  const dialog = new Dialog({
    window: { title: 'DICER.V2.Rolling.Physics.Title', icon: 'fa-solid fa-hand' },
    content: `<p>${game.i18n.localize('DICER.V2.Rolling.Physics.Text')}</p>`,
    buttons: [
      {
        action: 'auto',
        label: 'DICER.V2.Rolling.Physics.Auto',
        icon: 'fa-solid fa-dice',
        default: true,
      },
    ],
    modal: false,
    position: { width: 320 },
  });
  dialog.addEventListener?.('close', onAuto, { once: true });
  dialog.render({ force: true });
  return dialog;
}

export async function throwByHand(need, { game = globalThis.game, wait = setTimeout } = {}) {
  const dice3d = game.dice3d;
  const persistent = dice3d?.persistent;
  if (waiting || !persistent?.spawn || !dice3d.canInteract) return null;
  const randomID = globalThis.foundry.utils.randomID;
  const spawned = [];
  try {
    for (const [faces, count] of need)
      for (let i = 0; i < count; i++)
        spawned.push(...(await spawnDie(persistent, faces, randomID)));
  } catch (err) {
    console.warn('dicer: cannot put the dice on the table', err);
  }
  const meshes = spawned.filter(Boolean);
  const clear = () => {
    persistent.remove?.(idsOf(meshes));
    remember(game.user, idsOf(meshes), false).catch(() => {});
  };
  if (meshes.length < spawned.length || !meshes.length) {
    if (meshes.length) clear();
    return null;
  }
  for (const mesh of meshes) handDice.add(mesh);
  await remember(game.user, idsOf(meshes), true).catch(() => {});
  select(dice3d, meshes);
  let dialog = null;
  const got = await new Promise((resolve) => {
    waiting = { need, got: new Map(), done: resolve };
    dialog = askAuto(game, () => resolve(null));
  });
  waiting = null;
  dialog?.close?.();
  if (got) wait(clear, CLEAR_MS);
  else clear();
  return got;
}

export function physicsResolver(Base, { active, throwHand = throwByHand, method = methodOf }) {
  return class DicerPhysicsResolver extends Base {
    async awaitFulfillment() {
      if (catching()) return super.awaitFulfillment();
      const Roll = globalThis.foundry.dice.Roll.defaultImplementation;
      const terms = Roll.identifyFulfillableTerms(this.roll.terms);
      const ours = terms.filter((t) => method(t) === METHOD);
      const mine = ours.filter(throwable);
      if (!active() || !mine.length || terms.length > ours.length) {
        return super.awaitFulfillment();
      }
      const got = await throwHand(needOf(mine));
      if (!got) {
        this.roll.options[PHYSICS] = 'auto';
        return super.awaitFulfillment();
      }
      for (const t of ours) t._id ??= globalThis.foundry.utils.randomID();
      this._dicerHand = new Set(mine);
      for (const t of mine) {
        const values = (got.get(t.faces) ?? []).splice(0, t.number - t.results.length);
        t.results.push(...values.map((result) => ({ result, active: true })));
        t.method = METHOD;
      }
      this.roll.options[PHYSICS] = 'hand';
    }

    async resolveResult(term, method, options) {
      if (method !== METHOD || !this._dicerHand?.has(term))
        return super.resolveResult(term, method, options);
      const got = await throwHand(new Map([[term.faces, 1]]));
      return got?.get(term.faces)?.[0];
    }
  };
}

export const thrownBy = (message) => {
  const ways = (message?.rolls ?? []).map((r) => r?.options?.[PHYSICS]).filter(Boolean);
  return ways.includes('hand') ? 'hand' : ways.length ? 'auto' : null;
};

export function registerPhysics(
  hooks = globalThis.Hooks,
  { mode, game = () => globalThis.game, CONFIG = () => globalThis.CONFIG },
) {
  hooks.once('diceSoNiceReady', () => {
    sweepLeftovers(game()).catch((err) =>
      console.warn('dicer: cannot clear the dice left on the table', err),
    );
  });
  hooks.once('ready', () => {
    try {
      const entry = CONFIG().Dice?.fulfillment?.methods?.[METHOD];
      if (!entry?.resolver) return;
      entry.resolver = physicsResolver(entry.resolver, { active: () => mode() === 'hand' });
    } catch (err) {
      console.warn('dicer: cannot let hand throws decide the rolls', err);
    }
  });
  hooks.on('preCreateChatMessage', (message) => {
    try {
      if (catchThrow(message, game().user)) return false;
      if (thrownBy(message) === 'hand') message.updateSource({ [`flags.${DSN}.skip`]: true });
    } catch (err) {
      console.warn('dicer: cannot read the hand throw', err);
    }
  });
}
