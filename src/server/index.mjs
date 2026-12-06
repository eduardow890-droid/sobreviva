import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createState, snapshot, step } from '../shared/sim.js';
import { createObjectiveState, recordObjectiveRoute } from '../shared/objectives.mjs';
import { PATHS } from '../shared/paths.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const publicRoot = path.join(root, PATHS.public);
const sourceRoot = path.join(root, 'src');
const saveRoot = path.join(root, '.room-saves');
const PORT = Number(process.env.PORT || 8080);
const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const mimeTypes = new Map([
  ['.css', 'text/css; charset=utf-8'], ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'], ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'], ['.mjs', 'text/javascript; charset=utf-8'],
  ['.png', 'image/png'], ['.svg', 'image/svg+xml'],
  ['.webmanifest', 'application/manifest+json'],
]);

const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const maps = Object.fromEntries(fs.readdirSync(path.join(root, PATHS.maps))
  .filter(file => /^mapa-[\w-]+\.json$/.test(file))
  .map(file => {
    const map = readJson(path.join(PATHS.maps, file));
    return [map.id, map];
  }));
const definitions = {
  items: readJson(path.join(PATHS.data, 'items.json')),
  sectors: readJson(path.join(PATHS.data, 'sectors.json')),
  navigation: readJson(path.join(PATHS.data, 'nave.json')),
  events: readJson(path.join(PATHS.data, 'events.json')),
  objectives: readJson(path.join(PATHS.data, 'objectives.json')),
  terminals: readJson(path.join(PATHS.data, 'terminais.json')),
};

function staticFile(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  const isSource = decoded === '/src' || decoded.startsWith('/src/');
  const isTool = decoded === '/tools' || decoded.startsWith('/tools/');
  const base = isSource ? sourceRoot : isTool ? path.join(root, 'tools') : publicRoot;
  const relative = isSource ? decoded.slice('/src'.length)
    : isTool ? decoded.slice('/tools'.length) : decoded;
  const filename = path.resolve(base, relative === '/' || relative === '' ? 'index.html' : `.${relative}`);
  return filename === base || filename.startsWith(`${base}${path.sep}`) ? filename : null;
}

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

