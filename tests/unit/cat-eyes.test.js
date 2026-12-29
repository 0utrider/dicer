import { describe, expect, test } from 'vitest';
import { CAT_COATS, normalizeAppearance } from '../../src/look/appearance.js';
import { BLINK, createCatEyes, lidAt, stepCatEyes } from '../../src/render/extras/insides/cat-eyes-motion.js';
import { CAT, CAT_SETUP, catEyesInside } from '../../src/render/extras/insides/cat-eyes.js';
import { insidePatch, marchWithUp } from '../../src/render/extras/insides/index.js';
import { insideMotion } from '../../src/render/extras/insides/live.js';
import { lookOf, resinGlsl } from '../../src/v2/materials/resin.js';
import { iconChar, iconLabels, iconPackOf, iconSystemId, isIconOnly } from '../../src/v2/themes/icons.js';
import { applyDetailSettings, detailUniforms } from '../../src/v2/materials/details.js';
import { dsnAppearance, dsnLook, materialSettingsOf } from '../../src/v2/themes/dsn-look.js';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { COAT_COLORS, appearanceFromForm, formFromAppearance, setField } from '../../src/ui/appearance-form.js';

const FLAGS = { interiors: true, interiorSteps: 32, insideMotion: true };
const look = normalizeAppearance({ body: { type: 'resin' }, interior: { type: 'cat-eyes' } });
const DT = 1 / 60;
const TOTAL = BLINK.fall + BLINK.shut + BLINK.rise;

/** Runs `seconds` of steps; returns the times (s) at which a blink began. */
function blinks(s, seconds, opts) {
  const out = [];
  for (let t = 0; t < seconds; t += DT) {
    const before = s.blink;
    stepCatEyes(s, DT, opts);
    if (before < 0 && s.blink >= 0) out.push(t);
  }
  return out;
}

describe('cat eyes: lids and pupils', () => {
  test('a blink falls, stays shut and rises, without a jump', () => {
    expect(lidAt(-1)).toBe(0);
    expect(lidAt(BLINK.fall + BLINK.shut / 2)).toBe(1);
    expect(lidAt(TOTAL)).toBe(0);
    for (let t = 0; t < TOTAL; t += DT) expect(Math.abs(lidAt(t + DT) - lidAt(t))).toBeLessThan(0.08);
  });

  test('wide pupils and open eyes in flight; slits and a first blink soon after landing', () => {
    for (const r of [0, 0.5, 0.999]) {
      const s = createCatEyes(() => r);
      expect(blinks(s, 3, { spin: 9 })).toEqual([]);
      expect(s.pupil).toBeGreaterThan(0.95);
      const at = blinks(s, 7, { spin: 0 });
      expect(at[0]).toBeLessThan(BLINK.first[1] + 0.05);
      expect(at.length).toBeGreaterThanOrEqual(2);
      expect(at[1] - at[0]).toBeGreaterThan(BLINK.gap[0]);
      expect(s.pupil).toBeLessThan(0.01);
    }
  });

  test('no blink starts while the motion eases out, and one under way ends open', () => {
    const s = createCatEyes(() => 0);
    while (s.blink < 0) stepCatEyes(s, DT);
    expect(blinks(s, 10, { resting: true })).toEqual([]);
    expect(s.lid).toBe(0);
  });

  test('a flare widens the pupils; reduced motion keeps still, open eyes', () => {
    const s = createCatEyes(() => 0);
    blinks(s, 0.3, { flare: 1 });
    expect(s.pupil).toBeGreaterThan(0.9);
    stepCatEyes(s, DT, { reduced: true, spin: 9 });
    expect([s.lid, s.pupil]).toEqual([0, 0]);
    expect(blinks(s, 5, { reduced: true })).toEqual([]);
  });

  test('insideMotion.step writes both uniforms, only where the look has them', () => {
    const u = insidePatch(look, FLAGS).uniforms;
    const die = {};
    const q = { x: 0, y: 0, z: 0, w: 1 };
    let shut = 0;
    for (let i = 0; i < 150; i++) {
      insideMotion.step(die, u, q, i ? DT : 0, { factor: 1 });
      shut = Math.max(shut, u.uCatLid.value);
    }
    expect(shut).toBe(1);
    const nebula = insidePatch(normalizeAppearance({ interior: { type: 'nebula' } }), FLAGS).uniforms;
    insideMotion.step({}, nebula, q, DT, { factor: 1 });
    expect(nebula).not.toHaveProperty('uCatLid');
  });
});

