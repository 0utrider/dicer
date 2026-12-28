import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { logDepthFragment, logDepthVertex } from '../../src/effects/log-depth.js';

const VERTEX = `varying vec2 vUv;
void main() {
	vUv = uv;
	if ( uv.x < 0.0 ) { gl_Position = vec4( 2.0 ); return; }
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;
const FRAGMENT = `varying vec2 vUv;
void main( void ) {
	if ( vUv.x > 1.0 ) discard;
	gl_FragColor = vec4( vUv, 0.0, 1.0 );
}`;

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith('.js') ? [path] : [];
  });
}

describe('log depth for Dicer shaders on Dice So Nice', () => {
  it('runs the vertex shader as it was, then writes log depth after it, early returns included', () => {
    const out = logDepthVertex(VERTEX);
    expect(out.startsWith('#include <common>\n#include <logdepthbuf_pars_vertex>\n')).toBe(true);
    expect(out).toContain('void dicerShaderMain() {\n\tvUv = uv;');
    expect(out).toMatch(
      /void main\(\) \{\n\tdicerShaderMain\(\);\n#include <logdepthbuf_vertex>\n\}\n$/,
    );
    expect(out.match(/void main\(/g)).toHaveLength(1);
  });

  it('writes log depth after the fragment shader, which may still discard', () => {
    const out = logDepthFragment(FRAGMENT);
    expect(out.startsWith('#include <logdepthbuf_pars_fragment>\n')).toBe(true);
    expect(out).toContain('void dicerShaderMain() {\n\tif ( vUv.x > 1.0 ) discard;');
    expect(out).toMatch(/dicerShaderMain\(\);\n#include <logdepthbuf_fragment>\n\}\n$/);
  });

  it('wraps a shader once, and refuses one without a single main', () => {
    const once = logDepthFragment(FRAGMENT);
    expect(logDepthFragment(once)).toBe(once);
    expect(() => logDepthVertex('void helper() {}')).toThrow(/found 0/);
    expect(() => logDepthVertex(`${VERTEX}\n${VERTEX}`)).toThrow(/found 2/);
  });

  it('every ShaderMaterial in Dicer passes both of its shaders through the wrapper', () => {
    const unwrapped = [];
    let materials = 0;
    for (const file of sources('src')) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/new THREE\.ShaderMaterial\(\{([\s\S]*?)\n\s*\}\)/g)) {
        materials++;
        const body = m[1];
        if (
          !/vertexShader: logDepthVertex\(/.test(body) ||
          !/fragmentShader: logDepthFragment\(/.test(body)
        )
          unwrapped.push(file);
      }
      expect(text, file).not.toMatch(/RawShaderMaterial/);
    }
    expect(materials).toBeGreaterThanOrEqual(13);
    expect(unwrapped).toEqual([]);
  });
});
