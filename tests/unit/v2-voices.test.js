import { existsSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fxFile, PET_VOICES, petFile, SYNTH_FX_SOUNDS } from '../../scripts/build-dsn-voices.mjs';
import { RESULT_SOUNDS } from '../../src/audio/synth.js';
import { ELEMENT_FX } from '../../src/pet/chunk/element-fx.js';
import { PET_KINDS } from '../../src/pet/pet-for.js';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { createPet } from '../../src/v2/pets/pets.js';
import {
  createVoices,
  FX_SOUNDS,
  fxSoundUrl,
  PET_SOUNDS,
  petActionSound,
  petSoundUrl,
  pitchSound,
  registerVoiceSettings,
} from '../../src/v2/sounds/voices.js';
import { TabletopObject } from '../helpers/dsn-api.js';

function world({ volume = 0.6, settings = {} } = {}) {
  const helper = { play: vi.fn() };
  const voices = createVoices({
    getDice3d: () => ({ box: { volume } }),
    getSetting: (key) => settings[key],
    getHelper: () => helper,
  });
  return { helper, voices };
}

afterEach(() => vi.restoreAllMocks());

describe('v2 rendered sounds: v1`s synthesized sounds as files', () => {
  it('ships every effect sound and every pet`s voice the module can ask for', () => {
    expect([...FX_SOUNDS]).toEqual([...SYNTH_FX_SOUNDS]);
    for (const name of PET_SOUNDS) expect(RESULT_SOUNDS, name).toContain(name);
    for (const fx of Object.values(ELEMENT_FX)) expect(PET_SOUNDS, fx.sound).toContain(fx.sound);
    expect([...PET_VOICES].sort()).toEqual(PET_KINDS.filter((k) => k !== 'none').sort());
    for (const name of FX_SOUNDS) {
      expect(fxSoundUrl(name)).toBe(`modules/dicer/${fxFile(name)}`);
      expect(existsSync(fxFile(name)), fxFile(name)).toBe(true);
      expect(statSync(fxFile(name)).size).toBeGreaterThan(1000);
    }
    for (const kind of PET_VOICES)
      for (const name of PET_SOUNDS) {
        expect(petSoundUrl(kind, name)).toBe(`modules/dicer/${petFile(kind, name)}`);
        expect(statSync(petFile(kind, name)).size).toBeGreaterThan(1000);
      }
  });

  it('has a file for every sound a built-in theme`s celebration names', () => {
    const named = new Set(
      BUILTIN_THEMES.flatMap((t) => t.rules.map((r) => r.sound?.builtin)).filter(Boolean),
    );
    expect(named.size).toBeGreaterThan(3);
    for (const name of named) expect(fxSoundUrl(name), name).not.toBeNull();
  });

  it('knows no file for an unknown sound, a pet sound as an effect, or no pet', () => {
    expect(fxSoundUrl('petHappy')).toBeNull();
    expect(fxSoundUrl('../x')).toBeNull();
    expect(fxSoundUrl(undefined)).toBeNull();
    expect(petSoundUrl('none', 'petHappy')).toBeNull();
    expect(petSoundUrl('cat', 'chime')).toBeNull();
  });

  it('picks a pet`s sound from what it does', () => {
    expect(petActionSound('react', 'crit')).toBe('petHappy');
    expect(petActionSound('react', 'fumble')).toBe('petSad');
    expect(petActionSound('react', 'mixed')).toBe('petHuh');
    expect(petActionSound('react', 'plain')).toBe('petHmm');
    expect(petActionSound('pet')).toBe('petPurr');
    expect(petActionSound('startle')).toBe('petYelp');
    expect(petActionSound('throw')).toBe('petOooh');
    expect(petActionSound('huff')).toBe('petHuff');
    expect(petActionSound('shiver', 'plain', 'petShiver')).toBe('petShiver');
    expect(petActionSound('cheer', 'plain', null)).toBeNull();
    expect(petActionSound('enter')).toBeNull();
  });

  it('plays a file at DsN`s volume, locally, and not at all when DsN is silent', () => {
    const { helper, voices } = world({ volume: 0.6 });
    expect(voices.pet('owl', 'pet')).toBe(true);
    expect(helper.play).toHaveBeenLastCalledWith(
      {
        src: 'modules/dicer/assets/sounds/dsn/pets/owl-petPurr.ogg',
        volume: 0.6,
        autoplay: true,
        loop: false,
      },
      false,
    );
    expect(voices.pet('owl', 'enter')).toBe(false);
    expect(voices.pet('owl', 'cheer', 'plain', null)).toBe(false);
    expect(voices.pet('owl', 'scorch', 'plain', 'petCough')).toBe(true);
    const silent = world({ volume: 0 });
    expect(silent.voices.pet('owl', 'pet')).toBe(false);
    expect(silent.helper.play).not.toHaveBeenCalled();
  });

  it('follows the two sound settings, each on its own', () => {
    const a = world({ settings: { effectSounds: false } });
    expect(a.voices.effectSound({ builtin: 'chime' })).toBeNull();
    expect(a.voices.pet('cat', 'pet')).toBe(true);
    const b = world({ settings: { petSounds: false } });
    expect(b.voices.pet('cat', 'pet')).toBe(false);
    expect(b.voices.effectSound({ builtin: 'chime' })).toBe(
      'modules/dicer/assets/sounds/dsn/fx/chime.ogg',
    );
    expect(b.voices.effectSound({ src: 'x.ogg' })).toBe('x.ogg');
    expect(a.voices.effectSound({ src: 'x.ogg' })).toBeNull();
    expect(b.voices.effectSound(null)).toBeNull();
    const settings = { register: vi.fn() };
    registerVoiceSettings(settings);
    expect(settings.register.mock.calls.map(([, key, o]) => [key, o.scope, o.default])).toEqual([
      ['effectSounds', 'user', true],
      ['petSounds', 'user', true],
      ['petVolume', 'user', 1],
    ]);
    const volume = settings.register.mock.calls.find(([, key]) => key === 'petVolume')[2];
    expect([volume.config, volume.type, volume.range]).toEqual([
      false,
      Number,
      { min: 0, max: 1, step: 0.05 },
    ]);
  });

  it('plays the pets at the player`s own pet volume, on top of DsN`s volume and the theme`s share', () => {
    const quiet = world({ volume: 0.8, settings: { petVolume: 0.5 } });
    quiet.voices.pet('owl', 'pet', 'plain', undefined, 0.5);
    expect(quiet.helper.play.mock.lastCall[0].volume).toBeCloseTo(0.2, 12);
    const muted = world({ volume: 0.8, settings: { petVolume: 0 } });
    expect(muted.voices.pet('owl', 'pet')).toBe(false);
    const odd = world({ volume: 0.8, settings: { petVolume: 'loud' } });
    odd.voices.pet('owl', 'pet');
    expect(odd.helper.play.mock.lastCall[0].volume).toBeCloseTo(0.8, 12);
    expect(quiet.voices.pet('owl', 'splat')).toBe(true);
    expect(quiet.helper.play.mock.lastCall[0].src).toBe(
      'modules/dicer/assets/sounds/dsn/pets/owl-petOof.ogg',
    );
  });

  it('a failing player does not break the roll', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const voices = createVoices({
      getDice3d: () => ({ box: { volume: 1 } }),
      getSetting: () => {
        throw new Error('not registered');
      },
      getHelper: () => ({
        play: () => {
          throw new Error('no audio');
        },
      }),
    });
    expect(voices.pet('owl', 'pet')).toBe(false);
  });

  it('a pet speaks when it acts', async () => {
    const voice = vi.fn();
    const dice3d = {
      addTabletopObject: vi.fn(async (object) => {
        const scene = new THREE.Group();
        scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial()));
        object.model = scene;
      }),
      removeTabletopObject: vi.fn(),
    };
    const user = { id: 'u1', color: '#3366cc', getFlag: () => ({ kind: 'frog' }) };
    const pet = createPet({ TabletopObject, dice3d, user, voice });
    await pet.ready;
    pet.arrive();
    expect(voice).toHaveBeenLastCalledWith('frog', 'enter', 'plain', undefined);
    pet.act('react', 'crit');
    expect(voice).toHaveBeenLastCalledWith('frog', 'react', 'crit', undefined);
    pet.act('pet');
    expect(voice).toHaveBeenLastCalledWith('frog', 'pet', 'plain', undefined);
    pet.act('no-such-pose');
    expect(voice).toHaveBeenCalledTimes(3);
  });
});

