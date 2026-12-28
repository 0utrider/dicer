import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [source, commit] = process.argv.slice(2);
if (!source || !commit) {
  console.error(
    'usage: node scripts/build-dsn-meshes.mjs <dice-so-nice>/module/engine/meshes/rounded.js <commit>',
  );
  process.exit(1);
}

const text = readFileSync(source, 'utf8');
const start = text.indexOf('{');
const end = text.lastIndexOf('}');
const meshes = JSON.parse(text.slice(start, end + 1));
for (const [shape, data] of Object.entries(meshes))
  for (const key of ['position', 'normal', 'uv', 'index', 'layout'])
    if (!data[key]) throw new Error(`${shape} has no ${key}`);

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'assets/meshes/dice-so-nice/rounded.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ source: 'dice-so-nice', commit, meshes }));
console.log(`${out}: ${Object.keys(meshes).join(' ')}`);
