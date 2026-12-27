import { DiceSystem } from 'dice-so-nice/api.js';
import { BODIES } from '../materials/bodies.js';
import { dsnAppearance, sizedRollLook } from './dsn-look.js';
import { registerFaceSystems } from './faces.js';
import { loadThemeFonts } from './fonts.js';
import { registerIconSystems } from './icons.js';

const THROW_TYPES = Object.freeze(['d4', 'd6', 'd8', 'd10', 'd12', 'd20']);

export function lookSystems(theme, dice3d = globalThis.game?.dice3d, System = DiceSystem) {
  if (!dice3d?.addSystem || !theme) return;
  registerIconSystems(dice3d, System, [theme]);
  registerFaceSystems(dice3d, System, [theme]);
}

export function picturePreview({
  dice3d = () => globalThis.game?.dice3d,
  fonts = loadThemeFonts,
  makeImage = () => new Image(),
  systems = lookSystems,
} = {}) {
  return {
    preview(canvas, theme, type = 'd20', { onFrame } = {}) {
      let active = true;
      let latest = 0;
      const draw = async (look, die, face) => {
        const turn = ++latest;
        const api = dice3d();
        if (!api?.renderDieImage) return;
        try {
          await fonts([look]);
          systems(look, api);
          const url = await api.renderDieImage(die, dsnAppearance(look), {
            size: canvas.width,
            ...(face ? { face } : {}),
          });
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
        update: (next, die = type, { face } = {}) => {
          type = die;
          void draw(next, die, face);
        },
        stop: () => void (active = false),
      };
    },
    dispose() {},
  };
}

export function lookRoll(theme, Roll = globalThis.Roll) {
  const look = dsnAppearance(theme);
  const roll = new Roll(THROW_TYPES.map((t) => `1${t}`).join(' + '));
  return {
    roll,
    dress() {
      for (const die of roll.dice) {
        const type = `d${die.faces}`;
        die.options.appearance = sizedRollLook(
          { ...look.global, ...look[type], colorset: 'custom' },
          type,
        );
      }
      return roll;
    },
  };
}

export async function throwLook(theme, { game = globalThis.game, Roll = globalThis.Roll } = {}) {
  if (!game?.dice3d?.showForRoll) return false;
  lookSystems(theme, game.dice3d);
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
  finishes: BODIES.metal.finishes,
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
