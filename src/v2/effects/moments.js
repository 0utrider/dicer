const BRIEF = ['pulse', 'shake', 'shock', 'dust'];
const ONCE_MS = 3000;
const played = new Map();

const animater = () => {
  const m = globalThis.game?.modules?.get('animater');
  return m?.active && typeof m.api?.moment === 'function' ? m.api : null;
};

function mapPoint(sfx) {
  try {
    const at = sfx.dicemesh.getWorldPosition(sfx.dicemesh.position.clone()).project(sfx.box.camera);
    const r = sfx.box.renderer.domElement.getBoundingClientRect();
    const b = canvas.app.view.getBoundingClientRect();
    return canvas.stage.toLocal({
      x: r.left - b.left + ((at.x + 1) / 2) * r.width,
      y: r.top - b.top + ((1 - at.y) / 2) * r.height,
    });
  } catch {
    return null;
  }
}

/** A rule's Animater moment: from the active GM's client, once per roll and rule. */
export function playMoment(rule, theme, sfx, now = performance.now()) {
  const m = rule.moment;
  if (!m || !globalThis.game?.user || game.users?.activeGM?.id !== game.user.id) return false;
  const key = `${theme.id}|${rule.id}`;
  if (now - (played.get(key) ?? -Infinity) < ONCE_MS) return false;
  const api = animater();
  if (!api) return false;
  played.set(key, now);
  const at = m.where === 'dice' ? mapPoint(sfx) : null;
  const token =
    m.where === 'token' ? game.messages?.get(sfx.options?._messageId)?.speaker?.token : null;
  api.moment({
    kind: m.kind,
    where: at ? 'point' : token ? 'tokens' : 'screen',
    ...(at && { x: at.x, y: at.y, radius: 2.5 * (canvas.grid?.size || 100) }),
    ...(token && { ids: [token] }),
    ...(m.colour && { colour: m.colour }),
    ...(m.strength !== undefined && { strength: m.strength }),
    ...(!BRIEF.includes(m.kind) && { ms: 1500, fade: 400 }),
    ...(m.heard !== undefined && { heard: m.heard }),
    ...(m.sound && { sound: m.sound }),
  });
  return true;
}
