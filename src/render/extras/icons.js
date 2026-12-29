import { labelFor } from '../../core/dice-shapes.js';
import { glyphComposer, circle } from './glyph-atlas.js';

/**
 * Crit and fumble icons: own-work glyphs drawn into the label atlas next to the digits
 * (glyph-atlas.js), so a die's max face (crit) or its 1 (fumble) shows an icon through the
 * ordinary label path. Only the labels and the atlas change; the shader and the program key do not.
 *
 * World-start cost: every binding this chunk imports from the world-start bundle makes dicer.js
 * export it. So ICON_IDS (look/appearance.js) is not imported: ICON_PATHS lists the icons in
 * ICON_IDS order (tests/unit/icons.test.js checks it against the original).
 */

/**
 * SVG path data in a 0..100 viewBox, filled even-odd (subpaths never overlap, so a nested one is
 * a hole). No stroke, gap or hole is thinner than 8 units, so each survives a 64 px SDF. Keys are
 * in ICON_IDS order.
 */
export const ICON_PATHS = Object.freeze({
  // an eight-point burst
  starburst:
    'M 50 0 L 60.3 25.1 L 85.4 14.6 L 74.9 39.7 L 100 50 L 74.9 60.3 L 85.4 85.4 L 60.3 74.9 ' +
    'L 50 100 L 39.7 74.9 L 14.6 85.4 L 25.1 60.3 L 0 50 L 25.1 39.7 L 14.6 14.6 L 39.7 25.1 Z',
  // three-point crown with a jewel over each point and a band below
  crown:
    'M 8 36 L 30 58 L 50 28 L 70 58 L 92 36 L 84 76 L 16 76 Z M 16 84 L 84 84 L 84 100 L 16 100 Z ' +
    `${circle(8, 20, 8)} ${circle(50, 10, 9)} ${circle(92, 20, 8)}`,
  // cranium and jaw with two eye sockets, a nose hole and three teeth
  skull:
    'M 50 0 C 23 0 4 18 4 44 C 4 60 12 70 22 74 L 22 100 L 36 100 L 36 88 L 45 88 L 45 100 ' +
    'L 55 100 L 55 88 L 64 88 L 64 100 L 78 100 L 78 74 C 88 70 96 60 96 44 C 96 18 77 0 50 0 Z ' +
    `${circle(32, 41, 12)} ${circle(68, 41, 12)} M 50 62 L 58 76 L 42 76 Z`,
  // a heater shield split by a zigzag crack
  'broken-shield':
    'M 45 1.6 L 6 14 L 6 46 C 6 72 24 89 47 99 L 39 66 L 51 46 L 37 26 Z ' +
    'M 55 1.6 L 94 14 L 94 46 C 94 72 76 89 57 99 L 49 66 L 61 46 L 47 26 Z',
  heart:
    'M 50 100 C 22 80 0 60 0 32 C 0 13 13 0 29 0 C 39 0 46 6 50 14 C 54 6 61 0 71 0 ' +
    'C 87 0 100 13 100 32 C 100 60 78 80 50 100 Z',
  // a flame with a side lick and an inner flame cut out
  flame:
    'M 52 0 C 56 20 84 34 84 64 C 84 86 68 100 50 100 C 32 100 16 86 16 66 C 16 52 22 42 30 34 ' +
    'C 30 44 34 52 40 56 C 38 34 44 16 52 0 Z ' +
    'M 50 50 C 54 62 64 68 64 78 C 64 85 58 88 50 88 C 42 88 36 85 36 78 C 36 68 46 62 50 50 Z',
  // the Dicer icon in one colour: a d20 with a cat's ears, eyes and tail, its edges cut out
  dicer:
    'M 18.7 0.4 L 17.7 0 L 16.6 0.1 L 15.7 0.8 L 15.2 1.8 L 11.7 28.4 L 19 25.8 L 20.9 12.5 L 29.8 22 ' +
    'L 37.6 19.2 Z M 90.4 13.3 L 89.5 11.8 L 87.8 11.4 L 62 17.5 L 85.9 45.2 Z M 82.4 21.1 L 79.9 37 ' +
    'L 69.3 24.5 Z M 65.4 47.7 L 54.8 21.6 L 29.6 38.8 Z M 10.3 33.1 L 9.8 34.1 L 3.2 70.6 L 3.3 71.7 ' +
    'L 3.9 72.5 L 36.7 99.6 L 37.7 100 L 38.6 99.9 L 76.3 86.2 L 77.2 85.6 L 77.5 84.7 L 84.1 49.9 L ' +
    '84 49 L 83.6 48.3 L 56.8 17.2 L 55.9 16.8 L 55 16.9 L 11.1 32.6 Z M 82.2 47.7 L 83.4 48.2 L 84 ' +
    '49.3 L 83.7 50.5 L 82.8 51.3 L 70.7 52.1 L 71.1 54.2 L 67.5 54 L 61.6 54.8 L 64.8 51.4 L 28 42.2 ' +
    'L 32.2 54.7 L 30.2 53.1 L 27 51.1 L 24.6 43.9 L 21.3 49.1 L 17.1 48.7 L 22.4 40.5 L 10.9 36.1 L ' +
    '10 35.2 L 9.9 34.2 L 10.3 33.3 L 10.8 32.9 L 12.2 32.7 L 24.9 37.5 L 54.6 17.2 L 56 17 L 56.8 ' +
    '17.4 L 57.3 18.1 L 69.7 48.5 Z M 13.3 61.6 L 8.1 69.8 L 35.9 77.6 L 33.7 70.8 L 37.2 69.7 L 39.6 ' +
    '76.9 L 46.3 70.2 L 46 73.5 L 46.6 75.1 L 42.8 78.9 L 73.2 82.2 L 70.7 70.3 L 72.8 67.7 L 73.7 ' +
    '66.3 L 77.4 84 L 77.3 85 L 76.6 85.9 L 75.4 86.2 L 40.6 82.4 L 39.8 98.3 L 39.5 99 L 38.9 99.6 L ' +
    '38.1 99.9 L 37.3 99.8 L 36.5 99.1 L 36.1 98.1 L 36.9 81.7 L 4.7 72.7 L 3.6 71.9 L 3.3 71 L 3.5 ' +
    '70.1 L 11.5 57.6 Z M 20.9 51.6 L 25 52.9 L 27 53.9 L 30.5 56.7 L 33.3 60.4 L 34.4 62.6 L 35.2 65 ' +
    'L 35.7 67.6 L 31.1 68.6 L 26.7 68.3 L 22.7 67 L 20.8 66 L 17.5 63.1 L 15 59.3 L 14 57.1 L 12.9 ' +
    '52 L 16.8 51.3 Z M 51 64.5 L 53.9 61.2 L 55.7 59.9 L 59.9 57.9 L 64.9 56.8 L 67.6 56.6 L 73.5 57 ' +
    'L 73.3 59.5 L 72.8 61.9 L 72 64.1 L 70.8 66.2 L 67.7 69.7 L 63.8 72.3 L 61.5 73.2 L 56.6 74.2 L ' +
    '54 74.2 L 48.6 73.4 L 49.2 68.6 Z M 25.9 56 L 24.4 54.2 L 23.5 53.8 L 22.7 53.9 L 21.8 55.2 L ' +
    '21.5 57.7 L 21.9 60.8 L 23 63.7 L 24.4 65.8 L 25.9 66.5 L 26.6 66.2 L 27.2 65.4 L 27.6 62.5 L 27 ' +
    '58.8 Z M 64.1 62.5 L 63.7 60.2 L 63.1 59.4 L 62.4 59.1 L 60.9 59.9 L 59.5 62 L 58.4 64.9 L 58 68 ' +
    'L 58.3 70.5 L 59.2 71.8 L 60 71.9 L 60.9 71.5 L 62.6 69.1 L 63.8 65.6 Z M 70.5 97.7 L 75 98.1 L ' +
    '78.7 97.9 L 81.9 97.3 L 85.3 96.1 L 87.9 94.7 L 91.1 92.2 L 93.4 89.5 L 94.9 86.8 L 96.3 82.8 L ' +
    '96.8 79.1 L 96.6 75 L 95.9 72.9 L 94.8 71.6 L 92.9 70.4 L 90.7 70.1 L 88.6 70.6 L 86.8 71.9 L ' +
    '85.5 74.4 L 85.4 78.6 L 84.7 81.8 L 83.1 84 L 81.2 85.4 L 80.3 87.5 L 78.8 89 L 62 95.4 L 66.6 ' +
    '96.9 Z',
});

