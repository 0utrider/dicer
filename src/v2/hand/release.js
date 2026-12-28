import { handDice } from '../rolls/physics.js';

const MODULE = 'dicer';
const SETTING = 'handDiceLikeV1';

const isGuestOf = (mesh, userId) =>
  handDice.has(mesh) ||
  (mesh?.userData?.guest === true && mesh.userData.reservedForUserId === userId);

export function heldGuests(box, userId) {
  const held = box?.inputHandler?.mouse?.heldPersistentDice;
  if (!Array.isArray(held) || !held.length || !userId) return [];
  return held.every((mesh) => isGuestOf(mesh, userId)) ? held : [];
}

export function shakeHeld(box, userId) {
  const input = box?.inputHandler;
  if (!input?.mouse || input.mouse.preRoll || typeof input._activatePreRoll !== 'function')
    return false;
  if (!heldGuests(box, userId).length) return false;
  input._activatePreRoll();
  return true;
}

export function releaseThrows(game) {
  try {
    return game?.settings?.get(MODULE, SETTING) !== false;
  } catch {
    return true;
  }
}

export function registerHandRelease({
  target = globalThis.window,
  game = () => globalThis.game,
} = {}) {
  target?.addEventListener?.(
    'pointermove',
    (event) => {
      try {
        if (event?.pointerType && event.pointerType !== 'mouse') return;
        const g = game();
        if (!releaseThrows(g)) return;
        shakeHeld(g?.dice3d?.box, g?.user?.id);
      } catch (err) {
        console.warn('dicer: cannot make the held dice throw when let go', err);
      }
    },
    true,
  );
}
