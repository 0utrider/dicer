/**
 * Pure helpers of the appearance editor (no Foundry, no DOM): the layer stack's form <-> appearance
 * conversion, which sections show for a look, the look file / clipboard format, where a save goes
 * (and who may write there) and the debounced preview scheduler.
 *
 * The editor keeps the form, not the normalized appearance, as its state: normalizeAppearance
 * forces the inside to 'none' on a non-resin body, and switching resin -> metal -> resin must not
 * lose the nebula the user built.
 */
import { normalizeAppearance, EDGE_STEPS, STRIP_STYLES } from '../look/appearance.js';
import { ELEMENTS } from '../effects/elements.js';
import { DIE_TYPES } from '../themes/themes.js';
import { PRESET_COLORS } from '../look/body-colors.js';
import { upsertTheme, userThemeId, worldThemeId, mergeEdited } from './theme-form.js';

export const BODY_TYPES = ['opaque', 'resin', 'metal', 'marble', 'pearl', 'iridescent', 'gem', 'wood', 'stone', 'bone', 'jelly'];
export const FINISHES = ['polished', 'brushed', 'antique', 'patina', 'worn', 'mirror'];
// Literal copy of BODY_PRESETS (importing it would add an export to the world-start chunk; the unit
// test pins it to the real one).
export const BODY_PRESET_LISTS = {
  iridescent: ['chameleon', 'opal', 'dichroic'],
  gem: ['amethyst', 'malachite', 'obsidian', 'quartz'],
  wood: ['oak', 'walnut', 'cherry', 'ebony'],
  stone: ['granite', 'slate', 'sandstone', 'rock', 'brick'],
  bone: ['bone', 'ivory', 'fossil'],
};
export const INTERIOR_TYPES = ['none', 'liquid', 'glitter', 'swirl', 'nebula', 'shape', 'foil', 'eye', 'botanical', 'smoke', 'fire', 'lava', 'storm', 'frost', 'cat-eyes'];
// Literal copy of the inclusion kinds (the unit test pins it to what normalisation accepts).
export const INCLUSION_LIST = ['flower', 'moss', 'butterfly'];
// Literal copy of the suspension layer kinds (the unit test pins it to what normalisation accepts).
export const EXTRA_LIST = ['none', 'foil', 'glitter', 'sand', 'bubbles'];
// Literal copy of the cat eyes' coats and their colours (the unit test pins them to CAT_COATS).
export const COAT_COLORS = {
  fur: ['#08080b', '#34343f', '#000000'],
  mist: ['#0b0a2a', '#4a3f94', '#dfe6ff'],
  stripes: ['#5a1f8f', '#e0409a', '#000000'],
  lapis: ['#0c1f6a', '#2450b8', '#e8b83e'],
  face: ['#e08a35', '#a9521a', '#fff6ec'],
};
export const COAT_LIST = ['none', ...Object.keys(COAT_COLORS)];
export const SHAPES = ['star','heart', 'skull', 'sphere', 'sword', 'axe', 'shield', 'dragon', 'runes'];
// Literal lists (the unit test pins them to what normalisation accepts).
export const D4_SHAPES = ['classic', 'crystal'];
/** Each die type's shapes (dice-shapes ALT_SHAPES, the classic first; the unit test pins them). */
export const DIE_SHAPES = { d4: D4_SHAPES, d6: ['classic', 'bullet'], d8: ['classic', 'crystal'], d10: ['classic', 'crystal'] };
export const COIN_CHOICES = ['numbers', 'heads-tails', 'sun-moon'];
export const FILLS = ['paint', 'gold', 'silver', 'enamel', 'outline', 'holo', 'glow'];
export const RELIEFS = ['engraved', 'raised'];
// A literal list, not ICON_IDS: importing that name would add an export to the world-start chunk
// (the unit test pins this list to what normalisation accepts).
export const ICON_CHOICES = ['none', 'starburst', 'crown', 'skull', 'broken-shield', 'heart', 'flame', 'dicer'];
// Literal, like ICON_CHOICES (the unit test pins it to FONT_IDS_BUILTIN).
const BUILTIN_FONTS = ['serif', 'sans', 'blackletter', 'norse', 'uncial', 'scifi', 'handwritten', 'deco'];
export const FONT_KINDS = [...BUILTIN_FONTS, 'css', 'file'];
export { EDGE_STEPS, STRIP_STYLES };
/** Fonts most computers have, offered as suggestions for "a font on this computer". */
export const FONT_SUGGESTIONS = ['Georgia', 'Impact', 'Palatino Linotype', 'Trebuchet MS', 'Verdana', 'Courier New', 'Times New Roman'];
export const LOOK_KIND = 'dicer-look';
/** Body types with a second colour (marble veins, pearl sheen...). Resin has none: its shader never reads it. */
const TWO_TONE = ['marble', 'pearl', 'iridescent', 'gem', 'wood', 'stone', 'bone', 'jelly'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const plain = (v) => JSON.parse(JSON.stringify(v));

function fontParts(font) {
  if (BUILTIN_FONTS.includes(font)) return { fontKind: font, fontFamily: '', fontFile: '' };
  if (typeof font === 'string' && font.startsWith('css:')) return { fontKind: 'css', fontFamily: font.slice(4), fontFile: '' };
  if (typeof font === 'string' && font.startsWith('file:')) return { fontKind: 'file', fontFamily: '', fontFile: font.slice(5) };
  return { fontKind: 'serif', fontFamily: '', fontFile: '' };
}

/** The font id a form names ('serif' | 'sans' | 'css:<family>' | 'file:<path>'), not yet validated. */
export function fontIdOf(numbers = {}) {
  const kind = numbers.fontKind;
  if (BUILTIN_FONTS.includes(kind)) return kind;
  if (kind === 'css') return `css:${String(numbers.fontFamily ?? '').trim()}`;
  if (kind === 'file') return `file:${String(numbers.fontFile ?? '').trim()}`;
  return 'serif';
}

/** A look (any shape: normalized on the way in) as the editor's form. */
export function formFromAppearance(raw) {
  const a = normalizeAppearance(raw);
  // The stored inside survives a non-resin body (normalizeAppearance hides it): read it raw.
  const rawInside = isObj(raw) && isObj(raw.interior) ? normalizeAppearance({ body: { type: 'resin' }, interior: raw.interior }).interior : a.interior;
  const inside = a.body.type === 'resin' ? a.interior : rawInside;
  return {
    body: { ...a.body, streaks: a.body.streaks !== false },
    interior: { type: inside.type, color1: inside.colors[0], color2: inside.colors[1], density: inside.density,
      shape: inside.shape,
      inclusion: inside.inclusion,
      bubble: inside.bubble,
      sand: inside.sand,
      motion: inside.motion,
      extra: inside.extra,
      extraColor: inside.extraColor,
      extraDensity: inside.extraDensity,
      ...(inside.coat && { coat: inside.coat, coat1: inside.coatColors[0], coat2: inside.coatColors[1], coat3: inside.coatColors[2] }),
    },
    numbers: {
      fill: a.numbers.fill,
      relief: a.numbers.relief,
      critIcon: a.numbers.icons.crit ?? 'none',
      fumbleIcon: a.numbers.icons.fumble ?? 'none',
      color: a.numbers.color,
      contrast: a.numbers.contrast,
      inkGlow: a.numbers.inkGlow,
      depth: a.numbers.depth,
      pips: a.numbers.pips,
      hidden: a.numbers.hidden === true,
      coin: a.numbers.coin,
      size: a.numbers.size,
      weight: a.numbers.weight,
      minContrast: a.numbers.minContrast ?? 0,
      offsetY: a.numbers.offsetY,
      // the outline: a switch, its colour (black until one is picked) and width
      outlineOn: !!a.numbers.outline,
      outline: a.numbers.outline ?? '#000000',
      outlineWidth: a.numbers.outlineWidth ?? 0.8,
      ...fontParts(a.numbers.font),
    },
    edges: { radius: a.edges.radius, strip: a.edges.strip.style, stripColor: a.edges.strip.color, stripStrength: a.edges.strip.strength },
    shapes: Object.fromEntries(Object.keys(DIE_SHAPES).map((t) => [t, a.shapes[t] ?? 'classic'])),
    glow: { ...a.glow },
    faces: plain(a.faces ?? {}),
    facesTint: a.facesTint === true,
    // the body image: always in the form (src '' is none), so its controls keep their values
    bodyImage: { ...BODY_IMAGE_FORM, ...a.bodyImage },
    // the look's light on the table and its own trail ('auto': its inside and damage type decide)
    fx: { light: a.light !== false, trail: a.trail?.element ?? 'auto', trailColors: a.trail?.colors ? [...a.trail.colors] : null },
    // an add-on's material hook: no control, carried through so a save keeps it
    material: a.material ?? null,
  };
}

/** Trail picks in the editor: the look's inside and damage type decide, none, or one element. */
export const TRAIL_CHOICES = ['auto', 'none', ...ELEMENTS];

/** The body image fields of a form without one (normalizeAppearance's defaults). */
const BODY_IMAGE_FORM = Object.freeze({ src: '', mode: 'wrap', scale: 1, rotation: 0, blend: 1, tint: false });

/** `form` with face `value` of die `type` showing image `url` ('' or null: its number again). A new form. */
export function setFaceImage(form, type, value, url) {
  const out = plain(form);
  const faces = isObj(out.faces) ? out.faces : {};
  const m = { ...(isObj(faces[type]) ? faces[type] : {}) };
  if (url) m[value] = String(url);
  else delete m[value];
  if (Object.keys(m).length) faces[type] = m;
  else delete faces[type];
  out.faces = faces;
  return out;
}

const n = (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);

/** The form as a normalized appearance (form values may be strings, as inputs give them). */
export function appearanceFromForm(form) {
  const f = isObj(form) ? form : {};
  const b = isObj(f.body) ? f.body : {};
  const i = isObj(f.interior) ? f.interior : {};
  const num = isObj(f.numbers) ? f.numbers : {};
  const e = isObj(f.edges) ? f.edges : {};
  const g = isObj(f.glow) ? f.glow : {};
  const fx = isObj(f.fx) ? f.fx : {};
  return normalizeAppearance({
    body: { type: b.type, color: b.color, color2: b.color2, finish: b.finish, roughness: n(b.roughness), preset: b.preset, streaks: b.streaks },
    interior: { type: i.type, colors: [i.color1, i.color2], density: n(i.density), shape: i.shape, inclusion: i.inclusion, bubble: i.bubble, sand: i.sand,
      motion: i.motion, extra: i.extra, extraColor: i.extraColor, extraDensity: n(i.extraDensity), coat: i.coat, coatColors: [i.coat1, i.coat2, i.coat3] },
    numbers: {
      fill: num.fill,
      relief: num.relief,
      icons: { crit: num.critIcon, fumble: num.fumbleIcon },
      color: num.color,
      contrast: num.contrast !== false,
      inkGlow: n(num.inkGlow),
      depth: n(num.depth),
      font: fontIdOf(num),
      pips: num.pips === true,
      hidden: num.hidden === true,
      coin: num.coin,
      size: n(num.size),
      weight: n(num.weight),
      minContrast: n(num.minContrast),
      offsetY: n(num.offsetY),
      outline: num.outlineOn === true ? num.outline : null,
      outlineWidth: n(num.outlineWidth),
    },
    edges: { radius: n(e.radius), strip: { style: e.strip, color: e.stripColor, strength: n(e.stripStrength) } },
    shapes: isObj(f.shapes) ? Object.fromEntries(Object.keys(DIE_SHAPES).map((t) => [t, f.shapes[t]])) : {},
    glow: { color: g.color, intensity: n(g.intensity) },
    faces: f.faces,
    facesTint: f.facesTint === true,
    bodyImage: isObj(f.bodyImage)
      ? { ...f.bodyImage, scale: n(f.bodyImage.scale), rotation: n(f.bodyImage.rotation), blend: n(f.bodyImage.blend), tint: f.bodyImage.tint === true }
      : undefined,
    material: f.material ?? undefined,
    light: fx.light !== false,
    trail: fx.trail && fx.trail !== 'auto' ? { element: fx.trail, colors: fx.trailColors ?? undefined } : undefined,
  });
}

/** True when the outline switch is on but its colour is not a #rrggbb: no outline is drawn until it is. */
export function outlineInvalid(form) {
  const n = form?.numbers;
  return n?.outlineOn === true && !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(n.outline ?? '').trim());
}