const IDS = Object.keys(ICON_PATHS); // ICON_IDS, in order

/** The atlas char of each icon: private-use code points, in ICON_IDS order. */
export const ICON_CHARS = Object.freeze(
  Object.fromEntries(IDS.map((id, i) => [id, String.fromCharCode(0xe000 + i)])),
);

/**
 * The face labels with the crit icon on the d20's 20 and the fumble icon on its 1. Only the d20
 * shows icons: every other die returns its labels unchanged (the d100 ones die is a plain d10,
 * and the d4 reads its result face-down). Only faces that carry their plain number change:
 * preset glyph / blank / layered faces and ghosts ('') keep their labels.
 */
export function iconLabels(labels, shape, icons) {
  const values = shape?.values;
  if (shape?.type !== 'd20' || !values?.length || !(icons?.crit || icons?.fumble)) return labels;
  return labels.map((label, i) => {
    const v = values[i];
    if (v === undefined || label !== labelFor(shape.type, v)) return label;
    if (icons.crit && v === 20) return ICON_CHARS[icons.crit];
    if (icons.fumble && v === 1) return ICON_CHARS[icons.fumble];
    return label;
  });
}

/** The atlas with the icons added (glyph-atlas.js glyphComposer), or null. */
export const withIcons = glyphComposer(
  IDS.map((id) => [ICON_CHARS[id], ICON_PATHS[id]]),
  1.15,
  'dicer-icons',
);

/**
 * ExtrasPatch for the crit/fumble icons: new labels and the icon atlas, or {} when no icon is on,
 * the die is not a d20 (no label changes, so no composed atlas) or the atlas cannot take icons. `compose` is the test seam.
 */
export function iconPatch(a, ctx, compose = withIcons) {
  const icons = a.numbers.icons;
  if (!icons?.crit && !icons?.fumble) return {};
  const labels = ctx?.labels;
  if (!labels) return {};
  const next = iconLabels(labels, ctx.shape, icons);
  if (next.every((l, i) => l === labels[i])) return {};
  const atlas = compose(ctx.atlas);
  return atlas ? { labels: next, atlas } : {};
}
