import { ROLL_ROLES, roleId } from '../rolls/register.js';
import { actorTheme, clearActorTheme, setActorTheme } from './actors.js';
import { DSN } from './apply.js';
import { dsnAppearance, solidLook } from './dsn-look.js';
import { refreshDsnWindows } from './dsn-window.js';

export const DIE_TARGETS = Object.freeze(['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100']);
export const DEFAULT_TARGET = 'default';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function parseTarget(value) {
  const s = String(value ?? '');
  if (s === DEFAULT_TARGET) return { kind: 'default', key: '' };
  const i = s.indexOf(':');
  if (i < 1) return null;
  const kind = s.slice(0, i);
  const key = s.slice(i + 1);
  if (kind === 'die' && DIE_TARGETS.includes(key)) return { kind, key };
  if (kind === 'role' && ROLL_ROLES.includes(key)) return { kind, key };
  if (kind === 'actor' && key) return { kind, key };
  return null;
}

export const ownedActors = (actors = globalThis.game?.actors) =>
  [...(actors ?? [])]
    .filter((a) => a?.isOwner === true && a.id)
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));

export function targetGroups({
  actors = [],
  selected = DEFAULT_TARGET,
  localize = (k) => globalThis.game?.i18n?.localize(k) ?? k,
} = {}) {
  const option = (value, label) => ({ value, label, selected: value === selected });
  const groups = [
    {
      label: localize('DICER.Themes.Group.default'),
      options: [option(DEFAULT_TARGET, localize('DICER.Themes.MyDefault'))],
    },
    {
      label: localize('DICER.Themes.Group.die'),
      options: DIE_TARGETS.map((t) => option(`die:${t}`, t)),
    },
    {
      label: localize('DICER.Themes.Group.role'),
      options: ROLL_ROLES.map((r) => option(`role:${r}`, localize(`DICER.Themes.Role.${r}`))),
    },
  ];
  if (actors.length)
    groups.push({
      label: localize('DICER.Themes.Group.actor'),
      options: actors.map((a) => option(`actor:${a.id}`, String(a.name ?? a.id))),
    });
  return groups;
}

export function dieSlot(theme, type) {
  const look = dsnAppearance(theme);
  return solidLook(look[type] ?? look.global);
}

export function roleScope(theme) {
  const look = dsnAppearance(theme);
  return Object.fromEntries(Object.entries(look).map(([k, v]) => [k, solidLook(v)]));
}

const canon = (v) =>
  Array.isArray(v)
    ? `[${v.map(canon).join(',')}]`
    : isObj(v)
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`)
          .join(',')}}`
      : JSON.stringify(v ?? null);

export const fits = (expected, actual) =>
  isObj(expected) &&
  isObj(actual) &&
  Object.keys(expected).every((k) => canon(expected[k]) === canon(actual[k]));

const flagOf = (doc, key) => {
  const v = doc?.getFlag?.(DSN, key);
  return isObj(v) ? v : {};
};

async function writeEntry(doc, key, entry, value) {
  const next = structuredClone(flagOf(doc, key));
  if (value) next[entry] = value;
  else delete next[entry];
  await doc.unsetFlag(DSN, key);
  if (Object.keys(next).length) await doc.setFlag(DSN, key, next);
}

const announce = (user, socket) =>
  socket?.emit?.(`module.${DSN}`, { type: 'update', user: user.id });

export function usedHere(
  theme,
  target,
  { user = globalThis.game?.user, actors = ownedActors() } = {},
) {
  const t = typeof target === 'string' ? parseTarget(target) : target;
  if (!t || !theme) return false;
  if (t.kind === 'die') return fits(dieSlot(theme, t.key), flagOf(user, 'appearance')[t.key]);
  if (t.kind === 'role')
    return fits(roleScope(theme), flagOf(user, 'roleAppearance')[roleId(t.key)]);
  if (t.kind === 'actor') {
    const actor = actors.find((a) => a.id === t.key);
    return !!actor && actorTheme(actor) === theme.id;
  }
  return false;
}

export function usedFor(theme, options = {}) {
  const actors = options.actors ?? ownedActors();
  const all = [
    ...DIE_TARGETS.map((d) => `die:${d}`),
    ...ROLL_ROLES.map((r) => `role:${r}`),
    ...actors.map((a) => `actor:${a.id}`),
  ];
  return all.filter((target) => usedHere(theme, target, { ...options, actors }));
}

export async function assignTarget(
  target,
  theme,
  {
    user = globalThis.game?.user,
    socket = globalThis.game?.socket,
    actors = ownedActors(),
    useDefault = null,
  } = {},
) {
  const t = typeof target === 'string' ? parseTarget(target) : target;
  if (!t || !user) return false;
  switch (t.kind) {
    case 'default':
      if (!theme || !useDefault) return false;
      await useDefault(theme);
      return true;
    case 'die':
      await writeEntry(user, 'appearance', t.key, theme ? dieSlot(theme, t.key) : null);
      announce(user, socket);
      refreshDsnWindows(user);
      return true;
    case 'role':
      await writeEntry(user, 'roleAppearance', roleId(t.key), theme ? roleScope(theme) : null);
      announce(user, socket);
      refreshDsnWindows(user, roleId(t.key));
      return true;
    case 'actor': {
      const actor = actors.find((a) => a.id === t.key);
      if (!actor || actor.isOwner !== true) return false;
      if (theme) await setActorTheme(actor, theme);
      else await clearActorTheme(actor);
      return true;
    }
    default:
      return false;
  }
}

export const clearTarget = (target, options) => assignTarget(target, null, options);

export function targetLabel(target, groups) {
  for (const g of groups)
    for (const o of g.options)
      if (o.value === target)
        return o.value === DEFAULT_TARGET ? o.label : `${g.label}: ${o.label}`;
  return String(target);
}

const HINTS = Object.freeze({
  default: 'DICER.V2.Themes.UseHint',
  die: 'DICER.V2.ThemeUi.DieHint',
  role: 'DICER.V2.ThemeUi.RoleHint',
  actor: 'DICER.V2.ThemeUi.ActorHint',
});

export function targetContext(
  theme,
  target,
  {
    user = globalThis.game?.user,
    actors = ownedActors(),
    localize = (k) => globalThis.game?.i18n?.localize(k) ?? k,
  } = {},
) {
  const parsed = parseTarget(target) ?? parseTarget(DEFAULT_TARGET);
  const value =
    parsed.kind === 'actor' && !actors.some((a) => a.id === parsed.key)
      ? DEFAULT_TARGET
      : parsed.kind === 'default'
        ? DEFAULT_TARGET
        : `${parsed.kind}:${parsed.key}`;
  const kind = parseTarget(value).kind;
  const groups = targetGroups({ actors, selected: value, localize });
  const label = targetLabel(value, groups);
  const used = theme ? usedFor(theme, { user, actors }) : [];
  return {
    value,
    kind,
    isDefault: kind === 'default',
    groups,
    label,
    here: used.includes(value),
    hint: localize(HINTS[kind]).replace('{target}', label),
    usedFor: used.map((t) => targetLabel(t, groups)).join(', '),
  };
}
