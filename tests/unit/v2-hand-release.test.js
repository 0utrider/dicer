import { describe, expect, it, vi } from 'vitest';
import {
  heldGuests,
  registerHandRelease,
  releaseThrows,
  shakeHeld,
} from '../../src/v2/hand/release.js';
import { handDice } from '../../src/v2/rolls/physics.js';

const guest = (id, user = 'me') => ({
  id,
  userData: { guest: true, guestPendingId: 'm1', reservedForUserId: user },
});
const own = (id) => ({ id, userData: { persistent: true, ownerUserId: 'me' } });

const boxHolding = (held, preRoll = false) => {
  const inputHandler = {
    mouse: { heldPersistentDice: held, preRoll },
    _activatePreRoll: vi.fn(function () {
      this.mouse.preRoll = true;
    }),
  };
  return { inputHandler };
};

const gameWith = ({ box, likeV1 = true, user = 'me' } = {}) => ({
  user: { id: user },
  dice3d: { box },
  settings: {
    get: (ns, key) => {
      if (ns === 'dicer' && key === 'handDiceLikeV1') return likeV1;
      throw new Error(`unknown ${ns}.${key}`);
    },
  },
});

describe('hand dice throw when let go, as in Dicer 1', () => {
  it('finds the held dice only when they are all hand-roll dice of this player', () => {
    expect(heldGuests(boxHolding([guest('a'), guest('b')]), 'me')).toHaveLength(2);
    expect(heldGuests(boxHolding([guest('a'), own('b')]), 'me')).toEqual([]);
    expect(heldGuests(boxHolding([guest('a', 'other')]), 'me')).toEqual([]);
    expect(heldGuests(boxHolding([]), 'me')).toEqual([]);
    expect(heldGuests(undefined, 'me')).toEqual([]);
  });

  it('also throws the dice Dicer put on the table for a physics roll', () => {
    const table = own('t');
    handDice.add(table);
    expect(heldGuests(boxHolding([table, guest('a')]), 'me')).toHaveLength(2);
    expect(heldGuests(boxHolding([table, own('b')]), 'me')).toEqual([]);
  });

  it('switches held hand-roll dice to a throw, once', () => {
    const box = boxHolding([guest('a'), guest('b')]);
    expect(shakeHeld(box, 'me')).toBe(true);
    expect(box.inputHandler._activatePreRoll).toHaveBeenCalledTimes(1);
    expect(shakeHeld(box, 'me')).toBe(false);
    expect(box.inputHandler._activatePreRoll).toHaveBeenCalledTimes(1);
  });

  it('leaves dice the player put on the table alone', () => {
    const box = boxHolding([own('a')]);
    expect(shakeHeld(box, 'me')).toBe(false);
    expect(box.inputHandler._activatePreRoll).not.toHaveBeenCalled();
  });

  it('does nothing when Dice So Nice has no way to throw them', () => {
    const box = { inputHandler: { mouse: { heldPersistentDice: [guest('a')], preRoll: false } } };
    expect(shakeHeld(box, 'me')).toBe(false);
  });

  it('follows the world setting', () => {
    expect(releaseThrows(gameWith())).toBe(true);
    expect(releaseThrows(gameWith({ likeV1: false }))).toBe(false);
    expect(
      releaseThrows({
        settings: {
          get: () => {
            throw new Error('x');
          },
        },
      }),
    ).toBe(true);
  });

  it('turns held hand-roll dice into a throw while they are dragged', () => {
    const listeners = {};
    const target = { addEventListener: vi.fn((name, fn) => (listeners[name] = fn)) };
    const box = boxHolding([guest('a')]);
    const game = gameWith({ box });
    registerHandRelease({ target, game: () => game });
    expect(target.addEventListener).toHaveBeenCalledWith('pointermove', expect.any(Function), true);
    listeners.pointermove({ pointerType: 'mouse' });
    expect(box.inputHandler._activatePreRoll).toHaveBeenCalledTimes(1);
  });

  it('stays out of the way when the setting is off or the pointer is a touch', () => {
    const listeners = {};
    const target = { addEventListener: (name, fn) => (listeners[name] = fn) };
    const box = boxHolding([guest('a')]);
    let likeV1 = false;
    const game = () => gameWith({ box, likeV1 });
    registerHandRelease({ target, game });
    listeners.pointermove({ pointerType: 'mouse' });
    likeV1 = true;
    listeners.pointermove({ pointerType: 'touch' });
    expect(box.inputHandler._activatePreRoll).not.toHaveBeenCalled();
  });

  it('never throws out of the listener', () => {
    const listeners = {};
    const target = { addEventListener: (name, fn) => (listeners[name] = fn) };
    const box = boxHolding([guest('a')]);
    box.inputHandler._activatePreRoll = () => {
      throw new Error('boom');
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerHandRelease({ target, game: () => gameWith({ box }) });
    expect(() => listeners.pointermove({ pointerType: 'mouse' })).not.toThrow();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
