import { GROUP, MODULE_ID } from './sounds/register.js';

export const STUDIO_ENVIRONMENT = Object.freeze({
  id: `${MODULE_ID}.studio`,
  name: 'DICER.V2.Ambiance.studio',
  group: GROUP,
  src: `modules/${MODULE_ID}/assets/lighting/dicer-studio.hdr`,
});

export const SUN_ENVIRONMENT = Object.freeze({
  id: `${MODULE_ID}.sun`,
  name: 'DICER.Settings.diceLighting.Choices.sun',
  group: GROUP,
  src: `modules/${MODULE_ID}/assets/lighting/dicer-sun.hdr`,
});

export function registerLighting(dice3d) {
  dice3d.addEnvironment({ ...STUDIO_ENVIRONMENT });
  dice3d.addEnvironment({ ...SUN_ENVIRONMENT });
  return STUDIO_ENVIRONMENT.id;
}

const DSN = 'dice-so-nice';
export const DSN_AMBIANCE = 'foyer_1k';
export const STUDIO_FLAG = 'studioDefaulted';
const V1_LIGHTING = `${MODULE_ID}.diceLighting`;

export function v1Lighting(storage = globalThis.localStorage) {
  try {
    return JSON.parse(storage?.getItem(V1_LIGHTING) ?? 'null');
  } catch {
    return null;
  }
}

export async function defaultToStudio(
  user = globalThis.game?.user,
  storage = globalThis.localStorage,
) {
  if (!user || user.getFlag(MODULE_ID, STUDIO_FLAG)) return false;
  const ambiance = user.getFlag(DSN, 'settings')?.ambiance;
  const unpicked = ambiance == null || ambiance === DSN_AMBIANCE;
  const id = v1Lighting(storage) === 'sun' ? SUN_ENVIRONMENT.id : STUDIO_ENVIRONMENT.id;
  if (unpicked) await user.setFlag(DSN, 'settings', { ambiance: id });
  await user.setFlag(MODULE_ID, STUDIO_FLAG, true);
  return unpicked;
}