/** True when the form names a computer font / font file that is not a usable id (it would fall back to the serif). */
export function fontInvalid(form) {
  const id = fontIdOf(form?.numbers);
  if (BUILTIN_FONTS.includes(id)) return false;
  return appearanceFromForm(form).numbers.font !== id;
}

/** Which parts of the layer stack show for this look (an appearance or an editor form). */
export function visibleSections(look) {
  const body = look?.body?.type;
  const inside = look?.interior?.type;
  const fill = look?.numbers?.fill;
  const kind = look?.numbers?.fontKind ?? fontParts(look?.numbers?.font).fontKind;
  const resin = body === 'resin';
  const hasInside = resin && inside !== 'none' && INTERIOR_TYPES.includes(inside);
  const radius = Number(look?.edges?.radius) || 0;
  // a form names the style as edges.strip, an appearance as edges.strip.style
  const stripStyle = typeof look?.edges?.strip === 'string' ? look.edges.strip : look?.edges?.strip?.style;
  return {
    inside: resin,
    insideDetails: hasInside,
    insideShape: resin && inside === 'shape',
    inclusion: resin && inside === 'botanical',
    liquidOptions: resin && inside === 'liquid',
    irisLabel: resin && inside === 'eye',
    // the living-inside toggle and the suspension layer: any inside of a resin body
    insideMotion: hasInside,
    extraLayer: hasInside,
    coat: hasInside && look?.interior?.type === 'cat-eyes',
    coatColors: hasInside && look?.interior?.type === 'cat-eyes' && !!look.interior.coat,
    extraDetails: hasInside && EXTRA_LIST.indexOf(look?.interior?.extra) > 0,
    // the aged metal finishes' verdigris / grime colour is the second colour
    color2: TWO_TONE.includes(body) || (body === 'metal' && (look?.body?.finish === 'patina' || look?.body?.finish === 'worn')),
    finish: body === 'metal',
    preset: Object.hasOwn(BODY_PRESET_LISTS, body),
    // Dichroic glass draws thin layer lines; this switch turns them off
    layerLines: body === 'iridescent' && look?.body?.preset === 'dichroic',
    // edge strips need rounded edges (a sharp die has no edge to paint)
    strip: radius > 0,
    stripDetails: radius > 0 && stripStyle !== undefined && stripStyle !== 'body',
    inkGlow: fill === 'glow',
    // the outline's colour and width show while its switch is on
    // (a form's switch wins; a bare appearance has an outline when it names a colour)
    outlineOptions: look?.numbers?.outlineOn === undefined ? typeof look?.numbers?.outline === 'string' && look.numbers.outline !== '' : look.numbers.outlineOn === true,
    fontFamily: kind === 'css',
    fontFile: kind === 'file',
  };
}

