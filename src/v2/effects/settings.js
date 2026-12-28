const MODULE = 'dicer';

export const EFFECT_SWITCHES = Object.freeze([
  'screenShake',
  'impactEffects',
  'insideFlare',
  'elementalTrails',
  'elementalCritBursts',
]);
export const KEPT_RULES = 'keptTriggers';
export const KEPT_ID = 'DicerKeptRules';
export const RULES_MIGRATED = 'triggersMigrated';
export const UNFOCUSED_GAIN = 0.25;

export function effectSetting(key, game = globalThis.game) {
  try {
    return game?.settings?.get(MODULE, key);
  } catch {
    return undefined;
  }
}

export const effectOn = (key, game) => effectSetting(key, game) !== false;

export function focusGain(game = globalThis.game, doc = globalThis.document) {
  if (!effectOn('quietWhenUnfocused', game)) return 1;
  try {
    return doc?.hasFocus?.() === false ? UNFOCUSED_GAIN : 1;
  } catch {
    return 1;
  }
}

export function registerEffectSettings(settings = globalThis.game.settings) {
  const user = (key, hint = `DICER.Settings.${key}.Hint`) =>
    settings.register(MODULE, key, {
      name: `DICER.Settings.${key}.Name`,
      hint,
      scope: 'user',
      config: true,
      type: Boolean,
      default: true,
    });
  for (const key of EFFECT_SWITCHES) user(key);
  user('quietWhenUnfocused', 'DICER.V2.Effects.Settings.QuietHint');
  settings.register(MODULE, 'triggerMacros', {
    name: 'DICER.Settings.triggerMacros.Name',
    hint: 'DICER.Settings.triggerMacros.Hint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
  });
  settings.register(MODULE, KEPT_RULES, {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
  });
  settings.register(MODULE, RULES_MIGRATED, {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false,
  });
}
