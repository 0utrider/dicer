import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ICON_IDS } from '../../src/look/appearance.js';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { createBodyMaterial, patchBodyShader, bodyGlsl } from '../../src/v2/materials/bodies.js';
import {
  applyDetailSettings,
  DETAIL_DEFAULTS,
  detailUniforms,
  faceDataOf,
  LABEL_ROUGHNESS,
  LIFT,
  MAX_FACES,
  setFaceUniforms,
  STRIP_WIDTH_MAX,
  STRIPS,
} from '../../src/v2/materials/details.js';
import {
  createResinMaterial,
  INSIDE_TYPES,
  lookOf,
  patchResinShader,
  resinGlsl,
} from '../../src/v2/materials/resin.js';
import {
  ENAMEL_GLSL,
  ENAMEL_INK,
  FILL_INKS,
  labelInkOf,
  registerInks,
} from '../../src/v2/materials/inks.js';
import { dsnAppearance, dsnLook } from '../../src/v2/themes/dsn-look.js';
import {
  FONTS,
  fontFamilyOf,
  ICONS,
  defineFonts,
  preloadFonts,
  registerFonts,
} from '../../src/v2/themes/fonts.js';
import {
  iconChar,
  iconCombos,
  iconLabels,
  iconPackFont,
  iconPackOf,
  iconsOf,
  iconSystemId,
  registerIconSystems,
} from '../../src/v2/themes/icons.js';
import { DiceMaterial, DiceSystem } from '../helpers/dsn-api.js';

const theme = (id) => BUILTIN_THEMES.find((t) => t.id === id);
const physical = () => ({
  uniforms: {},
  vertexShader: THREE.ShaderLib.physical.vertexShader,
  fragmentShader: THREE.ShaderLib.physical.fragmentShader,
});

function chamferedBox(size = 2, cut = 0.1) {
  const h = size / 2;
  const box = new THREE.BoxGeometry(size, size, size).toNonIndexed();
  const p = box.attributes.position;
  const tris = [];
  for (let i = 0; i < p.count; i++) tris.push(p.getX(i), p.getY(i), p.getZ(i));
  tris.push(h + cut, h, 0, h, h + cut, 0, h + cut / 2, h + cut / 2, cut);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  return g;
}

describe('v2 die faces and edges from DsN`s geometry', () => {
  it('finds the faces of a die and leaves its bevels out', () => {
    const data = faceDataOf(chamferedBox());
    expect(data.normals.length).toBe(6);
    const r = Math.sqrt(3);
    expect(data.inradius).toBeCloseTo(1 / r, 4);
    expect(data.faceInradius).toBeCloseTo(1 / r, 4);
    for (const n of data.normals) expect(Math.hypot(...n)).toBeCloseTo(1, 5);
  });

  it('reads a geometry once, and gives nothing for a die it cannot read', () => {
    const g = chamferedBox();
    expect(faceDataOf(g)).toBe(faceDataOf(g));
    expect(faceDataOf(null).normals).toEqual([]);
    expect(faceDataOf({}).normals).toEqual([]);
    const ball = new THREE.IcosahedronGeometry(1, 2);
    expect(faceDataOf(ball).normals.length).toBe(0);
  });

  it('hands the faces of the drawn die to its material', () => {
    const mat = new THREE.MeshPhysicalMaterial();
    applyDetailSettings(mat, {});
    const u = mat.userData.uniforms;
    expect(u.uDcFaces.value.length).toBe(MAX_FACES);
    expect(u.uDcFaceCount.value).toBe(0);
    setFaceUniforms(u, new THREE.IcosahedronGeometry(1, 0));
    expect(u.uDcFaceCount.value).toBe(20);
    expect(u.uDcFaceGeo.value.x).toBeCloseTo(0.7947, 3);
    setFaceUniforms(u, chamferedBox());
    expect(u.uDcFaceCount.value).toBe(6);
    expect(() => setFaceUniforms({}, chamferedBox())).not.toThrow();
  });
});

