import { edgeOf, edgeSuffix, meshOf } from './edges.js';
import { ICON_IDS } from '../../look/appearance.js';
import { COIN_CHARS, COIN_PAIRS, PIP_CHARS } from '../../render/extras/glyphs.js';
import { GROUP } from '../sounds/register.js';
import { BUILTIN_THEMES } from '../../themes/themes.js';
import { FONTS, fontFamilyOf } from './fonts.js';

export const ICON_FONT = 'Dicer Icons';
export const iconChar = (id) => String.fromCharCode(0xe000 + ICON_IDS.indexOf(id));

export function iconsOf(a) {
  const i = a?.numbers?.icons ?? {};
  const crit = ICON_IDS.includes(i.crit) ? i.crit : null;
  const fumble = ICON_IDS.includes(i.fumble) ? i.fumble : null;
  return crit || fumble ? { crit, fumble } : null;
}

export const isRounded = (a) => (a?.edges?.radius ?? 0) > 0;
const edgesOf = (a) => (edgeOf(a) ? { rounded: isRounded(a), edge: edgeOf(a) } : { rounded: isRounded(a) });

const packFont = (a) => {
  const own = a?.numbers?.font;
  return Object.hasOwn(FONTS, own) || /^(file|css):/.test(own) ? own : 'serif';
};

export function iconPackOf(a) {
  const icons = iconsOf(a);
  if (!icons) return null;
  return { ...icons, ...(a.numbers.hidden && { only: true }), font: packFont(a), ...edgesOf(a) };
}

export function pipPackOf(a) {
  return a?.numbers?.pips === true ? { font: packFont(a), ...edgesOf(a) } : null;
}

export function coinPackOf(a) {
  const coin = a?.numbers?.coin;
  return Object.hasOwn(COIN_PAIRS, coin ?? '')
    ? { coin, font: packFont(a), ...edgesOf(a) }
    : null;
}

const fontSlug = (font) =>
  Object.hasOwn(FONTS, font) ? font : fontFamilyOf(font).replace(/[^A-Za-z0-9]+/g, '-');

/** A look with no numbers keeps its icons: its d20 comes from a system whose other faces are blank. */
const ONLY = 'dicer-icons-only-';
export const isIconOnly = (system) => typeof system === 'string' && system.startsWith(ONLY);
export const iconSystemId = ({ crit, fumble, only = false, font = 'serif', rounded = true, edge = null }) =>
  `${only ? ONLY : 'dicer-icons-'}${crit ?? 'none'}-${fumble ?? 'none'}-${fontSlug(font)}${edgeSuffix({ rounded, edge })}`;

export const iconPackFont = ({ font = 'serif' }) => `${fontFamilyOf(font)}, ${ICON_FONT}`;

export const pipSystemId = ({ font = 'serif', rounded = true, edge = null }) =>
  `dicer-pips-${fontSlug(font)}${edgeSuffix({ rounded, edge })}`;
export const coinSystemId = ({ coin, font = 'serif', rounded = true, edge = null }) =>
  `dicer-coin-${coin}-${fontSlug(font)}${edgeSuffix({ rounded, edge })}`;
export const PIP_FONT_SCALE = 2;
export const COIN_FONT_SCALE = 1.8;
export const pipLabels = () => [...PIP_CHARS];
export const coinLabels = ({ coin }) => COIN_PAIRS[coin].map((id) => COIN_CHARS[id]);

export function iconLabels({ crit, fumble, only = false }) {
  const labels = Array.from({ length: 20 }, (_, i) => (only ? '' : String(i + 1)));
  if (fumble) labels[0] = iconChar(fumble);
  if (crit) labels[19] = iconChar(crit);
  return labels;
}

export function iconCombos(themes = BUILTIN_THEMES) {
  const combos = new Map();
  for (const theme of themes)
    for (const a of [theme.appearance, ...Object.values(theme.perType ?? {})]) {
      const pack = iconPackOf(a);
      if (pack) combos.set(iconSystemId(pack), pack);
    }
  return [...combos.values()];
}

export function glyphCombos(themes = BUILTIN_THEMES) {
  const combos = new Map();
  for (const theme of themes)
    for (const a of [theme.appearance, ...Object.values(theme.perType ?? {})]) {
      const pips = pipPackOf(a);
      if (pips) combos.set(pipSystemId(pips), { kind: 'pips', ...pips });
      const coin = coinPackOf(a);
      if (coin) combos.set(coinSystemId(coin), { kind: 'coin', ...coin });
    }
  return [...combos.values()];
}

const registered = new WeakMap();

const fontName = (pack, localize) =>
  Object.hasOwn(FONTS, pack.font)
    ? localize(`DICER.Appearance.FontKind.${pack.font}`)
    : fontFamilyOf(pack.font).replace(/^Dicer x/, '');

/** Adds the dice systems whose d20 shows these themes' icons, each one once. */
export function registerIconSystems(
  dice3d,
  DiceSystem,
  themes = BUILTIN_THEMES,
  localize = (k) => globalThis.game?.i18n?.localize(k) ?? k,
) {
  const ids = [];
  const known = registered.get(dice3d) ?? new Set();
  registered.set(dice3d, known);
  for (const pack of iconCombos(themes)) {
    const id = iconSystemId(pack);
    if (known.has(id)) continue;
    known.add(id);
    const names = [pack.crit, pack.fumble]
      .filter(Boolean)
      .map((icon) => localize(`DICER.Appearance.Icon.${icon}`))
      .join(', ');
    const note = pack.only ? localize('DICER.Appearance.Numbers.Hidden') : fontName(pack, localize);
    const name = `${localize('DICER.V2.Icons')}: ${names} (${note})`;
    const system = new DiceSystem(id, name, 'default', GROUP);
    system.setMesh?.(meshOf(pack));
    dice3d.addSystem(system);
    dice3d.addDicePreset({
      type: 'd20',
      labels: iconLabels(pack),
      system: id,
      font: iconPackFont(pack),
    });
    ids.push(id);
  }
  for (const pack of glyphCombos(themes)) {
    const pips = pack.kind === 'pips';
    const id = pips ? pipSystemId(pack) : coinSystemId(pack);
    if (known.has(id)) continue;
    known.add(id);
    const kind = pips
      ? localize('DICER.Appearance.Numbers.Pips')
      : localize(`DICER.Appearance.Coin.${pack.coin}`);
    const system = new DiceSystem(id, `${kind} (${fontName(pack, localize)})`, 'default', GROUP);
    system.setMesh?.(meshOf(pack));
    dice3d.addSystem(system);
    dice3d.addDicePreset({
      type: pips ? 'd6' : 'd2',
      labels: pips ? pipLabels() : coinLabels(pack),
      fontScale: pips ? PIP_FONT_SCALE : COIN_FONT_SCALE,
      system: id,
      font: iconPackFont(pack),
    });
    ids.push(id);
  }
  return ids;
}
