import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATHS } from '../src/shared/paths.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const legacyAssets = path.join(root, PATHS.legacyApartmentAssets);
const map = JSON.parse(fs.readFileSync(path.join(legacyAssets, 'apartamento-vazio.json')));
const atlas = JSON.parse(fs.readFileSync(path.join(legacyAssets, 'moveis-novo.json')));
const objects = map.objects || [];
const EPS = 0.001;
const PLAYER_RADIUS = 22;

const rect = (o) => o.hitbox
  ? { x: o.x + o.hitbox.x, y: o.y + o.hitbox.y, w: o.hitbox.w, h: o.hitbox.h }
  : { x: o.x, y: o.y, w: o.w, h: o.h };
const overlap = (a, b) => a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS &&
  a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;
const expanded = (r, n) => ({ x: r.x - n, y: r.y - n, w: r.w + n * 2, h: r.h + n * 2 });
const label = (o) => o.id || o.sprite || 'objeto';
const isFloor = (o) => o.sprite === 'tapete';
const isNonBlocking = (o) => !o.solid || isFloor(o);

const doorways = [
  { id: 'quarto1-corredor', x: 520, y: 400, w: 64, h: 56 },
  { id: 'banheiro-corredor', x: 480, y: 552, w: 32, h: 88 },
  { id: 'quarto2-corredor', x: 480, y: 820, w: 32, h: 144 },
  { id: 'corredor-sala-superior', x: 600, y: 456, w: 56, h: 112 },
  { id: 'corredor-sala-inferior', x: 600, y: 888, w: 56, h: 208 },
  { id: 'porta-frente', x: 512, y: 1056, w: 88, h: 148 },
];

const errors = [];
const warnings = [];
const walls = map.collisions || [];
const solids = objects.filter(o => o.solid);

for (const doorway of doorways) {
  const width = Math.min(doorway.w, doorway.h);
  if (width < PLAYER_RADIUS * 2) warnings.push(`${doorway.id} tem apenas ${width}px; menor que dois raios do player (${PLAYER_RADIUS * 2}px)`);
}

for (const object of objects) {
  const source = atlas.items[object.sprite];
  if (!source) errors.push(`${label(object)} usa sprite inexistente: ${object.sprite}`);
  if (source && Math.abs(object.h / object.w - source.h / source.w) > .03) {
    warnings.push(`${label(object)} está fora da proporção do atlas (${object.w}x${object.h}; atlas ${source.w}x${source.h})`);
  }
  const r = rect(object);
  for (const wall of walls) if (object.solid && overlap(r, wall)) {
    errors.push(`${label(object)} sobrepõe parede em ${JSON.stringify(r)} / ${JSON.stringify(wall)}`);
  }
  for (const doorway of doorways) if (overlap(expanded(doorway, 40), r)) {
    errors.push(`${label(object)} invade o vão ${doorway.id} com folga de 40px`);
  }
  for (const zone of map.barricadeZones || []) if (overlap(r, zone)) {
    errors.push(`${label(object)} nasce dentro da zona de barricada ${zone.id}`);
  }
}

for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
  if (overlap(rect(solids[i]), rect(solids[j]))) {
    errors.push(`${label(solids[i])} sobrepõe ${label(solids[j])}`);
  }
}

function blockedAt(x, y, clearance = PLAYER_RADIUS) {
  const point = { x: x - clearance, y: y - clearance, w: clearance * 2, h: clearance * 2 };
  return walls.some(w => overlap(point, w)) || solids.some(o => overlap(point, rect(o)));
}

function nearestFree(point, clearance = 0) {
  if (!blockedAt(point[0], point[1], clearance)) return point;
  for (let radius = 16; radius <= 160; radius += 16) {
    for (let y = point[1] - radius; y <= point[1] + radius; y += 16) {
      for (let x = point[0] - radius; x <= point[0] + radius; x += 16) {
        if (x >= 48 && x <= 1216 && y >= 48 && y <= 1096 && !blockedAt(x, y, clearance)) return [x, y];
      }
    }
  }
  return null;
}

function reachable(from, to) {
  const step = 16;
  // Verifica a conectividade geométrica. A largura real das portas é reportada
  // separadamente, pois algumas portas do mapa têm menos de dois raios do player.
  const start = nearestFree(from, 0);
  const target = nearestFree(to, 0);
  if (!start || !target) return false;
  const key = (x, y) => `${x},${y}`;
  const queue = [[Math.round(start[0] / step) * step, Math.round(start[1] / step) * step]];
  const seen = new Set(queue.map(([x, y]) => key(x, y)));
  const targetKey = key(Math.round(target[0] / step) * step, Math.round(target[1] / step) * step);
  while (queue.length) {
    const [x, y] = queue.shift();
    if (key(x, y) === targetKey) return true;
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 48 || nx > 1216 || ny < 48 || ny > 1096 || blockedAt(nx, ny, 0)) continue;
      const k = key(nx, ny);
      if (!seen.has(k)) { seen.add(k); queue.push([nx, ny]); }
    }
  }
  return false;
}

const rooms = {
  quarto1: [340, 220],
  banheiro: [350, 620],
  quarto2: [260, 1040],
  corredor: [556, 700],
  sala: [900, 900],
  entrada: [556, 1040],
};
const roomNames = Object.keys(rooms);
for (let i = 0; i < roomNames.length; i++) for (let j = i + 1; j < roomNames.length; j++) {
  const a = roomNames[i], b = roomNames[j];
  if (!reachable(rooms[a], rooms[b])) errors.push(`não existe caminho livre entre ${a} e ${b}`);
}

if (errors.length) {
  console.error(`Falhas encontradas: ${errors.length}`);
  for (const error of errors) console.error(`- ${error}`);
} else {
  console.log('Nenhuma sobreposição estrutural encontrada.');
}
if (warnings.length) {
  console.warn(`Avisos: ${warnings.length}`);
  for (const warning of warnings) console.warn(`- ${warning}`);
}
console.log(`Objetos verificados: ${objects.length}; caminhos verificados: ${roomNames.length * (roomNames.length - 1) / 2}`);
process.exitCode = errors.length ? 1 : 0;
