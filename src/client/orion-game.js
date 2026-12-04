import { gamepadAt, gamepadCommand, keyboardCommand, mergeCommands } from '../shared/orion-controls.mjs';
import {
  allPlayersDowned, applyDamage, circleOverlapsRect, distanceToRect, PLAYER_COLLISION_RADIUS,
  pushSpeed, relocateActor, targetsInFront,
} from '../shared/orion-simulation.mjs';
import {
  addInventoryItem, advanceManualDoor, checkDoorAccess, createNoise, createPowerGrid,
  hasRequiredPower, powerState, readTerminal,
  removeInventoryItem, sectorForMap, setPowerState,
  transferInventoryItem, transferKeyItem, useInventoryItem,
} from '../shared/orion-systems.mjs';
import {
  createFlashlightState, flashlightRadius, flashlightSees, toggleFlashlight,
  updateFlashlight,
} from '../shared/orion-flashlight.mjs';
import {
  connectedDestinations, evaluateRouteRequirements,
} from '../shared/orion-navigation.mjs';
import {
  createSaveSnapshot, migrateSave, restoreRoomWorld, snapshotRoomWorld,
} from '../shared/orion-save.mjs';
import {
  DATA_FILES, SPRITE_FILES, dataUrl, mapDataUrl, mapImageUrl, spriteUrl,
} from '../shared/paths.mjs';
import { EventRunner } from '../shared/event-runner.mjs';
import { CompanionSystem } from '../shared/companion.mjs';
import { LightingSystem } from './lighting.mjs';
import { AudioBus } from './audio-bus.mjs';
import { FurnitureAtlas } from './furniture-sprites.mjs';
import { OrionNetwork } from './network-client.mjs';