/**
 * The number colour a metal fill starts from. Gold and silver are the same metal finish tinted by
 * the number colour (its picker tints the metal any colour), so picking a metal sets its colour.
 */
export const METAL_FILL_COLORS = Object.freeze({ gold: '#e2b04a', silver: '#d8dde6' });

/** Sets one dotted path ('body.color') of a form copy; numeric fields become numbers. */
export function setField(form, path, value) {
  const out = plain(form);
  // A number colour picked by hand is kept as picked (its readability toggle turns off).
  if (path === 'numbers.color') out.numbers = { ...(isObj(out.numbers) ? out.numbers : {}), contrast: false };
  // Asking for a minimum contrast turns readability back on (it does nothing while off).
  if (path === 'numbers.minContrast' && Number(value) >= 1.5) out.numbers = { ...(isObj(out.numbers) ? out.numbers : {}), contrast: true };
  // Only a change of fill sets the colour: re-picking the same metal keeps a saved look's tint.
  if (path === 'numbers.fill' && Object.hasOwn(METAL_FILL_COLORS, value) && out.numbers?.fill !== value) {
    out.numbers = { ...(isObj(out.numbers) ? out.numbers : {}), color: METAL_FILL_COLORS[value] };
  }
  // A new body type starts from its first preset; a preset (and the aged finishes) apply their colours.
  // Only a change applies them: re-picking keeps what the user edited.
  if (path === 'body.type' && out.body?.type !== value) {
    const first = BODY_PRESET_LISTS[value]?.[0] ?? null;
    out.body = { ...(isObj(out.body) ? out.body : {}), preset: first, ...(first ? PRESET_COLORS[first] : {}) };
  } else if (
    path === 'body.preset' &&
    Object.values(BODY_PRESET_LISTS).some((l) => l.includes(value)) &&
    out.body?.preset !== value
  ) {
    out.body = { ...(isObj(out.body) ? out.body : {}), ...PRESET_COLORS[value] };
  } else if (path === 'body.finish' && (value === 'patina' || value === 'worn') && out.body?.finish !== value) {
    out.body = { ...(isObj(out.body) ? out.body : {}), ...PRESET_COLORS[value] };
  }
  if (path === 'interior.coat' && COAT_COLORS[value] && out.interior?.coat !== value) {
    const [coat1, coat2, coat3] = COAT_COLORS[value];
    out.interior = { ...(isObj(out.interior) ? out.interior : {}), coat1, coat2, coat3 };
  }
  // a theme's trail colours belong to its element: another pick drops them
  if (path === 'fx.trail' && out.fx?.trail !== value) out.fx = { ...(isObj(out.fx) ? out.fx : {}), trailColors: null };
  const parts = String(path).split('.');
  const NUMERIC = ['roughness', 'density', 'depth', 'radius', 'intensity', 'stripStrength', 'size', 'weight', 'offsetY', 'outlineWidth', 'minContrast', 'inkGlow', 'extraDensity', 'scale', 'rotation', 'blend'];
  let o = out;
  for (const p of parts.slice(0, -1)) {
    if (!isObj(o[p])) o[p] = {};
    o = o[p];
  }
  const key = parts.at(-1);
  o[key] = NUMERIC.includes(key) && value !== '' && value !== null ? Number(value) : value;
  return out;
}

