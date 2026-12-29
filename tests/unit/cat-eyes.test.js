import { describe, expect, test } from 'vitest';
import { normalizeAppearance } from '../../src/look/appearance.js';
import { BLINK, createCatEyes, lidAt, stepCatEyes } from '../../src/render/extras/insides/cat-eyes-motion.js';
import { CAT, CAT_SETUP, catEyesInside } from '../../src/render/extras/insides/cat-eyes.js';
import { insidePatch, marchWithUp } from '../../src/render/extras/insides/index.js';
import { insideMotion } from '../../src/render/extras/insides/live.js';
import { lookOf, resinGlsl } from '../../src/v2/materials/resin.js';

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

  test('smaller in a d4, full size elsewhere', () => {
    const a = lookOf('resin', { inside: 'cat-eyes' });
    expect(resinGlsl(a, 'd4').uniforms.uCatFit.value).toBe(CAT.d4);
    expect(resinGlsl(a, 'd20').uniforms.uCatFit.value).toBe(1);
  });
});
