import { Vector3 } from 'three';
import { SCENE_STUBS } from '../../effects/library/scene-stubs.js';
import { stageCamera } from './jb2a.js';

const NOOP = Object.freeze({ moving: false, pose() {}, hide() {}, restore() {} });

export function meshBorrow(dicemesh, stage) {
  const body = dicemesh?.parent ?? dicemesh;
  if (!body?.position || !body.quaternion || !stage || dicemesh.dicerBorrowed) return NOOP;
  dicemesh.dicerBorrowed = true;
  const position = body.position.clone();
  const quaternion = body.quaternion.clone();
  const visible = dicemesh.visible;
  const world = new Vector3();
  const rest = {
    position: stage.toStage(body.getWorldPosition(world), new Vector3()),
    quaternion: quaternion.clone(),
  };
  let done = false;
  return {
    moving: true,
    rest,
    pose(p, q) {
      if (done) return;
      if (p) {
        world.copy(p).multiplyScalar(stage.scale);
        if (body.parent?.worldToLocal) body.parent.worldToLocal(world);
        body.position.copy(world);
      }
      if (q) body.quaternion.copy(q);
    },
    hide(on) {
      if (!done) dicemesh.visible = on ? false : visible;
    },
    restore() {
      if (done) return;
      done = true;
      body.position.copy(position);
      body.quaternion.copy(quaternion);
      dicemesh.visible = visible;
      delete dicemesh.dicerBorrowed;
    },
  };
}

function sceneModule(stub) {
  return Object.freeze({
    ...stub,
    start(ctx) {
      const stage = ctx.stage;
      return stub.start({
        ...ctx,
        camera: stageCamera(ctx.camera, ctx.scene),
        borrowDie: () => meshBorrow(ctx.die?.mesh, stage),
      });
    },
  });
}

export const SCENES = Object.freeze(
  Object.fromEntries(Object.entries(SCENE_STUBS).map(([id, stub]) => [id, sceneModule(stub)])),
);

export const isScene = (id) => Object.hasOwn(SCENES, id);
