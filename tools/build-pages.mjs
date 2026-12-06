import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist');

await rm(output, { recursive: true, force: true });
await cp(path.join(root, 'public'), output, { recursive: true });

for (const directory of ['client', 'shared']) {
  const destination = path.join(output, 'src', directory);
  await mkdir(path.dirname(destination), { recursive: true });
  await cp(path.join(root, 'src', directory), destination, { recursive: true });
}

await cp(
  path.join(root, 'tools/sprite-studio'),
  path.join(output, 'tools/sprite-studio'),
  { recursive: true },
);

const indexPath = path.join(output, 'index.html');
const index = await readFile(indexPath, 'utf8');
const pagesIndex = index.replace(
  '<html lang="pt-BR">',
  '<html lang="pt-BR" data-online-enabled="false">',
);
if (pagesIndex === index || pagesIndex.includes('../src/')) {
  throw new Error('Entrada HTML incompatível com o build do GitHub Pages.');
}
await writeFile(indexPath, pagesIndex);
await writeFile(path.join(output, '.nojekyll'), '');
console.log(`GitHub Pages build criado em ${output}`);
