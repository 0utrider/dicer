const DSN = 'dice-so-nice';
export const TRAY_ID = 'dice-so-nice-tray';
export const AWAY = 'dsn-tray-away';
export const TUCKED = 'rolling';
export const SHOWN = 'always';
export const PLACE_SETTING = 'pullTabPlace';
const MODULE = 'dicer';
const DRAG_PX = 4;
const EDGE_X = 30;
const EDGE_Y = 20;

const env = () => ({ game: globalThis.game, doc: globalThis.document });

const read = (game, key, fallback) => {
  try {
    return game.settings.get(DSN, key) ?? fallback;
  } catch {
    return fallback;
  }
};

export function trayShow({ game } = env()) {
  const table = { enabled: false, show: SHOWN, ...read(game, 'tableTray', {}) };
  const state = read(game, 'trayWindow', {})?.state ?? 'follow';
  const own = game?.user?.getFlag?.(DSN, 'settings')?.trayShow ?? SHOWN;
  if (state === 'follow') return table.enabled ? table.show : 'off';
  return state === 'closed' ? 'off' : own;
}

export async function setTrayShow(show, { game } = env()) {
  const table = { enabled: false, show: SHOWN, ...read(game, 'tableTray', {}) };
  const win = read(game, 'trayWindow', {}) ?? {};
  if (table.enabled && table.show === show) {
    await game.settings.set(DSN, 'trayWindow', { ...win, state: 'follow' });
    return;
  }
  await game.user.setFlag(DSN, 'settings', { trayShow: show });
  if (win.state === 'open') game.dice3d?._applyRollArea?.();
  else await game.settings.set(DSN, 'trayWindow', { ...win, state: 'open' });
}

const label = (game, key) => game?.i18n?.localize(`DICER.DiceTray.${key}`) ?? key;

export function placeOf(game) {
  try {
    const p = game.settings.get(MODULE, PLACE_SETTING);
    return Number.isFinite(p?.x) && Number.isFinite(p?.y) ? p : null;
  } catch {
    return null;
  }
}

export const clampPlace = (x, y, width, height) => ({
  left: Math.min(Math.max(x, EDGE_X), Math.max(EDGE_X, width - EDGE_X)),
  top: Math.min(Math.max(y, EDGE_Y), height),
});

async function savePlace(game, place) {
  try {
    await game.settings.set(MODULE, PLACE_SETTING, place);
  } catch (err) {
    console.warn('dicer: cannot keep where the tray tab is', err);
  }
}

export function tuckButton(element, { game } = env()) {
  const header = element?.querySelector?.('.window-header');
  if (!header) return null;
  let button = header.querySelector('.dicer-tray-tuck');
  if (!button) {
    button = element.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'header-control icon fa-solid fa-angles-down dicer-tray-tuck';
    button.dataset.tooltip = label(game, 'Tuck');
    button.setAttribute('aria-label', button.dataset.tooltip);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      setTrayShow(TUCKED, { game }).catch((err) =>
        console.warn('dicer: cannot tuck the dice tray away', err),
      );
    });
    const spot = header.querySelector('.dsn-tray-controls') ?? header;
    spot.prepend(button);
  }
  button.hidden = trayShow({ game }) !== SHOWN;
  return button;
}

