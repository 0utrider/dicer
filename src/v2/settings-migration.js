import { surfaceId } from './sounds/register.js';

const MODULE = 'dicer';
const DSN = 'dice-so-nice';
export const MIGRATED = 'settingsMigrated';
const SURFACES = Object.freeze(['felt', 'wood', 'stone', 'metal']);
const DSN_DEFAULTS = Object.freeze({
  timeBeforeHide: 2000,
  showExtraDice: false,
  sounds: true,
  soundsVolume: 0.5,
  soundsSurface: 'felt',
  canvasZIndex: 'auto',
});

export const MOVED_TO_USER = Object.freeze([
  'showPets',
  'showOthersPets',
  'petStay',
  'petView',
  'petScale',
  'petAccessories',
  'petClick',
  'petElemental',
  'petMoods',
  'petCheer',
  'effectSounds',
  'petSounds',
]);

export const parseStored = (raw) => {
  if (typeof raw !== 'string') return raw ?? undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
};

export function storedReader(game, userId = null) {
  const world = game?.settings?.storage?.get?.('world');
  return (key) => {
    try {
      return parseStored(world?.getItem?.(`${MODULE}.${key}`, userId));
    } catch {
      return undefined;
    }
  };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isBool = (v) => typeof v === 'boolean';

export function worldChanges(read, current = {}) {
  const out = {};
  const max = read('maxDice');
  if (isNum(max) && (current.maxDiceNumber ?? 20) === 20) {
    const fit = Math.min(100, Math.max(20, Math.round(max / 5) * 5));
    if (fit !== 20) out.maxDiceNumber = fit;
  }
  if (read('showGhostDice') === true && (current.showGhostDice ?? '0') === '0')
    out.showGhostDice = '1';
  return out;
}

export function userChanges(read, worldSurface, current = {}) {
  const out = {};
  const put = (key, value, ok) => {
    const now = current[key];
    if (ok(value) && (now === undefined || now === DSN_DEFAULTS[key]) && now !== value)
      out[key] = value;
  };
  put('timeBeforeHide', read('timeBeforeHide'), isNum);
  put('showExtraDice', read('showExtraDice'), isBool);
  put('sounds', read('sounds'), isBool);
  const volume = read('soundVolume');
  put('soundsVolume', isNum(volume) ? Math.min(1, Math.max(0, volume)) : undefined, isNum);
  const own = read('soundSurfaceOverride');
  const surface = typeof own === 'string' && own !== 'world' ? own : worldSurface;
  if (SURFACES.includes(surface)) put('soundsSurface', surfaceId(surface), Boolean);
  if (read('diceAboveWindows') === 'all') put('canvasZIndex', 'over', Boolean);
  return out;
}

export async function migrateSettings(game = globalThis.game) {
  if (!game?.user?.isGM || !game.modules?.get?.(DSN)?.active) return 0;
  let done = false;
  try {
    done = game.settings.get(MODULE, MIGRATED) === true;
  } catch {
    return 0;
  }
  if (done) return 0;
  const world = storedReader(game);
  let count = 0;
  const now = {};
  for (const key of ['maxDiceNumber', 'showGhostDice']) {
    try {
      now[key] = game.settings.get(DSN, key);
    } catch {
      now[key] = undefined;
    }
  }
  for (const [key, value] of Object.entries(worldChanges(world, now))) {
    try {
      await game.settings.set(DSN, key, value);
      count++;
    } catch (err) {
      console.warn(`dicer: cannot carry ${key} over to Dice So Nice`, err);
    }
  }
  const worldSurface = world('soundSurface');
  for (const user of game.users ?? []) {
    const changes = userChanges(
      storedReader(game, user.id),
      worldSurface,
      user.getFlag?.(DSN, 'settings') ?? {},
    );
    if (!Object.keys(changes).length) continue;
    try {
      await user.setFlag(DSN, 'settings', changes);
      count += Object.keys(changes).length;
    } catch (err) {
      console.warn(`dicer: cannot carry ${user.name}'s settings over to Dice So Nice`, err);
    }
  }
  await game.settings.set(MODULE, MIGRATED, true);
  return count;
}

export async function carryClientSettings(
  game = globalThis.game,
  storage = globalThis.localStorage,
) {
  let count = 0;
  for (const key of MOVED_TO_USER) {
    const id = `${MODULE}.${key}`;
    let raw = null;
    try {
      raw = storage?.getItem(id) ?? null;
    } catch {
      raw = null;
    }
    if (raw === null) continue;
    const value = parseStored(raw);
    try {
      if (value !== undefined && game.settings.get(MODULE, key) !== value) {
        await game.settings.set(MODULE, key, value);
        count++;
      }
      storage.removeItem(id);
    } catch (err) {
      console.warn(`dicer: cannot keep ${key} for this player`, err);
    }
  }
  return count;
}

export function registerSettingsMigration(
  settings = globalThis.game.settings,
  hooks = globalThis.Hooks,
) {
  settings.register(MODULE, MIGRATED, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false,
  });
  hooks.once('ready', async () => {
    try {
      await carryClientSettings();
      const count = await migrateSettings();
      if (count)
        globalThis.ui?.notifications?.info(
          globalThis.game.i18n.format('DICER.V2.SettingsCarried', { count }),
        );
    } catch (err) {
      console.error('dicer: cannot carry the Dicer 1 settings over', err);
    }
  });
}
