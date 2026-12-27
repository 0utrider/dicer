/**
 * Dicer 1's engine parts for the chat dice tray: throwing by hand through the hand chunk, button
 * tints from the look resolver, and the theme browser's assignment and pictures for the dice bag.
 */
import { handAllowed, handDeps } from '../hand/shell.js';
import { tintsFor } from './chat-tray.js';

const getSetting = (k) => globalThis.game.settings.get('dicer', k);

export function v1TrayServices(loadHand) {
  return {
    canThrow: () => !!handDeps() && handAllowed(globalThis.game.user, getSetting),
    tints: (userId) => {
      const deps = handDeps();
      return deps?.decorateFor ? tintsFor(deps.decorateFor, userId) : null;
    },
    throwTray: async (choice) => (loadHand ? (await loadHand())?.throwTray(choice) : null),
    assign: async (target, value) => (await import('./theme-browser.js')).assignTarget(target, value),
    browse: async () => (await import('./theme-browser.js')).openThemeBrowser?.(),
    thumbnail: async (theme, die) => (await import('./theme-browser.js')).bagThumbnail?.(theme, die),
  };
}
