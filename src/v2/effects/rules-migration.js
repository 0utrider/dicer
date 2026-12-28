import { DEFAULT_RULES, normalizeRules } from '../../effects/rules.js';
import { storedReader } from '../settings-migration.js';
import { fxSoundUrl } from '../sounds/voices.js';
import { EFFECTS, sfxId } from './classes.js';
import { isScene } from './scenes.js';
import { KEPT_ID, KEPT_RULES, RULES_MIGRATED } from './settings.js';

const MODULE = 'dicer';
const DSN = 'dice-so-nice';
const MAX_RANGE = 100;
const EFFECT_KEYS = new Set(['id', 'color', 'scene']);

const KIND_ROLES = Object.freeze({
  attack: 'dicer-attack',
  save: 'dicer-save',
  skill: 'dicer-skill',
  initiative: 'dicer-initiative',
  perception: 'dicer-check',
  flat: 'dicer-check',
  check: 'dicer-check',
});

const quiet = () => {};
const sameAs = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const DEFAULTS = new Map(DEFAULT_RULES.map((r) => [r.id, r]));
export const isDefaultRule = (rule) =>
  DEFAULTS.has(rule.id) && sameAs({ ...rule, source: 'world' }, DEFAULTS.get(rule.id));

function damageRole(type, hasRole) {
  if (hasRole(type)) return type;
  return type === 'cold' && hasRole('ice') ? 'ice' : null;
}

function onResultOf(result) {
  switch (result.kind) {
    case 'any':
      return ['*'];
    case 'value':
      return [String(result.value)];
    case 'max':
    case 'min':
      return [result.kind];
    case 'range': {
      if (result.to - result.from >= MAX_RANGE || !Number.isInteger(result.from)) return null;
      const out = [];
      for (let v = result.from; v <= result.to; v++) out.push(String(v));
      return out;
    }
    default:
      return null;
  }
}

export function selectionOf(rule, hasRole = () => false) {
  if (rule.outcome !== 'any') return null;
  const c = rule.context ?? {};
  if (c.formula || c.actorId) return null;
  const diceType = rule.die === 'any' ? '*' : /^d(\d+|f)$/.test(rule.die) ? rule.die : null;
  const onResult = onResultOf(rule.result);
  if (!diceType || !onResult) return null;
  const roles = [];
  if (c.role) {
    if (!Object.hasOwn(KIND_ROLES, c.role)) return null;
    roles.push(KIND_ROLES[c.role]);
  }
  if (c.damageType) {
    const role = roles.length ? null : damageRole(c.damageType, hasRole);
    if (!role) return null;
    roles.push(role);
  }
  return roles.length ? { diceType, onResult, roles } : { diceType, onResult };
}

function effectLines(effect) {
  if (!effect) return [];
  if (!Object.hasOwn(EFFECTS, effect.id)) return null;
  if (Object.keys(effect).some((k) => !EFFECT_KEYS.has(k))) return null;
  if (effect.scene !== undefined && (!isScene(effect.scene) || isScene(effect.id))) return null;
  const lines = [
    { specialEffect: sfxId(effect.id), options: effect.color ? { color: effect.color } : {} },
  ];
  if (effect.scene) lines.push({ specialEffect: sfxId(effect.scene), options: {} });
  return lines;
}

function soundLines(sound) {
  if (!sound) return [];
  const path = sound.src ?? fxSoundUrl(sound.builtin);
  return path ? [{ specialEffect: 'PlaySoundCustom', options: { path } }] : null;
}

export function convertRule(rule, hasRole) {
  const selection = selectionOf(rule, hasRole);
  const effect = effectLines(rule.effect);
  const sound = soundLines(rule.sound);
  if (!selection || !effect || !sound || !(effect.length || sound.length))
    return { lines: [], rest: rule };
  const lines = [...effect, ...sound].map((l) => ({ ...selection, ...l }));
  const rest = rule.macro || rule.moment ? { ...rule, effect: null, sound: null } : null;
  return { lines, rest };
}

const savedSfx = (user) => {
  try {
    return user?.getFlag?.(DSN, 'saved')?.sfx === true;
  } catch {
    return false;
  }
};

const enabled = (list, source) => normalizeRules(list, source, quiet).filter((r) => r.enabled);

function userRules(user) {
  try {
    return user.getFlag?.(MODULE, 'triggers');
  } catch {
    return undefined;
  }
}

export function v1RulesExist(game = globalThis.game) {
  const world = storedReader(game)('worldTriggers');
  if (Array.isArray(world) && enabled(world, 'world').some((r) => !isDefaultRule(r))) return true;
  return [...(game?.users ?? [])].some((u) => enabled(userRules(u), 'user').length > 0);
}

