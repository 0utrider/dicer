import { describe, expect, it } from 'vitest';
import {
  allTyped,
  registerTypedDice,
  showsTyped,
  TYPED_FLAG,
} from '../../src/v2/rolls/typed-dice.js';

const methods = {
  manual: { interactive: true },
  'dice-so-nice': { interactive: true },
  random: {},
};
const roll = (...ms) => ({ dice: ms.map((method) => ({ method })) });
const settings = (values = {}) => ({
  get: (module, key) => {
    const k = `${module}.${key}`;
    if (!Object.hasOwn(values, k)) throw new Error('unset');
    return values[k];
  },
});
const gameWith = (values = {}, extra = {}) => ({
  user: { id: 'me' },
  dice3d: {},
  settings: settings({ 'dice-so-nice.disabledForManualRolls': true, ...values }),
  tables: new Map(),
  ...extra,
});
const typed = (over = {}) => ({
  isRoll: true,
  isContentVisible: true,
  author: { id: 'me', isGM: false },
  flags: { dicer: { [TYPED_FLAG]: true } },
  rolls: [roll('manual')],
  ...over,
});
const CONFIG = { Dice: { fulfillment: { methods } } };

describe('v2 typed dice', () => {
  it('counts a roll as typed only when every die was typed in', () => {
    expect(allTyped({ rolls: [roll('manual', 'manual')] }, methods)).toBe(true);
    expect(allTyped({ rolls: [roll('manual', 'random')] }, methods)).toBe(false);
    expect(allTyped({ rolls: [roll('dice-so-nice')] }, methods)).toBe(false);
    expect(allTyped({ rolls: [] }, methods)).toBe(false);
  });

  it('shows a roll typed in Dicer`s manual mode that Dice So Nice skipped', () => {
    expect(showsTyped(typed(), { game: gameWith(), CONFIG })).toBe(true);
  });

  it('leaves alone a roll without the mark, or when Dice So Nice shows typed rolls itself', () => {
    expect(showsTyped(typed({ flags: {} }), { game: gameWith(), CONFIG })).toBe(false);
    const shows = gameWith({ 'dice-so-nice.disabledForManualRolls': false });
    expect(showsTyped(typed(), { game: shows, CONFIG })).toBe(false);
  });

  it('keeps Dice So Nice`s other reasons to hide the dice', () => {
    const secret = typed({ isContentVisible: false });
    const hides = gameWith({
      'dice-so-nice.hide3dDiceOnSecretRolls': true,
      'dice-so-nice.showGhostDice': '0',
    });
    expect(showsTyped(secret, { game: hides, CONFIG })).toBe(false);
    const ghosts = gameWith({
      'dice-so-nice.hide3dDiceOnSecretRolls': true,
      'dice-so-nice.showGhostDice': '1',
    });
    expect(showsTyped(secret, { game: ghosts, CONFIG })).toBe(true);
    const table = typed({ flags: { dicer: { [TYPED_FLAG]: true }, core: { RollTable: 't' } } });
    expect(
      showsTyped(table, { game: gameWith({ 'dice-so-nice.animateRollTable': false }), CONFIG }),
    ).toBe(false);
    const off = gameWith({}, { dice3d: { messageHookDisabled: true } });
    expect(showsTyped(typed(), { game: off, CONFIG })).toBe(false);
  });

  it('marks the roller`s typed roll in manual mode and turns the skip back on', () => {
    const on = {};
    const hooks = { on: (name, fn) => (on[name] = fn) };
    const message = typed({ flags: {} });
    message.updateSource = (u) =>
      Object.assign(message.flags, { dicer: { [TYPED_FLAG]: u[`flags.dicer.${TYPED_FLAG}`] } });
    const game = gameWith({}, { messages: new Map([['m', message]]) });
    let mode = 'auto';
    registerTypedDice(hooks, { mode: () => mode, env: () => ({ game, CONFIG }) });
    on.preCreateChatMessage(message);
    expect(message.flags.dicer).toBeUndefined();
    mode = 'manual';
    on.preCreateChatMessage(message);
    expect(message.flags.dicer[TYPED_FLAG]).toBe(true);
    const interception = { willTrigger3DRoll: false };
    on.diceSoNiceMessagePreProcess('m', interception);
    expect(interception.willTrigger3DRoll).toBe(true);
  });
});