describe('v2 number inks, number glow and edge strips', () => {
  it('gives v1`s inks to DsN`s inks, with enamel as Dicer`s own, and has four strip styles', () => {
    expect(FILL_INKS).toEqual({
      gold: 'metal',
      silver: 'metal',
      holo: 'holographic',
      glow: 'glowing',
      enamel: 'dicer.enamel',
    });
    expect(labelInkOf('paint')).toBe(null);
    expect(labelInkOf('outline')).toBe(null);
    expect(labelInkOf('toString')).toBe(null);
    expect(Object.keys(STRIPS)).toEqual(['body', 'paint', 'metal', 'glow']);
  });

  it('registers enamel as a DsN ink that only DsN draws', () => {
    const added = [];
    class Ink {
      constructor(id, name, group) {
        Object.assign(this, { id, name, group });
      }
      setShader(glsl) {
        this.shader = glsl;
        return this;
      }
    }
    expect(registerInks({ addLabelInk: (ink) => added.push(ink) }, Ink)).toEqual([ENAMEL_INK]);
    expect(added[0]).toMatchObject({
      id: 'dicer.enamel',
      name: 'DICER.V2.Ink.enamel',
      group: 'Dicer',
    });
    expect(added[0].shader).toBe(ENAMEL_GLSL);
    expect(ENAMEL_GLSL).toContain('void diceInk( inout DiceInk ink, in DiceInkInfo info )');
    expect(ENAMEL_GLSL).toContain('ink.clearcoat = 1.0;');
    expect(registerInks({}, Ink)).toEqual([]);
    expect(registerInks({ addLabelInk: () => {} }, undefined)).toEqual([]);
  });

  it('leaves a die as it was with no settings: paint numbers, no glow, no strip, no lift', () => {
    const u = detailUniforms();
    expect('uDcInk' in u).toBe(false);
    expect('uDcInkGlow' in u).toBe(false);
    expect(u.uDcHalo.toArray()).toEqual([0, 0, 0]);
    expect(u.uDcHollow).toBe(0);
    expect(u.uDcStrip.w).toBe(0);
    expect(u.uDcStripWidth).toBe(0);
    expect(u.uDcLift.toArray()).toEqual([1, 1, 1]);
  });

  it('turns the settings into the glow and the strip', () => {
    const halo = detailUniforms({ glowColor: '#ff0000', glowIntensity: 200 }).uDcHalo;
    expect(halo.toArray()).toEqual([2, 0, 0]);
    const strip = detailUniforms({
      strip: 'glow',
      stripColor: '#ffffff',
      stripStrength: 50,
      stripWidth: 40,
    });
    expect(strip.uDcStrip.toArray()).toEqual([1, 1, 1, 0.5]);
    expect(strip.uDcStripPBR.z).toBe(1);
    expect(strip.uDcStripWidth).toBeCloseTo(STRIP_WIDTH_MAX * 0.4);
    expect(detailUniforms({ strip: 'metal' }).uDcStripPBR.toArray()).toEqual([1, 0.25, 0]);
    const odd = detailUniforms({ strip: 'nope', glowColor: 'red', glowIntensity: 100 });
    expect(odd.uDcStrip.w).toBe(0);
    expect(odd.uDcHalo.toArray()).toEqual([1, 1, 1]);
  });

  it('hollows outline numbers to their outline, with DsN`s label field and no colour', () => {
    expect(detailUniforms({ hollow: true }).uDcHollow).toBe(1);
    expect(detailUniforms({ hollow: false }).uDcHollow).toBe(0);
    expect(detailUniforms({ hollow: 'yes' }).uDcHollow).toBe(0);
    const mat = new THREE.MeshPhysicalMaterial();
    applyDetailSettings(mat, { hollow: true });
    expect(mat.userData.uniforms.uDcHollow.value).toBe(1);
    const f = patchBodyShader(physical(), bodyGlsl('wood')).fragmentShader;
    expect(f).toContain('uniform float uDcHollow;');
    expect(f).toContain('dcMask *= 1.0 - uDcHollow * smoothstep( - 0.1, 0.1, diceLabel() );');
  });

  it('leaves the clearcoat of a body to DsN`s inks', () => {
    const mat = new THREE.MeshPhysicalMaterial({ clearcoat: 0 });
    applyDetailSettings(mat, { ink: 'enamel' });
    expect(mat.clearcoat).toBe(0);
  });

  it('lifts gem, wood and metal for DsN`s tone mapping, and no other body', () => {
    expect(Object.keys(LIFT)).toEqual(['gem', 'wood', 'metal']);
    const mat = new THREE.MeshPhysicalMaterial();
    applyDetailSettings(mat, {}, 'gem');
    expect(mat.userData.uniforms.uDcLift.value.toArray()).toEqual(LIFT.gem);
    applyDetailSettings(mat, {}, 'pearl');
    expect(mat.userData.uniforms.uDcLift.value.toArray()).toEqual([1, 1, 1]);
  });

  it('offers the settings on every Dicer material, with a uniform for each', () => {
    for (const material of [
      createBodyMaterial(DiceMaterial, 'opaque'),
      createResinMaterial(DiceMaterial, 'resin'),
      createResinMaterial(DiceMaterial, 'jelly'),
    ]) {
      const ids = material.settings.map((s) => s.id);
      for (const id of Object.keys(DETAIL_DEFAULTS)) expect(ids, material.id).toContain(id);
      for (const name of Object.keys(detailUniforms()))
        expect(material._uniforms.has(name), name).toBe(true);
    }
    const settings = createBodyMaterial(DiceMaterial, 'opaque').settings;
    expect(settings.find((s) => s.id === 'ink')).toBeUndefined();
    expect(settings.find((s) => s.id === 'inkGlow')).toBeUndefined();
    expect(settings.find((s) => s.id === 'hollow')).toMatchObject({
      name: 'DICER.V2.Material.Hollow',
      defaultValue: false,
    });
  });

  it('splices the face data, inks and strips into body and resin shaders', () => {
    const body = patchBodyShader(physical(), bodyGlsl('wood')).fragmentShader;
    const resin = patchResinShader(physical(), resinGlsl(lookOf('resin', {}))).fragmentShader;
    for (const f of [body, resin]) {
      expect(f).toContain(`uniform vec3 uDcFaces[ ${MAX_FACES} ];`);
      expect(f).toContain('#define vEdgeDist dcEdgeV');
      expect(f).toContain('#define vFaceId dcFaceV');
      expect(f.indexOf('dcFaceInfo( vLocalPos );')).toBeLessThan(
        f.indexOf('float dcMask = smoothstep( - 0.1, 0.1, diceLabelOutline() );'),
      );
      expect(f).toContain('metalnessFactor *= 1.0 - dcMask;');
      expect(f).toContain(
        `roughnessFactor = mix( roughnessFactor, ${LABEL_ROUGHNESS.toFixed(2)}, dcMask );`,
      );
      expect(f).not.toContain('uDcInk');
      expect(f).not.toContain('dcHolo');
      expect(f).toContain('roughnessFactor = mix( roughnessFactor, uDcStripPBR.y, dcEdge );');
      expect(f).toContain('uDcStrip.rgb * dcEdge * uDcStripPBR.z');
      expect(f).not.toContain('#define vEdgeDist 1.0');
    }
    expect(resin).toContain('vec3 dcEdgeLit = totalDiffuse;');
    expect(resin).toContain('totalDiffuse = mix( totalDiffuse, dcEdgeLit, dcEdge );');
  });
});