(() => {
  'use strict';

  const canvas = document.querySelector('#orion');
  const ctx = canvas.getContext('2d');
  const loading = document.querySelector('#loading');
  const status = document.querySelector('#status');
  const dialog = document.querySelector('#dialog');
  const objective = document.querySelector('#objective');
  const hint = document.querySelector('#hint');
  const inventoryPanel = document.querySelector('#inventory-panel');
  const inventoryContent = document.querySelector('#inventory-content');
  const terminalPanel = document.querySelector('#terminal-panel');
  const codePanel = document.querySelector('#code-panel');
  const startPanel = document.querySelector('#start-panel');
  const shipMapPanel = document.querySelector('#ship-map-panel');
  const gameOverPanel = document.querySelector('#game-over-panel');
  const transitionFade = document.querySelector('#transition-fade');
  const progress = document.querySelector('#interaction-progress');
  const params = new URLSearchParams(location.search);
  const onlineMode = params.has('online');
  const localTwo = params.get('mode') === 'local2' || onlineMode;
  const SAVE_KEY = 'sobreviva.orion.save';
  const FLAGS_KEY = 'sobreviva.orion.flags';
  const keys = new Set();
  const DIR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const FRAME_W = 32, FRAME_H = 40, SCALE = 1.6;

  const state = {
    room: null, map: null, atlas: null, player: null, player2: null, zombies: [],
    time: 0, cameraShake: 0, cameraStrength: 0, inputLocked: false,
    inventory: [null, null, null, null], stats: { hunger: 100, thirst: 100, fatigue: 0, stamina: 100 },
    objective: null, objectiveRoom: null, buttons: [], transitioning: false,
    accessDeniedCooldown: 0, power: null, itemDefinitions: null, terminalDefinitions: null,
    powerDefinition: null, pendingCodeDoor: null, pendingCodeActor: null, uiLocked: false,
    flashlightInstability: 0,
    navigation: null, world: { rooms: {}, dropCounter: 0 }, saveCandidate: null,
    gameActive: false, gameOver: false, connectorArmed: false, autosaveElapsed: 0,
    transit: null, transitionTimer: null, parkedPlayer2: null,
  };

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const loadJson = (src) => fetch(src).then(r => { if (!r.ok) throw new Error(`Falha ao carregar ${src}`); return r.json(); });
  const loadImage = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error(`Falha ao carregar ${src}`)); i.src = src; });

  function actorAnimation(actor) {
    const isPlayer = actor === state.player || actor === state.player2;
    if (actor.dead) return isPlayer ? 'idle' : (actor.deathTime > 0 ? 'death' : 'dead');
    if (!isPlayer && actor.hitFlash > 0) return 'hit';
    if (actor.attack > 0) return 'attack';
    if (actor.action) return actor.action;
    if (actor.pushing) return 'push';
    if (actor.crouch) return 'crouch';
    if (actor.moving) return actor.running ? 'run' : 'walk';
    return 'idle';
  }

  function frame(meta, prefix, name, direction, time) {
    const animation = meta.animations[`${prefix}-${name}-${direction}`] || meta.animations[`${prefix}-idle-down`];
    const count = animation.end - animation.start + 1;
    const f = animation.start + Math.floor(time * animation.frameRate) % count;
    return { sx: (f % meta.meta.columns) * FRAME_W, sy: Math.floor(f / meta.meta.columns) * FRAME_H };
  }

  function solidRects(except) {
    return [
      ...(state.map.collisions || []),
      ...(state.map.objects || []).filter(o => o.solid && o !== except && !(o.type === 'door' && o.state === 'open')).map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h }))
    ];
  }

  function blocked(x, y, radius, except) {
    return solidRects(except).some(rect => circleOverlapsRect(x, y, radius, rect));
  }

  function move(actor, dx, dy, except) {
    if (!blocked(actor.x + dx, actor.y, actor.radius, except)) actor.x += dx;
    if (!blocked(actor.x, actor.y + dy, actor.radius, except)) actor.y += dy;
    actor.x = clamp(actor.x, actor.radius + 8, state.map.width - actor.radius - 8);
    actor.y = clamp(actor.y, actor.radius + 8, state.map.height - actor.radius - 8);
  }

  function nearestInteractive(player) {
    let best = null, bestDistance = 52;
    for (const object of state.map.objects || []) {
      if (!object.interaction) continue;
      const d = distanceToRect(player.x, player.y, object);
      if (d < bestDistance) { best = object; bestDistance = d; }
    }
    return best;
  }

  function sectorName() {
    const sectorId = sectorForMap(state.power, state.transit?.sourceRoom || state.room);
    return state.powerDefinition?.sectors?.[sectorId]?.name || sectorId || 'desconhecido';
  }

  function currentPowerState() {
    return powerState(state.power, sectorForMap(state.power, state.transit?.sourceRoom || state.room));
  }

  function applySectorLighting() {
    const current = currentPowerState();
    const settings = {
      off: { state: 'off', level: 0.02, pulse: false },
      emergencia: { state: 'emergency', level: 0.3, pulse: true, pulseHz: 0.5 },
      auxiliar: { state: 'on', level: 0.55, pulse: false },
      principal: { state: 'on', level: 1, pulse: false },
    }[current];
    if (settings) lighting.set(settings);
  }

  function changePower(sectorId, nextState) {
    const result = setPowerState(state.power, sectorId, nextState);
    if (!result.ok) {
      console.warn(result.message);
      dialog.textContent = result.message;
      return result;
    }
    state.power = result.grid;
    if (sectorForMap(state.power, state.room) === sectorId) applySectorLighting();
    return result;
  }

  function sectorFlashlightInstability() {
    const sectorId = sectorForMap(state.power, state.room);
    const sectorValue = state.powerDefinition?.sectors?.[sectorId]?.flashlightInstability;
    return sectorValue == null ? state.flashlightInstability : clamp(sectorValue, 0, 1);
  }

  function configureFlashlights(step) {
    if (step.instability != null) state.flashlightInstability = clamp(Number(step.instability) || 0, 0, 1);
    if (step.forceFailure) {
      for (const actor of [state.player, state.player2].filter(Boolean)) {
        actor.flashlight.forceFailurePending = true;
      }
    }
  }

  function emitNoise(source, actor, intensity = 1) {
    const event = createNoise(source, actor, intensity);
    if (event) runner?.noise({ ...event, room: state.room });
  }

  function captureCurrentRoom() {
    if (!state.map || !state.room || state.transit) return;
    state.world.rooms[state.room] = snapshotRoomWorld(state.map, state.zombies, state.world.dropCounter);
  }

  function persistGame() {
    if (!state.gameActive || !state.player || state.transit) return false;
    captureCurrentRoom();
    const flags = { ...(runner?.flags || {}) };
    const readings = Object.fromEntries(Object.entries(flags).filter(([key]) => key.startsWith('terminalRead:') || key.startsWith('terminalRecord:')));
    const snapshot = createSaveSnapshot({
      room: state.room,
      players: [state.player, state.player2 || state.parkedPlayer2].filter(Boolean),
      power: { states: { ...state.power.states } },
      flags,
      objective: state.objective || '',
      objectiveRoom: state.objectiveRoom,
      readings,
      world: state.world,
    });
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot));
      return true;
    } catch (error) {
      console.error('Falha ao salvar a partida.', error);
      dialog.textContent = 'Nao foi possivel salvar a partida neste navegador.';
      return false;
    }
  }

  function freezeSnapshot(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.freeze(value);
    for (const child of Object.values(value)) freezeSnapshot(child);
    return value;
  }

  function exposeDebugState() {
    if (params.get('debug') !== '1') return;
    Object.defineProperty(window, '__SOBREVIVA_DEBUG__', {
      configurable: false,
      enumerable: false,
      get: () => {
        const snapshot = JSON.parse(JSON.stringify({
          room: state.room,
          players: [state.player, state.player2].filter(Boolean).map(actor => ({
            id: actor.id, x: actor.x, y: actor.y, health: actor.health, downed: !!actor.downed,
            stunTime: actor.stunTime || 0, interactLatch: !!actor.interactLatch,
            pushBlocked: !!actor.pushBlocked,
            inventory: actor.inventory, keyItems: actor.keyItems, flashlight: actor.flashlight,
          })),
          inventory: {
            player1: state.player?.inventory || [],
            player2: state.player2?.inventory || [],
            keyItems1: state.player?.keyItems || [],
            keyItems2: state.player2?.keyItems || [],
          },
          light: [state.player, state.player2].filter(Boolean).map(actor => actor.flashlight),
          power: state.power?.states || {},
          objective: state.objective || '',
          dialog: dialog.textContent,
          flags: runner?.flags || {},
          world: state.world,
          map: state.map ? {
            width: state.map.width, height: state.map.height,
            collisions: state.map.collisions || [], objects: state.map.objects || [],
          } : null,
          transition: {
            armed: state.connectorArmed,
            open: !shipMapPanel.hidden,
            gameOver: state.gameOver,
            transitioning: state.transitioning,
            connector: state.transit
              ? {
                x: state.transit.entry.x - 48, y: state.transit.entry.y - 32, w: 96, h: 64,
              }
              : state.navigation?.rooms[state.room]?.connector || null,
          },
          controls: {
            gameActive: state.gameActive,
            gameOver: state.gameOver,
            inputLocked: state.inputLocked,
            uiLocked: state.uiLocked,
          },
          panels: {
            inventory: !inventoryPanel.hidden,
            terminal: !terminalPanel.hidden,
            code: !codePanel.hidden,
            start: !startPanel.hidden,
            shipMap: !shipMapPanel.hidden,
            gameOver: !gameOverPanel.hidden,
          },
        }));
        Object.defineProperty(snapshot, 'teleportToObject', {
          enumerable: false,
          value: (objectId, playerId = 'player1') => teleportPlayerToObject(objectId, playerId),
        });
        Object.defineProperty(snapshot, 'skipPrologue', {
          enumerable: false,
          value: () => skipPrologueDebug(),
        });
        return freezeSnapshot(snapshot);
      },
    });
  }

  function teleportPlayerToObject(objectId, playerId = 'player1') {
    if (params.get('debug') !== '1') return { ok: false, reason: 'debug-disabled' };
    const actor = [state.player, state.player2].find(player => player?.id === playerId);
    const object = state.map?.objects?.find(item => item.id === objectId);
    if (!actor || !object || !object.interaction) return { ok: false, reason: 'target-not-found' };
    const candidates = [];
    for (let dy = -64; dy <= 64; dy += 8) {
      for (let dx = -64; dx <= 64; dx += 8) {
        const point = {
          x: object.x + object.w / 2 + dx,
          y: object.y + object.h / 2 + dy,
        };
        if (distanceToRect(point.x, point.y, object) > 48 || blocked(point.x, point.y, actor.radius)) continue;
        const nearest = state.map.objects
          .filter(item => item.interaction)
          .reduce((best, item) => {
            const distance = distanceToRect(point.x, point.y, item);
            return !best || distance < best.distance ? { id: item.id, distance } : best;
          }, null);
        if (nearest?.id === object.id) candidates.push(point);
      }
    }
    candidates.sort((a, b) => distance(a, actor) - distance(b, actor));
    const position = candidates[0];
    if (!position) return { ok: false, reason: 'no-free-interaction-position' };
    actor.x = position.x;
    actor.y = position.y;
    actor.moving = false;
    actor.pushing = null;
    actor.manualDoor = null;
    actor.interactLatch = false;
    actor.pushBlocked = false;
    return { ok: true, position: { x: actor.x, y: actor.y } };
  }

  function skipPrologueDebug() {
    if (params.get('debug') !== '1' || !runner) return { ok: false, reason: 'debug-disabled' };
    runner.queue = null;
    runner.current = 0;
    runner.wait = 0;
    runner.stepStarted = false;
    runner.skipRequested = false;
    runner.paOwnsLock = false;
    runner.flags.introDone = true;
    runner.flags['event:prologue-start'] = true;
    runner.saveFlags();
    state.inputLocked = false;
    state.objective = 'Encontre uma lanterna';
    state.objectiveRoom = state.room;
    objective.textContent = state.objective;
    audio.setAlarm(false);
    audio.setVentilation(0);
    syncUiLock();
    persistGame();
    return { ok: true };
  }

  function collectPartyKeys() {
    return [...new Set([state.player, state.player2].filter(Boolean).flatMap(actor => actor.keyItems))];
  }

  function routeContext() {
    return { power: state.power.states, keyItems: collectPartyKeys(), flags: runner?.flags || {} };
  }

  function displayDestinations() {
    const list = document.querySelector('#ship-destinations');
    const roomLabel = document.querySelector('#ship-map-room');
    list.replaceChildren();
    const entries = state.transit
      ? [{
        id: state.transit.destination,
        name: state.navigation.rooms[state.transit.destination]?.name || state.transit.destination,
        connectionId: state.transit.connectionId,
        ...evaluateRouteRequirements(state.transit.requirements, routeContext()),
      }]
      : connectedDestinations(state.navigation, state.room, routeContext());
    roomLabel.textContent = state.transit
      ? `Corredor — destino: ${state.navigation.rooms[state.transit.destination]?.name || state.transit.destination}`
      : state.navigation.rooms[state.room]?.name || state.room;
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Nenhum destino conectado.';
      list.append(empty);
      return;
    }
    for (const destination of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.room = destination.id;
      button.dataset.connection = destination.connectionId;
      button.disabled = onlineMode;
      button.title = onlineMode ? 'Transicoes ainda nao estao sincronizadas no modo online.' : destination.message;
      const name = document.createElement('span');
      name.textContent = destination.name;
      const detail = document.createElement('small');
      detail.textContent = destination.allowed ? 'Viajar' : destination.message;
      button.append(name, detail);
      list.append(button);
    }
  }

  function openShipMap() {
    if (gameOverPanel && !gameOverPanel.hidden) return;
    displayDestinations();
    shipMapPanel.hidden = false;
    syncUiLock();
  }

  async function corridorMapFor(connectionId) {
    const url = mapDataUrl(`corredor-${connectionId}`);
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (response.ok) return url;
    if (response.status === 404) return null;
    throw new Error(`Nao foi possivel verificar o corredor ${connectionId}: HTTP ${response.status}`);
  }

  async function travelTo(destination, connectionId) {
    const connection = state.navigation.connections.find(item => item.id === connectionId);
    const access = evaluateRouteRequirements(connection?.requirements, routeContext());
    if (!access.allowed) {
      dialog.textContent = destination === 'ponte'
        ? 'Acesso negado: energia principal offline'
        : access.message;
      return;
    }
    if (destination === 'ponte') {
      dialog.textContent = 'Acesso negado: energia principal offline';
      return;
    }
    if (onlineMode) {
      dialog.textContent = 'Transicoes ainda nao estao sincronizadas no modo online.';
      return;
    }
    shipMapPanel.hidden = true;
    syncUiLock();
    state.transitioning = true;
    transitionFade.classList.add('active');
    persistGame();
    state.transitionTimer = setTimeout(async () => {
      try {
        if (state.transit) {
          state.transit = null;
          await loadRoom(destination, { spawnPoint: 'entry' });
        } else {
          const corridorUrl = await corridorMapFor(connectionId);
          if (corridorUrl) {
            await loadRoom(`corredor-${connectionId}`, {
              mapUrl: corridorUrl,
              transitRoute: { connectionId, destination, requirements: connection?.requirements || {} },
            });
          } else {
            await loadRoom(destination, { spawnPoint: 'entry' });
          }
        }
        state.transitioning = false;
        transitionFade.classList.remove('active');
        persistGame();
      } catch (error) {
        state.transitioning = false;
        transitionFade.classList.remove('active');
        console.error('Falha ao trocar de sala.', error);
        dialog.textContent = `Falha ao carregar o destino: ${error.message}`;
      }
    }, 300);
  }

  function updateConnector() {
    if (!state.map || state.transitioning || state.gameOver || !shipMapPanel.hidden || onlineMode) return;
    const roomConfig = state.transit
      ? (() => {
        const point = state.map.spawn?.entry || state.map.spawn?.player
          || { x: state.map.width / 2, y: state.map.height / 2 };
        return { connector: { x: point.x - 48, y: point.y - 32, w: 96, h: 64 } };
      })()
      : state.navigation.rooms[state.room];
    if (!roomConfig?.connector) return;
    const actors = [state.player, state.player2].filter(Boolean);
    const inside = actor => actor.x >= roomConfig.connector.x - actor.radius
      && actor.x <= roomConfig.connector.x + roomConfig.connector.w + actor.radius
      && actor.y >= roomConfig.connector.y - actor.radius
      && actor.y <= roomConfig.connector.y + roomConfig.connector.h + actor.radius;
    const activeActors = actors.filter(actor => !actor.downed);
    if (!state.connectorArmed) {
      if (activeActors.every(actor => !inside(actor))) state.connectorArmed = true;
      return;
    }
    if (activeActors.some(inside)) openShipMap();
  }

  function restorePlayer(saved, id, fallback) {
    const actor = createPlayer(id, saved?.x ?? fallback.x, saved?.y ?? fallback.y);
    if (!saved) return actor;
    Object.assign(actor, {
      ...saved,
      id,
      health: clamp(Number(saved.health) || 0, 0, 100),
      downed: !!saved.downed || Number(saved.health) <= 0,
      inventory: Array.from({ length: 4 }, (_, index) => saved.inventory?.[index] ?? null),
      keyItems: Array.isArray(saved.keyItems) ? [...saved.keyItems] : [],
      flashlight: saved.flashlight || actor.flashlight,
      pushing: null,
      manualDoor: null,
      interactLatch: false,
      attackLatch: false,
      flashlightLatch: false,
    });
    return actor;
  }

  function actorLabel(actor) {
    return actor === state.player2 ? 'J2' : 'J1';
  }

  function collectLoot(player, object) {
    const loot = object.loot;
    if (!Array.isArray(loot) || loot.length === 0) return false;
    const itemId = loot[0];
    const definition = state.itemDefinitions.items[itemId];
    if (!definition) {
      dialog.textContent = `Item sem definicao: ${itemId}`;
      console.error(`Item ${itemId} em ${object.id} nao existe em items.json`);
      return false;
    }
    if (definition.category === 'key') {
      if (player.keyItems.includes(itemId)) {
        dialog.textContent = `${definition.name} ja esta com ${actorLabel(player)}.`;
      } else {
        player.keyItems.push(itemId);
        object.loot = loot.slice(1);
        dialog.textContent = `${definition.name} coletado.`;
      }
    } else {
      const result = addInventoryItem(player.inventory, itemId, 4);
      if (!result.ok) {
        dialog.textContent = result.message;
        return false;
      }
      const flashlight = definition.effect === 'equip_flashlight'
        ? useInventoryItem(result.inventory, result.inventory.indexOf(itemId), player, state.itemDefinitions.items)
        : null;
      if (flashlight && !flashlight.ok) {
        dialog.textContent = flashlight.message;
        return false;
      }
      player.inventory = flashlight?.inventory || result.inventory;
      if (flashlight) player.flashlight = flashlight.actor.flashlight;
      object.loot = loot.slice(1);
      dialog.textContent = `${definition.name} coletado.`;
    }
    emitNoise('pickup', player);
    renderInventory();
    return true;
  }

  function doorAccess(player, door, options = {}) {
    return checkDoorAccess(door.door, {
      keyItems: player.keyItems,
      power: powerState(state.power, sectorForMap(state.power, state.room)),
      ...options,
    });
  }

  function openDoor(player, door, options = {}) {
    if (!door || door.locked) {
      dialog.textContent = 'Porta trancada.';
      return false;
    }
    const access = doorAccess(player, door, options);
    if (!access.allowed) {
      dialog.textContent = access.message;
      return false;
    }
    door.state = door.state === 'open' ? 'closed' : 'open';
    door.solid = door.state !== 'open';
    door.sprite = door.state === 'open' ? (door.spriteOpen || 'porta-aberta') : (door.spriteClosed || 'porta-fechada');
    audio.play('door');
    emitNoise('door', player);
    return true;
  }

  function showTerminal(object) {
    const readIds = Object.keys(runner?.flags || {}).filter(key => key.startsWith('terminalRead:')).map(key => key.slice(13));
    const result = readTerminal(state.terminalDefinitions, object.id, object.sprite, readIds);
    if (!result.ok) {
      document.querySelector('#terminal-title').textContent = 'Sem gravação';
      document.querySelector('#terminal-text').textContent = result.message;
      terminalPanel.hidden = false;
      syncUiLock();
      return;
    }
    if (!hasRequiredPower(currentPowerState(), result.record.minimumPower || 'auxiliar')) {
      dialog.textContent = `Terminal sem energia suficiente (necessaria: ${result.record.minimumPower || 'auxiliar'}).`;
      return;
    }
    runner.flags[`terminalRead:${object.id}`] = true;
    runner.flags[`terminalRecord:${object.id}`] = { title: result.record.title, text: result.record.text };
    runner.saveFlags();
    document.querySelector('#terminal-title').textContent = result.record.title;
    document.querySelector('#terminal-text').textContent = `${result.record.text}${result.alreadyRead ? '\n\n[Registro já lido]' : ''}`;
    terminalPanel.hidden = false;
    syncUiLock();
    renderInventory();
  }

  function startCodeEntry(door, actor) {
    state.pendingCodeDoor = door;
    state.pendingCodeActor = actor;
    codePanel.hidden = false;
    syncUiLock();
    const input = document.querySelector('#door-code');
    input.value = '';
    input.focus();
  }

  function interact(player) {
    const object = nearestInteractive(player);
    if (!object) return;
    runner?.interact({ object: object.id, room: state.room });
    if (object.interaction === 'door') {
      if (object.door?.kind === 'manual') {
        player.manualDoor = object;
        player.manualProgress = 0;
        dialog.textContent = `Segure E por ${object.door.holdSeconds || 2} s para abrir.`;
        return;
      }
      if (object.door?.kind === 'code') { startCodeEntry(object, player); return; }
      openDoor(player, object);
    } else if (object.interaction === 'button') {
      const target = state.map.objects.find(o => o.id === object.target);
      if (!target) {
        console.error(`Botao ${object.id} referencia porta inexistente ${object.target}`);
        dialog.textContent = 'Painel sem resposta.';
        return;
      }
      if (target.door?.kind === 'code') { startCodeEntry(target, player); return; }
      if (target.door?.kind === 'manual') {
        player.manualDoor = target;
        player.manualProgress = 0;
        dialog.textContent = `Segure E por ${target.door.holdSeconds || 2} s para abrir.`;
        return;
      }
      const access = doorAccess(player, target, { buttonActivated: true });
      if (!access.allowed) { dialog.textContent = access.message; return; }
      if (target.state === 'open') {
        openDoor(player, target, { buttonActivated: true });
      } else {
        object.pending = 1;
        object.pendingTarget = target;
        emitNoise('door', player);
      }
    } else if (object.interaction === 'open') {
      object.open = !object.open;
      if (object.spriteOpen) object.sprite = object.open ? object.spriteOpen : object.spriteClosed || object.sprite;
      if (object.open) collectLoot(player, object);
    } else if (object.interaction === 'use' || object.interaction === 'pickup') {
      const collected = collectLoot(player, object);
      if (!collected && object.interaction === 'use') showTerminal(object);
      if (object.interaction === 'pickup' && collected) {
        state.map.objects = state.map.objects.filter(item => item !== object);
      }
    } else if (object.interaction === 'push' && object.movable) {
      player.pushing = object;
    }
  }

  function updateManualDoor(player, pressed, dt) {
    if (!player.manualDoor) return;
    const result = advanceManualDoor(player.manualDoor.door, player.manualProgress, dt, pressed);
    player.manualProgress = result.progress;
    progress.textContent = pressed ? `Abrindo: ${Math.ceil(result.progress * 10) / 10} / ${player.manualDoor.door.holdSeconds || 2} s` : '';
    if (result.complete) {
      openDoor(player, player.manualDoor, { manualComplete: true });
      player.manualDoor = null;
      player.manualProgress = 0;
      progress.textContent = '';
    } else if (result.cancelled) {
      player.manualDoor = null;
      player.manualProgress = 0;
      progress.textContent = '';
      dialog.textContent = 'Abertura cancelada.';
    }
  }

  function rectanglesOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x
      && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function pushObject(player, object, dt) {
    if (!object || !object.movable) return false;
    const vector = DIR[player.direction] || DIR.down;
    const amount = pushSpeed(object.weight || 1) * dt;
    const dx = vector[0] * amount, dy = vector[1] * amount;
    const next = { x: object.x + dx, y: object.y + dy, w: object.w, h: object.h };
    const occupiedByActor = [state.player, state.player2].some(actor => actor && actor !== player && !actor.downed
      && rectanglesOverlap(next, { x: actor.x - actor.radius, y: actor.y - actor.radius, w: actor.radius * 2, h: actor.radius * 2 }));
    const hit = next.x < 0 || next.y < 0 || next.x + next.w > state.map.width || next.y + next.h > state.map.height
      || occupiedByActor || solidRects(object).some(rect => rectanglesOverlap(next, rect));
    if (hit) return false;
    object.x = next.x;
    object.y = next.y;
    move(player, dx, dy, object);
    return true;
  }

  function hitZombies(actor) {
    const vector = DIR[actor.direction] || DIR.down;
    const targets = targetsInFront(actor, state.zombies);
    for (const zombie of targets) {
      const damage = applyDamage(zombie.health, 25);
      zombie.health = damage.health;
      zombie.hitFlash = .3;
      zombie.stunTime = .3;
      move(zombie, vector[0] * 8, vector[1] * 8);
      audio.play('hit');
      if (damage.downed) { zombie.dead = true; zombie.moving = false; zombie.deathTime = .9; zombie.deathClock = 0; }
    }
    if (targets.length) emitNoise('impact', actor);
  }

  function updateActor(actor, command, dt) {
    if (!actor || actor.downed) return;
    actor.stunTime = Math.max(0, (actor.stunTime || 0) - dt);
    if (command.flashlight && !actor.flashlightLatch) {
      actor.flashlight = toggleFlashlight(actor.flashlight, { instability: sectorFlashlightInstability() });
      dialog.textContent = actor.flashlight.message;
    }
    actor.flashlightLatch = command.flashlight;
    const len = Math.hypot(command.x, command.y) || 1;
    actor.moving = command.x !== 0 || command.y !== 0;
    actor.running = command.run;
    actor.crouch = command.crouch;
    if (actor.moving) actor.direction = Math.abs(command.x) > Math.abs(command.y) ? (command.x < 0 ? 'left' : 'right') : (command.y < 0 ? 'up' : 'down');
    if (actor.stunTime > 0) {
      actor.moving = false;
      actor.running = false;
      actor.pushing = null;
      actor.attack = Math.max(0, actor.attack - dt);
      actor.interactLatch = command.interact;
      actor.attackLatch = command.attack;
      updateManualDoor(actor, false, dt);
      return;
    }
    const speed = actor.crouch ? 35 : actor.running ? 112 : 72;
    move(actor, command.x / len * speed * dt, command.y / len * speed * dt);
    actor.noiseCooldown = Math.max(0, (actor.noiseCooldown || 0) - dt);
    if (actor.running && actor.moving && actor.noiseCooldown <= 0) {
      emitNoise('run', actor);
      actor.noiseCooldown = .85;
    }
    if (command.interact) {
      if (!actor.interactLatch && !actor.pushBlocked) interact(actor);
      if (actor.interactLatch && actor.pushing && !pushObject(actor, actor.pushing, dt)) {
        actor.pushing = null;
        actor.pushBlocked = true;
        emitNoise('impact', actor);
      }
    } else {
      actor.pushing = null;
      actor.pushBlocked = false;
    }
    updateManualDoor(actor, command.interact, dt);
    actor.interactLatch = command.interact;
    actor.attack = Math.max(0, actor.attack - dt);
    if (command.attack && !actor.attackLatch) { actor.attack = .4; hitZombies(actor); }
    actor.attackLatch = command.attack;
  }

  function updateZombies(dt) {
    const targets = [state.player, state.player2].filter(actor => actor && !actor.downed);
    for (const z of state.zombies) {
      z.hitFlash = Math.max(0, (z.hitFlash || 0) - dt);
      if (z.dead) { z.deathTime = Math.max(0, (z.deathTime || 0) - dt); z.deathClock = (z.deathClock || 0) + dt; continue; }
      const seenByLight = [state.player, state.player2].filter(Boolean)
        .some(actor => flashlightSees(actor.flashlight, actor, z, state.time));
      if (seenByLight && !z.lightSeen) runner?.lightSeen({ type: 'luz_vista', room: state.room, position: { x: z.x, y: z.y } });
      z.lightSeen = seenByLight;
      z.stunTime = Math.max(0, (z.stunTime || 0) - dt);
      if (z.stunTime > 0 || targets.length === 0) continue;
      const target = targets.reduce((a, b) => distance(a, z) < distance(b, z) ? a : b);
      const dx = target.x - z.x, dy = target.y - z.y, d = Math.hypot(dx, dy);
      z.direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
      if (d > 28) { z.moving = true; move(z, dx / (d || 1) * (z.speed || 24) * dt, dy / (d || 1) * (z.speed || 24) * dt); }
      else {
        z.moving = false;
        z.attackTimer = (z.attackTimer || 0) - dt;
        if (z.attackTimer <= 0) {
          const damage = applyDamage(target.health, 8);
          target.health = damage.health;
          target.hitFlash = .3;
          target.stunTime = .3;
          if (damage.downed) {
            target.downed = true;
            target.pushing = null;
            target.moving = false;
            dialog.textContent = `${target.id === 'player2' ? 'J2' : 'J1'} CAÍDO — sem resposta.`;
          }
          z.attackTimer = 1.2;
        }
      }
    }
  }

  function updateButtons(dt) {
    for (const object of state.map.objects || []) {
      if (!object.pending) continue;
      object.pending -= dt;
      if (object.pending <= 0) {
        const target = object.pendingTarget;
        if (target) { target.state = 'open'; target.solid = false; target.sprite = target.spriteOpen || 'porta-aberta'; audio.play('door'); }
        object.pending = 0;
      }
    }
  }

  function renderInventory() {
    if (!inventoryContent) return;
    inventoryContent.replaceChildren();
    const actors = [state.player, onlineMode ? null : state.player2].filter(Boolean);
    const hasLocalPartner = !!state.player2 && !onlineMode;
    for (const [playerIndex, actor] of actors.entries()) {
      const section = document.createElement('section');
      section.className = 'inventory-player';
      const heading = document.createElement('h3');
      heading.textContent = `${actorLabel(actor)} — ${actor.downed ? 'CAÍDO' : `Vida ${Math.round(actor.health)}`}`;
      section.append(heading);
      actor.inventory.forEach((itemId, slot) => {
        const row = document.createElement('div');
        row.className = 'inventory-row';
        const name = document.createElement('span');
        name.textContent = `${slot + 1}. ${itemId ? state.itemDefinitions.items[itemId]?.name || itemId : 'Vazio'}`;
        row.append(name);
        if (itemId) {
          const actions = document.createElement('span');
          actions.className = 'inventory-actions';
          for (const [action, label] of [['use', 'Usar'], ['drop', 'Largar'], ['transfer', 'Entregar']]) {
            if (action === 'transfer' && !hasLocalPartner) continue;
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            button.dataset.action = action;
            button.dataset.player = String(playerIndex);
            button.dataset.slot = String(slot);
            actions.append(button);
          }
          row.append(actions);
        }
        section.append(row);
      });
      const keys = document.createElement('p');
      keys.className = 'key-items';
      const keyNames = actor.keyItems.map(id => state.itemDefinitions.items[id]?.name || id);
      keys.textContent = `Itens-chave: ${keyNames.length ? keyNames.join(', ') : 'nenhum'}`;
      section.append(keys);
      if (hasLocalPartner && actor.keyItems.length) {
        actor.keyItems.forEach(itemId => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = `Entregar ${state.itemDefinitions.items[itemId]?.name || itemId}`;
          button.dataset.action = 'transfer-key';
          button.dataset.player = String(playerIndex);
          button.dataset.item = itemId;
          section.append(button);
        });
      }
      const flashlight = document.createElement('p');
      flashlight.className = 'key-items';
      flashlight.textContent = `Lanterna: ${actor.flashlight.has ? (actor.flashlight.on ? 'ligada' : 'desligada') : 'não encontrada'}`;
      section.append(flashlight);
      inventoryContent.append(section);
    }
  }

  function inventoryAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const playerIndex = Number(button.dataset.player);
    const actor = [state.player, onlineMode ? null : state.player2].filter(Boolean)[playerIndex];
    if (!actor) return;
    const action = button.dataset.action;
    if (action === 'use') {
      const result = useInventoryItem(actor.inventory, Number(button.dataset.slot), actor, state.itemDefinitions.items);
      if (!result.ok) dialog.textContent = result.message;
      else {
        actor.inventory = result.inventory;
        actor.flashlight = result.actor.flashlight;
        dialog.textContent = result.message;
      }
    } else if (action === 'drop') {
      const result = removeInventoryItem(actor.inventory, Number(button.dataset.slot));
      if (!result.ok) return;
      actor.inventory = result.inventory;
      state.world.dropCounter += 1;
      state.map.objects.push({
        id: `drop-${state.room}-${state.world.dropCounter}`, x: actor.x - 8, y: actor.y - 8,
        w: 16, h: 16, solid: false, movable: false, interaction: 'pickup',
        loot: [result.item], itemPickup: true,
      });
      emitNoise('drop', actor);
    } else if (action === 'transfer') {
      const partner = actor === state.player ? (onlineMode ? null : state.player2) : state.player;
      if (!partner) return;
      const result = transferInventoryItem(actor.inventory, partner.inventory, Number(button.dataset.slot));
      if (!result.ok) dialog.textContent = result.message;
      else { actor.inventory = result.from; partner.inventory = result.to; dialog.textContent = result.message; }
    } else if (action === 'transfer-key') {
      const partner = actor === state.player ? (onlineMode ? null : state.player2) : state.player;
      if (!partner) return;
      const result = transferKeyItem(actor.keyItems, partner.keyItems, button.dataset.item);
      if (!result.ok) dialog.textContent = result.message;
      else { actor.keyItems = result.from; partner.keyItems = result.to; dialog.textContent = result.message; }
    }
    renderInventory();
  }

  function showReadings() {
    const ids = Object.keys(runner?.flags || {}).filter(key => key.startsWith('terminalRead:')).map(key => key.slice(13));
    const lines = ids.map(id => {
      const record = runner.flags[`terminalRecord:${id}`]
        || state.terminalDefinitions.records[id]
        || state.terminalDefinitions.defaults.terminal;
      return `${record.title}\n${record.text}`;
    });
    document.querySelector('#terminal-title').textContent = 'Gravações já lidas';
    document.querySelector('#terminal-text').textContent = lines.length ? lines.join('\n\n') : 'Nenhuma gravação lida.';
    terminalPanel.hidden = false;
    syncUiLock();
  }

  function syncUiLock() {
    state.uiLocked = !onlineMode && [
      inventoryPanel, terminalPanel, codePanel, startPanel, shipMapPanel, gameOverPanel,
    ].some(panel => panel && !panel.hidden);
  }

  function closePanel(panel) {
    if (panel) panel.hidden = true;
    if (panel === codePanel) {
      state.pendingCodeDoor = null;
      state.pendingCodeActor = null;
    }
    if (panel === shipMapPanel) state.connectorArmed = false;
    syncUiLock();
  }

  function transitionIfNeeded() {
    if (onlineMode || state.room !== 'alojamentos') return;
    const approachingExit = [state.player, state.player2].some(player => player
      && player.x >= 448 && player.x <= 576 && player.y >= 620);
    if (approachingExit && state.accessDeniedCooldown <= 0) {
      state.accessDeniedCooldown = 1.5;
      dialog.textContent = 'Acesso negado: energia principal offline';
    }
  }

  function createPlayer(id, x, y) {
    const lantern = state.itemDefinitions.items.lanterna;
    const seed = [...id].reduce((value, char) => Math.imul(value ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
    return {
      id, x, y, radius: PLAYER_COLLISION_RADIUS, direction: 'down', health: 100,
      flashlight: createFlashlightState({ seed, radius: lantern.radius, flicker: lantern.flicker }),
      inventory: [null, null, null, null], keyItems: [], flashlightLatch: false,
      moving: false, running: false, crouch: false, attack: 0,
    };
  }

  async function loadRoom(id, {
    entry = null,
    spawnPoint = 'entry',
    preservePositions = false,
    mapUrl = null,
    transitRoute = null,
  } = {}) {
    if (id === 'ponte' && !transitRoute) {
      dialog.textContent = 'Acesso negado: energia principal offline';
      return;
    }
    const source = mapUrl || mapDataUrl(id);
    const baseMap = await loadJson(source);
    const roomId = transitRoute ? `corredor-${transitRoute.connectionId}` : id;
    state.transit = transitRoute ? {
      ...transitRoute,
      sourceRoom: state.room,
      entry: baseMap.spawn?.entry || baseMap.spawn?.player || { x: baseMap.width / 2, y: baseMap.height / 2 },
    } : null;
    const savedRoom = transitRoute ? null : state.world.rooms[id];
    const map = restoreRoomWorld(baseMap, savedRoom);
    for (const object of map.objects || []) {
      if (object.interaction !== 'door' && object.type !== 'door') continue;
      object.spriteClosed ||= object.sprite || 'porta-fechada';
      object.spriteOpen ||= 'porta-aberta';
      object.sprite = object.state === 'open' ? object.spriteOpen : object.spriteClosed;
    }
    state.room = roomId;
    state.map = map;
    state.mapImage = await loadImage(mapImageUrl(map.image));
    applySectorLighting();
    canvas.width = map.width; canvas.height = map.height;
    const configuredSpawn = spawnPoint === 'start' ? map.spawn?.start : map.spawn?.entry;
    const defaultEntry = entry || (transitRoute ? state.transit.entry : null)
      || (spawnPoint === 'start' ? configuredSpawn?.player1 || configuredSpawn?.player : configuredSpawn)
      || state.navigation?.rooms[id]?.entry
      || map.spawn?.player
      || { x: map.width / 2, y: map.height / 2 };
    const spawn = defaultEntry;
    const spawn2 = spawnPoint === 'start' && configuredSpawn?.player2
      ? configuredSpawn.player2
      : { x: spawn.x + 28, y: spawn.y };
    state.player ||= createPlayer('player1', spawn.x, spawn.y);
    if (!preservePositions) state.player = relocateActor(state.player, spawn.x, spawn.y);
    state.inventory = state.player.inventory;
    if (localTwo) {
      state.player2 ||= createPlayer('player2', spawn2.x, spawn2.y);
      if (!preservePositions) state.player2 = relocateActor(state.player2, spawn2.x, spawn2.y);
    }
    if (companion.actor && !localTwo) { companion.actor.x = spawn.x - 48; companion.actor.y = spawn.y + 24; }
    state.zombies = savedRoom?.zombies ? JSON.parse(JSON.stringify(savedRoom.zombies)) : [];
    if (savedRoom) state.world.dropCounter = Math.max(state.world.dropCounter, Number(savedRoom.dropCounter) || 0);
    state.connectorArmed = false;
    // A primeira sala é carregada antes do EventRunner existir.
    // Nas transições seguintes, o evento de entrada é disparado normalmente.
    if (!transitRoute) runner?.trigger('onEnterRoom', { room: id });
  }

  function drawActor(actor, sheet, meta, prefix) {
    const animationTime = actor.dead && actor.deathClock != null ? actor.deathClock : state.time;
    const f = frame(meta, prefix, actorAnimation(actor), actor.direction, animationTime);
    const w = FRAME_W * SCALE, h = FRAME_H * SCALE;
    ctx.drawImage(sheet, f.sx, f.sy, FRAME_W, FRAME_H, actor.x - w / 2, actor.y - h + 12, w, h);
  }

  function drawDownedWarning(actor, label) {
    if (!actor?.downed) return;
    ctx.font = 'bold 16px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#290707';
    ctx.fillRect(actor.x - 39, actor.y - 78, 78, 23);
    ctx.fillStyle = '#ff7777';
    ctx.fillText(`${label} CAÍDO`, actor.x, actor.y - 61);
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const shakeX = state.cameraShake > 0 ? (Math.random() - .5) * state.cameraStrength : 0;
    const shakeY = state.cameraShake > 0 ? (Math.random() - .5) * state.cameraStrength : 0;
    ctx.save(); ctx.translate(shakeX, shakeY);
    ctx.drawImage(state.mapImage, 0, 0, state.map.width, state.map.height);
    const objects = [...(state.map.objects || [])].sort((a, b) => (a.y + a.h) - (b.y + b.h));
    for (const object of objects) {
      if (object.itemPickup) {
        ctx.fillStyle = '#e4ad63';
        ctx.beginPath(); ctx.arc(object.x + object.w / 2, object.y + object.h / 2, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#080b10'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center';
        ctx.fillText((state.itemDefinitions.items[object.loot?.[0]]?.name || '?').slice(0, 1), object.x + object.w / 2, object.y + object.h / 2 + 4);
      } else {
        const sprite = state.atlas.sprites[object.sprite];
        if (sprite) FurnitureAtlas.draw(ctx, sprite, object);
      }
    }
    for (const z of state.zombies) drawActor(z, sheets.zombie, sheets.zombieMeta, 'zombie');
    drawActor(state.player, sheets.player, sheets.playerMeta, 'player');
    drawDownedWarning(state.player, 'J1');
    if (state.player2) {
      drawActor(state.player2, sheets.player, sheets.playerMeta, 'player');
      drawDownedWarning(state.player2, 'J2');
    }
    if (companion.actor && !localTwo) drawActor(companion.actor, sheets.player, sheets.playerMeta, 'player');
    lighting.draw(ctx, [state.player, state.player2].filter(Boolean), state.time);
    ctx.restore();
    if (state.objective && state.room !== state.objectiveRoom) { ctx.fillStyle = '#f4d39a'; ctx.font = 'bold 24px system-ui'; ctx.fillText('➜', canvas.width - 42, canvas.height / 2); }
    if (!localTwo && companion.messageTime > 0) dialog.textContent = `COMPANHEIRO: ${companion.message}`;
    const playerOneStatus = `J1 ${state.player.downed ? 'CAÍDO' : `vida ${Math.round(state.player.health)}`} · itens ${state.player.inventory.filter(Boolean).length}/4`;
    const playerTwoStatus = state.player2
      ? ` · J2 ${state.player2.downed ? 'CAÍDO' : `vida ${Math.round(state.player2.health)}`} · itens ${state.player2.inventory.filter(Boolean).length}/4`
      : '';
    const power = currentPowerState();
    status.textContent = `Orion-7 · ${state.room} · ${sectorName()} (${power}) · ${playerOneStatus}${playerTwoStatus}`;
    const keyNames = actor => actor?.keyItems.map(id => state.itemDefinitions.items[id]?.name || id).join(', ') || 'nenhum';
    const keyHud = document.querySelector('#key-items-hud');
    if (keyHud) keyHud.textContent = `Itens-chave J1: ${keyNames(state.player)}${state.player2 && !onlineMode ? ` · J2: ${keyNames(state.player2)}` : ''}`;
  }

  const audio = new AudioBus(window.AudioContext || window.webkitAudioContext);
  const lighting = new LightingSystem(1024, 800);
  const companion = new CompanionSystem();
  const sheets = {};
  let runner;
  let network = null;

  function setupRunner(definition) {
    runner = new EventRunner(definition, {
      lights: { set: step => lighting.set(step) }, audio,
      power: { set: (sector, power) => changePower(sector, power) },
      flashlight: { set: step => configureFlashlights(step) },
      camera: { shake: (strength, duration) => { state.cameraShake = duration; state.cameraStrength = strength; } },
      input: { lock: value => { state.inputLocked = value; }, isLocked: () => state.inputLocked },
      objective: { set: (text, room) => { state.objective = text; state.objectiveRoom = room; objective.textContent = text; } },
      dialog: { show: (speaker, text) => { dialog.textContent = speaker ? `${speaker}: ${text}` : text; }, hint: text => { hint.textContent = text; hint.classList.add('visible'); setTimeout(() => hint.classList.remove('visible'), 3500); } },
      spawn: step => { if (step.room === state.room) state.zombies.push({ x: step.x, y: step.y, radius: 18, direction: 'down', moving: false, health: 100, speed: step.speed || 24 }); },
      companion: { command: step => companion.command(step) },
      flags: { changed: (name) => { if (name === 'chapter1Complete') network?.storyComplete(); } }, allowSkip: () => true,
      log: console.warn,
    }, { storageKey: 'sobreviva.orion.flags', storage: window.localStorage });
    if (!localTwo) companion.create(state.player);
    if (onlineMode) {
      // O estado da história online pertence à sala, não ao localStorage de cada navegador.
      delete runner.flags.introDone;
      delete runner.flags['event:prologue-start'];
    }
  }

  function readSaveCandidate() {
    let raw;
    try {
      raw = localStorage.getItem(SAVE_KEY);
    } catch (error) {
      state.saveReadFailed = true;
      console.error('Falha ao ler save local.', error);
      document.querySelector('#save-message').textContent = 'Save local indisponivel neste navegador.';
      return null;
    }
    if (!raw) return null;
    const result = migrateSave(raw);
    if (!result.ok) {
      state.saveReadFailed = true;
      document.querySelector('#save-message').textContent = result.message;
      console.warn(result.message);
      return null;
    }
    if (result.migrated) {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(result.save));
      } catch (error) {
        console.error('Falha ao gravar a migracao do save.', error);
      }
    }
    return result.save;
  }

  function beginNewGame() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (error) {
      console.error('Falha ao limpar o save anterior.', error);
    }
    state.saveCandidate = null;
    state.world = { rooms: {}, dropCounter: 0 };
    state.power = createPowerGrid(state.powerDefinition);
    state.player = null;
    state.player2 = null;
    state.parkedPlayer2 = null;
    state.zombies = [];
    state.transit = null;
    state.gameOver = false;
    state.gameActive = true;
    state.autosaveElapsed = 0;
    state.objective = '';
    state.objectiveRoom = null;
    state.flashlightInstability = 0;
    state.connectorArmed = false;
    state.inputLocked = false;
    state.startScreenRequested = false;
    startPanel.hidden = true;
    gameOverPanel.hidden = true;
    shipMapPanel.hidden = true;
    objective.textContent = '';
    if (runner) {
      runner.flags = {};
      runner.queue = null;
      runner.current = 0;
      runner.wait = 0;
      runner.paOwnsLock = false;
      runner.context.input.lock(false);
      runner.saveFlags();
    }
    audio.setAlarm(false);
    audio.setVentilation(0);
    return loadRoom(state.navigation.startRoom, { spawnPoint: 'start' }).then(() => {
      if (runner) runner.trigger('onStart');
      syncUiLock();
      persistGame();
    });
  }

  function continueGame() {
    const saved = state.saveCandidate;
    if (!saved) return;
    state.world = JSON.parse(JSON.stringify(saved.world));
    state.power = createPowerGrid(state.powerDefinition, saved.power.states || {});
    state.objective = saved.objective || '';
    state.objectiveRoom = saved.objectiveRoom || null;
    state.world.dropCounter = Math.max(state.world.dropCounter, Number(saved.world.dropCounter) || 0);
    const fallback = state.navigation.rooms[saved.room]?.entry || state.navigation.rooms[state.navigation.startRoom].entry;
    state.player = restorePlayer(saved.players[0], saved.players[0]?.id || 'player1', fallback);
    state.player2 = saved.players[1]
      && localTwo
      ? restorePlayer(saved.players[1], 'player2', { x: fallback.x + 28, y: fallback.y })
      : null;
    state.parkedPlayer2 = !localTwo ? saved.players[1] || null : null;
    if (runner) {
      runner.flags = { ...saved.flags, ...saved.readings };
      runner.queue = null;
      runner.current = 0;
      runner.wait = 0;
      if (!runner.flags.introDone && !onlineMode) delete runner.flags['event:prologue-start'];
      runner.saveFlags();
    }
    objective.textContent = state.objective;
    startPanel.hidden = true;
    state.gameActive = true;
    state.gameOver = false;
    state.autosaveElapsed = 0;
    loadRoom(saved.room, {
      entry: { x: state.player.x, y: state.player.y },
      preservePositions: true,
    }).then(() => {
      if (state.objective) objective.textContent = state.objective;
      if (!runner.flags.introDone && !onlineMode) runner.trigger('onStart');
      syncUiLock();
      persistGame();
    }).catch(error => {
      console.error('Falha ao continuar a partida.', error);
      state.gameActive = false;
      dialog.textContent = `Falha ao carregar o save: ${error.message}`;
    });
  }

  function restartGame() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(FLAGS_KEY);
    } catch (error) {
      console.error('Falha ao limpar dados antes de reiniciar.', error);
    }
    location.reload();
  }

  function showGameOver() {
    if (state.gameOver) return;
    state.gameOver = true;
    gameOverPanel.hidden = false;
    syncUiLock();
    persistGame();
  }

  async function boot() {
    const [definition, playerMeta, zombieMeta, playerSheet, zombieSheet, atlas, powerDefinition, itemDefinitions, terminalDefinitions, navigation] = await Promise.all([
      loadJson(dataUrl(DATA_FILES.events)), loadJson(spriteUrl(SPRITE_FILES.playerMeta)), loadJson(spriteUrl(SPRITE_FILES.zombieMeta)),
      loadImage(spriteUrl(SPRITE_FILES.playerImage)), loadImage(spriteUrl(SPRITE_FILES.zombieImage)),
      FurnitureAtlas.load(spriteUrl(SPRITE_FILES.objectAtlasMeta)),
      loadJson(dataUrl(DATA_FILES.sectors)), loadJson(dataUrl(DATA_FILES.items)),
      loadJson(dataUrl(DATA_FILES.terminals)), loadJson(dataUrl(DATA_FILES.navigation)),
    ]);
    state.powerDefinition = powerDefinition;
    state.power = createPowerGrid(powerDefinition);
    state.itemDefinitions = itemDefinitions;
    state.terminalDefinitions = terminalDefinitions;
    state.navigation = navigation;
    sheets.playerMeta = playerMeta; sheets.zombieMeta = zombieMeta; sheets.player = playerSheet; sheets.zombie = zombieSheet;
    state.atlas = atlas;
    await loadRoom(navigation.startRoom);
    setupRunner(definition);
    exposeDebugState();
    const saved = !onlineMode ? readSaveCandidate() : null;
    if (saved && navigation.rooms[saved.room]) {
      state.saveCandidate = saved;
      const continueButton = document.querySelector('#continue-game');
      continueButton.hidden = false;
      document.querySelector('#save-message').textContent = `Save encontrado — ${navigation.rooms[saved.room].name}.`;
      startPanel.hidden = false;
      state.gameActive = false;
      syncUiLock();
    } else {
      if (saved) {
        document.querySelector('#save-message').textContent = `Sala do save desconhecida: ${saved.room}. Inicie uma nova partida.`;
      }
      if (onlineMode) {
        state.gameActive = true;
      } else if (state.saveReadFailed) {
        startPanel.hidden = false;
        document.querySelector('#continue-game').hidden = true;
        state.gameActive = false;
        syncUiLock();
      } else {
        await beginNewGame();
      }
    }
    document.querySelector('#skip-prologue').disabled = false;
    if (onlineMode) {
      network = new OrionNetwork(params.get('ws') || `ws://${location.hostname || 'localhost'}:8080`, {
        status: text => { status.textContent = `Online: ${text}`; },
        message: message => {
          if (message.type === 'welcome') status.textContent = `Sala ${message.room} · jogador ${message.playerId}`;
          if (message.type === 'story') {
            if (message.action === 'start' && state.room === 'alojamentos') runner.trigger('onStart');
            if (message.action === 'room' && message.room) {
              if (message.room === 'ponte') dialog.textContent = 'Acesso negado: energia principal offline';
              else if (state.room !== message.room) loadRoom(message.room);
            }
            if (message.action === 'complete') runner.flags.chapter1Complete = true;
          }
          if (message.type === 'snapshot') {
            for (const remote of message.players || []) if (remote.id !== network?.playerId) {
              if (!state.player2) state.player2 = createPlayer(remote.id, remote.x, remote.y);
              Object.assign(state.player2, remote);
            }
          }
          if (message.type === 'story' && message.action === 'accessDenied') {
            dialog.textContent = 'Acesso negado: energia principal offline';
          }
        }
      });
      network.connect(params.get('room') ? 'join' : 'create', params.get('room'));
    }
    loading.classList.add('ready'); requestAnimationFrame(loop);
  }

  function loop(now) {
    const dt = Math.min(.05, (now - (state.last || now)) / 1000); state.last = now; state.time += dt;
    state.accessDeniedCooldown = Math.max(0, state.accessDeniedCooldown - dt);
    const gamepads = navigator.getGamepads?.() || [];
    const p1Command = mergeCommands(keyboardCommand(keys), gamepadCommand(gamepadAt(gamepads, 0)));
    const acceptsInput = state.gameActive && !state.gameOver && !state.transitioning
      && !state.inputLocked && !state.uiLocked;
    if (acceptsInput) {
      updateActor(state.player, p1Command, dt);
      if (state.player2 && !onlineMode) {
        updateActor(state.player2, mergeCommands(keyboardCommand(keys, 1), gamepadCommand(gamepadAt(gamepads, 1))), dt);
      }
    }
    if (network) network.input({
      up: acceptsInput && p1Command.y < 0,
      down: acceptsInput && p1Command.y > 0,
      left: acceptsInput && p1Command.x < 0,
      right: acceptsInput && p1Command.x > 0,
      run: acceptsInput && p1Command.run,
    });
    for (const actor of [state.player, state.player2].filter(Boolean)) {
      const result = updateFlashlight(actor.flashlight, dt, {
        instability: sectorFlashlightInstability(),
        forceFailure: !!actor.flashlight.forceFailurePending,
        reducedEffects: lighting.reduced,
      });
      actor.flashlight = result.state;
      if (result.failed) audio.play('flashlight-failure');
      if (actor.flashlight.on) actor.flashlight.forceFailurePending = false;
      actor.flashlight.renderRadius = flashlightRadius(actor.flashlight, state.time);
    }
    if (companion.actor && !localTwo && acceptsInput) companion.update(dt, state.player, (a, dx, dy) => move(a, dx, dy));
    if (state.gameActive && !state.gameOver && !state.uiLocked) {
      updateZombies(dt);
      updateButtons(dt);
      runner.update(dt);
      runner.timer({ time: state.time, room: state.room });
    }
    lighting.update(dt);
    state.cameraShake = Math.max(0, state.cameraShake - dt);
    transitionIfNeeded();
    updateConnector();
    if (state.gameActive && !state.transit) {
      state.autosaveElapsed += dt;
      if (state.autosaveElapsed >= 10) {
        state.autosaveElapsed %= 10;
        persistGame();
      }
    }
    const activeActors = [state.player, state.player2].filter(Boolean);
    if (allPlayersDowned(activeActors)) showGameOver();
    draw();
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === 'escape') {
      const active = [codePanel, terminalPanel, inventoryPanel].find(panel => panel && !panel.hidden);
      if (active) closePanel(active);
      else runner?.skip();
    }
    if (k === 'e' || k === ' ') e.preventDefault();
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  document.querySelectorAll('[data-key]').forEach(button => {
    const key = button.dataset.key;
    const down = event => { event.preventDefault(); keys.add(key); };
    const up = event => { event.preventDefault(); keys.delete(key); };
    button.addEventListener('pointerdown', down); button.addEventListener('pointerup', up); button.addEventListener('pointercancel', up); button.addEventListener('pointerleave', up);
  });
  document.querySelector('#inventory-toggle')?.addEventListener('click', () => {
    inventoryPanel.hidden = !inventoryPanel.hidden;
    if (!inventoryPanel.hidden) renderInventory();
    syncUiLock();
  });
  document.querySelector('#readings-toggle')?.addEventListener('click', showReadings);
  inventoryContent?.addEventListener('click', inventoryAction);
  document.querySelectorAll('[data-close]').forEach(button => {
    button.addEventListener('click', () => closePanel(document.getElementById(button.dataset.close)));
  });
  document.querySelector('#ship-destinations')?.addEventListener('click', event => {
    const button = event.target.closest('button[data-room]');
    if (!button) return;
    travelTo(button.dataset.room, button.dataset.connection);
  });
  document.querySelector('#continue-game')?.addEventListener('click', continueGame);
  document.querySelector('#new-game')?.addEventListener('click', () => beginNewGame());
  document.querySelector('#restart-game')?.addEventListener('click', restartGame);
  document.querySelector('#code-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const door = state.pendingCodeDoor;
    const actor = state.pendingCodeActor;
    const code = document.querySelector('#door-code').value;
    closePanel(codePanel);
    if (door && actor) openDoor(actor, door, { code });
  });
  document.querySelector('#skip-prologue')?.addEventListener('click', () => {
    runner.flags.introDone = true;
    runner.flags['event:prologue-start'] = true;
    runner.saveFlags();
    runner.queue = null;
    runner.current = 0;
    runner.wait = 0;
    runner.skipRequested = false;
    runner.paOwnsLock = false;
    state.inputLocked = false;
    audio.setAlarm(false);
    audio.setVentilation(0);
    changePower('habitacao', 'off');
    runner.context.objective.set('Encontre uma lanterna');
    persistGame();
  });
  document.querySelector('#reduced-effects')?.addEventListener('change', e => { lighting.reduced = e.target.checked; });
  document.querySelector('#audio-start')?.addEventListener('click', () => audio.ensure(), { once: true });
  window.addEventListener('pagehide', persistGame);
  boot().catch(error => { loading.textContent = `Erro: ${error.message}`; console.error(error); });
})();
