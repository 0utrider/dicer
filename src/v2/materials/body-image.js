import { Vector3, Vector4 } from 'three';

export const IMAGE_MODES = Object.freeze(['wrap', 'face']);
export const IMAGE_DEFAULTS = Object.freeze({
  image: '',
  imageMode: 'wrap',
  imageScale: 100,
  imageRotation: 0,
  imageBlend: 100,
  imageTint: false,
});
export const FACE_FIT = Object.freeze({
  d4: [0.284, 0.567],
  d6: [0.489, 0.5],
  d8: [0.267, 0.537],
  d10: [0.269, 0.626],
  d12: [0.418, 0.521],
  d20: [0.288, 0.577],
});
const OTHER_FIT = [0.3, 0.5];
const XYWH = /#xywh=(\d+),(\d+),(\d+),(\d+)$/;

export const BODY_IMAGE_PARS = /* glsl */ `
#ifdef DICER_BODY_IMAGE
uniform sampler2D uDcBodyImage;
uniform vec4 uDcBodyImageMap;
uniform vec4 uDcBodyImageCrop;
uniform float uDcBodyImageTint;
uniform vec3 uDcBodyImageFit;
vec4 dcBodyImageAt( vec2 uv ) {
	float c = cos( uDcBodyImageMap.z );
	float s = sin( uDcBodyImageMap.z );
	vec2 dcUv = fract( mat2( c, - s, s, c ) * uv / uDcBodyImageMap.y + 0.5 );
	if ( uDcBodyImageCrop.z > 0.0 ) {
		vec2 dcTs = vec2( textureSize( uDcBodyImage, 0 ) );
		dcUv = vec2( uDcBodyImageCrop.x + dcUv.x * uDcBodyImageCrop.z, dcTs.y - uDcBodyImageCrop.y - ( 1.0 - dcUv.y ) * uDcBodyImageCrop.w ) / dcTs;
	}
	return sRGBTransferEOTF( texture2D( uDcBodyImage, dcUv ) );
}
#endif
`;

export const BODY_IMAGE_COLOR = /* glsl */ `
#ifdef DICER_BODY_IMAGE
	float dcBodyPrint = 0.0;
	{
		vec4 dcBi;
		if ( uDcBodyImageMap.x > 0.5 && dcFaceV > - 0.5 ) {
			vec3 dcBn = uDcFaces[ int( dcFaceV + 0.5 ) ];
			vec3 dcBt = normalize( cross( abs( dcBn.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ), dcBn ) );
			vec2 dcBq = vec2( dot( vLocalPos, dcBt ), dot( vLocalPos, cross( dcBn, dcBt ) ) ) / max( uDcFaceGeo.y, 1e-4 );
			dcBi = dcBodyImageAt( vec2( 0.0, 0.5 - uDcBodyImageFit.z ) + uDcBodyImageFit.x * dcBq );
		} else {
			vec3 dcBw = pow( abs( normalize( cross( dFdx( vLocalPos ), dFdy( vLocalPos ) ) ) ), vec3( 4.0 ) );
			dcBw /= dcBw.x + dcBw.y + dcBw.z + 1e-5;
			vec3 dcBp = vLocalPos * 0.5;
			dcBi = dcBodyImageAt( dcBp.yz ) * dcBw.x + dcBodyImageAt( dcBp.xz ) * dcBw.y + dcBodyImageAt( dcBp.xy ) * dcBw.z;
		}
		vec3 dcBc = uDcBodyImageTint > 0.5 ? dcBi.rgb * diffuseColor.rgb : dcBi.rgb;
		dcBodyPrint = uDcBodyImageMap.w * dcBi.a * ( 1.0 - dcMask );
		diffuseColor.rgb = mix( diffuseColor.rgb, dcBc, dcBodyPrint );
	}
#endif
`;

export const BODY_IMAGE_LIGHTING = /* glsl */ `
#ifdef DICER_BODY_IMAGE
	totalDiffuse = mix( totalDiffuse, reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, dcBodyPrint );
#endif
`;

export const hasBodyImage = (settings) =>
  typeof settings?.image === 'string' && settings.image.length > 0;

export const bodyImageDefines = (settings) => (hasBodyImage(settings) ? ['DICER_BODY_IMAGE'] : []);

export function addBodyImageUniforms(material) {
  material.addUniform('uDcBodyImageMap', new Vector4(0, 1, 0, 1));
  material.addUniform('uDcBodyImageCrop', new Vector4(0, 0, 0, 0));
  material.addUniform('uDcBodyImageTint', 0);
  material.addUniform('uDcBodyImageFit', new Vector3(OTHER_FIT[0], 0.5, OTHER_FIT[1]));
  return material;
}

export function addBodyImageSettings(material, L) {
  const d = IMAGE_DEFAULTS;
  material.addSettingSeparator({ name: L('BodyImage.Title') });
  material.addSettingFile({
    id: 'image',
    name: L('BodyImage.Pick'),
    defaultValue: d.image,
    uniform: 'uDcBodyImage',
  });
  material.addSettingSelect({
    id: 'imageMode',
    name: L('BodyImage.Title'),
    defaultValue: d.imageMode,
    options: Object.fromEntries(IMAGE_MODES.map((m) => [m, L(`BodyImage.Mode.${m}`)])),
  });
  for (const [id, key, min, max] of [
    ['imageScale', 'Scale', 25, 400],
    ['imageRotation', 'Rotation', 0, 360],
    ['imageBlend', 'Blend', 0, 100],
  ])
    material.addSettingRange({
      id,
      name: L(`BodyImage.${key}`),
      defaultValue: d[id],
      min,
      max,
      step: 1,
    });
  material.addSettingBoolean({
    id: 'imageTint',
    name: L('BodyImage.Tint'),
    defaultValue: d.imageTint,
  });
}

const num = (v, d) => (Number.isFinite(v) ? v : d);

export function cropOf(src) {
  const m = XYWH.exec(src ?? '');
  return m ? m.slice(1).map(Number) : [0, 0, 0, 0];
}

export function applyBodyImageSettings(mat, settings = {}, diceType = 'd20') {
  const u = mat.userData.uniforms;
  if (!u?.uDcBodyImageMap) return;
  const s = { ...IMAGE_DEFAULTS, ...settings };
  const face = s.imageMode === 'face';
  u.uDcBodyImageMap.value = new Vector4(
    face ? 1 : 0,
    Math.max(num(s.imageScale, 100), 1) / 100,
    (num(s.imageRotation, 0) * Math.PI) / 180,
    Math.min(Math.max(num(s.imageBlend, 100), 0), 100) / 100,
  );
  if (u.uDcBodyImageCrop) u.uDcBodyImageCrop.value = new Vector4(...cropOf(s.image));
  if (u.uDcBodyImageTint) u.uDcBodyImageTint.value = s.imageTint === true ? 1 : 0;
  const fit = FACE_FIT[diceType === 'd100' ? 'd10' : diceType] ?? OTHER_FIT;
  if (u.uDcBodyImageFit) u.uDcBodyImageFit.value = new Vector3(fit[0], 0.5, fit[1]);
}

export function bodyImageSettingsOf(a) {
  const b = a?.bodyImage;
  if (!b?.src) return {};
  return {
    image: b.src,
    imageMode: IMAGE_MODES.includes(b.mode) ? b.mode : 'wrap',
    imageScale: Math.round(num(b.scale, 1) * 100),
    imageRotation: Math.round(num(b.rotation, 0)),
    imageBlend: Math.round(num(b.blend, 1) * 100),
    imageTint: b.tint === true,
  };
}
