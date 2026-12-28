import { solidLook, dsnAppearance } from './dsn-look.js';
import { themeById } from './library.js';
import { DAMAGE_THEMES as DICER_DAMAGE, DEFAULT_DAMAGE_MAP } from '../../effects/damage-themes.js';
import { normalizeAppearance } from '../../look/appearance.js';

const GROUP = 'DICESONICE.DamageTypes';
const ROLE_IDS = Object.freeze({ cold: ['cold', 'ice'] });
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Damage type -> theme id, as add-ons set it. */
export const DAMAGE_THEMES = new Map();

export const BUILTIN_PREFIX = 'dicer-damage.';
const ELEMENTAL = Object.freeze({ fire: 'fire', cold: 'frost', electricity: 'storm' });
const PHYSICAL = Object.freeze({ slashing: 'hack', piercing: 'skewer', bludgeoning: 'punch' });
const TUNED = Object.freeze({
  fire: { numbers: { color: '#fff0c8', outline: '#1a0602', outlineWidth: 1 } },
  physical: {
    body: { color: '#b4bbc3', finish: 'polished', roughness: 0.2 },
    edges: { strip: { style: 'paint', color: '#4a5057', strength: 0.5 } },
  },
  vitality: { numbers: { color: '#b8892a', contrast: false } },
  precision: { body: { color: '#4a0606' } },
  electricity: { body: { color: '#6a68c8' } },
});
const builtins = new Map();

export function builtinDamageTheme(id) {
  if (typeof id !== 'string' || !id.startsWith(BUILTIN_PREFIX)) return null;
  const key = id.slice(BUILTIN_PREFIX.length);
  const row = Object.hasOwn(DICER_DAMAGE, key) ? DICER_DAMAGE[key] : null;
  if (!row) return null;
  if (!builtins.has(key)) {
    const inside = ELEMENTAL[key];
    const tuned = TUNED[key];
    const a = row.appearance;
    const appearance =
      inside || tuned
        ? normalizeAppearance({
            ...a,
            ...(inside ? { interior: { ...a.interior, type: inside } } : {}),
            ...(tuned?.numbers ? { numbers: { ...a.numbers, ...tuned.numbers } } : {}),
            ...(tuned?.body ? { body: { ...a.body, ...tuned.body } } : {}),
            ...(tuned?.edges
              ? { edges: { ...a.edges, ...tuned.edges, strip: { ...a.edges.strip, ...tuned.edges.strip } } }
              : {}),
          })
        : a;
    builtins.set(key, Object.freeze({ id, name: typeLabel(key), appearance }));
  }
  return builtins.get(key);
}

export const LANDING_ID = 'DicerDamageLanding';

const plainBuiltin = (id) =>
  typeof id === 'string' && Object.hasOwn(DICER_DAMAGE, id)
    ? builtinDamageTheme(`${BUILTIN_PREFIX}${id}`)
    : null;

export const resolveDamageTheme = (id, find = themeById) =>
  typeof id === 'string' && id
    ? (builtinDamageTheme(id) ?? plainBuiltin(id) ?? find(id) ?? null)
    : null;

const builtinKey = (theme) =>
  typeof theme?.id === 'string' && theme.id.startsWith(BUILTIN_PREFIX)
    ? theme.id.slice(BUILTIN_PREFIX.length)
    : null;

export function landingOf(type, { find = themeById, map = DEFAULT_DAMAGE_MAP } = {}) {
  const named = resolveDamageTheme(damageThemeId(type), find);
  const key = named ? builtinKey(named) : map[type];
  const landing = key ? DICER_DAMAGE[key]?.landing : null;
  if (!landing) return null;
  const sound = PHYSICAL[key] ?? PHYSICAL[type] ?? landing.sound?.builtin ?? null;
  return { effect: landing.effect ?? null, sound };
}

export const builtinDamageMap = () =>
  new Map(Object.entries(DEFAULT_DAMAGE_MAP).map(([type, id]) => [type, `${BUILTIN_PREFIX}${id}`]));

