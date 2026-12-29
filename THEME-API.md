# Dicer theme API for other modules

Dicer gives other modules a small API to ship dice themes and set them for players, characters and
damage types, without writing to Dicer's settings or flags. Dicer 2 has the API of Dicer 1, by the same
names: a theme pack made for Dicer 1 works, except for what is under
[Not in Dicer 2](#not-in-dicer-2).

```js
Hooks.once('dicer.ready', (api) => {
  // api === game.modules.get('dicer').api
});
```

`dicer.ready` fires once, when Dice So Nice is ready and Dicer has added its materials to it. Register
your listener in `init` or `setup`. A module that comes later can use `game.modules.get('dicer')?.api`
once `game.modules.get('dicer')?.api?.registerTheme` exists.

In Dicer 2 a theme becomes a Dice So Nice look: a Dicer material with its settings, colours, font and
number ink. A player who uses a theme can change every part of it in Dice So Nice.

## Themes

```js
api.registerTheme(theme, { moduleId, showInAll?, material? }); // true when registered
api.unregisterTheme(themeId);
api.listThemes(moduleId); // copies of a module's registered themes
await api.getTheme(themeId, user?); // { id, name, appearance, perType, forModule? } (a copy) from any list, or null
api.listThemesFor(moduleId, user?); // copies of the world's and the user's own themes made for a module
```

- `getTheme` reads one theme from any list Dicer knows: built-in, a module's, the world's or the user's own (`user` defaults to this client's user). Use it to follow a theme a GM made, for example from a setting that stores a theme id. A registered stub loads first, so it is async; an unknown id gives `null`.
- `forModule` is an optional theme field naming the module a theme was made for. A module's registered theme has it set to its `moduleId`. Themes a GM or a player saved in Dicer 1 keep it, and `listThemesFor(moduleId)` reads those.
- Themes the GM or a player made in Dicer 1 show in the theme browser, where they can be used and changed again with **Edit**. They are kept where Dicer 1 kept them: the user flag `dicer.themes` and the world setting `dicer.worldThemes`.
- `theme` is `{ id, name, appearance, perType?, rules?, pets? }`. Export a theme from Dicer 1's theme browser to get one.
- `appearance.numbers.minContrast` (1.5 to 7, unset by default) is the contrast ratio the numbers must reach on the die when `numbers.contrast` is on. Unset, Dicer asks for 3, a little more for thin built-in faces (`handwritten`, `blackletter`) and a little less for a heavier `numbers.weight`. The check compares the number as seen (its fill after the coat's veil and its glow) with the body as seen: the second colour on bodies that show it (pearl, iridescent, jelly, marble, wood, stone, bone, gem, and the aged metal finishes), both inside colours on resin, and a light coat veil that grows from opaque to pearl. A look that fails it has its number colour moved lighter or darker, as before; a look that passes keeps its colour.
- `appearance.interior.type: 'cat-eyes'` takes a `coat` behind the eyes (`fur`, `mist`, `stripes`, `lapis` or `face`; left out, the clear resin shows) and three `coatColors` (colour, markings, accent). `colors` are the iris and the lid line.
- `appearance.numbers.hidden: true` draws no numbers on any die; the result is read in chat. Crit and fumble icons still show.
- `rules` are the theme's celebrations. A rule has a `die` and a `result` and plays an `effect`, a `sound` (`{ builtin, volume }` or `{ src, volume }`) or a `moment`. They play on every screen that shows the roll and follow the viewer's **Effect sounds** setting and Dice So Nice's **Material special effects**. Dice So Nice's own special effects, set by each player, play as well.
- A rule with no `die` or `result` is the theme's **landing**: it plays on every die wearing the theme.
- A rule's `moment` (an [Animater](https://foundryvtt.com/packages/animater) moment) is `{ kind, where?, colour?, strength?, heard?, sound? }`, passed to Animater as it is. The active GM's client plays it, once per roll.
- In Dicer 2, `numbers.pips`, `numbers.coin` and `faces` become dice sets of their own in Dice So Nice, made when the theme is registered. A face picture must be a png, jpg, jpeg, gif or webp file; a face with another file shows its number, and a `dc` needs both sides.
- `appearance.trail` gives a look its own trail while the die flies, instead of its damage type's: `"void"`, or `{ element: "void", colors: ["#4a1866", "#1d0628"] }` to recolour it. Elements: fire, lava, frost, storm, acid, void, vitality, poison, sonic, force, mental, spirit, bleed, slashing, piercing, bludgeoning; `"none"` for no trail.
- The id must start with `<moduleId>.` (for example `necromancer-thrall-helper.necromancer`).
- Registered themes live for the session only and are read-only. Register them every load: every
  player's client runs your module, so every player sees them, with no GM involved.
- Registering an id again replaces it (a module update can change its theme). Each change fires
  `dicer.themesChanged`.
- In Dicer's theme browser they show among all themes, tagged with your module's title (or the theme's `badge`).

Optional fields on a registered theme:

| Field | Use |
| --- | --- |
| `badge` | The tag on the card and the detail panel, instead of the module title. |
| `category` | A free string, for your own browser tab's `filter`. |
| `preview` | A static image path. The card and the detail panel show it instead of rendering a 3D die. Useful for large packs. |
| `pets` | `{ volume }`, 0 to 1. Scales the dice pets' voices that answer a roll of dice wearing this theme (the "ooh?", the reaction, the cheer, an elemental yelp), on top of the player's own pet volume. `0` is silent, `0.33` a third. Petting and other sounds that answer no roll are unchanged, and the pets still move. When a roll mixes themes the quietest wins. Registered themes only; a copy saved as a world or user theme does not keep it. |

Options on `registerTheme(theme, { moduleId, showInAll, material })`:

- `showInAll`: a boolean, or `(theme, date) => boolean`, asked each time the browser draws. While it
  is false the theme is left out of the **All** tab (and its count) but stays on its module's tabs and
  everywhere it can be picked. For seasonal sets.
- `material`: see Animated materials.

## Pet accessories

```js
api.registerPetAccessory(moduleId, {
  id: 'my-module.santa-hat',
  model: 'modules/my-module/assets/santa-hat.glb',
  slot: 'head',                          // the only slot so far, and the default
  scale: 1,                              // 1: about half the pet's height wide
  offset: { x: 0, y: 0, z: 0 },          // in pet heights: x to the pet's left, y up, z forward
  tilt: { x: 0, y: 0, z: 0 },            // degrees about its base: x leans it forward (back below 0), z to the pet's right, y turns it
  bone: 'head',                          // the model bone it hangs on (a pet without it: head)
  kinds: { cat: { scale: 0.8, tilt: { x: -15 } }, spider: { bone: 'tail_1' } }, // per pet kind, over the rest
  when: (kind) => new Date().getMonth() === 11, // false takes it off
}); // true when registered
api.unregisterPetAccessory('my-module.santa-hat');
```

- The model hangs on the pet's `head` bone and follows its animation. It is placed over the head with its base just under the top of the standing pet, so a pet with tall ears or wings may need an `offset` under `kinds`.
- Model the thing upright (+Y), facing +Z, its base at the bottom. Any size: Dicer scales it to the pet.
- One per slot. When several are registered for one, the last registered whose `when` is not false wins.
- Every client dresses its own screen, so register on every client. Each player can turn **Pet accessories** off in the pet window.
- `when` is asked when a pet appears or rolls, when an accessory is registered or removed, and when
  a player switches **Pet accessories**. A `when` that throws counts as false.

## Browser tabs

```js
api.registerBrowserTab(moduleId, {
  id: 'my-module-holidays',        // unique, starts with `<moduleId>-` or `<moduleId>.`
  label: 'Holidays',               // text or an i18n key
  icon: 'fa-solid fa-gift',        // a Font Awesome class, or an image path
  filter: (theme) => boolean,      // which themes the tab shows
  sort: (a, b) => number,          // optional
  sections: (theme) => string,     // optional: the heading a theme sits under
});
api.unregisterBrowserTab(id);
```

Module tabs come after Dicer's own, with the same count badge and the same search. `filter` gets
every theme (built-in, add-on, world and the user's own). Themes with the same section stay together,
sections in the order they first appear. A callback that throws counts as "not shown", "unsorted"
and "no heading". Registering an id again replaces the tab.

## Themes on demand

```js
api.registerThemeStub(moduleId, { id, name, badge?, preview?, category?, showInAll?, load: async () => theme });
```

A stub shows as a normal card, with its `preview`. Selecting it in the browser, or a call that needs the
theme (`getTheme`, `setUserDefault`, `setActorTheme`), calls `load()` once and swaps the stub for the
theme it returns, which must have the same id. `dicer.themesChanged` fires then. If `load()` fails,
Dicer warns once and keeps the stub; selecting it again retries. A stub that a player's or a
character's stored choice or a damage type names loads as soon as it is registered.
`unregisterTheme(id)` removes a stub too.

## Damage types

```js
api.setDamageThemes({ fire: 'my-module.fire', cold: 'my-module.ice' }); // null gives a type its old look back
```

Dice of these damage types wear the theme, on this client: call it on every client, every load. It sets
the default look of the damage type's role in Dice So Nice, so a GM's own choice for that role wins. An
id may name a theme that is registered later. Dicer 1's
`game.dice3d.addDamageTypeDefaults({ fire: 'my-module.fire' })` does the same; values that are not theme
ids go to Dice So Nice as before.

## A user's default

```js
api.getUserDefault(user = game.user);                // a theme id, or 'default'
await api.setUserDefault(themeId, user = game.user); // same as "Use as my dice"; true when set
```

`getUserDefault` is the theme the user's Dice So Nice look is, or `'default'` when it is not a theme's.
`setUserDefault('default')` takes the theme off. Another user's default needs a GM. An unknown id is
refused.

`dicer.appearance.global` in the user's flags and the `dicer.theme` setting still name the theme, and an
add-on that writes them, as Dicer 1's own window did, still changes the dice. A look the player made in
Dice So Nice is kept aside while such a theme is on, and comes back when the add-on clears it.

## Animated materials

```js
api.registerTheme(theme, {
  moduleId,
  material: { cacheKey: 'my-module-lights', beforeShaderCompile(shader, material, { themeId, dieType }) {} },
});
// or register a material once, and name it from any look:
api.registerMaterial(moduleId, { cacheKey: 'my-module-lights', beforeShaderCompile() {} });
// theme: { appearance: { ..., material: 'my-module-lights' } }
```

`cacheKey` names the material and must start with `<moduleId>-` or `<moduleId>.` (a separator, so one module cannot claim another's keys). A look whose `material` field names
it draws with the hook: rolled dice and pictures. Players find it in Dice So Nice under the Dicer material's
**Add-on surface** setting.

- The hook runs after Dicer's own shader patch, and never on ghost dice. `themeId` is the theme that
  registered the material, or your module's id with `registerMaterial`.
- The fragment shader starts with `uniform float uTime;` (seconds, shared by all dice) and
  `#define vDicerPosition vLocalPos`, the position on the die with its corners at distance 1, so a pattern
  stays fixed to the die as it tumbles.
- The shader is Dice So Nice's: a three.js `MeshPhysicalMaterial` with the parts Dice So Nice and Dicer
  add. Replace `#include <...>` lines, and check that the line you replace is there.
- Registering a `cacheKey` again replaces the hook.
- A hook that throws is undone (the die draws as Dicer's own) and warns once.
- Register on every client, or the die is plain on the screens that lack it.

## Fonts

A look names a font file with `numbers.font: 'file:modules/my-module/fonts/Lexend-Bold.woff2'` (a
relative path, no `..`, a font file extension), or a font the page already has with `css:Name`. Dicer loads
the files its themes name. Nothing needs to be registered for that.

```js
api.registerFont(moduleId, { id: 'my-module.lexend', label: 'Lexend', file: 'modules/my-module/fonts/Lexend-Bold.woff2' });
api.unregisterFont(id);
api.listFonts(moduleId); // copies of a module's registered fonts
```

Dicer 1 offered these in its editor. Dicer 2 keeps the list for other modules, and fires
`dicer.fontsChanged` when it changes. To offer a font in Dice So Nice's own list, add it to Foundry's
`CONFIG.fontDefinitions`.

## Actors

```js
api.hasActorChoice(actor);   // has anybody picked dice for this actor, here or in Dice So Nice?
api.getActorTheme(actor);    // the actor's own theme id, else a default provider's; null when neither
await api.setActorTheme(actor, themeId, { ifUnset: true }); // writes a choice (needs ownership); ifUnset: only when none
await api.clearActorTheme(actor); // removes the choice, so a default provider applies again
```

`setActorTheme` writes the theme as the actor's Dice So Nice look. Damage dice keep their damage type's
look.

Pass a token's actor (`token.actor`) to read or set what that token itself carries: an unlinked
token keeps its own choice.

## Default providers (recommended)

```js
api.registerDefaultProvider(moduleId, (actor) => themeId | null);
```

Dicer asks providers, in registration order, only when the rolling actor has no dice choice. The
answer is never written to the actor, so removing your module removes the defaults and leaves no
flags behind. A choice made by a player or the GM always wins.

When a roll comes from a token, Dicer passes the provider that token's actor (an unlinked token's
synthetic actor, with its own flags), so a provider can tell a summoned thrall token apart.

## Not in Dicer 2

These parts of a theme or of the API do nothing:

- the GM's world default and the lock on player looks (coming in Dice So Nice 7.1), themes per kind
  of roll (`role:attack`), the damage type map's window and its custom sounds. Each kind of roll has a
  role in Dice So Nice instead (`dicer-attack`, `dicer-save`, `dicer-skill`, `dicer-check`,
  `dicer-initiative`), which players give a look in its **Dice Roles** window;
- in a look: `shapes` (crystal d4), `bodyImage`, `facesTint`, `numbers.offsetY` (coming in Dice So
  Nice 7.1) and a `numbers.weight` below 0. Hollow, lined and resin numbers are not made bold;
- in a rule: `macro` (the rule's effect and sound still play). A rule with an `outcome`, or with a
  `context` other than the damage type, does not play at all;
- `soundMaterial`: the material decides the impact sound;
- the hook `dicer.moduleThemes`;
- `warmThemes(ids)` still answers how many of the ids name a theme. Dice So Nice prepares its dice
  itself.

## Example: necromancer and thralls (Necromancer Thrall Helper)

```js
const MODULE = 'necromancer-thrall-helper';

Hooks.once('dicer.ready', async (api) => {
  // the two inverse themes, kept in the module as JSON (the world theme list format)
  const themes = await (await fetch(`modules/${MODULE}/dicer-themes.json`)).json();
  for (const theme of themes) api.registerTheme(theme, { moduleId: MODULE });

  // defaults for actors nobody picked dice for; never written, so players' choices always win
  api.registerDefaultProvider(MODULE, (actor) => {
    if (!game.settings.get(MODULE, 'dicerDefaults')) return null; // the module's own off switch
    if (isThrall(actor)) return `${MODULE}.thralls`;
    if (isNecromancer(actor)) return `${MODULE}.necromancer`;
    return null;
  });
});
```

`isThrall` and `isNecromancer` are the module's own tests (a flag it sets on a thrall token, a class
or feat on the necromancer). Without Dicer active, `dicer.ready` never fires and nothing is written.