describe('v2 pet voice pitch', () => {
  it('plays a pet`s voice at its owner`s pitch, kept between 0.5 and 2', async () => {
    const node = { playbackRate: { value: 1 } };
    const helper = { play: vi.fn(async () => ({ sourceNode: node })) };
    const voices = createVoices({
      getDice3d: () => ({ box: { volume: 1 } }),
      getSetting: () => true,
      getHelper: () => helper,
    });
    expect(voices.pet('owl', 'throw', null, undefined, 1, 1.5)).toBe(true);
    await new Promise((r) => setTimeout(r));
    expect(node.playbackRate.value).toBe(1.5);
    voices.pet('owl', 'throw', null, undefined, 1, 9);
    await new Promise((r) => setTimeout(r));
    expect(node.playbackRate.value).toBe(2);
  });

  it('leaves the voice alone at pitch 1, or with no pitch', async () => {
    const node = { playbackRate: { value: 1 } };
    const sound = { sourceNode: node };
    const helper = { play: vi.fn(async () => sound) };
    const voices = createVoices({
      getDice3d: () => ({ box: { volume: 1 } }),
      getSetting: () => true,
      getHelper: () => helper,
    });
    node.playbackRate.value = 0.9;
    voices.pet('owl', 'throw');
    voices.pet('owl', 'throw', null, undefined, 1, 1);
    await new Promise((r) => setTimeout(r));
    expect(node.playbackRate.value).toBe(0.9);
  });

  it('sets the rate on a streamed sound`s element, without keeping its pitch', () => {
    const element = { playbackRate: 1, preservesPitch: true };
    pitchSound({ sourceNode: {}, element }, 0.6);
    expect(element).toEqual({ playbackRate: 0.6, preservesPitch: false });
  });
});