export function landingLines(map = DEFAULT_DAMAGE_MAP) {
  return Object.entries(map)
    .filter(([, id]) => DICER_DAMAGE[id]?.landing)
    .map(([type]) => ({
      id: `landing-${type}`,
      diceType: '*',
      roles: [...(ROLE_IDS[type] ?? [type])],
      onResult: ['*'],
      specialEffect: LANDING_ID,
      options: { type },
    }));
}

export const damageThemeId = (role) =>
  DAMAGE_THEMES.get(role) ?? (role === 'ice' ? DAMAGE_THEMES.get('cold') : undefined) ?? null;

function typeLabel(type) {
  const config = globalThis.CONFIG ?? {};
  const own = config.PF2E?.damageTypes?.[type] ?? config.DND5E?.damageTypes?.[type];
  const label = typeof own === 'string' ? own : own?.label;
  return typeof label === 'string' && label
    ? label
    : type.charAt(0).toUpperCase() + type.slice(1).replace(/[-_]/g, ' ');
}

/** Every field of these defaults, emptied: DsN adds defaults to the earlier ones and skips empty fields. */
const emptied = (defaults) =>
  Object.fromEntries(
    Object.entries(defaults ?? {})
      .filter(([, slot]) => isObj(slot))
      .map(([key, slot]) => [key, Object.fromEntries(Object.keys(slot).map((k) => [k, null]))]),
  );

const solidAppearance = (theme) =>
  Object.fromEntries(Object.entries(dsnAppearance(theme)).map(([k, v]) => [k, solidLook(v)]));

export function createDamageThemes(dice3d, { find = themeById, defaults = new Map() } = {}) {
  const themeOf = (id) => resolveDamageTheme(id, find);
  const before = new Map();
  const worn = new Map();

  function dress(type, theme) {
    for (const id of ROLE_IDS[type] ?? [type]) {
      const role = dice3d.getRole(id);
      if (!role && id !== type) continue;
      if (!before.has(id)) before.set(id, structuredClone(role?.defaults ?? {}));
      const next = theme ? solidAppearance(theme) : before.get(id);
      if (role) dice3d.addRole({ id, defaults: emptied(role.defaults) }, { package: 'dicer' });
      dice3d.addRole(
        {
          id,
          ...(role ? {} : { label: typeLabel(id) }),
          group: GROUP,
          customizable: role?.customizable ?? false,
          optional: true,
          detectors: { types: [id] },
          defaults: next,
        },
        { package: 'dicer' },
      );
    }
  }

  function apply(type) {
    const theme = themeOf(DAMAGE_THEMES.get(type)) ?? themeOf(defaults.get(type));
    if (worn.get(type) === theme || (!theme && !worn.has(type))) return false;
    dress(type, theme);
    if (theme) worn.set(type, theme);
    else worn.delete(type);
    return true;
  }

  return {
    /** `{ fire: 'my-module.fire' }`; null, or an id that is no theme, gives a type its old look back. */
    set(map) {
      if (!isObj(map)) return false;
      for (const [type, id] of Object.entries(map)) {
        if (typeof id === 'string' && id) DAMAGE_THEMES.set(type, id);
        else DAMAGE_THEMES.delete(type);
        apply(type);
      }
      return true;
    },
    /** After the themes changed: a named theme may be here now, gone, or different. */
    refresh() {
      for (const type of new Set([...defaults.keys(), ...DAMAGE_THEMES.keys()])) apply(type);
    },
  };
}

/** `dice3d.addDamageTypeDefaults` took theme ids in Dicer 1; DsN's own only takes `{ colorset, preset }`. */
export function acceptThemeIds(dice3d, damage) {
  const own = dice3d.addDamageTypeDefaults?.bind(dice3d);
  dice3d.addDamageTypeDefaults = (mapping) => {
    const names = {};
    const rest = {};
    for (const [type, value] of Object.entries(isObj(mapping) ? mapping : {})) {
      if (typeof value === 'string') names[type] = value;
      else rest[type] = value;
    }
    if (Object.keys(names).length) damage.set(names);
    if (Object.keys(rest).length) own?.(rest);
  };
}
