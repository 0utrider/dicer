// PF2e Toolbelt's Target Helper rolls a save without a message, then asks for its die again
// (animateRoll) as a bare copy: a save this user's own throw decided must not be thrown twice.
const heard = {};
globalThis.Hooks = { on: (name, fn) => (heard[name] = fn), callAll() {} };
const { ownSave } = await import('../../src/hand/chunk/saves.js');
const { handThrows } = await import('../../src/hand/chunk/resolve.js');
const { createDice3dApi } = await import('../../src/api/dice3d.js');

const die = (value) => ({ faces: 20, number: 1, results: [{ result: value, active: true }] });
const thrown = (value, hand = {}) => ({
  dice: [die(value)],
  options: { dicerHand: { id: 'h1', by: 'bob', n: 1, ...hand } },
});
const speaker = { scene: 's', token: 'tok', actor: 'a' };
const copy = (value) => ({ dice: [die(value)] });
const target = { id: 'tok' };

let api, diceBox, socket, receive;
const make = (id, isGM = false) => {
  globalThis.game = { user: { id, isGM } };
  diceBox = { roll: vi.fn(() => ({ landed: Promise.resolve() })) };
  socket = { on: (_, fn) => (receive = fn), off() {}, emit: vi.fn() };
  api = createDice3dApi({
    diceBox,
    gate: {},
    planThrow: (roll) => ({ dice: roll.dice.map((d) => ({ type: `d${d.faces}`, value: d.results[0].result })) }),
    getSetting: (k) => ({ enabled: true, maxDice: 20 })[k],
    hooks: globalThis.Hooks,
    socket,
    currentUser: () => globalThis.game.user,
    getUser: (u) => ({ id: u }),
    gmIds: () => ['gm'],
    fromData: (d) => ({ dice: d.terms, options: {} }),
    ownSave,
  });
};
const show = (value, author, who = speaker) =>
  api.animateRoll(copy(value), { author, speaker: who }, { messageMode: 'public' });
/** The GM's broadcast of `author`'s save die, as it reaches this client. */
const fromGm = async (value, authorId) => {
  receive(
    { v: 1, kind: 'show', userId: 'gm', authorId, speaker, users: null, roll: { terms: [die(value)] } },
    'gm',
  );
  await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  handThrows.clear();
  heard['pf2e-toolbelt.rollSave']({ roll: { dice: [], options: {} }, target }); // forgets the last test's
});

test("the GM's own save, already thrown, is not thrown again here, but goes to the others", async () => {
  make('gm', true);
  heard['pf2e-toolbelt.rollSave']({ roll: thrown(19), target });
  await expect(show(19, 'gm')).resolves.toBe(true);
  expect(diceBox.roll).not.toHaveBeenCalled();
  expect(socket.emit).toHaveBeenCalledTimes(1);
  await show(19, 'gm'); // once: a later show is a new one
  expect(diceBox.roll).toHaveBeenCalledTimes(1);
});

test("a player's save, already thrown, is not thrown again when the GM's client broadcasts it", async () => {
  make('bob');
  heard['pf2e-toolbelt.rollSave']({ roll: thrown(12), target });
  await fromGm(12, 'bob');
  expect(diceBox.roll).not.toHaveBeenCalled();
});

test('it waits for the dice already in flight, so the card does not give the result away', async () => {
  make('gm', true);
  let land;
  handThrows.set('h1', { landed: new Promise((r) => (land = r)) });
  heard['pf2e-toolbelt.rollSave']({ roll: thrown(19), target });
  let done = false;
  const p = show(19, 'gm').then(() => (done = true));
  await new Promise((r) => setTimeout(r, 0));
  expect(done).toBe(false);
  land();
  await p;
  expect(done).toBe(true);
});

test("another token's, another user's or another result's die is still thrown", async () => {
  make('bob');
  heard['pf2e-toolbelt.rollSave']({ roll: thrown(12), target });
  await fromGm(13, 'bob');
  await fromGm(12, 'cat');
  await show(12, 'bob', { ...speaker, token: 'other' });
  expect(diceBox.roll).toHaveBeenCalledTimes(3);
});

test('a save whose dice were not thrown here is shown as before', async () => {
  make('gm', true);
  // Foundry's random after a cancel; physics decided it unseen; no hand roll at all
  for (const roll of [thrown(5, { fallback: 'cancel' }), thrown(5, { n: 0, physics: true }), { dice: [die(5)], options: {} }]) {
    heard['pf2e-toolbelt.rollSave']({ roll, target });
    await show(5, 'gm');
  }
  expect(diceBox.roll).toHaveBeenCalledTimes(3);
});

test('a reroll is known by the die Toolbelt shows (the kept one), and only when it was thrown', async () => {
  make('gm', true);
  const reroll = heard['pf2e-toolbelt.rerollSave'];
  const oldRoll = thrown(15);
  reroll({ oldRoll, newRoll: thrown(3, { id: 'h2' }), keptRoll: oldRoll, target });
  await show(15, 'gm');
  expect(diceBox.roll).not.toHaveBeenCalled();
  // the clone still carries the first roll's mark: the reroll itself was not thrown by hand
  const newRoll = thrown(8);
  reroll({ oldRoll, newRoll, keptRoll: newRoll, target });
  await show(8, 'gm');
  expect(diceBox.roll).toHaveBeenCalledTimes(1);
});