export function createPullTab(given = null) {
  const now = () => given ?? env();
  let tab = null;
  let watched = null;
  let observer = null;

  function build() {
    const { game, doc } = now();
    tab = doc.createElement('button');
    tab.type = 'button';
    tab.className = 'dicer-tt-tab dicer-tray-pull';
    tab.hidden = true;
    tab.dataset.tooltip = game?.i18n?.localize('DICER.V2.Tray.PullHint') ?? label(game, 'Untuck');
    tab.setAttribute('aria-label', label(game, 'Untuck'));
    tab.innerHTML = '<i class="fa-solid fa-angles-up" inert></i>';
    let press = null;
    let dragged = false;
    tab.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      press = { x: event.clientX, y: event.clientY, id: event.pointerId };
      dragged = false;
      tab.setPointerCapture?.(event.pointerId);
    });
    tab.addEventListener('pointermove', (event) => {
      if (!press || event.pointerId !== press.id) return;
      if (!dragged && Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_PX)
        return;
      dragged = true;
      tab.classList.add('dicer-dragging');
      const view = now().doc.defaultView;
      const half = (tab.offsetHeight || 18) / 2;
      const at = clampPlace(event.clientX, event.clientY + half, view.innerWidth, view.innerHeight);
      tab.style.left = `${at.left}px`;
      tab.style.top = `${at.top}px`;
      tab.classList.toggle('dicer-floating', at.top < view.innerHeight - 1);
    });
    const release = (event) => {
      if (!press || event.pointerId !== press.id) return;
      press = null;
      tab.classList.remove('dicer-dragging');
      if (!dragged) return;
      const view = now().doc.defaultView;
      savePlace(now().game, {
        x: parseFloat(tab.style.left) / view.innerWidth,
        y: parseFloat(tab.style.top) / view.innerHeight,
      });
    };
    tab.addEventListener('pointerup', release);
    tab.addEventListener('pointercancel', release);
    tab.addEventListener('click', (event) => {
      if (dragged) {
        dragged = false;
        event.preventDefault();
        return;
      }
      setTrayShow(SHOWN, { game: now().game }).catch((err) =>
        console.warn('dicer: cannot bring the dice tray back', err),
      );
    });
    tab.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      savePlace(now().game, null).then(paint);
    });
    doc.body.append(tab);
  }

  function paint() {
    const { game, doc } = now();
    const tray = doc.getElementById(TRAY_ID);
    if (tray !== watched) {
      observer?.disconnect();
      watched = tray;
      if (tray && typeof MutationObserver === 'function') {
        observer = new MutationObserver(paint);
        observer.observe(tray, { attributes: true, attributeFilter: ['class', 'style'] });
      }
    }
    const away = trayShow({ game }) === TUCKED && (!tray || tray.classList.contains(AWAY));
    if (!away) {
      if (tab) tab.hidden = true;
      return false;
    }
    if (!tab) build();
    if (tab.classList.contains('dicer-dragging')) return true;
    const view = doc.defaultView;
    const width = view?.innerWidth ?? 0;
    const height = view?.innerHeight ?? 0;
    const place = placeOf(game);
    const r = tray?.getBoundingClientRect?.();
    const at = place
      ? clampPlace(place.x * width, place.y * height, width, height)
      : { left: r && r.width ? r.left + r.width / 2 : width / 2, top: height };
    tab.style.left = `${at.left}px`;
    tab.style.top = `${at.top}px`;
    tab.classList.toggle('dicer-floating', at.top < height - 1);
    tab.hidden = false;
    return true;
  }

  return {
    paint,
    get element() {
      return tab;
    },
  };
}

export function registerTrayTuckSettings(settings = globalThis.game.settings) {
  settings.register(MODULE, PLACE_SETTING, {
    scope: 'client',
    config: false,
    type: Object,
    default: null,
  });
}

export function registerTrayTuck(hooks = globalThis.Hooks) {
  const pull = createPullTab();
  const repaint = () => {
    pull.paint();
    const tray = globalThis.document?.getElementById(TRAY_ID);
    if (tray) tuckButton(tray);
  };
  hooks.on('renderTrayFrame', (_app, element) => {
    tuckButton(element);
    pull.paint();
  });
  hooks.on('closeTrayFrame', () => pull.paint());
  hooks.on('ready', repaint);
  hooks.on('updateSetting', (doc) => {
    if (String(doc?.key ?? '').startsWith(`${DSN}.`)) repaint();
  });
  hooks.on('clientSettingChanged', (key) => {
    if (String(key).startsWith(`${DSN}.`) || key === `${MODULE}.${PLACE_SETTING}`) repaint();
  });
  globalThis.window?.addEventListener?.('resize', () => pull.paint());
  hooks.on('updateUser', (user, changed) => {
    if (user?.isSelf && changed?.flags?.[DSN]) repaint();
  });
  return pull;
}
