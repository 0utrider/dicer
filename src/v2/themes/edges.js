import { GROUP, MODULE_ID } from '../sounds/register.js';
import { forgetLooks } from './dsn-look.js';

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

export const ROUNDED_SOURCE = `modules/${MODULE_ID}/assets/meshes/dice-so-nice/rounded.json`;

const route = (path) => globalThis.foundry?.utils?.getRoute?.(path) ?? `/${path}`;

export async function loadRounded(path = ROUNDED_SOURCE) {
  const res = await fetch(route(path));
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return (await res.json()).meshes;
}

const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer;

export function decodeMesh({ position, normal, uv, index, layout }) {
  return {
    position: new Float32Array(bytes(position)),
    normal: new Float32Array(bytes(normal)),
    uv: Float32Array.from(new Uint16Array(bytes(uv)), (v) => v / 65535),
    index: new Uint16Array(bytes(index)),
    layout,
  };
}

export function edgeMeshesOf(meshes) {
  const out = [];
  for (const [shape, data] of Object.entries(meshes ?? {})) {
    const base = decodeMesh(data);
    for (const { name, ratio } of EDGE_MESHES) {
      const position = base.position.slice();
      reround(position, base.normal, ratio);
      out.push({ ...base, name, shape, position });
    }
  }
  return out;
}

export function registerEdgeMeshes(
  dice3d,
  DiceSystem,
  {
    localize = (k) => globalThis.game?.i18n?.localize(k) ?? k,
    group = GROUP,
    load = loadRounded,
    forget = forgetLooks,
  } = {},
) {
  if (typeof dice3d?.addDiceMesh !== 'function') return { keys: [], ready: Promise.resolve([]) };
  const systems = [];
  for (const { key, name } of EDGE_MESHES) {
    if (made.has(key)) continue;
    const system = new DiceSystem(
      `dicer-edges-${key}`,
      `${localize('DICER.V2.Edges')}: ${localize(`DICER.Appearance.Edge.${NAMES[key]}`)}`,
      'default',
      group,
    );
    system.setMesh?.(name);
    dice3d.addSystem(system);
    made.add(key);
    systems.push(system);
  }
  const keys = [...made];
  const ready = Promise.resolve()
    .then(load)
    .then((meshes) => {
      const list = edgeMeshesOf(meshes);
      if (!list.length) throw new Error('no mesh');
      for (const mesh of list) dice3d.addDiceMesh(mesh);
      return keys;
    })
    .catch((err) => {
      console.error('dicer: cannot make the rounded edges, the dice keep the rounded die', err);
      made.clear();
      for (const system of systems) system.setMesh?.('rounded');
      forget();
      return [];
    });
  return { keys, ready };
}
