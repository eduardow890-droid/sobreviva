import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { PLAYER_COLLISION_RADIUS } from './src/shared/orion-simulation.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const map = JSON.parse(fs.readFileSync(path.join(root, 'assets/orion-mapas/mapa-alojamentos.json')));
const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const now = () => Date.now();
const code = () => { let c = ''; do { c = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join(''); } while (rooms.has(c)); return c; };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const blocked = (room, x, y, radius = PLAYER_COLLISION_RADIUS, exceptId = null) => [...(map.collisions || []), ...[...room.players.values()].filter(p => p.id !== exceptId).map(p => ({ x: p.x - p.radius, y: p.y - p.radius, w: p.radius * 2, h: p.radius * 2 }))].some(r => { const px = clamp(x, r.x, r.x + r.w), py = clamp(y, r.y, r.y + r.h); return Math.hypot(x - px, y - py) < radius; });

function createRoom() {
  const id = code();
  const room = { id, players: new Map(), paused: false, sequence: 0, accessDeniedAt: 0, event: { id: 'prologue-start', step: 0, time: 0, flags: {} }, story: { phase: 'prologue', room: 'alojamentos', started: true, completed: false } };
  rooms.set(id, room); return room;
}
function getRoom(id) { return rooms.get(String(id || '').toUpperCase()); }
function snapshot(room) { return { type: 'snapshot', sequence: room.sequence, paused: room.paused, event: room.event, story: room.story, players: [...room.players.values()].map(p => ({ id: p.id, x: p.x, y: p.y, direction: p.direction, health: p.health })) }; }
function send(ws, data) { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(data)); }

const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Sobreviva Orion-7 WebSocket server'); });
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

server.listen(Number(process.env.PORT || 8080), () => console.log('Orion-7 WebSocket em http://localhost:8080'));
