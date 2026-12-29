/**
 * Cat eyes inside: a pair of slit-pupilled eyes hanging in the resin, always level and always
 * looking at the viewer however the die rolls. Only the opening between the lids is drawn: no
 * face, no eyeball, so in a dark body they watch from nowhere.
 *
 * Geometry (canonical interior frame): two spheres either side of the centre, each tested exactly
 * against the march segment (as eye.js). The frame comes from the camera, not from the die
 * (CAT_SETUP, run once before the march, which also straightens the ray: refracted, the eyes
 * break at every facet edge and a d4 lying point up shows a pair on each of its faces): dcCaF from the die's centre to the camera, dcCaR the
 * screen's right, dcCaU the screen's up. On the front of a sphere the almond opening is cut
 * between two lid curves, leaning so the outer corners sit higher.
 *
 * - colors[0] the iris: lighter and yellower round the pupil, darker at the rim, fine radial fibres;
 *   partly lit from within, like eyeshine. colors[1] the lid line round the opening;
 * - interior.coat (CAT_COATS): fur, mist, stripes, lapis or a cat's face, drawn over the whole die
 *   behind the eyes. The face stays level with them, the others turn with the die;
 * - density: how wide the resting slit is;
 * - uCatLid closes the lids (a shut eye leaves its lid line), uCatPupil widens the pupil. Both are
 *   stepped by cat-eyes-motion.js and stay 0 with motion off.
 */
import { Color } from 'three';
import { CAT_COATS } from '../../../look/appearance.js';
import { brighten } from './live.js';

export const USES_NOISE = true; // dcNoise3

export const CAT = Object.freeze({
  /** sphere radius, half the distance between the eyes (a number at the centre of the top face
   * sits between them) and how far they sit forward */
  radius: 0.23,
  apart: 0.29,
  forward: 0.16,
  /** lean of the opening, radians */
  lean: 0.2,
  /** the whole pair's size in a d4, whose body is slimmer than the march sphere (uCatFit; 1 elsewhere) */
  d4: 0.62,
});

const f = (x) => x.toFixed(4);

/** Run once per fragment before the march: the straight line of sight, the viewer's frame in the die's canonical space, then the coat. */
export const CAT_SETUP = [
  // a coin's frame is squashed flat, which bends the eyes: they get an even one there, entered from outside it
  'if ( uCatCoin > 0.5 ) { dcIs = vec3( dcIs.x ); dcIo = vLocalPos * dcIs; }',
  'dcIdv = normalize( vLocalPos - vLocalCam ) * dcIs;',
  'dcIrd = dcIdv / ( dcIdl = length( dcIdv ) );',
  'if ( uCatCoin > 0.5 ) { dcIo -= dcIrd * 2.0; dcIdl = 1000.0; }',
  'dcCaF = normalize( vLocalCam * dcIs );',
  'dcCaU = normalize( cross( dcCaF, transpose( dcRm ) * vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] ) * dcIs ) );',
  'dcCaR = cross( dcCaU, dcCaF );',
  'if ( uCatCoat > 0.5 ) {\n#ifdef DC_ENV\ndcRefracted = dcCaCoatAt( dcIo, dcIrd, dcRup * envMapIntensity );\n#else\ndcRefracted = dcCaCoatAt( dcIo, dcIrd, dcRup );\n#endif\n}',
];

