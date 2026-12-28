import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_THEMES } from '../../src/themes/themes.js';
import { dsnAppearance, solidLook } from '../../src/v2/themes/dsn-look.js';
import {
  assignTarget,
  clearTarget,
  dieSlot,
  parseTarget,
  roleScope,
  targetContext,
  targetGroups,
  usedFor,
} from '../../src/v2/themes/targets.js';
import { exportText, fileName, importText, saveProfiles } from '../../src/v2/themes/files.js';
import { dressGhost, ghostLook, registerGhosts } from '../../src/v2/themes/ghosts.js';
import { addButton, addControl, registerSheetButton } from '../../src/v2/themes/sheet.js';

const theme = (id) => BUILTIN_THEMES.find((t) => t.id === id);
const DSN = 'dice-so-nice';

function doc(id = 'u1', flags = {}) {
  const store = { dicer: {}, [DSN]: {}, ...flags };
  return {
    id,
    name: id,
    isOwner: true,
    documentName: 'Actor',
    flags: store,
    getFlag: (s, k) => store[s]?.[k],
    setFlag: vi.fn(async (s, k, v) => {
      store[s] ??= {};
      const old = store[s][k];
      store[s][k] =
        old && typeof old === 'object' && !Array.isArray(old) && !Array.isArray(v)
          ? { ...old, ...v }
          : v;
    }),
    unsetFlag: vi.fn(async (s, k) => void delete store[s]?.[k]),
  };
}

describe('theme targets', () => {
  it('reads the targets Dicer 1 offered, without damage types', () => {
    expect(parseTarget('default')).toEqual({ kind: 'default', key: '' });
    expect(parseTarget('die:d20')).toEqual({ kind: 'die', key: 'd20' });
    expect(parseTarget('role:attack')).toEqual({ kind: 'role', key: 'attack' });
    expect(parseTarget('actor:a1')).toEqual({ kind: 'actor', key: 'a1' });
    expect(parseTarget('die:d3')).toBeNull();
    expect(parseTarget('role:damage')).toBeNull();
    expect(parseTarget('damage:fire')).toBeNull();
    expect(parseTarget('')).toBeNull();
  });

  it('lists the die types, the kinds of roll and the owned actors', () => {
    const groups = targetGroups({
      actors: [{ id: 'a1', name: 'Valeros' }],
      selected: 'role:save',
      localize: (k) => k,
    });
    expect(groups.map((g) => g.options.length)).toEqual([1, 7, 5, 1]);
    expect(groups[2].options.find((o) => o.selected).value).toBe('role:save');
    expect(groups[3].options[0]).toMatchObject({ value: 'actor:a1', label: 'Valeros' });
  });

  it('writes one die slot of the DsN look and keeps the others', async () => {
    const user = doc('u1', { [DSN]: { appearance: { global: { diceColor: '#000000' } } } });
    const socket = { emit: vi.fn() };
    expect(await assignTarget('die:d20', theme('celestial'), { user, socket, actors: [] })).toBe(
      true,
    );
    const look = user.getFlag(DSN, 'appearance');
    expect(look.global).toEqual({ diceColor: '#000000' });
    expect(look.d20).toEqual(solidLook(dsnAppearance(theme('celestial')).d20));
    expect(socket.emit).toHaveBeenCalledWith(`module.${DSN}`, { type: 'update', user: 'u1' });
    expect(usedFor(theme('celestial'), { user, actors: [] })).toEqual(['die:d20']);
    await clearTarget('die:d20', { user, socket, actors: [] });
    expect(user.getFlag(DSN, 'appearance')).toEqual({ global: { diceColor: '#000000' } });
  });

  it("writes the player's DsN role look for a kind of roll", async () => {
    const other = { global: { diceColor: '#123456' } };
    const user = doc('u1', { [DSN]: { roleAppearance: { 'dicer-save': other } } });
    await assignTarget('role:attack', theme('verdant'), { user, actors: [] });
    const roles = user.getFlag(DSN, 'roleAppearance');
    expect(roles['dicer-save']).toEqual(other);
    expect(roles['dicer-attack']).toEqual(roleScope(theme('verdant')));
    expect(roles['dicer-attack'].global.materialSettings).toBeTypeOf('object');
    expect(usedFor(theme('verdant'), { user, actors: [] })).toEqual(['role:attack']);
    await clearTarget('role:attack', { user, actors: [] });
    expect(user.getFlag(DSN, 'roleAppearance')).toEqual({ 'dicer-save': other });
    await clearTarget('role:save', { user, actors: [] });
    expect(user.getFlag(DSN, 'roleAppearance')).toBeUndefined();
  });

  it("gives an owned actor the theme through the actor's DsN look", async () => {
    const actor = doc('a1');
    const user = doc('u1');
    await assignTarget('actor:a1', theme('verdant'), { user, actors: [actor] });
    expect(actor.getFlag(DSN, 'appearance').global).toBeTypeOf('object');
    expect(actor.getFlag('dicer', 'appearance').global.theme).toBe('verdant');
    expect(usedFor(theme('verdant'), { user, actors: [actor] })).toEqual(['actor:a1']);
    await clearTarget('actor:a1', { user, actors: [actor] });
    expect(actor.getFlag(DSN, 'appearance')).toBeUndefined();
    const stranger = { ...doc('a2'), isOwner: false };
    expect(await assignTarget('actor:a2', theme('verdant'), { user, actors: [stranger] })).toBe(
      false,
    );
  });

  it('hands the whole look to the player pick', async () => {
    const useDefault = vi.fn(async () => {});
    const user = doc('u1');
    await assignTarget('default', theme('verdant'), { user, actors: [], useDefault });
    expect(useDefault).toHaveBeenCalledWith(theme('verdant'));
    expect(await clearTarget('default', { user, actors: [], useDefault })).toBe(false);
  });

  it('describes the chosen target for the detail panel', () => {
    const user = doc('u1', { [DSN]: { appearance: { d6: dieSlot(theme('verdant'), 'd6') } } });
    const ctx = targetContext(theme('verdant'), 'die:d6', {
      user,
      actors: [],
      localize: (k) => (k === 'DICER.V2.ThemeUi.DieHint' ? 'only {target}' : k),
    });
    expect(ctx).toMatchObject({ value: 'die:d6', kind: 'die', here: true, isDefault: false });
    expect(ctx.hint).toBe('only DICER.Themes.Group.die: d6');
    expect(targetContext(null, 'actor:gone', { user, actors: [] }).value).toBe('default');
  });
});

