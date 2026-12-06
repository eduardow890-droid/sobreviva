import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEvents } from './validate-events.mjs';
import { DATA_FILES, PATHS } from '../src/shared/paths.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mapDirectory = path.join(root, PATHS.maps);
const powerStates = new Set(['off', 'emergencia', 'auxiliar', 'principal']);
const doorKinds = new Set(['button', 'card', 'code', 'power', 'manual', 'remote']);

export function validateSystems({ maps, events, sectors, items, terminals }) {
  const errors = [...validateEvents(events, maps, sectors)];
  const mapIds = new Set(maps.map(map => map.id));
  const objectIds = new Set(maps.flatMap(map => (map.objects || []).map(object => object.id)));

  for (const mapId of mapIds) {
    if (!sectors.mapSectors?.[mapId]) errors.push(`Mapa sem setor: ${mapId}`);
  }
  for (const mapId of Object.keys(sectors.mapSectors || {})) {
    if (!mapIds.has(mapId)) errors.push(`Setor referencia mapa inexistente: ${mapId}`);
  }
  for (const [sectorId, sector] of Object.entries(sectors.sectors || {})) {
    if (!powerStates.has(sector.state)) errors.push(`Estado inicial de energia invalido em ${sectorId}: ${sector.state}`);
    if (sector.flashlightInstability != null
      && (!Number.isFinite(Number(sector.flashlightInstability))
        || Number(sector.flashlightInstability) < 0 || Number(sector.flashlightInstability) > 1)) {
      errors.push(`Instabilidade da lanterna invalida em ${sectorId}`);
    }
  }

  if (!items.items?.lanterna?.flicker) errors.push('Configuracao de falhas da lanterna ausente em items.json');
  for (const [itemId, item] of Object.entries(items.items || {})) {
    if (item.category === 'weapon') {
      for (const field of ['damage', 'range', 'cooldown', 'noiseRadius']) {
        if (!Number.isFinite(Number(item.weapon?.[field])) || Number(item.weapon[field]) <= 0) {
          errors.push(`Parametro de arma ${field} invalido em ${itemId}`);
        }
      }
    }
    if (item.throwable && (!Number.isFinite(Number(item.throwable.noiseRadius)) || item.throwable.noiseRadius <= 0)) {
      errors.push(`Configuracao de arremesso invalida em ${itemId}`);
    }
  }
  for (const map of maps) {
    const objects = new Map((map.objects || []).map(object => [object.id, object]));
    for (const object of map.objects || []) {
      if (object.interaction === 'door' && !object.door) errors.push(`Porta sem configuracao: ${object.id}`);
      if (object.door && !doorKinds.has(object.door.kind)) errors.push(`Tipo de porta desconhecido em ${object.id}: ${object.door.kind}`);
      if (object.door?.kind === 'power' && !powerStates.has(object.door.minimumPower)) {
        errors.push(`Energia minima invalida na porta ${object.id}`);
      }
      if (object.interaction === 'button' && !objects.has(object.target)) {
        errors.push(`Botao ${object.id} referencia objeto inexistente: ${object.target}`);
      }
      for (const itemId of object.loot || []) {
        if (!items.items?.[itemId]) errors.push(`Item inexistente ${itemId} em ${object.id}`);
      }
      if (object.interaction === 'use' && !terminals.defaults?.[object.sprite] && !terminals.defaults?.['*'] && !terminals.records?.[object.id]) {
        errors.push(`Objeto use sem texto de terminal: ${object.id}`);
      }
    }
  }
  for (const objectId of Object.keys(terminals.records || {})) {
    if (!objectIds.has(objectId)) errors.push(`Terminal referencia objeto inexistente: ${objectId}`);
  }
  return errors;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
}

function main() {
  const maps = fs.readdirSync(mapDirectory)
    .filter(file => /^mapa-.+\.json$/.test(file))
    .map(file => JSON.parse(fs.readFileSync(path.join(mapDirectory, file), 'utf8')));
  const errors = validateSystems({
    maps,
    events: readJson(path.join(PATHS.data, DATA_FILES.events)),
    sectors: readJson(path.join(PATHS.data, DATA_FILES.sectors)),
    items: readJson(path.join(PATHS.data, DATA_FILES.items)),
    terminals: readJson(path.join(PATHS.data, DATA_FILES.terminals)),
  });
  if (errors.length) {
    console.error(`Falhas de dados de sistemas: ${errors.length}`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Dados validos: ${maps.length} mapas, portas configuradas, setores e itens sem referencias quebradas.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