describe('cat eyes: the inside', () => {
  test('the frame comes from the camera, set once before the march', () => {
    const { main, pars } = insidePatch(look, FLAGS).interior;
    expect(main).toBe(marchWithUp(CAT_SETUP));
    for (const line of CAT_SETUP) {
      expect(main.split(line).length).toBe(2);
      expect(main.indexOf(line)).toBeLessThan(main.indexOf('for ( int dcIi = 0;'));
    }
    expect(CAT_SETUP.join()).toContain('vLocalCam');
    expect(catEyesInside(look).body).not.toMatch(/\bdcIUp\b/); // the die's up never turns the eyes
    expect(pars).toContain('uniform float uCatLid;');
  });

  test('the ray is straightened before the march works out its interval', () => {
    const { main } = insidePatch(look, FLAGS).interior;
    expect(main.indexOf('vLocalPos - vLocalCam')).toBeGreaterThan(0);
    expect(main.indexOf('vLocalPos - vLocalCam')).toBeLessThan(main.indexOf('vec2 dcIt ='));
  });

  test('a coat is stored for cat eyes only, and reaches the shader, the settings and the editor form', () => {
    expect(look.interior).not.toHaveProperty('coat');
    expect(catEyesInside(look).uniforms.uCatCoat.value).toBe(0);
    expect(normalizeAppearance({ interior: { type: 'nebula', coat: 'fur' } }).interior).not.toHaveProperty('coat');
    expect(COAT_COLORS).toEqual(CAT_COATS);
    Object.keys(CAT_COATS).forEach((coat, i) => {
      const a = normalizeAppearance({ body: { type: 'resin' }, interior: { type: 'cat-eyes', coat, coatColors: ['#112233', 'red'] } });
      expect(a.interior.coatColors).toEqual(['#112233', CAT_COATS[coat][1], CAT_COATS[coat][2]]);
      expect(catEyesInside(a).uniforms.uCatCoat.value).toBe(i + 1);
      expect(lookOf('resin', materialSettingsOf(a)).interior).toEqual(a.interior);
      expect(appearanceFromForm(formFromAppearance(a)).interior).toEqual(a.interior);
    });
    expect(appearanceFromForm(setField(formFromAppearance(look), 'interior.coat', 'lapis')).interior.coatColors).toEqual(CAT_COATS.lapis);
  });

  test('seven cat themes: an outline on every number, no metal edge', () => {
    const cats = BUILTIN_THEMES.filter((t) => t.appearance.interior.type === 'cat-eyes').map((t) => t.appearance);
    expect(cats.length).toBe(7);
    for (const a of cats) {
      expect(a.numbers.icons.crit).toBe('dicer');
      expect(a.numbers.outlineWidth).toBe(0.8);
      expect(a.edges.strip.style).toBe('body');
    }
  });

  test('only Night Prowler has no numbers; ticking the switch off brings them back', () => {
    const bare = BUILTIN_THEMES.filter((t) => t.appearance.numbers.hidden);
    expect(bare.map((t) => t.id)).toEqual(['night-prowler']);
    const a = bare[0].appearance;
    expect(dsnLook(a)).toMatchObject({ labelRelief: false, materialSettings: { noNumbers: true } });
    expect(detailUniforms({ noNumbers: true }, undefined, '#ffffff').uDcBare.toArray()).toEqual([1, 1, 1, 1]);
    expect(detailUniforms({}).uDcBare.w).toBe(0);
    const only = iconPackOf(a);
    expect(isIconOnly(dsnAppearance(bare[0]).d20.system)).toBe(true);
    expect(iconLabels(only).filter(Boolean)).toEqual([iconChar('dicer')]);
    const off = (system) => { const mat = { userData: {} }; applyDetailSettings(mat, { noNumbers: true }, null, { system }); return mat.userData.uniforms.uDcBare.value.w; };
    expect([off(iconSystemId(only)), off('dicer-icons-dicer-none-serif'), off('standard')]).toEqual([0, 1, 1]);
    const shown = appearanceFromForm(setField(formFromAppearance(a), 'numbers.hidden', false));
    expect(shown.numbers).not.toHaveProperty('hidden');
    expect(dsnLook(shown).materialSettings).not.toHaveProperty('noNumbers');
  });

  test('smaller in a d4, full size elsewhere', () => {
    const a = lookOf('resin', { inside: 'cat-eyes' });
    expect(resinGlsl(a, 'd4').uniforms.uCatFit.value).toBe(CAT.d4);
    expect(resinGlsl(a, 'd20').uniforms.uCatFit.value).toBe(1);
    expect(['d2', 'd20'].map((t) => resinGlsl(a, t).uniforms.uCatCoin.value)).toEqual([1, 0]);
  });
});
