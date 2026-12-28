# Rounded dice meshes from Dice So Nice

`rounded.json` holds the `rounded` dice meshes of Dice So Nice (positions, normals, UVs, triangles and texture layout of d2, d4, d6, d8, d10, d12, d14, d16, d20, d24 and d30).

- Source: `module/engine/meshes/rounded.js` of Dice So Nice, https://gitlab.com/riccisi/foundryvtt-dice-so-nice
- Taken from commit `818eb42ab49b33afd09b30cd27f1346f64730cea` (branch 7.1.0 of https://gitlab.com/JiDW/foundryvtt-dice-so-nice)
- Copyright: the Dice So Nice authors
- Licence: GNU Affero General Public License v3.0 (AGPL-3.0), https://www.gnu.org/licenses/agpl-3.0.html. This data stays under that licence inside Dicer.

The data is copied as is, only moved from a JavaScript module into JSON by `scripts/build-dsn-meshes.mjs`. Dicer re-rounds it when Foundry loads to draw its Crisp, Round and Very round edge steps (`src/v2/themes/edges.js`). The Dice So Nice maintainer suggested shipping a copy so Dicer's dice stay the same when Dice So Nice changes its own mesh.

To update it from a Dice So Nice checkout:

```
node scripts/build-dsn-meshes.mjs <dice-so-nice>/module/engine/meshes/rounded.js <commit>
```

then update the commit above.
