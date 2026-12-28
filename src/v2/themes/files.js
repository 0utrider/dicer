import {
  announceModuleThemes,
  exportJson,
  importThemes,
  slugify,
  upsertTheme,
} from '../../ui/theme-form.js';
import { DSN } from './apply.js';
import { dsnAppearance } from './dsn-look.js';
import { userThemes } from './library.js';
import { profileName } from './migrate.js';

const MODULE = 'dicer';

export const exportText = (themes) => exportJson(themes);

export const fileName = (themes, scope = 'user') =>
  themes.length === 1
    ? `dicer-theme-${slugify(themes[0].name)}.json`
    : scope === 'world'
      ? 'dicer-world-themes.json'
      : 'dicer-themes.json';

export function exportToFile(themes, scope, save = globalThis.foundry?.utils?.saveDataToFile) {
  if (!themes.length || !save) return false;
  save(exportText(themes), 'application/json', fileName(themes, scope));
  return true;
}

function freeName(saves, base, look) {
  const same = (name) => JSON.stringify(saves[name]?.appearance) === JSON.stringify(look);
  if (!Object.hasOwn(saves, base) || same(base)) return base;
  let n = 2;
  while (Object.hasOwn(saves, `${base} ${n}`) && !same(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export async function saveProfiles(themes, user) {
  const saves = structuredClone(user.getFlag(DSN, 'saves') ?? {});
  const added = {};
  for (const theme of themes) {
    const look = dsnAppearance(theme);
    const name = freeName({ ...saves, ...added }, profileName(theme), look);
    added[name] = { appearance: look };
  }
  if (Object.keys(added).length) await user.setFlag(DSN, 'saves', added);
  return Object.keys(added);
}

export async function importText(
  text,
  { user = globalThis.game?.user, profiles = true, hooks = globalThis.Hooks } = {},
) {
  const stored = user?.getFlag?.(MODULE, 'themes');
  if (!user || (stored != null && !Array.isArray(stored)))
    return { themes: [], warnings: [], profiles: [], refused: true };
  const list = stored ?? [];
  const existingIds = list.map((t) => t?.id).filter(Boolean);
  const { themes, warnings } = importThemes(text, user.id, { existingIds });
  if (!themes.length) return { themes, warnings, profiles: [] };
  let next = list;
  for (const raw of themes) next = upsertTheme(next, raw);
  await user.setFlag(MODULE, 'themes', next);
  announceModuleThemes(themes, 'imported', 'user', hooks);
  const ids = new Set(themes.map((t) => t.id));
  const saved = profiles
    ? await saveProfiles(
        userThemes(user).filter((t) => ids.has(t.id)),
        user,
      )
    : [];
  return { themes, warnings, profiles: saved };
}
