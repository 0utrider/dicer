import { GROUP } from '../sounds/register.js';

export const EDGE_MESHES = Object.freeze(
  [
    { radius: 0.25, key: 'crisp', name: 'dicer.edges-crisp', ratio: 4 / 7 },
    { radius: 0.75, key: 'round', name: 'dicer.edges-round', ratio: 9 / 7 },
    { radius: 1, key: 'very-round', name: 'dicer.edges-very-round', ratio: 11 / 7 },
  ].map(Object.freeze),
);
const NAMES = Object.freeze({ crisp: 'crisp', round: 'round', 'very-round': 'veryRound' });

const made = new Set();
const radiusOf = (a) => a?.edges?.radius ?? 0;
export const edgeVariant = (a) => {
  const v = EDGE_MESHES.find((m) => m.radius === radiusOf(a));
  return v && made.has(v.key) ? v : null;
};
export const edgeOf = (a) => edgeVariant(a)?.key ?? null;
export const edgeSystemId = (a) =>
  radiusOf(a) > 0 ? (edgeOf(a) ? `dicer-edges-${edgeOf(a)}` : 'rounded') : 'standard';
export const meshOf = ({ rounded = true, edge = null } = {}) =>
  rounded
    ? (EDGE_MESHES.find((v) => v.key === edge && made.has(v.key))?.name ?? 'rounded')
    : 'chamfered';
export const edgeSuffix = ({ rounded = true, edge = null } = {}) =>
  rounded ? (edge ? `-${edge}` : '') : '-sharp';
export const _resetEdges = () => made.clear();

const SAME = 0.9999;
const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

export function roundingOf(position, normal) {
  const count = position.length / 3;
  const dot = (i, v) =>
    position[i * 3] * v[0] + position[i * 3 + 1] * v[1] + position[i * 3 + 2] * v[2];
  const n = (i) => [normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]];
  let inradius = Infinity;
  for (let i = 0; i < count; i++) inradius = Math.min(inradius, dot(i, n(i)));
  if (!(inradius > 0)) return null;
  const tolerance = inradius * 1e-3;
  const faces = [];
  for (let i = 0; i < count; i++) {
    const v = n(i);
    if (dot(i, v) - inradius > tolerance) continue;
    if (!faces.some((f) => f[0] * v[0] + f[1] * v[1] + f[2] * v[2] > SAME)) faces.push(v);
  }
  if (faces.length < 4) return null;
  const guesses = [];
  for (let i = 0; i < count; i++) {
    const v = n(i);
    let best = null;
    let near = -2;
    for (const f of faces) {
      const d = f[0] * v[0] + f[1] * v[1] + f[2] * v[2];
      if (d > near) [near, best] = [d, f];
    }
    if (near > 0.99 || near < 0) continue;
    guesses.push((inradius - dot(i, best)) / (1 - near));
  }
  if (!guesses.length) return null;
  const rho = median(guesses);
  return rho > 0 && rho < inradius * 0.4 ? { inradius, rho } : null;
}

export function reround(position, normal, ratio) {
  const found = roundingOf(position, normal);
  if (!found) return false;
  const { inradius, rho } = found;
  const next = rho * ratio;
  const k = (inradius - next) / (inradius - rho);
  for (let i = 0; i < position.length; i++)
    position[i] = k * (position[i] - rho * normal[i]) + next * normal[i];
  return true;
}

export function registerEdgeMeshes(
  dice3d,
  DiceSystem,
  localize = (k) => globalThis.game?.i18n?.localize(k) ?? k,
  group = GROUP,
) {
  if (typeof dice3d?.addMeshVariant !== 'function') return [];
  const keys = [];
  for (const { key, name, ratio } of EDGE_MESHES) {
    if (made.has(key)) continue;
    const shapes = dice3d.addMeshVariant(name, 'rounded', (position, normal) => {
      reround(position, normal, ratio);
    });
    if (!shapes?.length) continue;
    made.add(key);
    const system = new DiceSystem(
      `dicer-edges-${key}`,
      `${localize('DICER.V2.Edges')}: ${localize(`DICER.Appearance.Edge.${NAMES[key]}`)}`,
      'default',
      group,
    );
    system.setMesh?.(name);
    dice3d.addSystem(system);
    keys.push(key);
  }
  return keys;
}