// --- per die type ------------------------------------------------------------------------------
/** The forms map with an override for `type` (a copy of the default when it has none). */
export function addOverride(forms, type) {
  if (!DIE_TYPES.includes(type) || forms[type]) return forms;
  return { ...forms, [type]: plain(forms.default) };
}
/** The forms map without the override for `type` ("Same as default"). */
export function removeOverride(forms, type) {
  if (type === 'default' || !forms[type]) return forms;
  const { [type]: _gone, ...rest } = forms;
  return rest;
}
/**
 * forms -> { appearance, perType } of a theme. `base` (the theme being edited) supplies the per-type
 * looks of dice the editor has no tab for (d3, d5, d7, d14, d16, dF): they pass through unchanged.
 */
export function looksFromForms(forms, base = null) {
  const perType = {};
  if (isObj(base?.perType)) {
    for (const [t, look] of Object.entries(base.perType)) if (!DIE_TYPES.includes(t)) perType[t] = plain(look);
  }
  for (const t of DIE_TYPES) if (forms[t]) perType[t] = appearanceFromForm(forms[t]);
  return { appearance: appearanceFromForm(forms.default), perType };
}
/** A theme's looks as the editor's forms map. */
export function formsFromTheme(theme) {
  const forms = { default: formFromAppearance(theme?.appearance) };
  for (const t of DIE_TYPES) if (isObj(theme?.perType?.[t])) forms[t] = formFromAppearance(theme.perType[t]);
  return forms;
}

