import { createJb2aPlayer } from '../../jb2a/chunk/player.js';
import { jb2aSource } from '../../jb2a/source.js';

const MODULE = 'dicer';
let player = null;

export function stageCamera(camera, scene) {
  if (!camera?.position || typeof scene?.worldToLocal !== 'function') return camera;
  return {
    position: scene.worldToLocal(camera.position.clone()),
    quaternion: camera.quaternion,
    fov: camera.fov,
    aspect: camera.aspect,
  };
}

export function createJb2a({
  getGame = () => globalThis.game,
  makePlayer = (source) => createJb2aPlayer({ source }),
} = {}) {
  const source = () => {
    const game = getGame();
    return game ? jb2aSource({ modules: game.modules, settings: game.settings }) : null;
  };
  const on = () => {
    try {
      return getGame()?.settings?.get(MODULE, 'jb2aEffects') !== false;
    } catch {
      return true;
    }
  };
  let made = null;
  const current = () => {
    if (!on() || !source()) return null;
    made ??= makePlayer(source);
    return made;
  };
  return {
    source,
    preload: () => current()?.preload(),
    moduleFor(mod, effect = {}) {
      const p = current();
      if (!p || !mod) return mod;
      let j = null;
      try {
        j = p.moduleFor(mod.id, mod, { file: effect?.jb2a ?? null });
      } catch {
        j = null;
      }
      if (!j) return mod;
      return {
        ...j,
        start: (ctx) => j.start({ ...ctx, camera: stageCamera(ctx.camera, ctx.scene) }),
      };
    },
  };
}

export const jb2a = () => (player ??= createJb2a());

export function registerJb2a(settings = globalThis.game.settings, hooks = globalThis.Hooks) {
  settings.register(MODULE, 'jb2aEffects', {
    name: 'DICER.Settings.jb2aEffects.Name',
    hint: 'DICER.Settings.jb2aEffects.Hint',
    scope: 'user',
    config: true,
    type: Boolean,
    default: true,
  });
  hooks.once('ready', () => {
    try {
      jb2a().preload();
    } catch (err) {
      console.warn('dicer: cannot load the JB2A effects', err);
    }
  });
}
