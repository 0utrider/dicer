import {
  DiceLabelInk,
  DiceMaterial,
  DiceSFX,
  DiceSystem,
  TabletopObject,
} from 'dice-so-nice/api.js';
import { registerEffects } from './effects/classes.js';
import { registerJb2a } from './effects/jb2a.js';
import { registerRolls, registerRollSettings } from './rolls/register.js';
import { registerSettingsMigration } from './settings-migration.js';
import { registerHandSelect, registerHandSelectSetting } from './hand/select.js';
import { registerHandRelease } from './hand/release.js';
import { registerSettingsGroups } from './settings/groups.js';
import { petVolumeOfDie, petVolumeOfUser, registerThemeApi } from './api/register.js';
import {
  celebrationReaction,
  createReactions,
  createThemeFinder,
  registerKeptRules,
  registerReactions,
  registerLanding,
  themeReplaces,
} from './effects/reactions.js';
import { registerStageSweep } from './effects/stage.js';
import { needsKeptLine, registerRulesMigration } from './effects/rules-migration.js';
import { registerEffectSettings } from './effects/settings.js';
import { defaultToStudio, registerLighting } from './lighting.js';
import { registerChoices } from './materials/choices.js';
import { registerBodies } from './materials/bodies.js';
import { registerInks } from './materials/inks.js';
import { registerInsideMotion, registerResin } from './materials/resin.js';
import { registerLaunch } from './pets/launch.js';
import { createPets, registerPets } from './pets/pets.js';
import { openPetWindow, registerPetWindow } from './pets/window.js';
import { registerQuality } from './quality/controller.js';
import { openRollStats } from '../ui/roll-stats.js';
import { registerSounds } from './sounds/register.js';
import { registerRollStats, registerStatsSettings } from './stats/register.js';
import { registerChatTray, registerChatTraySetting } from './tray/register.js';
import { registerModeSettings, registerModeSwitch } from './tray/modes.js';
import { registerTrayTuck, registerTrayTuckSettings } from './tray/tuck.js';
import { createVoices, registerVoiceSettings } from './sounds/voices.js';
import { registerActorThemes } from './themes/actors.js';
import { registerDsnButton } from './themes/dsn-button.js';
import { openThemeBrowser, refreshThemeBrowser, registerThemeBrowser } from './themes/browser.js';
import { chosenId, createChoice, registerChoice, registerThemeSettings } from './themes/choice.js';
import { dsnAppearance, forgetLooks, useFontOffset } from './themes/dsn-look.js';
import { registerDsnWindows } from './themes/dsn-window.js';
import { registerShifts } from './themes/shift.js';
import { defineFonts, preloadFonts, registerFonts } from './themes/fonts.js';
import { registerDuality } from './themes/duality.js';
import { registerFaceSystems } from './themes/faces.js';
import { registerIconSystems } from './themes/icons.js';
import { registerEdgeMeshes } from './themes/edges.js';
import { registerShapeSystems } from './themes/shapes.js';
import { registerGhosts, registerGhostSetting } from './themes/ghosts.js';
import { registerSheetButton, registerSheetButtonSetting } from './themes/sheet.js';
import { themeById } from './themes/library.js';
import { carryThemes, saveOwnThemes, saveWorldThemes } from './themes/migrate.js';

export const DSN_ID = 'dice-so-nice';
const MODULE = 'dicer';

export function onDiceSoNiceReady(dice3d) {
  try {
    registerLighting(dice3d);
  } catch (err) {
    console.error('dicer: cannot register the studio lighting', err);
  }
  try {
    registerSounds(dice3d);
  } catch (err) {
    console.error('dicer: cannot register the impact sounds', err);
  }
  try {
    const react = celebrationReaction(DiceSFX, { voices, finder });
    registerBodies(dice3d, DiceMaterial, react);
    registerResin(dice3d, DiceMaterial, react);
  } catch (err) {
    console.error('dicer: cannot register the body materials', err);
  }
  try {
    registerInks(dice3d, DiceLabelInk);
  } catch (err) {
    console.error('dicer: cannot register the number inks', err);
  }
  if (useFontOffset(typeof dice3d.addDiceMesh === 'function')) forgetLooks();
  try {
    if (registerEdgeMeshes(dice3d, DiceSystem).keys.length) forgetLooks();
  } catch (err) {
    console.error('dicer: cannot register the rounded edges', err);
  }
  try {
    registerIconSystems(dice3d, DiceSystem);
    registerFaceSystems(dice3d, DiceSystem);
  } catch (err) {
    console.error('dicer: cannot register the d20 icons', err);
  }
  try {
    if (registerShapeSystems(dice3d, DiceSystem)) forgetLooks();
  } catch (err) {
    console.error('dicer: cannot register the crystal and bullet dice', err);
  }
  try {
    registerEffects(dice3d, DiceSFX, { replaced: themeReplaces(finder), voices });
    registerKeptRules(dice3d, DiceSFX, { voices, withLine: needsKeptLine() });
    registerLanding(dice3d, DiceSFX, { voices });
    registerStageSweep();
  } catch (err) {
    console.error('dicer: cannot register the effects', err);
  }
  try {
    registerDuality(dice3d, DiceSFX);
  } catch (err) {
    console.error('dicer: cannot register the duality dice', err);
  }
}

