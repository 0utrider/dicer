import { DiceSystem } from 'dice-so-nice/api.js';
import { BODIES } from '../materials/bodies.js';
import { dsnAppearance, sizedRollLook } from './dsn-look.js';
import { registerFaceSystems } from './faces.js';
import { loadThemeFonts } from './fonts.js';
import { registerIconSystems } from './icons.js';
import { shapesReady } from './shapes.js';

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
      let live = null;
      let box = null;
      let pending = theme;
      const showLive = async (look, die) => {
        await fonts([look]);
        systems(look, dice3d());
        await live.update(die, dsnAppearance(look));
      };
      const start = async () => {
        const api = dice3d();
        const parent = canvas?.parentElement;
        if (typeof api?.createDiePreview !== 'function' || !parent) return false;
        try {
          await fonts([pending]);
          systems(pending, api);
          box = canvas.ownerDocument.createElement('div');
          box.className = 'dicer-live dicer-live-die';
          canvas.after(box);
          live = await api.createDiePreview(box, type, dsnAppearance(pending));
        } catch (err) {
          console.warn('dicer: no live die in the editor', err);
          live = null;
        }
        if (!live || !active) {
          live?.dispose();
          live = null;
          box?.remove();
          box = null;
          return false;
        }
        onFrame?.();
        if (pending !== theme) await showLive(pending, type);
        return true;
      };
      const ready = start().then((ok) => {
        if (!ok && active) void draw(pending, type);
        return ok;
      });
      return {
        get active() {
          return active;
        },
        update: (next, die = type, { face } = {}) => {
          type = die;
          pending = next;
          void ready.then((ok) => {
            if (!active) return;
            if (ok) return showLive(next, die).catch((err) => console.warn('dicer: no preview of the edited look', err));
            return draw(next, die, face);
          });
        },
        stop: () => {
          active = false;
          live?.dispose();
          live = null;
          box?.remove();
          box = null;
        },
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
  shapes: () => shapesReady(),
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
