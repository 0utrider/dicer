import { DUALITY_LOOKS } from '../../compat/daggerheart.js';
import { normalizeAppearance } from '../../look/appearance.js';
import { effectName, sfxId, trailClass } from '../effects/classes.js';
import { fxSoundUrl } from '../sounds/voices.js';
import { dsnLook, solidLook } from './dsn-look.js';
import { offerLines } from '../effects/packs.js';

export const DUALITY_TRIGGER = 'daggerheart-duality-trigger';
export const DUALITY_TRAIL_ID = 'DicerDualityTrail';
const SYSTEM = 'daggerheart';
const TRAILS = Object.fromEntries(
  Object.entries(DUALITY_LOOKS).map(([role, raw]) => [role, normalizeAppearance(raw)]),
);

export const dualityTrailClass = (DiceSFX) =>
  trailClass(DiceSFX, effectName('trail'), {
    id: DUALITY_TRAIL_ID,
    lookOf: (dicemesh) => TRAILS[dicemesh?.die?.role] ?? null,
  });

export const dualityLook = (raw) => solidLook(dsnLook(normalizeAppearance(raw)));

export function dualityLines() {
  const line = (result, id, color) => ({
    id: `${result}-${id}`,
    diceType: DUALITY_TRIGGER,
    onResult: [result],
    specialEffect: sfxId(id),
    options: { color },
  });
  return [
    ...Object.keys(DUALITY_LOOKS).map((role) => ({
      id: `trail-${role}`,
      diceType: '*',
      roles: [role],
      onResult: ['*'],
      specialEffect: DUALITY_TRAIL_ID,
    })),
    line('hope', 'sparkles', '#ffe760'),
    line('fear', 'smoke', '#8b3cff'),
    line('critical', 'celebrate', '#ffe27a'),
    {
      id: 'critical-fanfare',
      diceType: DUALITY_TRIGGER,
      onResult: ['critical'],
      specialEffect: 'PlaySoundCustom',
      options: { path: fxSoundUrl('fanfare') },
    },
  ];
}

export function dressDuality(dice3d) {
  const dressed = [];
  for (const [id, raw] of Object.entries(DUALITY_LOOKS)) {
    const role = dice3d.getRole?.(id);
    if (role?.package !== SYSTEM) continue;
    dice3d.addRole({ id, defaults: { global: dualityLook(raw) } });
    dressed.push(id);
  }
  return dressed;
}

export function registerDuality(
  dice3d,
  DiceSFX,
  { systemId = globalThis.game?.system?.id, later = (fn) => setTimeout(fn) } = {},
) {
  if (systemId !== SYSTEM) return false;
  dice3d.addSFXMode(dualityTrailClass(DiceSFX));
  offerLines(dice3d, {
    id: 'duality',
    name: 'DICER.V2.Effects.DualityPack',
    art: 'celebrate',
    lines: dualityLines(),
  });
  later(() => {
    try {
      dressDuality(dice3d);
    } catch (err) {
      console.error('dicer: cannot dress the duality dice', err);
    }
  });
  return true;
}