// --- look file / clipboard ---------------------------------------------------------------------
/** One appearance as the look file's (and the clipboard's) JSON text. */
export function exportLook(appearance) {
  return JSON.stringify({ kind: LOOK_KIND, version: 1, appearance: normalizeAppearance(appearance) }, null, 2);
}

const LAYERS = ['body', 'interior', 'numbers', 'edges', 'glow'];
const looksLikeAppearance = (o) => isObj(o) && (typeof o.body === 'string' || LAYERS.some((k) => isObj(o[k])));

/**
 * A look from JSON text: a look file, a theme (its default look) or a bare appearance. Anything
 * else is rejected: { error } instead of { appearance }.
 */
export function parseLook(text) {
  let data;
  try {
    data = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    return { error: 'json' };
  }
  const candidate = isObj(data) && isObj(data.appearance) ? data.appearance : data;
  if (!looksLikeAppearance(candidate)) return { error: 'shape' };
  return { appearance: normalizeAppearance(candidate) };
}

// --- saving ------------------------------------------------------------------------------------
const storedIds = (list) => list.map((t) => (isObj(t) ? t.id : undefined)).filter(Boolean);

/**
 * Where a save goes. mode 'mine' = a new theme in My themes, 'world' = a new world theme (GM only),
 * 'update' = the edited theme in place (own user theme, or a world theme for the GM). Lists of the
 * wrong shape (null) are never written. Unreadable entries are kept (upsert by id).
 * @returns {{ok: true, scope: 'user'|'world', id: string, list: object[]} | {ok: false, reason: string}}
 */
