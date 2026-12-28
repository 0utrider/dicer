import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DUALITY_LOOKS } from '../../src/compat/daggerheart.js';
import { EFFECTS, sfxId } from '../../src/v2/effects/classes.js';
import { DiceSFX } from '../helpers/dsn-api.js';
import { fxSoundUrl } from '../../src/v2/sounds/voices.js';
import {
  dressDuality,
  DUALITY_TRAIL_ID,
  dualityTrailClass,
  DUALITY_TRIGGER,
  dualityLines,
  dualityLook,
  registerDuality,
} from '../../src/v2/themes/duality.js';

function dsn(roles = {}) {
  const map = new Map(Object.entries(roles));
  return {
    getRole: (id) => map.get(id) ?? null,
    addRole: vi.fn(),
    addSFXDefaults: vi.fn(),
    addSFXMode: vi.fn(),
  };
}

const system = (id) => ({ id, package: 'daggerheart', defaults: { global: { colorset: id } } });

describe('v2 Daggerheart duality dice', () => {
  it('gives the system`s Hope and Fear roles Dicer`s pearl and nebula looks', () => {
    const dice3d = dsn({ hope: system('hope'), fear: system('fear') });
    expect(dressDuality(dice3d)).toEqual(['hope', 'fear']);
    const [[hope], [fear]] = dice3d.addRole.mock.calls;
    expect(hope).toEqual({ id: 'hope', defaults: { global: dualityLook(DUALITY_LOOKS.hope) } });
    expect(hope.defaults.global).toMatchObject({
      colorset: 'custom',
      diceColor: '#fbf6ec',
      material: expect.any(String),
    });
    expect(fear.defaults.global).toMatchObject({ colorset: 'custom', diceColor: '#2b1d7a' });
    expect(fear.defaults.global.material).not.toBe(hope.defaults.global.material);
    expect(dice3d.addRole.mock.calls.every((call) => call.length === 1)).toBe(true);
  });

  it('leaves a Hope or Fear role another package registered, or one that is not there', () => {
    const dice3d = dsn({ hope: { id: 'hope', package: 'other' } });
    expect(dressDuality(dice3d)).toEqual([]);
    expect(dice3d.addRole).not.toHaveBeenCalled();
  });

  it('plays sparkles on Hope, smoke on Fear, and a celebration with a fanfare on a critical', () => {
    const lines = dualityLines().filter((l) => l.diceType === DUALITY_TRIGGER);
    expect(lines.map((l) => [l.onResult[0], l.specialEffect])).toEqual([
      ['hope', sfxId('sparkles')],
      ['fear', sfxId('smoke')],
      ['critical', sfxId('celebrate')],
      ['critical', 'PlaySoundCustom'],
    ]);
    for (const id of ['sparkles', 'smoke', 'celebrate']) expect(EFFECTS[id], id).toBeDefined();
    expect(lines[1].options.color).toBe('#8b3cff');
    expect(lines[3].options.path).toBe(fxSoundUrl('fanfare'));
  });

  it('registers only in Daggerheart, and dresses the roles once the system has added them', () => {
    const elsewhere = dsn();
    expect(registerDuality(elsewhere, DiceSFX, { systemId: 'dnd5e' })).toBe(false);
    expect(elsewhere.addSFXDefaults).not.toHaveBeenCalled();
    const dice3d = dsn();
    let later = null;
    expect(
      registerDuality(dice3d, DiceSFX, { systemId: 'daggerheart', later: (fn) => (later = fn) }),
    ).toBe(true);
    expect(dice3d.addSFXDefaults).toHaveBeenCalledWith(
      dualityLines().map(({ id: _id, ...line }) => line),
    );
    expect(dice3d.addSFXMode.mock.calls[0][0].id).toBe(DUALITY_TRAIL_ID);
    expect(dice3d.addRole).not.toHaveBeenCalled();
    dice3d.getRole = (id) => system(id);
    later();
    expect(dice3d.addRole).toHaveBeenCalledTimes(2);
  });

  it('trails Hope and Fear dice in their own colours, and no other die', () => {
    const trails = dualityLines().filter((l) => l.specialEffect === DUALITY_TRAIL_ID);
    expect(trails.map((l) => l.roles)).toEqual([['hope'], ['fear']]);
    const Cls = dualityTrailClass(DiceSFX);
    expect(Cls.id).toBe(DUALITY_TRAIL_ID);
    expect(Cls.moments).toEqual(['throw']);
  });

  it('starts a trail on a Hope die`s throw, with the Hope look`s own trail, and none on a plain die', async () => {
    const box = {
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      dicefactory: { baseScale: 0.04 },
    };
    const mesh = (role) => {
      const m = new THREE.Mesh(
        new THREE.BufferGeometry().setAttribute(
          'position',
          new THREE.Float32BufferAttribute([0.03, 0, 0, 0, 0.02, 0, 0, 0, 0.01], 3),
        ),
      );
      box.scene.add(m);
      m.die = { type: 'd12', result: 7, role };
      return m;
    };
    const Cls = dualityTrailClass(DiceSFX);
    const hope = new Cls(box, mesh('hope'));
    expect(await hope.play()).toBe(true);
    expect(hope.die.appearance.trail.element).toBe('spirit');
    expect(await new Cls(box, mesh('basic')).play()).toBe(false);
  });
});
