const MODULE = 'dicer';
export const BUTTON_SETTING = 'diceLookButton';
const ACTION = 'dicerDiceLook';
const CLASS = 'dicer-dice-look';
const LABEL = 'DICER.ThemeBrowser.DiceLook';
const ICON = 'fa-solid fa-palette';

const buttonOn = (settings) => {
  try {
    return settings?.get(MODULE, BUTTON_SETTING) !== false;
  } catch {
    return true;
  }
};

export function sheetActor(app, settings = globalThis.game?.settings) {
  if (!buttonOn(settings)) return null;
  const doc = app?.document ?? app?.actor;
  return doc?.documentName === 'Actor' && doc.isOwner === true && doc.id ? doc : null;
}

export function addControl(app, controls, open, settings) {
  const actor = sheetActor(app, settings);
  if (!actor || !Array.isArray(controls) || controls.some((c) => c?.action === ACTION))
    return false;
  controls.push({ action: ACTION, icon: ICON, label: LABEL, onClick: () => open(actor) });
  return true;
}

export function addButton(app, buttons, open, settings) {
  const actor = sheetActor(app, settings);
  if (!actor || !Array.isArray(buttons) || buttons.some((b) => b?.class === CLASS)) return false;
  buttons.unshift({ class: CLASS, icon: ICON, label: LABEL, onclick: () => open(actor) });
  return true;
}

const guarded = (fn) => (app, list) => {
  try {
    fn(app, list);
  } catch (err) {
    console.warn('dicer: cannot add the Dice look button', err);
  }
};

export function registerSheetButtonSetting(settings = globalThis.game.settings) {
  settings.register(MODULE, BUTTON_SETTING, {
    name: 'DICER.Settings.diceLookButton.Name',
    hint: 'DICER.V2.ThemeUi.DiceLookButtonHint',
    scope: 'user',
    config: true,
    type: Boolean,
    default: true,
  });
}

export function registerSheetButton(open, hooks = globalThis.Hooks) {
  hooks.on(
    'getHeaderControlsActorSheetV2',
    guarded((app, controls) => addControl(app, controls, open, globalThis.game?.settings)),
  );
  hooks.on(
    'getActorSheetHeaderButtons',
    guarded((app, buttons) => addButton(app, buttons, open, globalThis.game?.settings)),
  );
}