async function startThemes(dice3d) {
  const before = chosenId(game.user);
  try {
    const api = registerThemeApi(dice3d, DiceSystem, {
      module: game.modules.get(MODULE),
      choice,
      finder,
      refreshBrowser: refreshThemeBrowser,
    });
    Hooks.callAll('dicer.ready', api);
  } catch (err) {
    console.error('dicer: cannot set up the theme API', err);
  }
  try {
    await carryThemes();
  } catch (err) {
    console.error('dicer: cannot carry over the Dicer 1 theme', err);
  }
  try {
    await saveOwnThemes();
  } catch (err) {
    console.error('dicer: cannot save the Dicer 1 themes as Dice So Nice profiles', err);
  }
  const worldProfiles = () =>
    saveWorldThemes().catch((err) =>
      console.error("dicer: cannot save the world's themes as Dice So Nice profiles", err),
    );
  await worldProfiles();
  Hooks.on('updateSetting', (doc) => {
    if (doc?.key === `${MODULE}.worldThemes`) worldProfiles();
  });
  choice.start({ named: before, changed: chosenId(game.user) !== before });
}

Hooks.once('diceSoNiceReady', (dice3d) => {
  onDiceSoNiceReady(dice3d);
  try {
    registerShifts(dice3d);
  } catch (err) {
    console.error('dicer: cannot add the themes with shifted numbers', err);
  }
  startThemes(dice3d);
});

registerInsideMotion();
registerQuality();
const voices = createVoices();
const finder = createThemeFinder();
const choice = registerChoice(createChoice());
const pets = registerPets(
  TabletopObject,
  Hooks,
  createPets({
    TabletopObject,
    voices,
    voiceOfUser: petVolumeOfUser,
    voiceOfDie: petVolumeOfDie(finder),
  }),
  DiceSFX,
);
registerActorThemes();
registerLaunch(Hooks, pets);
registerRollStats();
registerChatTray(choice);
registerModeSwitch();
registerTrayTuck();
registerRolls();
registerHandSelect();
registerHandRelease();
registerSettingsGroups();
registerChoices();
registerGhosts();
registerDsnWindows();
registerSheetButton((actor) => openThemeBrowser({ target: `actor:${actor.id}` }));
registerDsnButton(openThemeBrowser);
const reactions = registerReactions(Hooks, createReactions());

Hooks.once('init', () => {
  defineFonts();
  preloadFonts(registerFonts());
  registerThemeSettings(choice);
  registerThemeBrowser(game.settings, choice.use);
  registerPetWindow();
  registerVoiceSettings();
  registerStatsSettings();
  registerChatTraySetting();
  registerModeSettings();
  registerTrayTuckSettings();
  registerJb2a();
  registerRollSettings();
  registerSettingsMigration();
  registerHandSelectSetting();
  registerGhostSetting();
  registerSheetButtonSetting();
  registerEffectSettings();
  registerRulesMigration();
  const module = game.modules.get(MODULE);
  if (module)
    module.api = {
      openThemes: openThemeBrowser,
      themeLook: (id) => {
        const theme = themeById(id);
        return theme ? dsnAppearance(theme) : null;
      },
      playEffect: reactions.play,
      openPet: openPetWindow,
      openStats: openRollStats,
      pets,
    };
});

Hooks.once('setup', () => {
  if (!game.modules.get(DSN_ID)?.active) return;
  defaultToStudio().catch((err) => console.error("dicer: cannot set Dicer's studio lighting", err));
});

Hooks.once('ready', () => {
  if (game.modules.get(DSN_ID)?.active) return;
  if (game.user?.isGM)
    ui.notifications.error(game.i18n.localize('DICER.V2.NeedsDsn'), { permanent: true });
});
