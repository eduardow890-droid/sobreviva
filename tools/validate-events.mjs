import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_FILES, PATHS } from '../src/shared/paths.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mapDirectory = path.join(root, PATHS.maps);
const knownTriggers = new Set(['onStart', 'onEnterRoom', 'onFlag', 'onInteract', 'onTimer', 'ruido', 'luz_vista', 'onNoise', 'onLightSeen']);
const knownSteps = new Set([
  'wait', 'lights', 'sfx', 'dialog', 'pa', 'cameraShake', 'lockInput',
  'unlockInput', 'objective', 'spawn', 'doorState', 'flag', 'companion',
  'hint', 'alarm', 'ventilation', 'power', 'flashlight',
]);

export function validateEvents(definition, maps, powerDefinition = null) {
  const errors = [];
  const roomIds = new Set(maps.map(map => map.id));
  const objectIds = new Set(maps.flatMap(map => (map.objects || []).map(object => object.id)));
  const eventIds = new Set();

  for (const event of definition.events || []) {
    if (!event.id || eventIds.has(event.id)) errors.push(`ID de evento ausente ou duplicado: ${event.id || '(vazio)'}`);
    eventIds.add(event.id);
    if (!knownTriggers.has(event.trigger?.type)) errors.push(`${event.id}: gatilho desconhecido "${event.trigger?.type}"`);
    if (['onEnterRoom', 'ruido', 'luz_vista', 'onNoise', 'onLightSeen'].includes(event.trigger?.type)
      && event.trigger.room && !roomIds.has(event.trigger.room)) {
      errors.push(`${event.id}: sala de gatilho inexistente "${event.trigger.room}"`);
    }
    if (!Array.isArray(event.steps)) {
      errors.push(`${event.id}: "steps" precisa ser uma lista`);
      continue;
    }
    for (const [index, step] of event.steps.entries()) {
      const location = `${event.id}, passo ${index + 1}`;
      if (!knownSteps.has(step.type)) errors.push(`${location}: tipo desconhecido "${step.type}"`);
      if (step.room && !roomIds.has(step.room)) errors.push(`${location}: sala inexistente "${step.room}"`);
      if (step.targetRoom && !roomIds.has(step.targetRoom)) errors.push(`${location}: sala-alvo inexistente "${step.targetRoom}"`);
      if (step.type === 'doorState' && !objectIds.has(step.id)) errors.push(`${location}: objeto inexistente "${step.id}"`);
      if (step.type === 'power' && powerDefinition) {
        if (!powerDefinition.sectors?.[step.sector]) errors.push(`${location}: setor inexistente "${step.sector}"`);
        if (!['off', 'emergencia', 'auxiliar', 'principal'].includes(step.state)) errors.push(`${location}: estado de energia invalido "${step.state}"`);
      }
      if (step.type === 'flashlight' && step.instability != null
        && (Number(step.instability) < 0 || Number(step.instability) > 1)) {
        errors.push(`${location}: instability precisa estar entre 0 e 1`);
      }
    }
  }
  return errors;
}

function main() {
  const definition = JSON.parse(fs.readFileSync(path.join(root, PATHS.data, DATA_FILES.events), 'utf8'));
  const powerDefinition = JSON.parse(fs.readFileSync(path.join(root, PATHS.data, DATA_FILES.sectors), 'utf8'));
  const maps = fs.readdirSync(mapDirectory)
    .filter(file => /^mapa-.+\.json$/.test(file))
    .map(file => JSON.parse(fs.readFileSync(path.join(mapDirectory, file), 'utf8')));
  const errors = validateEvents(definition, maps, powerDefinition);
  if (errors.length) {
    console.error(`Falhas em events.json: ${errors.length}`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }
  const stepCount = definition.events.reduce((count, event) => count + event.steps.length, 0);
  console.log(`events.json válido: ${definition.events.length} evento(s), ${stepCount} passo(s), ${maps.length} sala(s); sem referências quebradas.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
