import { createStatsRecorder, HIDDEN } from '../../stats/recorder.js';
import { openRollStats } from '../../ui/roll-stats.js';

const MODULE = 'dicer';
const t = (key) => `DICER.Settings.${key}`;

const redrawControls = () => {
  try {
    globalThis.ui?.controls?.render({ reset: true });
  } catch {
    return;
  }
};

export function statsTool() {
  return {
    name: 'dicerStats',
    order: 100,
    title: 'DICER.Stats.Title',
    icon: 'fa-solid fa-chart-column',
    button: true,
    onChange: () => openRollStats(),
  };
}

export function addStatsTool(controls, getSetting) {
  if (!controls?.tokens?.tools || getSetting('statsTool') === false) return false;
  controls.tokens.tools.dicerStats = statsTool();
  return true;
}

export function registerStatsSettings(settings = globalThis.game.settings) {
  settings.register(MODULE, 'rollStats', {
    name: t('rollStats.Name'),
    hint: t('rollStats.Hint'),
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
  });
  settings.register(MODULE, 'statsTool', {
    name: t('statsTool.Name'),
    hint: t('statsTool.Hint'),
    scope: 'user',
    config: true,
    type: Boolean,
    default: true,
    onChange: redrawControls,
  });
  settings.register(MODULE, 'rollStatsSession', {
    scope: 'world',
    config: false,
    type: Number,
    default: 0,
  });
  settings.register(MODULE, HIDDEN, { scope: 'client', config: false, type: Object, default: {} });
  const Base = globalThis.foundry?.applications?.api?.ApplicationV2;
  if (!Base) return;
  class StatsMenu extends Base {
    async render() {
      return openRollStats();
    }
  }
  settings.registerMenu(MODULE, 'rollStatsWindow', {
    name: t('rollStatsWindow.Name'),
    label: t('rollStatsWindow.Label'),
    hint: t('rollStatsWindow.Hint'),
    icon: 'fa-solid fa-chart-column',
    type: StatsMenu,
    restricted: false,
  });
}

export function registerRollStats(
  hooks = globalThis.Hooks,
  {
    getSetting = (key) => globalThis.game.settings.get(MODULE, key),
    setSetting = (key, value) => globalThis.game.settings.set(MODULE, key, value),
    currentUser = () => globalThis.game?.user,
    isActiveGM = () => globalThis.game?.users?.activeGM?.id === globalThis.game?.user?.id,
  } = {},
) {
  const read = (key) => {
    try {
      return getSetting(key);
    } catch {
      return undefined;
    }
  };
  const recorder = createStatsRecorder({ getSetting: read, setSetting, currentUser, isActiveGM });
  hooks.on('createChatMessage', (message) => recorder.onCreate(message));
  hooks.on('getSceneControlButtons', (controls) => {
    try {
      addStatsTool(controls, read);
    } catch (err) {
      console.warn('dicer: cannot add the roll stats tool', err);
    }
  });
  return recorder;
}
