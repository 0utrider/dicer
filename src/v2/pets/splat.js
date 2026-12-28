import { Group } from 'three';
import { REFORM_IN } from '../../pet/chunk/creatures/parts.js';
import { createSplat } from '../../pet/chunk/splat.js';

export const SPLAT_STRENGTH = 0.55;
export const PUDDLE_MS = 600;
export const PUDDLE_LEAVE_MS = 5000;
export const DOWN = Object.freeze(new Set(['splat', 'puddle', 'reform', 'fade']));

export const maySplat = (dice) =>
  dice?.die?.type === 'd20' && (!dice.die.role || dice.die.role === 'basic');

export const splatHit = ({ strength, dice } = {}) =>
  Number(strength) >= SPLAT_STRENGTH && maySplat(dice);

export function puddleWait(stay) {
  const s = Number(stay);
  return s > 0 ? Math.min(s * 1000, PUDDLE_LEAVE_MS) : PUDDLE_LEAVE_MS;
}

export const risen = (k) => Math.max(0, (k - REFORM_IN) / (1 - REFORM_IN));

export function createPuddle(holder, kind, color, make = createSplat) {
  const flat = new Group();
  flat.name = `${kind}-puddle`;
  flat.visible = false;
  holder.add(flat);
  let splat = null;
  const made = () => {
    if (!splat) {
      splat = make(kind, color);
      flat.add(splat.root);
    }
    return splat;
  };
  return {
    flat,
    level() {
      flat.quaternion.copy(holder.quaternion).invert();
    },
    show(on) {
      flat.visible = on;
      flat.scale.setScalar(1);
      if (on) made();
    },
    pose(phase, k) {
      if (phase === 'fade') {
        flat.scale.setScalar(Math.max(1e-3, 1 - k));
        return;
      }
      made().pose(phase === 'splat' ? 'burst' : phase, k);
    },
    dispose() {
      splat?.dispose();
      splat = null;
      flat.removeFromParent();
    },
  };
}
