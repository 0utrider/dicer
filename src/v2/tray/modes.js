import { handAllowed, spawnHandDice } from '../rolls/hand.js';
import { letGo } from '../rolls/physics.js';

const MODULE = 'dicer';
const DSN = 'dice-so-nice';
const DSN_METHOD = 'dice-so-nice';
const DICE_SETTING = 'diceConfiguration';
export const MODES = Object.freeze(['auto', 'manual', 'hand']);
const ICONS = Object.freeze({ auto: 'fa-dice', manual: 'fa-keyboard', hand: 'fa-hand' });

const env = () => ({ game: globalThis.game, CONFIG: globalThis.CONFIG, ui: globalThis.ui });
export const HAND_FIXES = Object.freeze({
  interactiveThrows: '1',
  allowInteractivity: true,
  persistentDice: true,
  immediatelyDisplayChatMessages: false,
});

export function diceKeys(CONFIG = globalThis.CONFIG) {
  const dice = Object.keys(CONFIG?.Dice?.fulfillment?.dice ?? {});
  return [...(dice.length ? dice : ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100']), 'default'];
}

const keeps = (method, CONFIG) =>
  !!method &&
  method !== 'manual' &&
  method !== DSN_METHOD &&
  CONFIG?.Dice?.fulfillment?.methods?.[method]?.interactive === true;

export function manualOn(core, CONFIG = globalThis.CONFIG) {
  const keys = diceKeys(CONFIG);
  return (
    keys.some((k) => core?.[k] === 'manual') &&
    keys.every((k) => core?.[k] === 'manual' || keeps(core?.[k], CONFIG))
  );
}

export function manualConfig(core, CONFIG = globalThis.CONFIG) {
  const out = { ...core };
  const stash = {};
  for (const k of diceKeys(CONFIG)) {
    const was = core?.[k];
    if (was === 'manual' || keeps(was, CONFIG)) continue;
    stash[k] = was ?? '';
    out[k] = 'manual';
  }
  return { out, stash };
}

export function rolledConfig(core, stash = {}, CONFIG = globalThis.CONFIG) {
  const out = { ...core };
  for (const k of diceKeys(CONFIG)) {
    if (out[k] !== 'manual') continue;
    if (stash[k]) out[k] = stash[k];
    else delete out[k];
  }
  return out;
}

export function physicsConfig(core, stash = {}, want = false, CONFIG = globalThis.CONFIG) {
  const out = { ...core };
  const kept = { ...stash };
  for (const k of diceKeys(CONFIG)) {
    const was = core?.[k];
    if (want) {
      if (was === DSN_METHOD || was === 'manual' || keeps(was, CONFIG)) continue;
      kept[k] = was ?? '';
      out[k] = DSN_METHOD;
    } else if (Object.hasOwn(kept, k)) {
      if (was === DSN_METHOD) {
        if (kept[k]) out[k] = kept[k];
        else delete out[k];
      }
      delete kept[k];
    }
  }
  return { out, stash: kept };
}

const read = (game, module, key, fallback) => {
  try {
    return game.settings.get(module, key) ?? fallback;
  } catch {
    return fallback;
  }
};

const dsnOwn = (user) => {
  const s = user?.getFlag?.(DSN, 'settings');
  return s && typeof s === 'object' ? s : {};
};

export function handBlockers({ game } = env()) {
  const out = [];
  if (String(read(game, DSN, 'interactiveThrows', '0')) === '0') out.push('interactiveThrows');
  if (!read(game, DSN, 'allowInteractivity', false)) out.push('allowInteractivity');
  if (!read(game, DSN, 'persistentDice', false)) out.push('persistentDice');
  if (read(game, DSN, 'immediatelyDisplayChatMessages', false))
    out.push('immediatelyDisplayChatMessages');
  if (dsnOwn(game?.user).visibility === 'none') out.push('visibility');
  return out;
}

export function handAvailable({ game } = env()) {
  if (!game?.modules?.get(DSN)?.active) return false;
  return handBlockers({ game }).length === 0;
}

export function handRequired({ game } = env()) {
  return (
    game?.user?.isGM !== true &&
    read(game, MODULE, 'handRollsRequired', false) === true &&
    handAllowed(game?.user, read(game, MODULE, 'handRollsAllowed', 'all'))
  );
}

export function handOffered({ game } = env()) {
  if (!game?.modules?.get(DSN)?.active) return false;
  return handAllowed(game.user, read(game, MODULE, 'handRollsAllowed', 'all'));
}

export function handOn({ game } = env()) {
  if (!handAvailable({ game })) return false;
  if (handRequired({ game })) return true;
  const mine = read(game, MODULE, 'handRolls', '');
  if (mine === 'off') return false;
  if (mine === 'always') return true;
  const own = dsnOwn(game.user).interactiveThrowsUser ?? 'default';
  if (own === 'default') return String(read(game, DSN, 'interactiveThrows', '0')) === '2';
  return own === 'on';
}

export function physicsWanted({ game, CONFIG } = env()) {
  return (
    read(game, MODULE, 'physicsResults', false) === true &&
    !!CONFIG?.Dice?.fulfillment?.methods?.[DSN_METHOD]
  );
}

const same = (a, b) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

export async function syncPhysics({ game, CONFIG } = env()) {
  const core = read(game, 'core', DICE_SETTING, {});
  if (manualOn(core, CONFIG)) return false;
  const stash = read(game, MODULE, 'physicsStash', {});
  const next = physicsConfig(core, stash, physicsWanted({ game, CONFIG }), CONFIG);
  if (!same(next.stash, stash)) await game.settings.set(MODULE, 'physicsStash', next.stash);
  if (same(next.out, core)) return false;
  await game.settings.set('core', DICE_SETTING, next.out);
  return true;
}

export const canType = (user) => user?.hasPermission?.('MANUAL_ROLLS') !== false;

export function currentMode({ game, CONFIG } = env()) {
  if (handRequired({ game }) && handAvailable({ game })) return 'hand';
  if (manualOn(read(game, 'core', DICE_SETTING, {}), CONFIG)) return 'manual';
  return handOn({ game }) ? 'hand' : 'auto';
}

export function modesHere({ game } = env()) {
  if (handRequired({ game }) && handAvailable({ game })) return ['hand'];
  return MODES.filter((m) => m !== 'hand' || handOffered({ game }));
}

export function nextMode(e = env(), from = currentMode(e)) {
  const modes = modesHere(e);
  return modes[(modes.indexOf(from) + 1) % modes.length];
}

export async function stepMode(e = env()) {
  const next = nextMode(e);
  if (await setMode(next, e)) return true;
  if (next !== 'hand') return false;
  const after = nextMode(e, 'hand');
  return after !== currentMode(e) ? setMode(after, e) : false;
}

async function setHand(want, game) {
  const mine = read(game, MODULE, 'handRolls', '');
  if ((want && mine === 'off') || (!want && mine === 'always'))
    await game.settings.set(MODULE, 'handRolls', '');
  if (!want && !handOn({ game })) return;
  const user = game.user;
  const world = String(read(game, DSN, 'interactiveThrows', '0'));
  const own = dsnOwn(user).interactiveThrowsUser ?? 'default';
  const value = want ? 'on' : world === '2' ? 'off' : own === 'on' ? 'default' : null;
  if (!value || value === own) return;
  await user.setFlag(DSN, 'settings', { interactiveThrowsUser: value });
}

async function setManual(want, game, CONFIG) {
  const core = read(game, 'core', DICE_SETTING, {});
  const stash = read(game, MODULE, 'manualStash', {});
  if (want && !manualOn(core, CONFIG)) {
    const fresh = manualConfig(core, CONFIG);
    await game.settings.set(MODULE, 'manualStash', { ...stash, ...fresh.stash });
    await game.settings.set('core', DICE_SETTING, fresh.out);
  } else if (!want && manualOn(core, CONFIG)) {
    await game.settings.set('core', DICE_SETTING, rolledConfig(core, stash, CONFIG));
    await game.settings.set(MODULE, 'manualStash', {});
  }
}

const blockList = (game, keys) =>
  keys.map((k) => game.i18n.localize(`DICER.V2.Rolling.Block.${k}`)).join(', ');

function confirmFix({ game }, keys) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const reload = keys.includes('persistentDice')
    ? `<p>${esc(game.i18n.localize('DICER.V2.Rolling.FixReload'))}</p>`
    : '';
  const text = game.i18n.format('DICER.V2.Rolling.FixText', { settings: blockList(game, keys) });
  return globalThis.foundry.applications.api.DialogV2.confirm({
    window: { title: 'DICER.V2.Rolling.FixTitle' },
    content: `<p>${esc(text)}</p>${reload}`,
    yes: { label: 'DICER.V2.Rolling.FixButton', icon: 'fa-solid fa-hand' },
    rejectClose: false,
  });
}

export async function turnOnHandThrows({ game }, keys) {
  for (const key of keys) {
    if (key === 'visibility') await game.user.setFlag(DSN, 'settings', { visibility: 'all' });
    else await game.settings.set(DSN, key, HAND_FIXES[key]);
  }
  return keys.includes('persistentDice');
}

export async function unblockHand(e = env()) {
  const { game, ui } = e;
  const keys = handBlockers({ game });
  if (!keys.length) return true;
  if (!game.user?.isGM) {
    const own = keys.length === 1 && keys[0] === 'visibility';
    const msg = own
      ? game.i18n.localize('DICER.V2.Rolling.OwnDice')
      : game.i18n.format('DICER.V2.Rolling.AskGm', { settings: blockList(game, keys) });
    ui?.notifications?.warn(msg);
    return false;
  }
  const yes = await (e.confirm ?? confirmFix)(e, keys);
  if (!yes) return false;
  return (await turnOnHandThrows(e, keys)) ? 'reload' : true;
}

const likeV1 = (game) => read(game, MODULE, 'handDiceLikeV1', true) === true;

export async function setMode(mode, e = env()) {
  const { game, CONFIG, ui } = e;
  try {
    if (mode === 'hand' && !handOffered({ game })) {
      ui?.notifications?.warn(game.i18n.localize('DICER.V2.Rolling.NotAllowed'));
      return false;
    }
    const unblocked = mode === 'hand' ? await unblockHand(e) : true;
    if (!unblocked) return false;
    if (mode === 'manual' && !canType(game.user)) {
      ui?.notifications?.warn(game.i18n.localize('DICER.Manual.NoPermission'));
      return false;
    }
    await setManual(mode === 'manual', game, CONFIG);
    await setHand(mode === 'hand', game);
    await syncPhysics({ game, CONFIG });
    if (mode !== 'hand') letGo();
    if (mode === 'hand' && likeV1(game)) await spawnHandDice(game.user, { once: false });
    if (unblocked === 'reload') {
      (e.reload ?? (() => globalThis.location.reload()))();
      return true;
    }
    ui?.notifications?.info(
      game.i18n.localize(`DICER.Manual.Mode.${currentMode({ game, CONFIG })}`),
    );
    return true;
  } catch (err) {
    console.warn('dicer: cannot switch the dice mode', err);
    return false;
  }
}

let button = null;
let group = null;

export function paint(b = button, e = env()) {
  if (!b) return;
  const { game } = e;
  const mode = currentMode(e);
  b.dataset.mode = mode;
  b.setAttribute('aria-pressed', String(mode !== 'auto'));
  const icon = b.dataset.place === 'bar' ? b.firstElementChild : b;
  icon?.classList.remove(...Object.values(ICONS));
  icon?.classList.add(ICONS[mode]);
  const label = game.i18n.format('DICER.Manual.Button', {
    mode: game.i18n.localize(`DICER.Manual.Name.${mode}`),
    next: game.i18n.localize(`DICER.Manual.Name.${nextMode(e)}`),
  });
  b.setAttribute('aria-label', label);
  b.dataset.tooltip = label;
}

function dress(inBar) {
  const place = inBar ? 'bar' : 'controls';
  if (button.dataset.place === place) return;
  button.dataset.place = place;
  button.className = inBar
    ? 'dicer-manual-toggle'
    : 'ui-control icon toggle fa-solid fa-dice dicer-manual-toggle';
  button.innerHTML = inBar ? '<i class="fa-solid fa-dice" inert></i>' : '';
  button.dataset.tooltipDirection = inBar ? 'UP' : '';
}

const controlsOf = (els) =>
  (els instanceof Element ? els.querySelector('#chat-controls') : null) ??
  document.getElementById('chat-controls');

const shown = (game = globalThis.game) => read(game, MODULE, 'manualButton', true) === true;

export function dockModeSwitch(els) {
  try {
    if (!shown()) {
      button?.remove();
      group?.remove();
      return null;
    }
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.addEventListener('click', () => stepMode().then(() => paint()));
      group = document.createElement('div');
      group.className = 'dicer-manual-group';
    }
    const bar = document.querySelector('.dicer-chat-tray .dicer-chat-tray-bar');
    if (bar?.isConnected) {
      dress(true);
      const clear = bar.querySelector(':scope > [data-act="clear"]');
      if (button.parentElement !== bar || (clear && button.nextElementSibling !== clear))
        bar.insertBefore(button, clear);
      group.remove();
    } else {
      const controls = controlsOf(els);
      if (!controls) return null;
      dress(false);
      if (button.parentElement !== group) group.append(button);
      const modes = controls.querySelector(':scope > #message-modes');
      if (modes) {
        if (modes.nextElementSibling !== group) modes.after(group);
      } else if (group.parentElement !== controls) controls.prepend(group);
    }
    paint();
    return button;
  } catch (err) {
    console.warn('dicer: cannot show the dice mode switch', err);
    return null;
  }
}

