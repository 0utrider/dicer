[![Latest Version](https://img.shields.io/github/v/release/roileaf/dicer?display_name=tag&sort=semver&label=Latest%20Version)](https://github.com/roileaf/dicer/releases/latest)
[![GitHub all releases](https://img.shields.io/github/downloads/roileaf/dicer/total)](https://github.com/roileaf/dicer/releases)
[![Forge Installs](https://img.shields.io/badge/dynamic/json?label=Forge%20Installs&query=package.installs&suffix=%25&url=https%3A%2F%2Fforge-vtt.com%2Fapi%2Fbazaar%2Fpackage%2Fdicer)](https://forge-vtt.com/bazaar)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/roileaf)
[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/roileaf)

<div align="center">

<img src=".github/images/dicer-icon.webp" width="160" alt="Dicer's icon: a ginger cat shaped like a d20">

# Dicer

<img src=".github/images/dice.gif" width="600" alt="Eight turning dice in Dicer themes: Galaxy Nebula, Verdant, Edgelight, Dragon Hoard, Olympus Heights, All-Seeing, Nautilus and Eruption">

</div>

Looks, effects, sounds and pets for **[Dice So Nice](https://gitlab.com/riccisi/foundryvtt-dice-so-nice)**
on **Foundry VTT v14**. Dice So Nice throws the dice; Dicer gives them resin with living insides,
elemental trails, celebrations for the big moments, and a little pet that watches your rolls.

> **Dicer 2 needs Dice So Nice 7.0 or later.** Dicer 1 was a dice engine of its own that replaced
> Dice So Nice. If you are updating from it, read [Updating from Dicer 1](#updating-from-dicer-1)
> first.

## Highlights

### Looks

- **39 dice themes**, 17 of them by Sherp. Open **Browse themes** in Dicer's module settings, pick one
  and press **Use as my dice**: it becomes your dice look in Dice So Nice, where you can still change
  every part of it.
- **Eleven materials** to build your own dice with in Dice So Nice: clear resin, jelly, metal, marble,
  pearl, iridescent, gemstone, wood, stone, bone and opaque.
- **Living insides** for resin dice: liquid, glitter, nebula, fire, lava, storm, frost, an eye that
  looks back, a cat's eyes that watch you and slowly blink, and more, moving with the die.
- Glowing edges, hollow numbers, number inks, fonts, icons for the 1 and the 20 of a d20, and a
  studio lighting.

| Galaxy Nebula | Eruption, by Sherp |
| --- | --- |
| ![Galaxy Nebula dice, d20 to d4](.github/images/set-galaxy-nebula.webp) | ![Eruption dice, d20 to d4](.github/images/set-eruption.webp) |
| **Nautilus, by Sherp** | **Olympus Heights, by Sherp** |
| ![Nautilus dice, d20 to d4](.github/images/set-nautilus.webp) | ![Olympus Heights dice, d20 to d4](.github/images/set-olympus-heights.webp) |

### Moments

- **31 special effects** in Dice So Nice's effect list: celebrations, fumbles, bursts, lightning,
  smoke, shatter, screen shake and more.
- **Damage dice in their element**: fire, cold, acid, force and other damage types leave a trail
  while they fly and burst on a natural 20.
- **Themes that celebrate**: some themes bring their own effect and sound for a natural 20 or a
  natural 1.
- **Impact sounds** for each material, and for felt, wood, stone and metal tables.

### Pets

- **Eighteen dice pets**: a mimic, slime, dragonling, owl, frog, ghost, mushroom, floating eye, pebble
  golem, cat, fox, paper lantern, imp, clockwork robot, jester doll, raven, jumping spider and floating
  skull (and a drone in Starfinder 2e worlds), each a textured 3D model.
- Your rolls leave from your pet. It cheers natural 20s, sulks at 1s, reacts to elemental dice that
  land near it, and can be petted and dragged around the table.
- Tint it with your colour or keep its natural colours, and see it from above, angled or facing you.

## Installation

Dicer needs **Foundry VTT v14** and **Dice So Nice 7.0** or later.

1. In Foundry's **Add-on Modules** tab, install **Dice So Nice!**, or update it to 7.0 or later.
2. Choose **Install Module** and search for **Dicer**, or paste this manifest URL:
   `https://github.com/roileaf/dicer/releases/latest/download/module.json`
3. Enable **both** modules in your world's **Manage Modules**.

After an update, reload Foundry with **Ctrl+F5** so the browser drops its old copy of the module.

## Updating from Dicer 1

- **Dicer no longer rolls dice by itself.** Install and enable Dice So Nice 7.0 or later. Dicer 1 asked
  you to disable it; Dicer 2 does nothing without it.
- **Your theme comes along.** The first time you open the world, the theme you had picked, for all your
  dice or for one die type, becomes your dice look in Dice So Nice. That includes themes you made and
  themes from a module that is still on. A look you already had there is kept as the profile
  **Before Dicer 2**.
- **Theme packs for Dicer 1**, such as Things Got Dicey, work in Dicer 2.
- **Not carried over:** single looks you made without saving them as a theme, themes per kind of roll,
  the GM's damage type map and default theme, and trigger rules.
- **Your pet and its colour stay.** Drag it back to where you want it on the table.
- Some of Dicer 1 is not in Dicer 2. The [changelog](CHANGELOG.md) lists it, with what Dice So Nice
  offers instead.

## Links

- [Wiki](https://github.com/roileaf/dicer/wiki): written for Dicer 1, so parts of it do not apply to
  Dicer 2
- [Changelog](CHANGELOG.md)
- [Report a bug or ask for a feature](https://github.com/roileaf/dicer/issues)
- For module authors: [THEME-API.md](THEME-API.md) adds themes to Dicer. For dice and rolls use the
  [Dice So Nice API](https://riccisi.gitlab.io/foundryvtt-dice-so-nice/api/integration/)
- Building Dicer or contributing: [CONTRIBUTING.md](CONTRIBUTING.md)

## Credits

- [Dice So Nice](https://gitlab.com/riccisi/foundryvtt-dice-so-nice), its authors and contributors.
  It brought 3D dice to Foundry in 2020, Dicer runs on it, and version 7.0 added much of what Dicer 2
  is built with. If you like 3D dice in Foundry, please consider supporting Dice So Nice too.
- **Sherp**, for 17 of the built-in themes.
- [three.js](https://threejs.org), which draws the dice.
- Everyone who tested Dicer, reported bugs and sent videos.

## License

Dicer is free software under the [GNU General Public License v3](LICENSE).