describe('v2 themes carry their numbers, edges and fonts to DsN', () => {
  it('maps each v1 font to a font family Dicer ships', () => {
    expect(Object.keys(FONTS)).toEqual([
      'serif',
      'sans',
      'blackletter',
      'norse',
      'uncial',
      'scifi',
      'handwritten',
      'deco',
    ]);
    expect(fontFamilyOf('blackletter')).toBe('Dicer Blackletter');
    expect(fontFamilyOf('css:Georgia')).toBe('Georgia');
    expect(fontFamilyOf('file:modules/my-pack/fonts/Black Ops!.woff2')).toBe(
      'Dicer xmy-pack-Black-Ops',
    );
    expect(fontFamilyOf('file:worlds/w/a.ttf')).toBe('Dicer xworlds-w-a');
    expect(fontFamilyOf('nope')).toBe('auto');
    for (const t of BUILTIN_THEMES) expect(dsnLook(t.appearance).font, t.id).toMatch(/^Dicer /);
  });

  it('adds the fonts to the page without loading them, then loads them in the background', async () => {
    const fonts = { add: vi.fn() };
    const loaded = [];
    class Face {
      constructor(family, src) {
        Object.assign(this, { family, src });
      }
      load() {
        loaded.push(this.family);
        return this.family === 'Dicer Deco'
          ? Promise.reject(new Error('gone'))
          : Promise.resolve(this);
      }
    }
    const faces = registerFonts({ fonts, FontFace: Face, route: (p) => `/base/${p}` });
    expect(faces.length).toBe(Object.keys(FONTS).length + 1);
    expect(fonts.add).toHaveBeenCalledTimes(faces.length);
    expect(loaded).toEqual([]);
    expect(faces[5].src).toBe('url("/base/modules/dicer/assets/fonts/Orbitron%5Bwght%5D.ttf")');
    expect(faces.at(-1).family).toBe(ICONS.family);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await preloadFonts(faces);
    expect(loaded.length).toBe(faces.length);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    expect(registerFonts({ fonts: null })).toEqual([]);
  });

  it('lists the theme fonts in Foundry`s font settings, so DsN`s font menu offers them', () => {
    const config = { fontDefinitions: { 'Dicer Serif': { editor: false, fonts: [] } } };
    const families = defineFonts({ config, route: (p) => `/base/${p}` });
    expect(families).toEqual(Object.values(FONTS).map((f) => f.family));
    expect(config.fontDefinitions['Dicer Serif']).toEqual({ editor: false, fonts: [] });
    expect(config.fontDefinitions['Dicer Scifi']).toEqual({
      editor: true,
      fonts: [{ urls: ['/base/modules/dicer/assets/fonts/Orbitron%5Bwght%5D.ttf'] }],
    });
    expect(config.fontDefinitions[ICONS.family]).toBeUndefined();
    expect(defineFonts({ config: {} })).toEqual([]);
  });

  it('carries the ink, the number glow and the edge strip of a theme', () => {
    const edge = dsnLook(theme('edgelight').appearance);
    expect(edge.labelInk).toBe('glowing');
    expect(edge.labelInkSettings).toEqual({ strength: 0.35 });
    const e = theme('edgelight').appearance;
    expect(dsnLook({ ...e, numbers: { ...e.numbers, inkGlow: 1.6 } }).labelInkSettings).toEqual({
      strength: 0.56,
    });
    expect('labelInkSettings' in dsnLook(theme('gold-polished').appearance)).toBe(false);
    expect('ink' in edge.materialSettings).toBe(false);
    expect('inkGlow' in edge.materialSettings).toBe(false);
    expect(edge.materialSettings).toMatchObject({
      glowColor: '#ffffff',
      strip: 'glow',
      stripColor: '#ffffff',
      stripStrength: 100,
      stripWidth: 40,
    });
    expect(dsnLook(theme('gold-polished').appearance).labelInk).toBe('dicer.enamel');
    expect(dsnLook(theme('rare-shiny').appearance).labelInk).toBe('holographic');
    const a = theme('gold-polished').appearance;
    expect('labelInk' in dsnLook({ ...a, numbers: { ...a.numbers, fill: 'paint' } })).toBe(false);
    expect(dsnLook({ ...a, numbers: { ...a.numbers, fill: 'silver' } }).labelInk).toBe('metal');
    expect('strip' in dsnLook(theme('gold-polished').appearance).materialSettings).toBe(false);
  });

  it('draws outline numbers as DsN`s label outline around numbers in the body colour', () => {
    const look = dsnLook(theme('against-the-grain').appearance);
    expect(look.materialSettings.hollow).toBe(true);
    expect('labelInk' in look).toBe(false);
    expect('hollow' in dsnLook(theme('gold-polished').appearance).materialSettings).toBe(false);
    expect(look.labelColor).toBe(theme('against-the-grain').appearance.body.color);
    expect(look.outlineColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(dsnLook(theme('gold-polished').appearance).outlineColor).toBe('none');
  });

  it('gives an outlined theme DsN`s outline width, with v1`s 0.8 as DsN`s 1', () => {
    const a = theme('gold-polished').appearance;
    const lined = (w) =>
      dsnLook({ ...a, numbers: { ...a.numbers, outline: '#101010', outlineWidth: w } });
    expect(lined(0.8).outlineColor).toBe('#101010');
    expect('outlineWidth' in lined(0.8)).toBe(false);
    expect(lined(0.4).outlineWidth).toBe(0.5);
    expect(lined(1).outlineWidth).toBe(1.3);
    expect(lined(0.9).outlineWidth).toBe(1.1);
    expect('outlineWidth' in lined(0)).toBe(false);
    expect(lined(0).outlineColor).toBe('none');
    expect('outlineWidth' in dsnLook(a)).toBe(false);
  });

  it('draws flat numbers with DsN`s relief switch off, and keeps the relief otherwise', () => {
    const a = theme('gold-polished').appearance;
    expect('labelRelief' in dsnLook(a)).toBe(false);
    expect(dsnLook({ ...a, numbers: { ...a.numbers, depth: 0 } }).labelRelief).toBe(false);
  });
});

describe('v2 d20 icons as DsN dice systems', () => {
  it('reads a look`s icons, and names a system for each icon pair, font and mesh', () => {
    expect(iconsOf(theme('jelly-belly').appearance)).toEqual({ crit: 'heart', fumble: null });
    expect(iconsOf(theme('gold-polished').appearance)).toBeNull();
    expect(iconsOf({ numbers: { icons: { crit: 'nope' } } })).toBeNull();
    expect(iconPackOf(theme('jelly-belly').appearance)).toEqual({
      crit: 'heart',
      fumble: null,
      font: 'blackletter',
      rounded: true,
    });
    expect(iconPackOf(theme('gold-polished').appearance)).toBeNull();
    expect(iconSystemId({ crit: 'heart', fumble: null, font: 'blackletter', rounded: true })).toBe(
      'dicer-icons-heart-none-blackletter',
    );
    expect(iconSystemId({ crit: null, fumble: 'skull', font: 'serif', rounded: false })).toBe(
      'dicer-icons-none-skull-serif-sharp',
    );
    const odd = {
      numbers: { icons: { crit: 'heart' }, font: 'css:Georgia' },
      edges: { radius: 0 },
    };
    expect(iconPackOf(odd)).toMatchObject({ font: 'css:Georgia', rounded: false });
    expect(iconSystemId(iconPackOf(odd))).toBe('dicer-icons-heart-none-Georgia-sharp');
  });

  it('puts the crit icon on the 20 and the fumble icon on the 1, as the icon font`s characters', () => {
    const labels = iconLabels({ crit: 'heart', fumble: 'skull' });
    expect(labels.length).toBe(20);
    expect(labels[19]).toBe(iconChar('heart'));
    expect(labels[0]).toBe(iconChar('skull'));
    expect(labels[9]).toBe('10');
    expect(iconChar(ICON_IDS[0]).charCodeAt(0)).toBe(0xe000);
    expect(iconLabels({ crit: 'flame', fumble: null })[0]).toBe('1');
  });

  it('gives every icon pack a font that has the icons, so it reads with any look', () => {
    expect(iconPackFont({ font: 'uncial' })).toBe('Dicer Uncial, Dicer Icons');
    const dice3d = { addSystem: vi.fn(), addDicePreset: vi.fn() };
    const ids = registerIconSystems(dice3d, DiceSystem, BUILTIN_THEMES, (k) => k);
    expect(ids.sort()).toEqual([
      'dicer-icons-dicer-none-serif',
      'dicer-icons-flame-none-uncial',
      'dicer-icons-heart-none-blackletter',
      'dicer-icons-none-skull-serif',
      'dicer-icons-only-dicer-none-serif',
      'dicer-icons-starburst-none-serif',
      'dicer-icons-starburst-none-uncial',
    ]);
    expect(iconCombos().length).toBe(7);
    for (const [preset] of dice3d.addDicePreset.mock.calls) {
      expect(preset.type).toBe('d20');
      expect(preset.labels.length).toBe(20);
      expect(preset.font).toMatch(/^Dicer \w+, Dicer Icons$/);
      expect(ids).toContain(preset.system);
    }
    const [system] = dice3d.addSystem.mock.calls[0];
    expect(system).toBeInstanceOf(DiceSystem);
    expect(system.group).toBe('Dicer');
    expect(system.mesh).toBe('rounded');
    expect(system.name).toMatch(
      /^DICER\.V2\.Icons: DICER\.Appearance\.Icon\.\w+ \(DICER\.Appearance\.(FontKind\.\w+|Numbers\.Hidden)\)$/,
    );
  });

  it('gives a theme with icons a d20 part on its pack, and changes nothing else', () => {
    const jelly = dsnAppearance(theme('jelly-belly'));
    expect(jelly.d20.system).toBe('dicer-icons-heart-none-blackletter');
    expect(jelly.global.system).toBe('rounded');
    expect({ ...jelly.d20, system: 'rounded' }).toEqual(jelly.global);
    expect('d20' in dsnAppearance(theme('gold-polished'))).toBe(false);
  });
});

describe('v2 material settings: DsN`s own dialog, groups and showIf', () => {
  const resin = () => createResinMaterial(DiceMaterial, 'resin');
  const shown = (material) =>
    Object.fromEntries(
      material.settings.filter((s) => s.id && s.showIf).map((s) => [s.id, s.showIf]),
    );

  it('lists every Dicer material in the Dicer group, as plain DsN materials', () => {
    for (const material of [
      resin(),
      createResinMaterial(DiceMaterial, 'jelly'),
      createBodyMaterial(DiceMaterial, 'wood'),
    ]) {
      expect(Object.getPrototypeOf(material)).toBe(DiceMaterial.prototype);
      expect(material.group).toBe('Dicer');
    }
  });

  it('shows a control only with the choice it belongs to', () => {
    const styled = { strip: ['paint', 'metal', 'glow'] };
    const got = shown(resin());
    expect(got.insideColor2.inside).toEqual(INSIDE_TYPES.filter((t) => t !== 'none'));
    expect(got).toEqual({
      insideColor: { inside: got.insideColor2.inside.filter((t) => t !== 'eye') },
      irisColor: { inside: 'eye' },
      insideColor2: { inside: got.insideColor2.inside },
      density: { inside: got.insideColor2.inside },
      motion: { inside: got.insideColor2.inside },
      shape: { inside: 'shape' },
      inclusion: { inside: 'botanical' },
      bubble: { inside: 'liquid' },
      sand: { inside: 'liquid' },
      coat: { inside: 'cat-eyes' },
      ...Object.fromEntries(['coatColor', 'coatColor2', 'coatColor3'].map((k) => [k, { inside: 'cat-eyes', coat: ['fur', 'mist', 'stripes', 'lapis', 'face'] }])),
      extraColor: { extra: ['foil', 'glitter', 'sand', 'bubbles'] },
      extraDensity: { extra: ['foil', 'glitter', 'sand', 'bubbles'] },
      stripColor: styled,
      stripStrength: styled,
      stripWidth: styled,
      addon: { addon: [] },
    });
    expect(shown(createResinMaterial(DiceMaterial, 'jelly')).color2).toEqual({ glow: true });
  });

  it('depends only on settings and options the material has', () => {
    for (const material of [
      resin(),
      createResinMaterial(DiceMaterial, 'jelly'),
      createBodyMaterial(DiceMaterial, 'metal'),
    ]) {
      const byId = Object.fromEntries(material.settings.filter((s) => s.id).map((s) => [s.id, s]));
      for (const [id, showIf] of Object.entries(shown(material)))
        for (const [parent, wanted] of Object.entries(showIf)) {
          expect(byId[parent], `${material.id} ${id}`).toBeTruthy();
          if (byId[parent].type !== 'select') continue;
          for (const value of [wanted].flat())
            expect(Object.keys(byId[parent].options), `${material.id} ${id}`).toContain(value);
        }
    }
  });

  it('shows metal`s second colour only for the aged finishes, as v1 does', () => {
    expect(shown(createBodyMaterial(DiceMaterial, 'metal')).color2).toEqual({
      finish: ['antique', 'patina', 'worn'],
    });
    expect(shown(createBodyMaterial(DiceMaterial, 'wood')).color2).toBeUndefined();
  });

  it('gives the Eye inside its own iris colour, which a theme fills', () => {
    const iris = resin().settings.find((s) => s.id === 'irisColor');
    expect(iris.name).toBe('DICER.Appearance.Inside.IrisColor');
    expect(
      lookOf('resin', { inside: 'eye', insideColor: '#111111', irisColor: '#22aa44' }).interior
        .colors[0],
    ).toBe('#22aa44');
    expect(
      lookOf('resin', { inside: 'smoke', insideColor: '#111111', irisColor: '#22aa44' }).interior
        .colors[0],
    ).toBe('#111111');
    expect(lookOf('resin', { inside: 'eye', insideColor: '#111111' }).interior.colors[0]).toBe(
      '#111111',
    );
  });
});
