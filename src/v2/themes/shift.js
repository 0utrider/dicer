import { dsnAppearance } from './dsn-look.js';
import { tableThemes, THEMES_HOOK } from './library.js';

const DSN = 'dice-so-nice';
export const SHIFT_PREFIX = 'dicer.';
export const SHIFT_CATEGORY = 'Dicer';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const shifted = (slot) =>
  isObj(slot) &&
  typeof slot.fontOffset === 'number' &&
  Number.isFinite(slot.fontOffset) &&
  slot.fontOffset !== 0;

export const isShiftColorset = (id) => typeof id === 'string' && id.startsWith(SHIFT_PREFIX);

export const shiftColorsetId = (themeId, type = null) =>
  `${SHIFT_PREFIX}${String(themeId).replace(/[^A-Za-z0-9._-]/g, '-')}${type ? `.${type}` : ''}`;

export function colorsetOf(slot, name, description) {
  if (!shifted(slot)) return null;
  return {
    name,
    description,
    category: SHIFT_CATEGORY,
    foreground: slot.labelColor,
    background: slot.diceColor,
    outline: slot.outlineColor ?? 'none',
    outlineWidth: slot.outlineWidth ?? 1,
    edge: slot.edgeColor ?? '',
    texture: 'none',
    material: slot.material,
    font: slot.font,
    fontScale: slot.fontScale,
    fontOffset: slot.fontOffset,
    ...(slot.labelInk && slot.labelInk !== 'auto' ? { labelInk: slot.labelInk } : {}),
  };
}

const body = ({ name, description, ...rest }) => JSON.stringify(rest);

export function themeColorsets(theme) {
  const look = dsnAppearance(theme);
  const label = theme.name ?? theme.id;
  const base = colorsetOf(look.global, shiftColorsetId(theme.id), label);
  const out = { sets: [], ids: {} };
  if (base) {
    out.sets.push(base);
    out.ids.global = base.name;
  }
  for (const [type, slot] of Object.entries(look)) {
    if (type === 'global') continue;
    const own = colorsetOf(slot, shiftColorsetId(theme.id, type), `${label} (${type})`);
    if (!own) continue;
    if (base && body(own) === body(base)) out.ids[type] = base.name;
    else {
      out.sets.push(own);
      out.ids[type] = own.name;
    }
  }
  return out;
}

export function savedAppearance(theme) {
  const look = dsnAppearance(theme);
  const { ids } = themeColorsets(theme);
  for (const [type, id] of Object.entries(ids))
    look[type] = { ...look[type], colorset: id, labelInk: look[type].labelInk ?? 'auto' };
  return look;
}

export function createShifts(dice3d) {
  const known = new Map();
  const add = (set) => {
    const key = JSON.stringify(set);
    if (known.get(set.name) === key) return null;
    known.set(set.name, key);
    return Promise.resolve(dice3d?.addColorset?.(set)).catch((err) =>
      console.error(`dicer: cannot add the colorset ${set.name}`, err),
    );
  };
  const fromThemes = (themes) => {
    const jobs = [];
    for (const theme of themes) {
      try {
        for (const set of themeColorsets(theme).sets) jobs.push(add(set));
      } catch (err) {
        console.error(`dicer: cannot read the theme ${theme?.id}`, err);
      }
    }
    return jobs;
  };
  const fromWorn = (appearance) => {
    if (!isObj(appearance)) return [];
    const jobs = [];
    for (const slot of Object.values(appearance)) {
      if (!isObj(slot) || !isShiftColorset(slot.colorset) || known.has(slot.colorset)) continue;
      const set = colorsetOf(slot, slot.colorset, slot.colorset.slice(SHIFT_PREFIX.length));
      if (set) jobs.push(add(set));
    }
    return jobs;
  };
  const settle = (jobs) => Promise.all(jobs.filter(Boolean)).then(() => undefined);
  return {
    known,
    themes: (themes) => settle(fromThemes(themes)),
    worn: (appearance) => settle(fromWorn(appearance)),
    table: (themes, users = []) =>
      settle([
        ...fromThemes(themes),
        ...[...users].flatMap((u) => fromWorn(u?.getFlag?.(DSN, 'appearance'))),
      ]),
  };
}

let current = null;

export const shiftTheme = (theme) => current?.themes([theme]) ?? Promise.resolve();

export function registerShifts(
  dice3d,
  {
    hooks = globalThis.Hooks,
    themes = tableThemes,
    users = () => globalThis.game?.users ?? [],
  } = {},
) {
  const shifts = createShifts(dice3d);
  current = shifts;
  const all = () => shifts.table(themes(), users());
  hooks?.on?.(THEMES_HOOK, () => void all());
  hooks?.on?.('updateSetting', (setting) => {
    if (setting?.key === 'dicer.worldThemes') void all();
  });
  hooks?.on?.('updateUser', (user, changes) => {
    if (changes?.flags?.dicer && 'themes' in changes.flags.dicer) void all();
    if (changes?.flags?.[DSN] && 'appearance' in changes.flags[DSN])
      void shifts.worn(user?.getFlag?.(DSN, 'appearance'));
  });
  return { shifts, ready: all() };
}
