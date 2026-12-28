import { filtered, kindsOf } from '../../foundry/roll-filters.js';
import { damageTypesByTerm } from '../../effects/roll-context.js';
import { registerHandRolls, registerHandSettings } from './hand.js';
import { registerManualForm, registerManualFormSetting } from './manual-form.js';
import { registerTypedDice } from './typed-dice.js';
import { registerPhysics } from './physics.js';
import { currentMode } from '../tray/modes.js';

const MODULE = 'dicer';
const GROUP = 'Dicer';

export const ROLL_ROLES = Object.freeze(['attack', 'save', 'skill', 'initiative', 'check']);
export const roleId = (kind) => `dicer-${kind}`;

const KINDS = Object.freeze({
  'attack-roll': 'attack',
  attack: 'attack',
  'saving-throw': 'save',
  save: 'save',
  death: 'save',
  'skill-check': 'skill',
  skill: 'skill',
  initiative: 'initiative',
  'perception-check': 'check',
  'flat-check': 'check',
  check: 'check',
  ability: 'check',
  tool: 'check',
});

export function rollKindOf(message) {
  if (!message) return null;
  if (message.flags?.core?.initiativeRoll) return 'initiative';
  const kind =
    message.flags?.pf2e?.context?.type ?? message.flags?.dnd5e?.roll?.type ?? message.type;
  return typeof kind === 'string' && Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
}

export function addRollRoles(dice3d, localize = (k) => globalThis.game?.i18n?.localize(k) ?? k) {
  for (const kind of ROLL_ROLES)
    dice3d.addRole(
      {
        id: roleId(kind),
        label: localize(`DICER.Themes.Role.${kind}`),
        group: GROUP,
        customizable: true,
      },
      { package: MODULE },
    );
}

export function hexOf(color) {
  const hex = color == null ? '' : String(color).toLowerCase();
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
}

const ownLook = (options = {}) =>
  !!(options.colorset || options.dsnRole) && !String(options.dsnRole ?? '').startsWith('dicer-');

const damageRoleOf = (types, die, hasRole) => {
  const type = types?.get(die);
  if (typeof type !== 'string') return null;
  const role = type === 'cold' && !hasRole('cold') ? 'ice' : type;
  return hasRole(role) ? role : null;
};

export function dressRoll(message, context, { playerColours = false, hasRole = () => false } = {}) {
  const roll = context?.roll;
  if (!roll?.dice?.length) return;
  const damage = kindsOf(roll, message).has('damage');
  const kind = damage ? null : rollKindOf(message);
  const colour = playerColours && !damage ? hexOf(context.user?.color) : null;
  let types = null;
  if (damage) {
    try {
      types = damageTypesByTerm(roll);
    } catch {
      types = null;
    }
  }
  for (const die of roll.dice) {
    die.options ??= {};
    if (kind) die.options.dsnRole ??= roleId(kind);
    else if (types && die.options.dsnRole == null) {
      const role = damageRoleOf(types, die, hasRole);
      if (role) die.options.dsnRole = role;
    }
    const look = die.options.appearance;
    const sizeOnly = !!look && Object.keys(look).every((k) => k === 'fontScale' || k === 'font' || k === 'fontOffset');
    if (colour && !ownLook(die.options) && (!look || sizeOnly))
      die.options.appearance = { ...look, background: colour, edge: colour };
  }
}

export function skipsRoll(message, { user, combat, mine: myFilters, world }) {
  const rolls = (message?.rolls ?? []).filter((r) => r?.dice?.length);
  if (!rolls.length) return false;
  const ctx = {
    mine: (message.author?.id ?? message.author) === user?.id,
    secret: !!message.blind || (message.whisper?.length ?? 0) > 0,
    combat: !!combat?.started,
  };
  return rolls.every((roll) => filtered(roll, message, ctx, myFilters, world));
}

const setting = (key, fallback) => {
  try {
    return globalThis.game.settings.get(MODULE, key);
  } catch {
    return fallback;
  }
};

export function registerRollSettings(settings = globalThis.game.settings) {
  settings.register(MODULE, 'damageLooks', {
    name: 'DICER.V2.DamageLooks.Name',
    hint: 'DICER.V2.DamageLooks.Hint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true,
  });
  settings.register(MODULE, 'playerColorDice', {
    name: 'DICER.Settings.playerColorDice.Name',
    hint: 'DICER.Settings.playerColorDice.Hint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
  });
  for (const [key, scope] of [
    ['rollFilters', 'user'],
    ['rollFiltersDefault', 'world'],
  ])
    settings.register(MODULE, key, { scope, config: false, type: Object, default: {} });
  registerHandSettings(settings);
  registerManualFormSetting(settings);
  const Base = globalThis.foundry?.applications?.api?.ApplicationV2;
  if (!Base || typeof settings.registerMenu !== 'function') return;
  class RollFiltersMenu extends Base {
    async render() {
      const { openRollFilters } = await import('../../ui/roll-filters.js');
      return openRollFilters({ hand: false });
    }
  }
  settings.registerMenu(MODULE, 'rollFilters', {
    name: 'DICER.Settings.rollFilters.Name',
    label: 'DICER.Settings.rollFilters.Label',
    hint: 'DICER.V2.RollFiltersHint',
    icon: 'fa-solid fa-filter',
    type: RollFiltersMenu,
    restricted: false,
  });
}

export function registerRolls(hooks = globalThis.Hooks) {
  registerHandRolls(hooks, { mode: () => currentMode() });
  registerManualForm(hooks);
  registerTypedDice(hooks, { mode: () => currentMode() });
  registerPhysics(hooks, { mode: () => currentMode() });
  let box = null;
  const hasRole = (id) => {
    try {
      return !!box?.getRole?.(id);
    } catch {
      return false;
    }
  };
  hooks.once('diceSoNiceReady', (dice3d) => {
    box = dice3d;
    addRollRoles(dice3d);
  });
  hooks.on('diceSoNiceRollStart', (messageId, context) => {
    try {
      const message = messageId ? globalThis.game.messages.get(messageId) : null;
      dressRoll(message, context, {
        playerColours: setting('playerColorDice', false) === true,
        hasRole,
      });
    } catch (err) {
      console.warn('dicer: cannot dress the roll', err);
    }
  });
  hooks.on('diceSoNiceMessagePreProcess', (messageId, interception) => {
    try {
      if (!interception?.willTrigger3DRoll) return;
      const game = globalThis.game;
      const message = game.messages.get(messageId);
      if (
        skipsRoll(message, {
          user: game.user,
          combat: game.combat,
          mine: setting('rollFilters', {}),
          world: setting('rollFiltersDefault', {}),
        })
      )
        interception.willTrigger3DRoll = false;
    } catch (err) {
      console.warn('dicer: cannot read the roll filters', err);
    }
  });
}
