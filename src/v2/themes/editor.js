import { dsnAppearance } from './dsn-look.js';
import { loadThemeFonts } from './fonts.js';

const THROW_TYPES = Object.freeze(['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);

export function picturePreview({
  dice3d = () => globalThis.game?.dice3d,
  fonts = loadThemeFonts,
  makeImage = () => new Image(),
} = {}) {
  return {
    preview(canvas, theme, type = 'd20', { onFrame } = {}) {
      let active = true;
      let latest = 0;
      const draw = async (look, die) => {
        const turn = ++latest;
        const api = dice3d();
        if (!api?.renderDieImage) return;
        try {
          await fonts([look]);
          const url = await api.renderDieImage(die, dsnAppearance(look), { size: canvas.width });
          if (!active || turn !== latest || !url) return;
          const img = makeImage();
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = url;
          });
          if (!active || turn !== latest) return;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          onFrame?.();
        } catch (err) {
          console.warn('dicer: no preview of the edited look', err);
        }
      };
      void draw(theme, type);
      return {
        get active() {
          return active;
        },
        update: (next, die = type) => {
          type = die;
          void draw(next, die);
        },
        stop: () => void (active = false),
      };
    },
    dispose() {},
  };
}

const ROLL_NAMES = Object.freeze({
  diceColor: 'background',
  labelColor: 'foreground',
  edgeColor: 'edge',
  outlineColor: 'outline',
});

export const rollLook = (look = {}) =>
  Object.fromEntries(Object.entries(look).map(([k, v]) => [ROLL_NAMES[k] ?? k, v]));

export function lookRoll(theme, Roll = globalThis.Roll) {
  const look = dsnAppearance(theme);
  const roll = new Roll(THROW_TYPES.map((t) => `1${t}`).join(' + '));
  return {
    roll,
    dress() {
      for (const die of roll.dice) {
        const type = `d${die.faces}`;
        die.options.appearance = rollLook({ ...look.global, ...look[type], colorset: 'custom' });
      }
      return roll;
    },
  };
}

export async function throwLook(theme, { game = globalThis.game, Roll = globalThis.Roll } = {}) {
  if (!game?.dice3d?.showForRoll) return false;
  const { roll, dress } = lookRoll(theme, Roll);
  await roll.evaluate();
  await game.dice3d.showForRoll(dress(), game.user, false);
  return true;
}

export const editorServices = () => ({
  context: () => ({}),
  thumbnailer: () => picturePreview(),
  throwLook: (theme) => throwLook(theme),
  previewHint: 'DICER.V2.EditorPreviewHint',
  engine: 'dsn',
});

let ready = null;
export async function openEditor(options = {}) {
  const mod = await import('../../ui/appearance-editor.js');
  if (ready !== mod) {
    mod.setEditorServices(editorServices());
    ready = mod;
  }
  return mod.openAppearanceEditor(options);
}
