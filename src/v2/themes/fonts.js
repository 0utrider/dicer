const MODULE = 'dicer';

export const FONTS = Object.freeze({
  serif: { family: 'Dicer Serif', file: 'DMSerifDisplay-Regular.woff' },
  sans: { family: 'Dicer Sans', file: 'InterBlack.woff2' },
  blackletter: { family: 'Dicer Blackletter', file: 'UnifrakturMaguntia-Book.ttf' },
  norse: { family: 'Dicer Norse', file: 'GermaniaOne-Regular.ttf' },
  uncial: { family: 'Dicer Uncial', file: 'UncialAntiqua-Regular.ttf' },
  scifi: { family: 'Dicer Scifi', file: 'Orbitron[wght].ttf' },
  handwritten: { family: 'Dicer Handwritten', file: 'Caveat[wght].ttf' },
  deco: { family: 'Dicer Deco', file: 'Limelight-Regular.ttf' },
});
export const ICONS = Object.freeze({ family: 'Dicer Icons', file: 'DicerIcons.otf' });

const slug = (text) => text.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** A font file's family name: the same on every client, and a word a canvas font string takes unquoted. */
export function fileFamily(path) {
  const parts = path.replace(/\.[^./]+$/, '').split('/');
  const short = parts[0] === 'modules' && parts.length > 2 ? [parts[1], parts.at(-1)] : parts;
  return `Dicer x${slug(short.join('-'))}`;
}

export function fontFamilyOf(id) {
  if (typeof id !== 'string') return 'auto';
  if (Object.hasOwn(FONTS, id)) return FONTS[id].family;
  if (id.startsWith('file:')) return fileFamily(id.slice(5));
  if (id.startsWith('css:')) return id.slice(4);
  return 'auto';
}

const defaultRoute = (path) => globalThis.foundry?.utils?.getRoute?.(path) ?? `/${path}`;
const fontUrl = (file, route) =>
  route(`modules/${MODULE}/assets/fonts/${encodeURIComponent(file)}`);

export function defineFonts({ config = globalThis.CONFIG, route = defaultRoute } = {}) {
  const definitions = config?.fontDefinitions;
  if (!definitions) return [];
  const families = [];
  for (const { family, file } of Object.values(FONTS)) {
    definitions[family] ??= { editor: true, fonts: [{ urls: [fontUrl(file, route)] }] };
    families.push(family);
  }
  return families;
}

export function registerFonts({
  fonts = globalThis.document?.fonts,
  FontFace = globalThis.FontFace,
  route = defaultRoute,
} = {}) {
  if (!fonts || !FontFace) return [];
  const added = [];
  for (const { family, file } of [...Object.values(FONTS), ICONS]) {
    const face = new FontFace(family, `url("${fontUrl(file, route)}")`);
    fonts.add(face);
    added.push(face);
  }
  return added;
}

export function preloadFonts(faces) {
  return Promise.all(
    faces.map((face) =>
      Promise.resolve(face.load()).catch((err) =>
        console.warn(`dicer: cannot load the font ${face.family}`, err),
      ),
    ),
  );
}

const loading = new Map();

/** Loads the font files these themes name. Resolves to true when a new one is ready to draw with. */
export async function loadThemeFonts(
  themes,
  {
    config = globalThis.CONFIG,
    fonts = globalThis.document?.fonts,
    FontFace = globalThis.FontFace,
    route = defaultRoute,
    fontConfig = globalThis.foundry?.applications?.settings?.menus?.FontConfig,
  } = {},
) {
  if (!fonts || !FontFace) return false;
  const fresh = [];
  for (const theme of themes)
    for (const a of [theme.appearance, ...Object.values(theme.perType ?? {})]) {
      const id = a?.numbers?.font;
      if (typeof id !== 'string' || !id.startsWith('file:') || loading.has(id)) continue;
      const family = fontFamilyOf(id);
      const url = route(id.slice(5).split('/').map(encodeURIComponent).join('/'));
      const definition = { editor: true, fonts: [{ urls: [url] }] };
      if (config?.fontDefinitions) config.fontDefinitions[family] ??= definition;
      if (fontConfig?.loadFont)
        loading.set(
          id,
          Promise.resolve(fontConfig.loadFont(family, definition)).catch((err) =>
            console.warn(`dicer: cannot load the font ${family}`, err),
          ),
        );
      else {
        const face = new FontFace(family, `url("${url}")`);
        fonts.add(face);
        loading.set(id, preloadFonts([face]));
      }
      fresh.push(id);
    }
  await Promise.all(fresh.map((id) => loading.get(id)));
  return fresh.length > 0;
}

/** Settles once every theme font asked for so far has loaded or failed. */
export const themeFontsLoaded = () => Promise.all(loading.values());
