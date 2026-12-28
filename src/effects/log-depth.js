// Dice So Nice renders with a logarithmic depth buffer: a ShaderMaterial that leaves out three's
// log-depth chunks writes plain depth, which always reads as farther than the dice and table, so
// it is hidden wherever it overlaps them. These wrap a shader's main() with those chunks. Without a
// log-depth renderer (Dicer 1's own engine) the chunks compile to nothing.

const MAIN = /\bvoid\s+main\s*\(\s*(?:void\s*)?\)/g;
const WRAPPED = 'dicerShaderMain';

function wrap(source, pars, write) {
  if (source.includes(WRAPPED)) return source;
  const found = source.match(MAIN)?.length ?? 0;
  if (found !== 1) throw new Error(`dicer: a shader needs one main(), found ${found}`);
  return `${pars}\n${source.replace(MAIN, `void ${WRAPPED}()`)}\nvoid main() {\n\t${WRAPPED}();\n${write}\n}\n`;
}

export const logDepthVertex = (source) =>
  wrap(
    source,
    '#include <common>\n#include <logdepthbuf_pars_vertex>',
    '#include <logdepthbuf_vertex>',
  );

export const logDepthFragment = (source) =>
  wrap(source, '#include <logdepthbuf_pars_fragment>', '#include <logdepthbuf_fragment>');
