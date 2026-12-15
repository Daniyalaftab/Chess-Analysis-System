import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const packageRoot = 'node_modules/stockfish';
const files = await readdir(packageRoot, { recursive: true });
const target = 'public/engine';
await mkdir(target, { recursive: true });
const checksums = {
  js: '2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c',
  wasm: 'ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de',
};
for (const extension of ['js', 'wasm']) {
  const name = `stockfish-19-lite-single.${extension}`;
  const source = files.find((file) => file === name || file.endsWith('/' + name) || file.endsWith('\\' + name));
  if (!source) throw new Error(`Stockfish distribution is missing ${name}`);
  const path = join(packageRoot, source);
  if (createHash('sha256').update(await readFile(path)).digest('hex') !== checksums[extension]) throw new Error(`Checksum mismatch for ${name}`);
  await copyFile(path, join(target, name));
}
const license = files.find((file) => /^(copying|license)(\.txt|\.md)?$/i.test(file));
if (!license) throw new Error('Stockfish license is missing.');
await copyFile(join(packageRoot, license), join(target, 'COPYING'));

const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const notices = [];
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.dev || entry.optional) continue;
  const pkg = JSON.parse(await readFile(join(path, 'package.json'), 'utf8'));
  const files = await readdir(path);
  const legal = files.filter((name) => /^(license|copying|notice)(\.[a-z0-9]+)?$/i.test(name));
  notices.push(`\n--- ${pkg.name} ${pkg.version} (${pkg.license ?? 'see upstream'}) ---\n`);
  for (const name of legal) notices.push(await readFile(join(path, name), 'utf8'));
}
await mkdir('public/licenses', { recursive: true });
await writeFile('public/licenses/THIRD-PARTY.txt', notices.join('\n'));
