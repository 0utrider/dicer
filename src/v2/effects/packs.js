import { MODULE_ID } from '../sounds/register.js';

export const packId = (id) => `${MODULE_ID}.${id}`;

const picture = (name) => `modules/${MODULE_ID}/assets/sfx/${name}.webp`;

export function offerLines(dice3d, { id, name, art, lines }) {
  if (typeof dice3d?.addSFXPack === 'function') {
    dice3d.addSFXPack({
      id: packId(id),
      name,
      picture: picture(art),
      package: MODULE_ID,
      enabledByDefault: true,
      lines,
    });
    return 'pack';
  }
  dice3d?.addSFXDefaults?.(lines.map(({ id: _id, ...line }) => line));
  return 'defaults';
}