export function registerModeSettings(settings = globalThis.game.settings) {
  settings.register(MODULE, 'manualButton', {
    name: 'DICER.Settings.manualButton.Name',
    hint: 'DICER.V2.ModeSwitchHint',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
    onChange: () => dockModeSwitch(),
  });
  settings.register(MODULE, 'manualStash', {
    scope: 'client',
    config: false,
    type: Object,
    default: {},
  });
  settings.register(MODULE, 'physicsResults', {
    name: 'DICER.Settings.physicsResults.Name',
    hint: 'DICER.V2.Rolling.PhysicsHint',
    scope: 'user',
    config: true,
    type: Boolean,
    default: false,
    onChange: () =>
      syncPhysics()
        .then(() => paint())
        .catch((err) => console.warn('dicer: cannot let the physics decide the rolls', err)),
  });
  settings.register(MODULE, 'physicsStash', {
    scope: 'client',
    config: false,
    type: Object,
    default: {},
  });
}

export function registerModeSwitch(hooks = globalThis.Hooks) {
  hooks.once(
    'ready',
    () =>
      void syncPhysics().catch((err) =>
        console.warn('dicer: cannot let the physics decide the rolls', err),
      ),
  );
  for (const name of ['renderChatInput', 'renderChatLog'])
    hooks.on(name, (_app, el) => void dockModeSwitch(el));
  hooks.on('dicerChatTray', () => void dockModeSwitch());
  hooks.on('clientSettingChanged', (key) => {
    if (key === `core.${DICE_SETTING}`) paint();
  });
  const watched = (doc) => {
    const key = String(doc?.key ?? '');
    if (key.startsWith(`${DSN}.`) || key === `${MODULE}.handRolls`) paint();
  };
  hooks.on('updateSetting', watched);
  hooks.on('createSetting', watched);
  hooks.on('updateUser', (user, changed) => {
    if (user?.isSelf && changed?.flags?.[DSN]) paint();
  });
}
