import { describe, expect, it, vi } from 'vitest';
import {
  createHandSelect,
  guestsOf,
  registerHandSelect,
  selectGuests,
} from '../../src/v2/hand/select.js';

const mesh = (id, pendingId, user = 'me') => ({
  id,
  userData: { guestPendingId: pendingId, reservedForUserId: user },
});

const boxWith = (list) => {
  const manager = { selectedPersistentDiceIds: new Set(), onSelectionChanged: vi.fn() };
  return { persistentDiceList: list, persistentDiceManager: manager };
};

describe('hand roll dice selection', () => {
  it('finds only the guests of this roll for this player', () => {
    const list = [mesh(1, 'm1'), mesh(2, 'm2'), mesh(3, 'm1', 'other'), { id: 4, userData: {} }];
    expect(guestsOf(list, 'm1', 'me').map((m) => m.id)).toEqual([1]);
  });

  it('adds the guests to the selection and redraws the outlines once', () => {
    const box = boxWith([mesh(1, 'm1'), mesh(2, 'm1'), mesh(5, 'm2')]);
    expect(selectGuests(box, 'm1', 'me')).toBe(2);
    expect([...box.persistentDiceManager.selectedPersistentDiceIds]).toEqual([1, 2]);
    expect(box.persistentDiceManager.onSelectionChanged).toHaveBeenCalledTimes(1);
    expect(selectGuests(box, 'm1', 'me')).toBe(0);
    expect(box.persistentDiceManager.onSelectionChanged).toHaveBeenCalledTimes(1);
  });

  it('does nothing when Dice So Nice has no selection to add to', () => {
    expect(selectGuests({ persistentDiceList: [mesh(1, 'm1')] }, 'm1', 'me')).toBe(0);
    expect(selectGuests(undefined, 'm1', 'me')).toBe(0);
  });

  it('keeps picking up dice that spawn late, then stops', () => {
    const box = boxWith([]);
    const game = { user: { id: 'me' }, dice3d: { box }, settings: { get: () => true } };
    const queue = [];
    const select = createHandSelect({ game, wait: (fn) => queue.push(fn) });
    select.watch('m1');
    box.persistentDiceList.push(mesh(1, 'm1'));
    queue.shift()();
    box.persistentDiceList.push(mesh(2, 'm1'));
    let guard = 0;
    while (queue.length && guard++ < 100) queue.shift()();
    expect([...box.persistentDiceManager.selectedPersistentDiceIds]).toEqual([1, 2]);
    expect(guard).toBeLessThan(10);
  });

  it('leaves out the dice of an earlier step of the roll, which are already thrown', () => {
    const box = boxWith([mesh(1, 'm1'), mesh(2, 'm1'), mesh(3, 'm1')]);
    const ids = box.persistentDiceManager.selectedPersistentDiceIds;
    ids.add(1);
    expect(selectGuests(box, 'm1', 'me', new Set([1]))).toBe(2);
    expect([...ids].sort()).toEqual([2, 3]);
  });

  it('selects only the dice a later step of the roll spawns', () => {
    const box = boxWith([]);
    const game = { user: { id: 'me' }, dice3d: { box }, settings: { get: () => true } };
    const queue = [];
    const select = createHandSelect({ game, wait: (fn) => queue.push(fn) });
    const settle = () => {
      let guard = 0;
      while (queue.length && guard++ < 100) queue.shift()();
    };
    box.persistentDiceList.push(mesh(20, 'm1'));
    select.watch('m1');
    settle();
    const ids = box.persistentDiceManager.selectedPersistentDiceIds;
    expect([...ids]).toEqual([20]);
    box.persistentDiceList.push(mesh(6, 'm1'), mesh(7, 'm1'));
    select.watch('m1');
    settle();
    expect([...ids].sort()).toEqual([6, 7]);
  });

  it('stays off when the player turned it off', () => {
    const box = boxWith([mesh(1, 'm1')]);
    const game = { user: { id: 'me' }, dice3d: { box }, settings: { get: () => false } };
    createHandSelect({ game, wait: () => {} }).watch('m1');
    expect(box.persistentDiceManager.selectedPersistentDiceIds.size).toBe(0);
  });

  it('listens to Dice So Nice hand-roll hooks', () => {
    const on = vi.fn();
    const select = { watch: vi.fn() };
    registerHandSelect({ on }, select);
    const names = on.mock.calls.map(([n]) => n);
    expect(names).toEqual(['diceSoNicePendingThrowOpened', 'diceSoNicePendingSlotsBound']);
    on.mock.calls[0][1]('m9');
    expect(select.watch).toHaveBeenCalledWith('m9');
  });
});