const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25_000);
server.on('close', () => clearInterval(heartbeat));
function send(ws, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify(data));
}
function roomCode() {
  let code;
  do {
    code = Array.from({ length: 5 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}
function roomFile(code) {
  if (!/^[A-Z0-9]{5}$/.test(code)) throw new Error('Código de sala inválido.');
  return path.join(saveRoot, `${code}.json`);
}
async function saveRoom(room) {
  if (room.savePromise) return room.savePromise;
  room.savePromise = (async () => {
    await fs.promises.mkdir(saveRoot, { recursive: true });
    const filename = roomFile(room.code);
    const temporary = `${filename}.${process.pid}.tmp`;
    await fs.promises.writeFile(temporary, JSON.stringify({
      version: 1, code: room.code, state: room.state, sessions: room.sessions,
      playerCount: room.playerCount,
    }), { mode: 0o600 });
    await fs.promises.rename(temporary, filename);
  })();
  try {
    await room.savePromise;
  } finally {
    room.savePromise = null;
  }
}
async function loadRoom(code) {
  const existing = rooms.get(code);
  if (existing) return existing;
  let stored;
  try { stored = JSON.parse(await fs.promises.readFile(roomFile(code), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (stored.version !== 1 || !stored.state || stored.code !== code) return null;
  const state = stored.state;
  state.objectives = definitions.objectives;
  state.objectiveProgress = createObjectiveState(definitions.objectives, state.objectiveProgress);
  state.flags ||= {};
  state.world ||= {};
  state.objectiveDescription ||= '';
  state.objectiveTarget ||= null;
  state.messageSequence = Math.max(0, Number(state.messageSequence) || 0);
  for (const player of Object.values(state.players || {})) {
    recordObjectiveRoute(
      state.objectiveProgress, definitions.navigation, state.startRoom, player.room || state.startRoom,
    );
    player.lastEventOutputSequence ||= 0;
    player.lastMessageSequence ||= 0;
  }
  state.eventOutput ||= [];
  state.eventOutputSequence ||= 0;
  state.messages ||= [];
  const room = {
    code, state, lobby: {}, sessions: stored.sessions || {},
    sockets: new Map(),
    playerCount: Math.max(0, Math.min(2, Number(stored.playerCount ?? Object.keys(stored.sessions || {}).length) || 0)),
    paused: true, snapshotTicks: 0, lastSaved: Date.now(),
  };
  for (const player of Object.values(room.state.players)) {
    player.connected = false;
    player.command = {};
  }
  room.state.paused = true;
  rooms.set(code, room);
  return room;
}
function newRoom() {
  const code = roomCode();
  const room = {
    code,
    state: createState(maps, [{ id: 'player1', name: 'Jogador 1' }, { id: 'player2', name: 'Jogador 2' }], definitions),
    lobby: {},
    sessions: {}, sockets: new Map(), playerCount: 0, paused: false, snapshotTicks: 0,
    lastSaved: Date.now(),
  };
  room.state.paused = false;
  rooms.set(code, room);
  return room;
}
function connectedCount(room) {
  return [...room.sockets.values()].filter(slot => slot.ws?.readyState === 1).length;
}
function updatePause(room) {
  const disconnectedPartner = room.playerCount >= 2 && connectedCount(room) < 2;
  room.paused = disconnectedPartner;
  room.state.paused = disconnectedPartner;
}
function broadcastLobby(room) {
  const players = Object.fromEntries(Object.entries(room.lobby).map(([id, status]) => [
    id,
    {
      ready: status.ready === true,
      appearance: status.appearance || 'amber',
      connected: room.sockets.get(id)?.ws?.readyState === 1,
    },
  ]));
  for (const slot of room.sockets.values()) send(slot.ws, { type: 'lobby', players });
}

wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  let room;
  let playerId;
  let token;
  let lastSequence = -1;
  let messageWindow = Date.now();
  let messageCount = 0;
  ws.on('message', async raw => {
    const now = Date.now();
    if (now - messageWindow >= 1000) {
      messageWindow = now;
      messageCount = 0;
    }
    messageCount += 1;
    if (messageCount > 45) {
      send(ws, { type: 'error', message: 'Limite de comandos excedido.' });
      ws.close(1008, 'rate limit');
      return;
    }
    let message;
    try { message = JSON.parse(raw.toString()); }
    catch { send(ws, { type: 'error', message: 'Mensagem JSON inválida.' }); return; }
    if (!message || typeof message !== 'object') return;

    if (message.type === 'create' || message.type === 'join') {
      if (room) return;
      token = typeof message.token === 'string' && /^[a-f0-9-]{36}$/i.test(message.token)
        ? message.token : crypto.randomUUID();
      try {
        room = message.type === 'create'
          ? newRoom()
          : await loadRoom(String(message.room || '').toUpperCase());
      } catch (error) {
        send(ws, { type: 'error', message: `Não foi possível carregar a sala: ${error.message}` });
        return;
      }
      if (!room) {
        send(ws, { type: 'error', message: 'Sala não encontrada.' });
        return;
      }
      let slot = room.sessions[token];
      if (!slot) {
        if (room.playerCount >= 2) {
          send(ws, { type: 'error', message: 'A sala já tem dois jogadores.' });
          return;
        }
        playerId = `player${room.playerCount + 1}`;
        room.playerCount += 1;
        slot = room.sessions[token] = { playerId, expiresAt: 0 };
      } else {
        playerId = slot.playerId;
      }
      if (room.sockets.has(playerId)) {
        send(ws, { type: 'error', message: 'Este jogador já está conectado.' });
        return;
      }
      slot.expiresAt = 0;
      room.sockets.set(playerId, { ws, token });
      room.lobby[playerId] = { ready: false, appearance: room.lobby[playerId]?.appearance || 'amber' };
      room.state.players[playerId].connected = true;
      room.state.players[playerId].lastInputAt = Date.now();
      updatePause(room);
      ws.room = room;
      ws.playerId = playerId;
      send(ws, {
        type: 'welcome', room: room.code, playerId, token,
        playerCount: room.playerCount, paused: room.paused,
      });
      send(ws, snapshot(room.state, playerId));
      for (const [peerId, peer] of room.sockets) {
        if (peerId !== playerId) send(peer.ws, { type: 'partner', connected: true });
      }
      broadcastLobby(room);
      return;
    }

    if (message.type === 'lobby' && room && playerId) {
      const current = room.lobby[playerId] || { ready: false, appearance: 'amber' };
      room.lobby[playerId] = {
        ready: message.ready === true,
        appearance: ['amber', 'cyan', 'violet'].includes(message.appearance)
          ? message.appearance : current.appearance,
      };
      broadcastLobby(room);
      return;
    }

    if (message.type === 'signal' && room && playerId) {
      if (!['come', 'danger', 'help', 'silence', 'ping'].includes(message.signal)) return;
      const sender = room.state.players[playerId];
      for (const [peerId, peer] of room.sockets) {
        if (peerId !== playerId) {
          send(peer.ws, {
            type: 'signal',
            signal: message.signal,
            name: sender?.name || 'PARCEIRO',
          });
        }
      }
      return;
    }

    if (message.type !== 'input' || !room || !playerId) return;
    if (!Number.isSafeInteger(message.seq) || message.seq <= lastSequence) return;
    lastSequence = message.seq;
    const input = message.command;
    if (!input || typeof input !== 'object') return;
    const x = Number(input.x);
    const y = Number(input.y);
    const command = {
      x: Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0,
      y: Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0,
      interact: input.interact === true,
      attack: input.attack === true,
      run: input.run === true,
      crouch: input.crouch === true,
      flashlight: input.flashlight === true,
      hide: input.hide === true,
      throw: input.throw === true,
      travel: typeof input.travel === 'string' ? input.travel.slice(0, 40) : null,
      code: typeof input.code === 'string' ? input.code.slice(0, 12) : '',
      intents: Array.isArray(input.intents) ? input.intents.slice(0, 4) : [],
    };
    room.state.players[playerId].command = command;
    room.state.players[playerId].lastInputAt = now;
    room.state.players[playerId].name = typeof input.name === 'string'
      ? input.name.slice(0, 24) : room.state.players[playerId].name;
  });
  ws.on('close', () => {
    if (!room || !playerId) return;
    const slot = room.sessions[token];
    if (slot) slot.expiresAt = Date.now() + 60_000;
    room.sockets.delete(playerId);
    if (room.state.players[playerId]) room.state.players[playerId].connected = false;
    updatePause(room);
    broadcastLobby(room);
    for (const peer of room.sockets.values()) send(peer.ws, {
      type: 'partner', connected: false, paused: room.paused,
    });
    saveRoom(room).catch(error => console.error(`Falha ao salvar sala ${room.code}:`, error));
  });
  ws.on('error', error => console.error('WebSocket:', error.message));
});

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    const occupied = connectedCount(room) > 0;
    for (const player of Object.values(room.state.players)) {
      if (now - (player.lastInputAt || 0) > 180) player.command = {};
    }
    if (occupied && !room.paused) step(room.state, Object.fromEntries(
      Object.entries(room.state.players).map(([id, player]) => [id, player.command || {}]),
    ), 1 / 30);
    room.snapshotTicks += 1;
    if (occupied && room.snapshotTicks >= 2) {
      room.snapshotTicks = 0;
      for (const [playerId, slot] of room.sockets) send(slot.ws, snapshot(room.state, playerId));
      room.state.messages = [];
      room.state.eventOutput = [];
    }
    if (now - room.lastSaved >= 10_000) {
      room.lastSaved = now;
      saveRoom(room).catch(error => console.error(`Falha ao salvar sala ${room.code}:`, error));
    }
    for (const [sessionToken, slot] of Object.entries(room.sessions)) {
      if (slot.expiresAt && slot.expiresAt <= now) {
        delete room.sessions[sessionToken];
        room.playerCount = Math.max(0, room.playerCount - 1);
      }
    }
    if (!occupied && room.playerCount === 0) {
      saveRoom(room).catch(error => console.error(`Falha ao salvar sala ${room.code}:`, error));
      rooms.delete(room.code);
    }
  }
}, 1000 / 30);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Sobreviva Orion-7 em http://0.0.0.0:${server.address().port}`);
});
