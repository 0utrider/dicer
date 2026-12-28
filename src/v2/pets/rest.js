export const REST_SPOTS = Object.freeze(['dice', 'placed']);
export const REST_GAP = 0.1;
const SLOT = 0.08;
const EDGE = 0.07;
const FAR_EDGE = 0.93;

const clamp = (v) => Math.min(FAR_EDGE, Math.max(EDGE, v));
const usable = (p) =>
  Number.isFinite(p?.x) && Number.isFinite(p?.z) && Math.abs(p.x) <= 1 && Math.abs(p.z) <= 1;

export const fromRestAt = (p) => ({ x: clamp((p.x + 1) / 2), y: clamp((p.z + 1) / 2) });
export const toRestAt = (spot) => ({ x: spot.x * 2 - 1, z: spot.y * 2 - 1 });

export function placedSpot(restAt, userId, index = 0) {
  const own = restAt?.pets?.[userId];
  if (usable(own)) return fromRestAt(own);
  if (!usable(restAt)) return null;
  const shared = fromRestAt(restAt);
  return { x: clamp(shared.x + SLOT * index), y: shared.y };
}

export function withPlaced(restAt, userId, spot) {
  const prev = restAt && typeof restAt === 'object' ? restAt : {};
  return { ...prev, pets: { ...(prev.pets ?? {}), [userId]: toRestAt(spot) } };
}

export function besideDice(points, from, gap = REST_GAP) {
  const at = points.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (!at.length) return null;
  const c = {
    x: at.reduce((sum, p) => sum + p.x, 0) / at.length,
    y: at.reduce((sum, p) => sum + p.y, 0) / at.length,
  };
  const spread = Math.max(...at.map((p) => Math.hypot(p.x - c.x, p.y - c.y)));
  let dx = (from?.x ?? c.x) - c.x;
  let dy = (from?.y ?? c.y) - c.y;
  const length = Math.hypot(dx, dy);
  if (length > 1e-6) {
    dx /= length;
    dy /= length;
  } else {
    dx = 0;
    dy = 1;
  }
  return { x: clamp(c.x + dx * (spread + gap)), y: clamp(c.y + dy * (spread + gap)) };
}

export function diceInArea(dice3d, meshes) {
  const points = [];
  for (const mesh of meshes) {
    try {
      const screen = dice3d?.getScreenPosition?.(mesh);
      const area = screen ? dice3d.getAreaPosition?.(screen) : null;
      if (area) points.push(area);
    } catch {
      continue;
    }
  }
  return points;
}
