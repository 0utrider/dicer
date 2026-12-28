import { GROUP, MODULE_ID } from './sounds/register.js';

export const STUDIO_ENVIRONMENT = Object.freeze({
  id: `${MODULE_ID}.studio`,
  name: 'DICER.V2.Ambiance.studio',
  group: GROUP,
  src: `modules/${MODULE_ID}/assets/lighting/dicer-studio.hdr`,
});

export function registerLighting(dice3d) {
  dice3d.addEnvironment({ ...STUDIO_ENVIRONMENT });
  return STUDIO_ENVIRONMENT.id;
}

const DSN = 'dice-so-nice';
export const DSN_AMBIANCE = 'foyer_1k';
export const STUDIO_FLAG = 'studioDefaulted';

export async function defaultToStudio(user = globalThis.game?.user) {
  if (!user || user.getFlag(MODULE_ID, STUDIO_FLAG)) return false;
  const ambiance = user.getFlag(DSN, 'settings')?.ambiance;
  const unpicked = ambiance == null || ambiance === DSN_AMBIANCE;
  if (unpicked) await user.setFlag(DSN, 'settings', { ambiance: STUDIO_ENVIRONMENT.id });
  await user.setFlag(MODULE_ID, STUDIO_FLAG, true);
  return unpicked;
}