const BODY = /* glsl */ `
uniform float uCatLid;
uniform float uCatPupil;
uniform float uCatFit;
vec3 dcCaF;
vec3 dcCaU;
vec3 dcCaR;
#define DC_CA_R ${f(CAT.radius)}
// the iris at q (the opening's plane, 1 = the iris rim), its pupil and fibres
vec3 dcCaIris( vec2 q ) {
	float rho = length( q );
	vec2 dir = q / max( rho, 1e-4 );
	// the pupil: two arcs meeting in points, rounder as it opens
	float open = clamp( uCatPupil, 0.0, 1.0 );
	float pw = mix( mix( 0.07, 0.24, uInteriorDensity ), 0.56, open );
	float ph = mix( 0.8, 0.72, open );
	float along = min( abs( q.y ) / ph, 1.0 );
	float edge = abs( q.x ) - pw * mix( 1.0 - along * along, sqrt( 1.0 - along * along ), open );
	float fib = 0.6 * dcNoise3( vec3( dir * 13.0, rho * 1.8 ) ) + 0.4 * dcNoise3( vec3( dir * 31.0, rho * 3.0 + 7.0 ) );
	vec3 base = uInteriorColors[ 0 ];
	vec3 inner = min( base * vec3( 1.7, 1.12, 0.7 ) + vec3( 0.16, 0.12, 0.0 ), vec3( 1.0 ) );
	vec3 col = mix( inner, base, smoothstep( 0.0, 0.42, edge ) );
	col = mix( col, base * vec3( 0.12, 0.34, 0.3 ), smoothstep( 0.5, 1.05, rho ) );
	col *= 0.55 + 0.9 * fib;
	return mix( vec3( 0.004 ), col, smoothstep( - 0.015, 0.03, edge ) );
}
// one eye (side - 1 left, + 1 right) where the ray meets its sphere at s (unit)
vec4 dcCaEye( vec3 s, vec3 rd, float side ) {
	vec2 e = vec2( dot( s, dcCaR ) * side, dot( s, dcCaU ) ); // x towards the outer corner
	vec2 up = e;
	e = mat2( ${f(Math.cos(CAT.lean))}, ${f(-Math.sin(CAT.lean))}, ${f(Math.sin(CAT.lean))}, ${f(Math.cos(CAT.lean))} ) * e;
	float x = e.x / 0.9;
	float arc = max( 1.0 - x * x, 0.0 );
	float hi = 0.6 * arc * ( 1.0 - 0.22 * x );
	float lo = - 0.5 * arc * ( 1.0 + 0.25 * x );
	float shut = - 0.2 * arc; // where the lids meet
	float lid = clamp( uCatLid, 0.0, 1.0 );
	hi = mix( hi, shut, lid );
	lo = mix( lo, shut, lid );
	float inside = min( hi - e.y, e.y - lo );
	float ends = 1.0 - smoothstep( 0.94, 1.06, abs( x ) );
	float line = smoothstep( - 0.11, - 0.05, inside ) * ends;
	float eye = smoothstep( - 0.02, 0.03, inside ) * ends * ( 1.0 - smoothstep( 0.9, 1.0, lid ) );
	vec3 light = dcILight * 0.5 + 0.12;
	vec3 col = uInteriorColors[ 1 ] * light;
	if ( eye > 0.0 ) {
		// the iris lies under a clear cornea: it shifts a little against the lids with the view
		vec2 q = ( up + 0.16 * vec2( dot( rd, dcCaR ) * side, dot( rd, dcCaU ) ) ) / 0.7;
		vec3 iris = dcCaIris( q ) * ( dcILight * 0.55 + 0.55 );
		iris *= mix( 0.3, 1.0, smoothstep( 0.0, 0.3, hi - e.y ) ); // the upper lid's shadow
		// catchlights in the viewer's frame: the same spot in both eyes
		vec2 g = vec2( up.x * side, up.y );
		float spot = length( g - vec2( - 0.19, 0.2 ) );
		iris += 1.3 * ( 1.0 - smoothstep( 0.045, 0.085, spot ) ) + 0.18 * exp( - spot * spot * 60.0 );
		iris += 0.16 * exp( - dot( g - vec2( 0.2, - 0.24 ), g - vec2( 0.2, - 0.24 ) ) * 60.0 );
		col = mix( col, iris, eye );
	}
	return vec4( min( col, vec3( 1.0 ) ), 1.0 ) * max( line, eye );
}
uniform float uCatCoat;
uniform float uCatCoin;
uniform vec3 uCatA;
uniform vec3 uCatB;
uniform vec3 uCatC;
// fine hairs: noise stretched along one axis
float dcCaHair( vec3 q ) { return 0.6 * dcNoise3( q * vec3( 46.0, 7.0, 46.0 ) ) + 0.4 * dcNoise3( q * vec3( 90.0, 13.0, 90.0 ) + 4.0 ); }
// the coat, on the far side of the die behind the eyes. d: direction in the die's frame, v: the viewer's (right, up)
vec3 dcCaCoat( vec3 d, vec2 v ) {
	if ( uCatCoat < 1.5 ) { // short fur
		float h = dcCaHair( d );
		return mix( uCatA, uCatB, smoothstep( 0.35, 0.8, h ) );
	}
	if ( uCatCoat < 2.5 ) { // mist and stars
		float n = dcFbm3( d * 2.6 + 3.0, 3 );
		vec3 c = mix( uCatA, uCatB, smoothstep( 0.4, 0.68, n ) );
		vec3 cell = floor( d * 15.0 );
		float s = step( 0.955, dcHash13( cell + 2.0 ) );
		return c + uCatC * s * exp( - 26.0 * dot( fract( d * 15.0 ) - 0.5, fract( d * 15.0 ) - 0.5 ) ) * 1.6;
	}
	if ( uCatCoat < 3.5 ) { // bold stripes that turn with the die
		float w = d.y * 9.0 + 2.6 * dcNoise3( d * 2.6 ) + 1.1 * dcNoise3( d * 6.0 + 9.0 );
		float s = smoothstep( - 0.12, 0.3, sin( w * 1.9 ) );
		return mix( uCatA, uCatB, s ) * ( 0.72 + 0.5 * dcCaHair( d ) );
	}
	if ( uCatCoat < 4.5 ) { // lapis with gold veins and flecks
		float n = dcFbm3( d * 3.4 + 1.0, 3 );
		vec3 c = mix( uCatA, uCatB, smoothstep( 0.35, 0.7, n ) );
		float vein = 1.0 - smoothstep( 0.0, 0.028, abs( dcFbm3( d * 1.5 + 8.0, 3 ) - 0.5 ) );
		float fleck = smoothstep( 0.86, 0.92, dcNoise3( d * 24.0 ) );
		return mix( c, uCatC, clamp( vein + fleck, 0.0, 1.0 ) );
	}
	// ginger and white, level with the eyes: tabby marks on the brow, a white blaze and muzzle
	vec3 q = vec3( v.x, v.y, 0.3 );
	float h = dcCaHair( q );
	float wob = 0.07 * ( dcNoise3( q * 7.0 ) - 0.5 );
	float fan = v.x / ( 0.55 + 0.75 * max( v.y, 0.0 ) );
	float brow = smoothstep( 0.05, 0.4, sin( fan * 24.0 + 9.0 * wob ) ) * smoothstep( 0.18, 0.42, v.y );
	float cheek = smoothstep( 0.1, 0.5, sin( ( v.y - 0.45 * abs( v.x ) ) * 21.0 + 16.0 * wob ) ) * smoothstep( 0.52, 0.74, abs( v.x ) );
	vec3 c = mix( uCatA, uCatB, 0.85 * max( brow, cheek ) );
	float wide = mix( 0.085, 0.62, smoothstep( 0.08, - 0.42, v.y ) ) * ( 1.0 - smoothstep( 0.3, 0.72, v.y ) );
	float white = 1.0 - smoothstep( - 0.03, 0.05, abs( v.x ) + wob - wide );
	c = mix( c, uCatC, white );
	vec2 ns = vec2( abs( v.x ), v.y + 0.47 );
	float nose = min( 0.1 - ns.x - 0.9 * max( - ns.y, 0.0 ), 0.055 - ns.y );
	c = mix( c, vec3( 0.86, 0.36, 0.34 ), smoothstep( 0.0, 0.03, nose ) );
	return c * ( 0.74 + 0.46 * h );
}
// the coat where the line of sight leaves the die's sphere, lit from above
vec3 dcCaCoatAt( vec3 o, vec3 rd, vec3 light ) {
	float b = dot( o, rd );
	vec3 d = normalize( o + rd * ( - b + sqrt( max( b * b - dot( o, o ) + 1.0, 0.0 ) ) ) );
	return min( dcCaCoat( d * 1.5, 1.7 * vec2( dot( d, dcCaR ), dot( d, dcCaU ) ) ) * ( light * 0.65 + 0.3 ), vec3( 1.0 ) );
}
vec4 dcInterior( vec3 p, vec3 rd, float dt ) {
	vec4 acc = vec4( 0.0 );
	float r = DC_CA_R * uCatFit;
	for ( int i = 0; i < 2; i ++ ) {
		float side = i == 0 ? - 1.0 : 1.0;
		vec3 o = p - ( dcCaR * side * ${f(CAT.apart)} + dcCaF * ${f(CAT.forward)} ) * uCatFit;
		float b = dot( o, rd );
		float h = b * b - dot( o, o ) + r * r;
		if ( h <= 0.0 ) continue;
		float th = - b - sqrt( h );
		if ( th < 0.0 || th >= dt ) continue;
		vec3 s = ( o + rd * th ) / r;
		if ( dot( s, dcCaF ) <= 0.0 ) continue; // the back of the sphere is empty
		acc += ( 1.0 - acc.a ) * dcCaEye( s, rd, side );
	}
	return acc;
}
`;

/**
 * @param {boolean} [live] insideMotion: the inside flare brightens the eyes (live.js brighten)
 * @returns {{ body: string, uniforms: object, setup: string[] }}
 */
export function catEyesInside(a, live = false) {
  const { coat, coatColors = [] } = a?.interior ?? {};
  const col = (i) => ({ value: new Color(coatColors[i] ?? '#000000') });
  return {
    body: live ? brighten(BODY, 'Ca') : BODY,
    uniforms: { uCatLid: { value: 0 }, uCatPupil: { value: 0 }, uCatFit: { value: 1 }, uCatCoin: { value: 0 }, uCatCoat: { value: Object.keys(CAT_COATS).indexOf(coat) + 1 }, uCatA: col(0), uCatB: col(1), uCatC: col(2) },
    setup: CAT_SETUP,
  };
}
