import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_FILES, PATHS } from '../src/shared/paths.mjs';
import { validateEnemies } from './enemy-validation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = filename => JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));

export function validateEnemyFiles() {
  const maps = fs.readdirSync(path.join(root, PATHS.maps))
    .filter(file => /^mapa-(?!corredor-).+\.json$/.test(file))
    .map(file => JSON.parse(fs.readFileSync(path.join(root, PATHS.maps, file), 'utf8')));
  const enemies = readJson(path.join(PATHS.data, DATA_FILES.enemies));
  const spawns = readJson(path.join(PATHS.data, DATA_FILES.spawns));
  return validateEnemies({ enemies, spawns, maps });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = validateEnemyFiles();
  if (errors.length) {
    console.error(`Falhas de infectados: ${errors.length}`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    const spawnCount = Object.values(readJson(path.join(PATHS.data, DATA_FILES.spawns)).rooms || {})
      .reduce((sum, spawnsInRoom) => sum + spawnsInRoom.length, 0);
    console.log(`Infectados validos: 4 tipos e ${spawnCount} posicoes iniciais validas.`);
  }
}
