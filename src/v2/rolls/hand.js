import { filtered } from '../../foundry/roll-filters.js';

const MODULE = 'dicer';
const DSN = 'dice-so-nice';
const REQUEST = 'interactive';

export const HAND_KINDS = Object.freeze(['initiative', 'combat', 'damage', 'big']);
export const HAND_MODES = Object.freeze(['off', 'always']);
export const FOLLOW_MS = 3000;
export const SPAWN_FLAG = 'handDiceSpawned';
export const HAND_WINDOW = Object.freeze({
  modes: HAND_MODES,
  unset: 'DICER.V2.Rolling.HandDsn',
  intro: 'DICER.V2.Rolling.HandIntro',
});

const MIN_ROLE = Object.freeze({ all: 0, trusted: 2, gm: 3 });

export function handAllowed(user, allowed = 'all') {
  const min = MIN_ROLE[allowed ?? 'all'];
  return !!user && min !== undefined && (user.isGM === true || (user.role ?? 0) >= min);
}

const norm = (v) => (v === false ? 'off' : HAND_MODES.includes(v) ? v : undefined);
const diced = (message) => (message?.rolls ?? []).filter((r) => r?.dice?.length);
const isKind = (rolls, message, ctx, kind, bigDice) =>
  rolls.some((roll) => filtered(roll, message, ctx, { [kind]: 'skip', bigDice }, {}));

export function handChoice(message, ctx, { mine = {}, world = {}, all = '' } = {}) {
  const rolls = diced(message);
  const base = norm(all) ?? norm(world?.hand?.all);
  const bigDice = mine?.bigDice ?? world?.bigDice;
  const chosen = HAND_KINDS.map((kind) => {
    const own = mine?.hand?.[kind];
    const mode = own === true ? base : (norm(own) ?? norm(world?.hand?.[kind]));
    return mode && isKind(rolls, message, ctx, kind, bigDice) ? mode : undefined;
  });
  return HAND_MODES.find((m) => chosen.includes(m)) ?? base;
}

export function handExempt(message, ctx, world = {}) {
  const rolls = diced(message);
  return HAND_KINDS.some(
    (kind) =>
      norm(world?.hand?.[kind]) === 'off' && isKind(rolls, message, ctx, kind, world?.bigDice),
  );
}

const authorId = (message) => message?.author?.id ?? message?.author ?? null;

export function handRequest(message, { user, get, combat = null, following = false }) {
  if (!message || !user || !diced(message).length) return undefined;
  const own = message.flags?.[DSN];
  if (own && Object.hasOwn(own, REQUEST)) return undefined;
  const author = authorId(message);
  if (author && author !== user.id) return undefined;
  if (!handAllowed(user, get('handRollsAllowed', 'all'))) return false;
  if (following && get('handFollowUps', true) === true) return false;
  const ctx = {
    mine: true,
    secret: !!message.blind || (message.whisper?.length ?? 0) > 0,
    combat: !!combat?.started,
  };
  const world = get('rollFiltersDefault', {}) ?? {};
  if (get('handRollsRequired', false) === true) return !handExempt(message, ctx, world);
  const mode = handChoice(message, ctx, {
    mine: get('rollFilters', {}) ?? {},
    world,
    all: get('handRolls', ''),
  });
  return mode === 'always' ? true : mode === 'off' ? false : undefined;
}

export function hookFirst(hooks, name, fn) {
  const id = hooks.on(name, fn);
  try {
    const list = hooks.events?.[name];
    const at = Array.isArray(list) ? list.findIndex((e) => e?.fn === fn) : -1;
    if (at > 0) list.unshift(...list.splice(at, 1));
  } catch (err) {
    console.warn('dicer: cannot put the hand-roll check first', err);
  }
  return id;
}

export async function spawnHandDice(user, { once = true } = {}) {
  if (!user?.getFlag) return false;
  if (once && user.getFlag(MODULE, SPAWN_FLAG)) return false;
  const on = user.getFlag(DSN, 'settings')?.interactiveThrowsAutoSpawn === true;
  if (!on) await user.setFlag(DSN, 'settings', { interactiveThrowsAutoSpawn: true });
  if (once) await user.setFlag(MODULE, SPAWN_FLAG, true);
  return !on;
}

const reader = (settings) => (key, fallback) => {
  try {
    return settings().get(MODULE, key) ?? fallback;
  } catch {
    return fallback;
  }
};

export function registerHandSettings(settings = globalThis.game.settings) {
  const t = (key, part) => `DICER.Settings.${key}.${part}`;
  settings.register(MODULE, 'handRollsAllowed', {
    name: t('handRollsAllowed', 'Name'),
    hint: 'DICER.V2.Rolling.AllowedHint',
    scope: 'world',
    config: true,
    type: String,
    choices: Object.fromEntries(
      ['all', 'trusted', 'gm', 'none'].map((k) => [
        k,
        `DICER.Settings.handRollsAllowed.Choices.${k}`,
      ]),
    ),
    default: 'all',
  });
  settings.register(MODULE, 'handRollsRequired', {
    name: t('handRollsRequired', 'Name'),
    hint: 'DICER.V2.Rolling.RequiredHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
  });
  settings.register(MODULE, 'handFollowUps', {
    name: t('handFollowUps', 'Name'),
    hint: 'DICER.V2.Rolling.FollowUpsHint',
    scope: 'user',
    config: true,
    type: Boolean,
    default: true,
  });
  settings.register(MODULE, 'handDiceLikeV1', {
    name: 'DICER.V2.Rolling.LikeV1.Name',
    hint: 'DICER.V2.Rolling.LikeV1.Hint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
  });
  settings.register(MODULE, 'handRolls', {
    scope: 'user',
    config: false,
    type: String,
    default: '',
  });
}

export function registerHandRolls(
  hooks = globalThis.Hooks,
  {
    game = () => globalThis.game,
    now = () => Date.now(),
    get = reader(() => globalThis.game.settings),
  } = {},
) {
  let followUntil = -Infinity;
  hooks.once?.('ready', () => {
    const g = game();
    if (!g?.modules?.get?.(DSN)?.active || get('handDiceLikeV1', true) !== true) return;
    spawnHandDice(g.user).catch((err) =>
      console.warn('dicer: cannot make hand-thrown dice vanish after the roll', err),
    );
  });
  hooks.on('diceSoNicePendingThrowClosed', (messageId) => {
    try {
      const g = game();
      const message = g.messages?.get?.(messageId);
      if (message && authorId(message) === g.user?.id) followUntil = now() + FOLLOW_MS;
    } catch (err) {
      console.warn('dicer: cannot read the hand throw that ended', err);
    }
  });
  return hookFirst(hooks, 'preCreateChatMessage', (message) => {
    try {
      const g = game();
      const want = handRequest(message, {
        user: g.user,
        get,
        combat: g.combat,
        following: now() < followUntil,
      });
      if (typeof want === 'boolean') message.updateSource({ [`flags.${DSN}.${REQUEST}`]: want });
    } catch (err) {
      console.warn('dicer: cannot decide whether to throw by hand', err);
    }
  });
}
