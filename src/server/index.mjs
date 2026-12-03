import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { PLAYER_COLLISION_RADIUS } from '../shared/orion-simulation.mjs';
import { PATHS } from '../shared/paths.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const publicRoot = path.join(root, PATHS.public);
const sourceRoot = path.join(root, 'src');
const map = JSON.parse(fs.readFileSync(path.join(root, PATHS.maps, 'mapa-alojamentos.json')));
const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const now = () => Date.now();
const code = () => { let c = ''; do { c = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join(''); } while (rooms.has(c)); return c; };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const blocked = (room, x, y, radius = PLAYER_COLLISION_RADIUS, exceptId = null) => [...(map.collisions || []), ...[...room.players.values()].filter(p => p.id !== exceptId).map(p => ({ x: p.x - p.radius, y: p.y - p.radius, w: p.radius * 2, h: p.radius * 2 }))].some(r => { const px = clamp(x, r.x, r.x + r.w), py = clamp(y, r.y, r.y + r.h); return Math.hypot(x - px, y - py) < radius; });
const mimeTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.webmanifest', 'application/manifest+json'],
]);

function staticFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const isSource = decoded === '/src' || decoded.startsWith('/src/');
  const base = isSource ? sourceRoot : publicRoot;
  const relative = isSource ? decoded.slice('/src'.length) : decoded;
  const filename = path.resolve(base, relative === '/' || relative === '' ? 'index.html' : `.${relative}`);
  return filename === base || filename.startsWith(`${base}${path.sep}`) ? filename : null;
}

function createRoom() {
  const id = code();
  const room = { id, players: new Map(), paused: false, sequence: 0, accessDeniedAt: 0, event: { id: 'prologue-start', step: 0, time: 0, flags: {} }, story: { phase: 'prologue', room: 'alojamentos', started: true, completed: false } };
  rooms.set(id, room); return room;
}
function getRoom(id) { return rooms.get(String(id || '').toUpperCase()); }
function snapshot(room) { return { type: 'snapshot', sequence: room.sequence, paused: room.paused, event: room.event, story: room.story, players: [...room.players.values()].map(p => ({ id: p.id, x: p.x, y: p.y, direction: p.direction, health: p.health })) }; }
function send(ws, data) { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(data)); }

const server = http.createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method || '')) {
    res.writeHead(405, { allow: 'GET, HEAD' }).end('Method not allowed');
    return;
  }
  const filename = staticFile(new URL(req.url || '/', 'http://localhost').pathname);
  if (!filename) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const info = await fs.promises.stat(filename);
    if (!info.isFile()) {
      res.writeHead(404).end('Not found');
      return;
    }
    const body = await fs.promises.readFile(filename);
    res.writeHead(200, {
      'content-type': mimeTypes.get(path.extname(filename)) || 'application/octet-stream',
      'content-length': info.size,
      'cache-control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
      console.error(`Falha ao servir ${filename}:`, error);
      res.writeHead(500).end('Internal server error');
      return;
    }
    res.writeHead(404).end('Not found');
  }
});
const wss = new WebSocketServer({ server });
wss.on('connection', ws => {
  let room = null; let player = null;
  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw); } catch (_) { return; }
    if (msg.type === 'create' || msg.type === 'join') {
      room = msg.type === 'create' ? createRoom() : getRoom(msg.room);
      if (!room || room.players.size >= 2) return send(ws, { type: 'error', message: 'Sala indisponível' });
      player = { id: msg.token || `p${room.players.size + 1}`, x: map.spawn?.player?.x || 512, y: (map.spawn?.player?.y || 592) - room.players.size * 32, radius: PLAYER_COLLISION_RADIUS, health: 100, direction: 'down', command: {} };
      room.players.set(player.id, player); room.paused = false; ws.room = room; ws.player = player;
      send(ws, { type: 'welcome', room: room.id, playerId: player.id });
      send(ws, { type: 'story', action: room.story.room === 'ponte' ? 'room' : 'start', room: room.story.room, completed: room.story.completed });
      for (const peer of wss.clients) if (peer.room === room) send(peer, { type: 'room', players: room.players.size });
    } else if (msg.type === 'input' && room && player) player.command = msg.command || {};
    else if (msg.type === 'story-complete' && room) { room.story.completed = true; room.story.phase = 'chapter1'; for (const peer of wss.clients) if (peer.room === room) send(peer, { type: 'story', action: 'complete', completed: true }); }
  });
  ws.on('close', () => { if (!room || !player) return; player.disconnectedAt = now(); room.paused = true; for (const peer of wss.clients) if (peer.room === room) send(peer, { type: 'paused', reason: 'jogador desconectado' }); setTimeout(() => { if (player.disconnectedAt && now() - player.disconnectedAt > 30000) { room.players.delete(player.id); if (!room.players.size) rooms.delete(room.id); } }, 31000); });
});

setInterval(() => {
  for (const room of rooms.values()) {
    if (room.paused) continue;
    for (const player of room.players.values()) {
      const c = player.command || {}; const x = (c.right ? 1 : 0) - (c.left ? 1 : 0); const y = (c.down ? 1 : 0) - (c.up ? 1 : 0); const len = Math.hypot(x, y) || 1; const speed = c.run ? 112 : 72; const dx = x / len * speed / 20; const dy = y / len * speed / 20;
      if (!blocked(room, player.x + dx, player.y, player.radius, player.id)) player.x += dx;
      if (!blocked(room, player.x, player.y + dy, player.radius, player.id)) player.y += dy;
      player.x = clamp(player.x, player.radius + 8, map.width - player.radius - 8); player.y = clamp(player.y, player.radius + 8, map.height - player.radius - 8);
      if (x || y) player.direction = Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down');
    }
    room.event.time += .05; room.sequence++;
    if (room.story.room === 'alojamentos' && now() >= room.accessDeniedAt
      && [...room.players.values()].some(p => p.x >= 448 && p.x <= 576 && p.y >= 620)) {
      room.accessDeniedAt = now() + 1500;
      for (const peer of wss.clients) if (peer.room === room) send(peer, { type: 'story', action: 'accessDenied' });
    }
    for (const peer of wss.clients) if (peer.room === room) send(peer, snapshot(room));
  }
}, 50);

server.listen(Number(process.env.PORT || 8080), () => console.log(`Sobreviva Orion-7 em http://localhost:${server.address().port}`));
