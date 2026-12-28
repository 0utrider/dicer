import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DiceMaterial } from '../../tests/helpers/dsn-api.js';
import { FACE_FIT as V1_FACE_FIT } from '../../src/render/extras/body-image.js';
import { normalizeAppearance } from '../../src/look/appearance.js';
import {
  applyBodyImageSettings,
  bodyImageSettingsOf,
  cropOf,
  FACE_FIT,
  IMAGE_DEFAULTS,
} from '../../src/v2/materials/body-image.js';
import { bodyGlsl, createBodyMaterial, patchBodyShader } from '../../src/v2/materials/bodies.js';
import { settingDefaults } from '../../src/v2/materials/defaults.js';
import {
  createResinMaterial,
  lookOf,
  patchResinShader,
  resinGlsl,
} from '../../src/v2/materials/resin.js';
import { dsnLook } from '../../src/v2/themes/dsn-look.js';

const physical = () => ({
  uniforms: {},
  vertexShader: THREE.ShaderLib.physical.vertexShader,
  fragmentShader: THREE.ShaderLib.physical.fragmentShader,
});

const pictured = (bodyImage, body = { type: 'opaque' }) => normalizeAppearance({ body, bodyImage });

describe('v2 body images (Dicer 1 appearance.bodyImage)', () => {
  it('carries a look`s body image into its material settings', () => {
    const a = pictured({
      src: 'art/galaxy.webp',
      mode: 'face',
      scale: 1.5,
      rotation: 45,
      blend: 0.6,
      tint: true,
    });
    expect(dsnLook(a).materialSettings).toMatchObject({
      image: 'art/galaxy.webp',
      imageMode: 'face',
      imageScale: 150,
      imageRotation: 45,
      imageBlend: 60,
      imageTint: true,
    });
    const plain = dsnLook(normalizeAppearance({ body: { type: 'opaque' } })).materialSettings;
    expect(plain.image).toBeUndefined();
    expect(bodyImageSettingsOf({})).toEqual({});
  });

  it('offers the picture and its fit on every Dicer material, off by default', () => {
    const ids = ['image', 'imageMode', 'imageScale', 'imageRotation', 'imageBlend', 'imageTint'];
    for (const m of [
      createBodyMaterial(DiceMaterial, 'metal'),
      createResinMaterial(DiceMaterial, 'resin'),
      createResinMaterial(DiceMaterial, 'jelly'),
    ]) {
      const settings = m.settings.filter((s) => ids.includes(s.id));
      expect(settings.map((s) => s.id)).toEqual(ids);
      expect(settings[0].uniform).toBe('uDcBodyImage');
    }
    expect(settingDefaults('dicer.body-wood')).toMatchObject(IMAGE_DEFAULTS);
  });

  it('only compiles the picture into dice that have one', () => {
    const none = patchBodyShader(physical(), bodyGlsl('opaque'), {}).fragmentShader;
    const one = patchBodyShader(physical(), bodyGlsl('opaque'), { image: 'a.png' }).fragmentShader;
    expect(none).not.toContain('#define DICER_BODY_IMAGE');
    expect(one).toContain('#define DICER_BODY_IMAGE');
    expect(one).toContain('uniform sampler2D uDcBodyImage;');
    const at = (s) => one.indexOf(s);
    expect(at('vec4 dcTexel')).toBeLessThan(at('dcBodyPrint = uDcBodyImageMap.w'));
    expect(at('dcBodyPrint = uDcBodyImageMap.w')).toBeLessThan(
      at('mix( diffuseColor.rgb, dcTexel.rgb, dcMask )'),
    );
  });

  it('prints it on resin as a lit surface over the refraction', () => {
    const glsl = resinGlsl(lookOf('resin', {}));
    const f = patchResinShader(physical(), glsl, { image: 'a.png' }).fragmentShader;
    expect(f).toContain('#define DICER_BODY_IMAGE');
    expect(f.indexOf('#include <transmission_fragment>')).toBeLessThan(
      f.indexOf('reflectedLight.indirectDiffuse, dcBodyPrint'),
    );
  });

  it('sets the fit uniforms from the settings and the die', () => {
    const m = createBodyMaterial(DiceMaterial, 'opaque');
    const mat = { userData: { uniforms: {} } };
    for (const [k, v] of m._uniforms) mat.userData.uniforms[k] = { value: v?.clone?.() ?? v };
    applyBodyImageSettings(
      mat,
      {
        image: 'sheet.png#xywh=10,20,30,40',
        imageMode: 'face',
        imageScale: 200,
        imageRotation: 90,
        imageBlend: 50,
        imageTint: true,
      },
      'd8',
    );
    const u = mat.userData.uniforms;
    expect(u.uDcBodyImageMap.value.x).toBe(1);
    expect(u.uDcBodyImageMap.value.y).toBe(2);
    expect(u.uDcBodyImageMap.value.z).toBeCloseTo(Math.PI / 2);
    expect(u.uDcBodyImageMap.value.w).toBe(0.5);
    expect(u.uDcBodyImageCrop.value.toArray()).toEqual([10, 20, 30, 40]);
    expect(u.uDcBodyImageTint.value).toBe(1);
    expect(u.uDcBodyImageFit.value.toArray()).toEqual([FACE_FIT.d8[0], 0.5, FACE_FIT.d8[1]]);
    applyBodyImageSettings(mat, { image: 'a.png' }, 'd20');
    expect(u.uDcBodyImageMap.value.toArray()).toEqual([0, 1, 0, 1]);
    expect(cropOf('a.png')).toEqual([0, 0, 0, 0]);
  });

  it('fits a face picture as Dicer 1 did', () => {
    expect(FACE_FIT).toEqual(V1_FACE_FIT);
  });
});