export function hasKeptRules(kept) {
  if (!kept || typeof kept !== 'object') return false;
  if (Array.isArray(kept.world) && kept.world.length) return true;
  return Object.values(kept.users ?? {}).some((l) => Array.isArray(l) && l.length);
}

export function needsKeptLine(game = globalThis.game) {
  try {
    if (game.settings.get(MODULE, RULES_MIGRATED) === true)
      return hasKeptRules(game.settings.get(MODULE, KEPT_RULES));
    return v1RulesExist(game);
  } catch {
    return false;
  }
}

export function planRules({ world = [], users = [], gm, hasRole = () => false }) {
  const kept = { world: [], users: {} };
  const adds = new Map();
  const names = [];
  let moved = 0;
  const keep = (rule, owner) => {
    if (owner) (kept.users[owner] ??= []).push(rule);
    else kept.world.push(rule);
  };
  const place = (rule, target, global, owner) => {
    const { lines, rest } = convertRule(rule, hasRole);
    if (!lines.length || !target || !savedSfx(target.doc)) {
      keep(rule, owner);
      names.push(rule.name);
      return;
    }
    const list = adds.get(target) ?? [];
    for (const l of lines)
      list.push({ ...l, options: { ...l.options, ...(global && { isGlobal: true }) } });
    adds.set(target, list);
    moved++;
    if (rest) keep(rest, owner);
  };
  for (const rule of world) {
    const only = rule.context?.userId;
    const target = only ? users.find((u) => u.id === only) : gm;
    place(rule, target, !only, null);
  }
  for (const user of users)
    for (const rule of user.rules ?? []) {
      const only = rule.context?.userId;
      if (only && only !== user.id) keep(rule, user.id);
      else place(rule, user, false, user.id);
    }
  return { adds, kept, moved, names };
}

const keyOf = (line) => JSON.stringify(line);

export async function migrateRules(game = globalThis.game, dice3d = game?.dice3d) {
  if (!game?.user?.isGM || !game.modules?.get?.(DSN)?.active) return null;
  try {
    if (game.settings.get(MODULE, RULES_MIGRATED) === true) return null;
  } catch {
    return null;
  }
  const rawWorld = storedReader(game)('worldTriggers');
  const world = Array.isArray(rawWorld)
    ? enabled(rawWorld, 'world').filter((r) => !isDefaultRule(r))
    : [];
  const users = [...(game.users ?? [])].map((doc) => ({
    id: doc.id,
    doc,
    rules: enabled(userRules(doc), 'user'),
  }));
  const hasRole = (id) => {
    try {
      return !!dice3d?.getRole?.(id);
    } catch {
      return false;
    }
  };
  const gm = users.find((u) => u.id === game.user.id);
  const plan = planRules({ world, users, gm, hasRole });
  const keptAny = hasKeptRules(plan.kept);
  for (const user of users) {
    const { doc } = user;
    const lines = plan.adds.get(user) ?? [];
    const own = keptAny && savedSfx(doc);
    if (!lines.length && !own) continue;
    const list = Array.isArray(doc.getFlag(DSN, 'sfxList')) ? [...doc.getFlag(DSN, 'sfxList')] : [];
    const seen = new Set(list.map(keyOf));
    const add = (line) => {
      if (seen.has(keyOf(line))) return;
      seen.add(keyOf(line));
      list.push(line);
    };
    for (const line of lines) add(line);
    if (own && !list.some((l) => l?.specialEffect === KEPT_ID))
      add({ diceType: '*', onResult: ['*'], specialEffect: KEPT_ID });
    try {
      await doc.setFlag(DSN, 'sfxList', list);
    } catch (err) {
      console.warn(`dicer: cannot move ${doc.name}'s Dicer 1 trigger rules to Dice So Nice`, err);
    }
  }
  await game.settings.set(MODULE, KEPT_RULES, plan.kept);
  await game.settings.set(MODULE, RULES_MIGRATED, true);
  return { moved: plan.moved, kept: plan.names };
}

export function registerRulesMigration(hooks = globalThis.Hooks) {
  hooks.once('diceSoNiceReady', async (dice3d) => {
    try {
      const done = await migrateRules(globalThis.game, dice3d);
      if (!done || (!done.moved && !done.kept.length)) return;
      const i18n = globalThis.game.i18n;
      const notify = globalThis.ui?.notifications;
      if (done.moved)
        notify?.info(i18n.format('DICER.V2.Effects.Rules.Moved', { count: done.moved }), {
          permanent: true,
        });
      if (done.kept.length) {
        notify?.info(
          i18n.format('DICER.V2.Effects.Rules.Kept', {
            count: done.kept.length,
            names: done.kept.join(', '),
          }),
          { permanent: true },
        );
        console.info('dicer: Dicer 1 trigger rules kept by Dicer:', done.kept);
      }
    } catch (err) {
      console.error('dicer: cannot carry the Dicer 1 trigger rules over', err);
    }
  });
}
