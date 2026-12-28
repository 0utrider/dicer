const MODULE = 'dicer';
const I18N = 'DICER.V2.SettingsGroup';

export const SETTING_GROUPS = Object.freeze([
  {
    id: 'looks',
    icon: 'fa-palette',
    keys: ['themeBrowser', 'damageLooks', 'playerColorDice', 'themedGhostDice', 'diceLookButton'],
  },
  {
    id: 'rolling',
    icon: 'fa-hand',
    keys: [
      'manualButton',
      'chatTray',
      'manualDiceForm',
      'rollFilters',
      'handRollsAllowed',
      'handRollsRequired',
      'handFollowUps',
      'handDiceLikeV1',
      'handSelectAll',
    ],
  },
  {
    id: 'effects',
    icon: 'fa-wand-magic-sparkles',
    keys: [
      'screenShake',
      'impactEffects',
      'insideFlare',
      'elementalTrails',
      'elementalCritBursts',
      'jb2aEffects',
      'triggerMacros',
    ],
  },
  { id: 'sound', icon: 'fa-volume-high', keys: ['effectSounds', 'quietWhenUnfocused'] },
  { id: 'graphics', icon: 'fa-display', keys: ['quality', 'qualityCap', 'interiors', 'insideMotion'] },
  { id: 'pets', icon: 'fa-paw', keys: ['pet', 'petsAllowed'] },
  { id: 'stats', icon: 'fa-chart-simple', keys: ['rollStatsWindow', 'rollStats', 'statsTool'] },
]);

const open = new Set();

const rootOf = (app, html) =>
  html?.querySelector ? html : (html?.[0] ?? app?.element?.[0] ?? app?.element ?? null);

export function rowFor(section, key) {
  const id = `${MODULE}.${key}`;
  const el =
    section.querySelector(`[name="${id}"]`) ??
    section.querySelector(`[data-key="${id}"]`) ??
    section.querySelector(`[data-setting-id="${id}"]`);
  return el?.closest('.form-group') ?? null;
}

export function groupSettings(app, html, { localize = (k) => globalThis.game?.i18n?.localize?.(k) ?? k } = {}) {
  const root = rootOf(app, html);
  const section = root?.querySelector?.(`[data-category="${MODULE}"]`);
  if (!section || section.querySelector('.dicer-settings-group')) return [];
  const doc = section.ownerDocument;
  const groups = [];
  for (const { id, icon, keys } of SETTING_GROUPS) {
    const rows = keys.map((k) => rowFor(section, k)).filter(Boolean);
    if (!rows.length) continue;
    const group = doc.createElement('details');
    group.className = 'dicer-settings-group';
    group.dataset.group = id;
    group.open = open.has(id);
    const summary = doc.createElement('summary');
    const glyph = doc.createElement('i');
    glyph.className = `fa-solid ${icon}`;
    glyph.inert = true;
    const count = doc.createElement('small');
    count.textContent = String(rows.length);
    summary.append(glyph, ` ${localize(`${I18N}.${id}`)} `, count);
    summary.addEventListener('click', () => (group.open ? open.delete(id) : open.add(id)));
    group.append(summary, ...rows);
    groups.push({ id, group });
  }
  const heading = section.querySelector(':scope > h2, :scope > h3, :scope > header');
  if (heading) heading.after(...groups.map((g) => g.group));
  else section.prepend(...groups.map((g) => g.group));
  const search = root.querySelector('input[type="search"]');
  const follow = () => {
    const typed = Boolean(search?.value?.trim());
    for (const { id, group } of groups) group.open = typed || open.has(id);
  };
  search?.addEventListener('input', follow);
  if (search?.value) follow();
  return groups.map((g) => g.id);
}

export function registerSettingsGroups(hooks = globalThis.Hooks) {
  hooks.on('renderSettingsConfig', (app, html) => {
    try {
      groupSettings(app, html);
    } catch (err) {
      console.warn('dicer: cannot group the settings', err);
    }
  });
}