const V1_FILE = JSON.stringify({
  kind: 'dicer-themes',
  version: 1,
  themes: [
    {
      id: 'user.old.ember',
      name: 'Ember',
      appearance: { body: { type: 'plastic', color: '#aa2200' }, numbers: { color: '#ffffff' } },
    },
    { name: 'Broken', appearance: 'nope' },
  ],
});

describe('theme files', () => {
  it('writes the Dicer 1 file format', () => {
    const data = JSON.parse(exportText([theme('verdant')]));
    expect(data.kind).toBe('dicer-themes');
    expect(data.version).toBe(1);
    expect(data.themes[0].id).toBe('verdant');
    expect(data.themes[0].source).toBeUndefined();
    expect(fileName([theme('verdant')])).toBe('dicer-theme-verdant.json');
    expect(fileName([theme('verdant'), theme('celestial')], 'world')).toBe(
      'dicer-world-themes.json',
    );
  });

  it('imports a Dicer 1 file as own themes and DsN profiles', async () => {
    const user = doc('u1', { dicer: { themes: [{ id: 'user.u1.ember', name: 'Ember' }] } });
    const hooks = { callAll: vi.fn() };
    const res = await importText(V1_FILE, { user, hooks });
    expect(res.themes.map((t) => t.id)).toEqual(['user.u1.ember-2']);
    expect(user.getFlag('dicer', 'themes').map((t) => t.id)).toEqual([
      'user.u1.ember',
      'user.u1.ember-2',
    ]);
    expect(res.profiles).toEqual(['Dicer: Ember']);
    expect(user.getFlag(DSN, 'saves')['Dicer: Ember'].appearance.global).toBeTypeOf('object');
  });

  it('reads back its own export', async () => {
    const user = doc('u1');
    const res = await importText(exportText([theme('verdant')]), { user, profiles: false });
    expect(res.themes).toHaveLength(1);
    expect(res.themes[0].id).toBe('user.u1.verdant');
    expect(res.profiles).toEqual([]);
  });

  it('keeps a stored list it cannot read', async () => {
    const user = doc('u1', { dicer: { themes: 'broken' } });
    const res = await importText(V1_FILE, { user });
    expect(res.refused).toBe(true);
    expect(user.setFlag).not.toHaveBeenCalled();
  });

  it('reports a file that is not JSON', async () => {
    const res = await importText('{nope', { user: doc('u1') });
    expect(res.themes).toEqual([]);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('names a profile apart from a different one of the same name', async () => {
    const user = doc('u1', { [DSN]: { saves: { 'Dicer: Verdant': { appearance: { x: 1 } } } } });
    expect(await saveProfiles([theme('verdant')], user)).toEqual(['Dicer: Verdant 2']);
    expect(await saveProfiles([theme('verdant')], user)).toEqual(['Dicer: Verdant 2']);
  });
});

describe('ghost dice', () => {
  const roll = (ghost) => ({
    ghost,
    dice: [
      { faces: 20, options: { appearance: { background: '#ff0000' } } },
      { faces: 6, options: {} },
    ],
  });

  it('dresses ghost dice grey', () => {
    const r = roll(true);
    expect(dressGhost({ roll: r })).toBe(true);
    expect(r.dice[0].options.appearance).toEqual(ghostLook('d20'));
    expect(r.dice[1].options.appearance.background).toBe('#c8ccd4');
  });

  it('leaves real dice and themed ghosts alone', () => {
    const r = roll(false);
    expect(dressGhost({ roll: r })).toBe(false);
    expect(r.dice[0].options.appearance).toEqual({ background: '#ff0000' });
    const g = roll(true);
    expect(dressGhost({ roll: g }, { themed: true })).toBe(false);
    expect(g.dice[1].options.appearance).toBeUndefined();
  });

  it('reads the world setting on every roll', () => {
    const hooks = { on: vi.fn() };
    let themed = false;
    registerGhosts(hooks, () => ({ get: () => themed }));
    const [name, fn] = hooks.on.mock.calls[0];
    expect(name).toBe('diceSoNiceRollStart');
    const a = roll(true);
    fn(null, { roll: a });
    expect(a.dice[1].options.appearance).toBeDefined();
    themed = true;
    const b = roll(true);
    fn(null, { roll: b });
    expect(b.dice[1].options.appearance).toBeUndefined();
  });
});

describe('the Dice look button', () => {
  const on = { get: () => true };
  const off = { get: () => false };

  it('adds one control to sheets of owned actors', () => {
    const open = vi.fn();
    const actor = doc('a1');
    const controls = [{ action: 'dice-so-nice-config' }];
    expect(addControl({ document: actor }, controls, open, on)).toBe(true);
    expect(addControl({ document: actor }, controls, open, on)).toBe(false);
    expect(controls.map((c) => c.action)).toEqual(['dice-so-nice-config', 'dicerDiceLook']);
    controls[1].onClick();
    expect(open).toHaveBeenCalledWith(actor);
    expect(addControl({ document: { ...actor, isOwner: false } }, [], open, on)).toBe(false);
    expect(addControl({ document: actor }, [], open, off)).toBe(false);
  });

  it('adds a header button to older sheets', () => {
    const open = vi.fn();
    const buttons = [];
    expect(addButton({ actor: doc('a1') }, buttons, open, on)).toBe(true);
    expect(buttons[0].class).toBe('dicer-dice-look');
    expect(
      addButton({ document: { documentName: 'Item', isOwner: true, id: 'i' } }, [], open, on),
    ).toBe(false);
  });

  it('listens on both sheet hooks', () => {
    const hooks = { on: vi.fn() };
    registerSheetButton(() => {}, hooks);
    expect(hooks.on.mock.calls.map((c) => c[0])).toEqual([
      'getHeaderControlsActorSheetV2',
      'getActorSheetHeaderButtons',
    ]);
  });
});
