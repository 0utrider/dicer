import { damageTypesByTerm, outcomeOf, roleOf } from '../../effects/roll-context.js';

const RULE_TYPES = Object.freeze({ dc: 'd2' });

function safe(fn, fallback) {
  try {
    return fn() ?? fallback;
  } catch {
    return fallback;
  }
}

const str = (v) => (typeof v === 'string' && v ? v : undefined);

export const messageIdOf = (sfx) => str(sfx?.options?._messageId) ?? null;

export function messageOf(messageId, game = globalThis.game) {
  return messageId ? safe(() => game?.messages?.get(messageId), null) : null;
}

export function rollerOf(dicemesh, message) {
  return (
    str(safe(() => message?.author?.id, undefined)) ??
    str(safe(() => dicemesh?.notation?.options?.owner, undefined)) ??
    null
  );
}

export function rollerName(dicemesh, messageId, game = globalThis.game) {
  const message = messageOf(messageId, game);
  const id = rollerOf(dicemesh, message);
  return (
    str(safe(() => message?.author?.name, undefined)) ??
    (id ? str(safe(() => game?.users?.get(id)?.name, undefined)) : undefined) ??
    ''
  );
}

function rollOf(message, notation) {
  const rolls = safe(() => message?.rolls, []);
  if (!Array.isArray(rolls) || !rolls.length) return null;
  const at = notation?.termIndex;
  const faces = notation?.termFaces;
  if (rolls.length > 1 && Number.isInteger(at))
    return rolls.find((r) => safe(() => r.dice?.[at]?.faces, null) === faces) ?? rolls[0];
  return rolls[0];
}

function termOf(roll, notation) {
  const at = notation?.termIndex;
  return Number.isInteger(at) ? safe(() => roll?.dice?.[at], null) : null;
}

function labelOf(dicemesh, type, value, game) {
  const system = safe(() => dicemesh?.die?.appearance?.system, null);
  if (!system) return undefined;
  const preset = safe(() => game?.dice3d?.DiceFactory?.systems?.get(system)?.dice?.get(type), null);
  const i = Array.isArray(preset?.values) ? preset.values.indexOf(value) : -1;
  const label = i >= 0 && Array.isArray(preset.labels) ? preset.labels[i] : undefined;
  return typeof label === 'string' && label && label !== String(value) ? label : undefined;
}

export function dieFacts(dicemesh, messageId = null, { game = globalThis.game, damageType } = {}) {
  const notation = safe(() => dicemesh?.notation, null) ?? {};
  const composite = str(notation.compositeType);
  const dsnType = dicemesh?.die?.type;
  if (composite && dsnType !== composite) return null;
  const type = composite ?? dsnType;
  const value = composite
    ? (notation.compositeResult ?? dicemesh?.die?.result)
    : dicemesh?.die?.result;
  if (typeof type !== 'string' || value == null) return null;
  const faces = Number.parseInt(type.slice(1), 10);
  const min = type === 'df' ? -1 : 1;
  const message = messageOf(messageId, game);
  const roll = rollOf(message, notation);
  const term = termOf(roll, notation);
  const termType = term ? safe(() => damageTypesByTerm(roll).get(term), undefined) : undefined;
  const actor =
    str(safe(() => message?.speaker?.actor, undefined)) ??
    str(safe(() => notation.options?.dsnActorId, undefined));
  const die = {
    type: RULE_TYPES[type] ?? type,
    dsnType: type,
    value,
    faces: type === 'df' ? 3 : Number.isFinite(faces) ? faces : undefined,
    min,
    max: type === 'df' ? 1 : Number.isFinite(faces) ? faces : undefined,
    label: labelOf(dicemesh, type, value, game),
    formula: str(safe(() => roll?.formula, undefined)),
    role: str(safe(() => roleOf(message), undefined)),
    damageType: damageType ?? str(termType),
    actorId: actor,
    userId: rollerOf(dicemesh, message) ?? undefined,
    outcome: str(safe(() => outcomeOf(roll, message), undefined)),
  };
  const sfx = safe(() => notation.options?.sfx, null);
  if (sfx && typeof sfx === 'object' && sfx.id != null)
    die.tagged = {
      ...die,
      type: String(sfx.id),
      dsnType: String(sfx.id),
      label: String(sfx.result),
    };
  return die;
}
