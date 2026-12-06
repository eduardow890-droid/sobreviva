import { circleOverlapsRect } from '../src/shared/orion-simulation.mjs';

const ENEMY_STATES = new Set(['oculto', 'dormindo', 'patrulha', 'investigar', 'perseguir', 'atacar', 'atordoado', 'morto']);
const BEHAVIORS = new Set(['patrol', 'investigate', 'pursue', 'attack', 'scream', 'hidden', 'emerge', 'sleep', 'wake', 'push']);

export function validateEnemies({ enemies, spawns, maps }) {
  const errors = [];
  const mapById = new Map(maps.map(map => [map.id, map]));
  for (const [typeId, type] of Object.entries(enemies.types || {})) {
    for (const field of ['health', 'walkSpeed', 'runSpeed', 'damage', 'attackCooldown', 'visionRadius', 'visionAngle', 'hearingMultiplier', 'lightSensitivity', 'scale']) {
      if (!Number.isFinite(Number(type[field])) || Number(type[field]) <= 0) {
        errors.push(`Parametro ${field} invalido no infectado ${typeId}`);
      }
    }
    if (Number(type.visionAngle) > 360) errors.push(`Angulo de visao maior que 360 no infectado ${typeId}`);
    if (!Array.isArray(type.behaviors) || type.behaviors.some(behavior => !BEHAVIORS.has(behavior))) {
      errors.push(`Comportamentos invalidos no infectado ${typeId}`);
    }
  }
  for (const threshold of ['investigate', 'pursue']) {
    const value = Number(enemies.thresholds?.[threshold]);
    if (!Number.isFinite(value) || value < 0 || value > 1) errors.push(`Limiar ${threshold} deve estar entre 0 e 1`);
  }
  for (const [setting, minimum] of Object.entries({
    bleedSeconds: 1,
    reviveSeconds: 0.1,
    reviveHealthPercent: 0.01,
    throwMaxCells: 1,
    hideNoiseRadius: 1,
  })) {
    const value = Number(enemies.survival?.[setting]);
    if (!Number.isFinite(value) || value < minimum) errors.push(`Configuracao de sobrevivencia invalida: ${setting}`);
  }
  if (Number(enemies.thresholds?.investigate) >= Number(enemies.thresholds?.pursue)) {
    errors.push('O limiar de investigar deve ser menor que o de perseguir');
  }

  const ids = new Set();
  for (const [roomId, roomSpawns] of Object.entries(spawns.rooms || {})) {
    const map = mapById.get(roomId);
    if (!map) {
      errors.push(`Spawns referenciam sala inexistente: ${roomId}`);
      continue;
    }
    const solids = [
      ...(map.collisions || []),
      ...(map.objects || [])
        .filter(object => object.solid && !(object.type === 'door' && object.state === 'open'))
        .map(({ x, y, w, h }) => ({ x, y, w, h })),
    ];
    for (const spawn of roomSpawns) {
      if (ids.has(spawn.id)) errors.push(`ID de spawn duplicado: ${spawn.id}`);
      ids.add(spawn.id);
      const type = enemies.types?.[spawn.type];
      if (!type) errors.push(`Tipo de infectado inexistente em ${spawn.id}: ${spawn.type}`);
      if (!ENEMY_STATES.has(spawn.initialState)) errors.push(`Estado inicial invalido em ${spawn.id}: ${spawn.initialState}`);
      if (![spawn.x, spawn.y].every(value => Number.isFinite(Number(value)))) errors.push(`Posicao invalida em ${spawn.id}`);
      else if (type && (spawn.x < 0 || spawn.y < 0 || spawn.x > map.width || spawn.y > map.height
        || solids.some(rect => circleOverlapsRect(spawn.x, spawn.y, Math.max(8, 12 * type.scale), rect)))) {
        errors.push(`Spawn bloqueado ou fora do mapa: ${spawn.id}`);
      }
      if (!Array.isArray(spawn.patrol || [])) errors.push(`Patrulha invalida em ${spawn.id}`);
      for (const point of spawn.patrol || []) {
        if (![point.x, point.y].every(value => Number.isFinite(Number(value)))
          || solids.some(rect => circleOverlapsRect(point.x, point.y, Math.max(8, 12 * (type?.scale || 1)), rect))) {
          errors.push(`Ponto de patrulha invalido ou bloqueado em ${spawn.id}`);
        }
      }
    }
  }
  return errors;
}