export function planSave({ mode, theme, originalId = null, isGM = false, userId, userList, worldList }) {
  const name = String(theme?.name ?? '').trim();
  if (!name) return { ok: false, reason: 'name' };
  const raw = { ...plain(theme), name };
  delete raw.source;
  if (mode === 'mine') {
    if (!Array.isArray(userList)) return { ok: false, reason: 'unreadable' };
    const id = userThemeId(userId, name, storedIds(userList));
    return { ok: true, scope: 'user', id, list: upsertTheme(userList, { ...raw, id }) };
  }
  if (mode === 'world') {
    if (!isGM) return { ok: false, reason: 'gm-only' };
    if (!Array.isArray(worldList)) return { ok: false, reason: 'unreadable' };
    const id = worldThemeId(name, storedIds(worldList));
    return { ok: true, scope: 'world', id, list: upsertTheme(worldList, { ...raw, id }) };
  }
  if (mode === 'update' && typeof originalId === 'string') {
    const world = originalId.startsWith('world.');
    const mine = originalId.startsWith(`user.${userId}.`);
    if (world && !isGM) return { ok: false, reason: 'gm-only' };
    if (!world && !mine) return { ok: false, reason: 'not-yours' };
    const list = world ? worldList : userList;
    if (!Array.isArray(list)) return { ok: false, reason: 'unreadable' };
    const stored = list.find((t) => isObj(t) && t.id === originalId);
    return { ok: true, scope: world ? 'world' : 'user', id: originalId, list: upsertTheme(list, mergeEdited(stored, { ...raw, id: originalId })) };
  }
  return { ok: false, reason: 'mode' };
}

/** Whether the user may update a theme of this id in place. */
export function canUpdate(themeId, { isGM = false, userId } = {}) {
  if (typeof themeId !== 'string') return false;
  if (themeId.startsWith('world.')) return isGM;
  return themeId.startsWith(`user.${userId}.`);
}

// --- preview scheduling ------------------------------------------------------------------------
/**
 * Debounces preview renders: the latest value is rendered `delay` ms after the last change, one
 * render is in flight at a time, and a change during a render queues exactly one more with the
 * latest value (latest wins).
 */
export function createPreviewScheduler(render, { delay = 80, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer = null;
  let latest;
  let dirty = false;
  let inflight = false;
  let closed = false;

  async function run() {
    if (closed || !dirty) return;
    if (inflight) return; // the running render picks the latest value up when it ends
    inflight = true;
    dirty = false;
    try {
      await render(latest);
    } catch {
      /* a failed preview frame never blocks the next */
    } finally {
      inflight = false;
      if (dirty && !timer) run();
    }
  }

  return {
    schedule(value) {
      if (closed) return;
      latest = value;
      dirty = true;
      if (timer) clearTimer(timer);
      timer = setTimer(() => {
        timer = null;
        run();
      }, delay);
    },
    /** Renders the pending value now (no wait). */
    flush() {
      if (timer) clearTimer(timer);
      timer = null;
      return run();
    },
    cancel() {
      closed = true;
      if (timer) clearTimer(timer);
      timer = null;
    },
    get pending() {
      return dirty;
    },
  };
}
