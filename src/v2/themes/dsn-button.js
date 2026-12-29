const MODULE = 'dicer';
const CLASS = 'dicer-dsn-button';
const ICON = `modules/${MODULE}/assets/icons/dicer-mini.svg`;

/** The actor whose dice the window shows (its "Dice of" list), if the user may change them. */
function shownActor(app) {
  const doc = app?.lookDocument;
  return doc?.documentName === 'Actor' && doc.isOwner === true && doc.id ? doc : null;
}

/** Adds Dicer's button to the menu of Dice So Nice's 3D Dice Settings, right under its own entries. */
export function addDsnButton(app, element, open, { localize, route = (path) => path } = {}) {
  // the actor and role windows have no menu
  const nav = element?.querySelector?.('nav.tabs');
  if (!nav || nav.querySelector(`.${CLASS}`)) return null;
  const doc = nav.ownerDocument;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = CLASS;
  button.dataset.tooltip = localize('DICER.V2.Themes.MenuLabel');
  const icon = doc.createElement('img');
  icon.src = route(ICON);
  icon.alt = '';
  const label = doc.createElement('span');
  label.textContent = 'Dicer';
  button.append(icon, label);
  button.addEventListener('click', () => {
    const actor = shownActor(app);
    open({ target: actor ? `actor:${actor.id}` : 'default' });
  });
  // other modules add theirs at the end of the menu
  const last = [...nav.querySelectorAll('[data-tab]')].at(-1);
  if (last) last.after(button);
  else nav.prepend(button);
  return button;
}

export function registerDsnButton(open, hooks = globalThis.Hooks) {
  hooks.on('renderDiceConfig', (app, element) => {
    try {
      addDsnButton(app, element, open, {
        localize: (key) => game.i18n.localize(key),
        route: (path) => foundry.utils.getRoute(path),
      });
    } catch (err) {
      console.warn('dicer: cannot add the Dicer button to 3D Dice Settings', err);
    }
  });
}
