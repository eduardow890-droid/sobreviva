import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { DATA_FILES, PATHS } from '../src/shared/paths.mjs';
import { validateEnemyFiles } from './validate-enemies.mjs';

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = validateEnemyFiles();
  if (errors.length) {
    console.error(`Falhas de spawns: ${errors.length}`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    const spawns = JSON.parse(fs.readFileSync(path.join(PATHS.data, DATA_FILES.spawns), 'utf8'));
    const roomCount = Object.keys(spawns.rooms || {}).length;
    const spawnCount = Object.values(spawns.rooms || {}).reduce((sum, room) => sum + room.length, 0);
    console.log(`Spawns validos: ${spawnCount} posicoes em ${roomCount} salas; sem referencias quebradas.`);
  }
}
