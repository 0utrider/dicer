const DSN = 'dice-so-nice';
export const TRAY_ID = 'dice-so-nice-tray';
export const AWAY = 'dsn-tray-away';
export const TUCKED = 'rolling';
export const SHOWN = 'always';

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
    tab.dataset.tooltip = label(game, 'Untuck');
    tab.setAttribute('aria-label', tab.dataset.tooltip);
    tab.innerHTML = '<i class="fa-solid fa-angles-up" inert></i>';
    tab.addEventListener('click', () =>
      setTrayShow(SHOWN, { game: now().game }).catch((err) =>
        console.warn('dicer: cannot bring the dice tray back', err),
      ),
    );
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
    const r = tray?.getBoundingClientRect?.();
    const view = doc.defaultView;
    tab.style.left = `${r && r.width ? r.left + r.width / 2 : (view?.innerWidth ?? 0) / 2}px`;
    tab.style.top = `${view?.innerHeight ?? 0}px`;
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
    if (String(key).startsWith(`${DSN}.`)) repaint();
  });
  hooks.on('updateUser', (user, changed) => {
    if (user?.isSelf && changed?.flags?.[DSN]) repaint();
  });
  return pull;
}
