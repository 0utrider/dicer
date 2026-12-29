/**
 * Dice So Nice's open 3D Dice Settings windows, so that a look Dicer writes shows in them at once.
 * Without this they keep the old look, and pressing Save there puts it back.
 *
 * They are collected as they render. The user, actor and role windows share one element id, so opening
 * one takes the other off the page; the one taken off still says it is rendered.
 */
const windows = new Set();
let queue = Promise.resolve();

export function registerDsnWindows(hooks = globalThis.Hooks) {
  hooks.on('renderDiceConfig', (app) => void windows.add(app));
}

/** Loads the saved look into one window the way its own Reset does; its Undo brings the old one back. */
async function reload(app, document, role) {
  await Promise.allSettled([app._lookChange, app._saving]);
  if (!app.rendered || !app.element?.isConnected) return void windows.delete(app);
  const scope = app._scopes.get(document);
  if (!scope) return;
  const forget = () => {
    delete scope.roleBuffers[role];
    delete scope.built[role];
  };
  const shown = app.lookDocument === document && app.currentRole === role;
  if (!shown || !app.element.querySelector('.tabAppearance')) {
    // read again when the user goes back to it, also by Undo
    forget();
    for (const step of [...app._undoSteps, app._undoBase])
      if (step?.document === document && step.role !== role) delete step.buffers[role];
    return;
  }
  await Promise.all(app.systemSettingsDialogList.map((dialog) => dialog.close()));
  const before = app._undoState();
  forget();
  await app._rebuildAppearanceTabs(app._getRoleBuffer(role));
  app.onApply();
  app._recordUndo(before);
}

/**
 * Call it after the last write of a look. `document` is the user or actor it was written to, `role`
 * Dice So Nice's roll role ("basic" for the dice of every roll). These are private methods of Dice So
 * Nice 7.0: where one is missing, the window stays as it was.
 */
export function refreshDsnWindows(document, role = 'basic') {
  if (!windows.size) return queue;
  queue = queue.then(async () => {
    for (const app of [...windows]) {
      try {
        await reload(app, document, role);
      } catch (err) {
        console.warn('dicer: cannot show the new look in 3D Dice Settings', err);
      }
    }
  });
  return queue;
}
