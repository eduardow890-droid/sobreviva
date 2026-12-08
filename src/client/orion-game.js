import { gamepadAt, gamepadCommand, keyboardCommand, mergeCommands } from '../shared/orion-controls.mjs';
import {
  allPlayersDowned, circleOverlapsRect, distanceToRect, PLAYER_COLLISION_RADIUS,
  pushSpeed, relocateActor,
} from '../shared/orion-simulation.mjs';
import {
  addInventoryItem, advanceManualDoor, checkDoorAccess, createNoise, createPowerGrid,
  hasRequiredPower, powerState, readTerminal,
  removeInventoryItem, sectorForMap, setPowerState,
  transferInventoryItem, transferKeyItem, useInventoryItem,
} from '../shared/orion-systems.mjs';
import {
  equipHeldItem, fallbackPlayerHandPose, itemArtEntry, itemArtRect, selectHeldItemId,
} from '../shared/orion-items.mjs';
import {
  applyLight, applyNoise, createEnemy, enemiesFromSpawns, updateEnemyAI,
} from '../shared/enemy-ai.js';
import { resolveWeaponAttack } from '../shared/orion-combat.mjs';
import { findPath } from '../shared/pathfinding.js';
import {
  advanceBleed, advanceRevive, resolveEnemyHit, revivePlayer, setHidden, throwInventoryItem,
} from '../shared/orion-survival.mjs';
import {
  createFlashlightState, flashlightRadius, flashlightSees, toggleFlashlight,
  updateFlashlight,
} from '../shared/orion-flashlight.mjs';
import {
  connectedDestinations, evaluateRouteRequirements, reachableRooms,
} from '../shared/orion-navigation.mjs';
import {
  createSaveSnapshot, migrateSave, restoreRoomWorld, snapshotRoomWorld,
} from '../shared/orion-save.mjs';
import {
  advanceObjectives, createObjectiveState, objectiveById, recordObjectiveRoom,
  recordObjectiveRoute,
} from '../shared/objectives.mjs';
import { activateTimedPuzzle } from '../shared/orion-puzzles.mjs';
import {
  cameraRenderOffset, collectEmissiveSources, createParticlePool, emitParticle,
  nextParticleRandom, resetParticlePool, updateCameraView, updateParticlePool,
} from '../shared/orion-visuals.mjs';
import {
  DATA_FILES, ITEM_ASSET_FILES, SPRITE_FILES, dataUrl, itemAssetUrl, mapDataUrl,
  mapImageUrl, spriteUrl,
} from '../shared/paths.mjs';
import { EventRunner } from '../shared/event-runner.mjs';
import { LightingSystem } from './lighting.mjs';
import { AudioBus } from './audio-bus.mjs';
import { FurnitureAtlas } from './furniture-sprites.mjs';
import { OrionNetwork } from './network-client.mjs';
import { OrionInterface } from './orion-interface.mjs';

(() => {
  'use strict';

  document.body.classList.add('menu-state');
  const canvas = document.querySelector('#orion');
  const ctx = canvas.getContext('2d');
  const loading = document.querySelector('#loading');
  const dialogElement = document.querySelector('#dialog');
  let interfaceUi = null;
  let visualConfig = null;
  let lastDialogMessage = '';
  const dialog = {
    get textContent() { return lastDialogMessage; },
    set textContent(value) {
      lastDialogMessage = String(value || '');
      if (interfaceUi) interfaceUi.enqueueText(lastDialogMessage);
      else dialogElement.textContent = lastDialogMessage;
    },
  };
  const objectiveText = document.querySelector('#objective-text');
  const objectiveDescription = document.querySelector('#objective-description');
  const objectiveArrow = document.querySelector('#objective-arrow');
  const objectiveUpdate = document.querySelector('#objective-update');
  const inventoryPanel = document.querySelector('#inventory-panel');
  const inventoryContent = document.querySelector('#inventory-content');
  const terminalPanel = document.querySelector('#terminal-panel');
  const codePanel = document.querySelector('#code-panel');
  const startPanel = document.querySelector('#start-panel');
  const shipMapPanel = document.querySelector('#ship-map-panel');
  const gameOverPanel = document.querySelector('#game-over-panel');
  const chapterEndPanel = document.querySelector('#chapter-end-panel');
  const objectivesPanel = document.querySelector('#objectives-panel');
  const gameMenuPanel = document.querySelector('#game-menu-panel');
  const coopPanel = document.querySelector('#coop-panel');
  const lobbyPanel = document.querySelector('#coop-lobby-panel');
  const optionsPanel = document.querySelector('#options-panel');
  const titleScreen = document.querySelector('#title-screen');
  const itemTooltip = document.querySelector('#item-tooltip');
  const objectivePanel = document.querySelector('#objective');
  const transitionFade = document.querySelector('#transition-fade');
  const progress = document.querySelector('#interaction-progress');
  let itemTooltipTimer = 0;
  let itemTooltipHideTimer = 0;
  const params = new URLSearchParams(location.search);
  const onlineEnabled = document.documentElement.dataset.onlineEnabled !== 'false';
  const onlineMode = params.has('online') && onlineEnabled;
  const localTwo = params.get('mode') === 'local2' && params.get('debug') === '1';
  const SAVE_KEY = 'sobreviva.orion.save';
  const OPTIONS_KEY = 'sobreviva.orion.options';
  const PLAYER_APPEARANCE_KEY = 'sobreviva.orion.playerAppearance';
  const keys = new Set();
  const DIR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const FRAME_W = 32, FRAME_H = 40, SCALE = 1.6;

  const state = {
    room: null, map: null, atlas: null, player: null, player2: null, zombies: [],
    time: 0, cameraShake: 0, cameraShakeDuration: 0, cameraStrength: 0,
    cameraX: 0, cameraY: 0, cameraZoom: 2, cameraRenderZoom: 2,
    cameraRenderOffsetX: 0, cameraRenderOffsetY: 0,
    cameraInitialized: false, inputLocked: false,
    visualFlashlights: {},
    inventory: [null, null, null, null], stats: { hunger: 100, thirst: 100, fatigue: 0, stamina: 100 },
    objective: null, objectiveRoom: null, objectiveTarget: null, objectiveDescription: '',
    objectiveDefinition: null, objectiveProgress: null, currentObjectiveId: null,
    objectiveNoticeUntil: 0, autoHintObjectiveId: null,
    buttons: [], transitioning: false,
    accessDeniedCooldown: 0, power: null, itemDefinitions: null, terminalDefinitions: null,
    powerDefinition: null, enemyDefinition: null, spawnDefinition: null,
    pendingCodeDoor: null, pendingCodeActor: null, uiLocked: false,
    flashlightInstability: 0,
    navigation: null, world: { rooms: {}, dropCounter: 0 }, saveCandidate: null,
    gameActive: false, gameOver: false, connectorArmed: false, nearbyConnector: null, autosaveElapsed: 0,
    transit: null, transitionTimer: null,
    onlinePartner: null, onlineDestinations: [], networkInputTime: 0, pendingTravel: null,
    pendingDoorCode: '',
    networkStatus: 'conectando', uiMessages: null, hudCache: {}, hudUpdateElapsed: 0,
    lastDestinationPromptKey: null,
    touchVector: { x: 0, y: 0 },
    canvasScale: 1, fps: 0, fpsFrames: 0, fpsElapsed: 0,
    visualParticles: null, visualRoom: null, dustTimer: 0, environmentTimer: 0,
    lobbyReady: false, lobbyPlayers: {}, appearance: 'amber', objectiveExpandedUntil: 0,
    objectiveExpanded: false, chapterEndShown: false, chapterEndPending: false,
    touchActivityTimer: null, optionsReturnPanel: null, options: {
      volume: 0.55, captions: true, reducedEffects: false, interfaceSize: 'medium',
      controlSide: 'right', cleanHud: false, quality: 'medium',
    },
    customPlayerSpriteData: '', playerHands: null, itemArt: null,
    debugCameraShake: true, debugCameraSmoothing: true, debugLighting: true,
  };

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const loadJson = (src) => fetch(src).then(r => { if (!r.ok) throw new Error(`Falha ao carregar ${src}`); return r.json(); });
  const loadImage = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error(`Falha ao carregar ${src}`)); i.src = src; });
  const loadOptionalJson = async src => {
    const response = await fetch(src);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Falha ao carregar ${src}`);
    return response.json();
  };
  const loadOptionalItemArt = async () => {
    const metadata = await loadOptionalJson(itemAssetUrl(ITEM_ASSET_FILES.metadata));
    if (!metadata) return null;
    const [icons, held] = await Promise.all([
      loadImage(itemAssetUrl(ITEM_ASSET_FILES.icons)),
      loadImage(itemAssetUrl(ITEM_ASSET_FILES.held)),
    ]);
    return { metadata, icons, held };
  };

  function applyMenuCopy(messages) {
    const copy = messages.menu || {};
    for (const element of document.querySelectorAll('[data-ui-copy]')) {
      const text = copy[element.dataset.uiCopy];
      if (text) element.textContent = text;
    }
    for (const [selector, key] of [
      ['#title-start', 'start'], ['#continue-game', 'continue'], ['#new-game', 'solo'],
      ['#open-coop', 'coop'], ['#open-options', 'options'], ['#online-create', 'createRoom'],
      ['#customize-player-start', 'customizePlayer'], ['#customize-player-lobby', 'customizePlayer'],
      ['#online-join', 'joinRoom'], ['#lobby-ready', 'ready'], ['#game-menu-close', 'resume'],
      ['#pause-options', 'options'], ['#pause-quit', 'quit'], ['#touch-inventory', 'inventory'],
    ]) {
      const element = document.querySelector(selector);
      if (element && copy[key]) element.textContent = copy[key];
    }
    document.querySelectorAll('[data-appearance]').forEach(button => {
      const key = `suit${button.dataset.appearance[0].toUpperCase()}${button.dataset.appearance.slice(1)}`;
      const ariaKey = `suitLabel${button.dataset.appearance[0].toUpperCase()}${button.dataset.appearance.slice(1)}`;
      if (copy[key]) button.textContent = copy[key];
      if (copy[ariaKey]) button.setAttribute('aria-label', copy[ariaKey]);
    });
    document.querySelectorAll('#quick-signals [data-signal]').forEach(button => {
      const text = messages.quickSignals?.[button.dataset.signal];
      if (text) button.textContent = text.toUpperCase();
    });
    document.querySelector('#lobby-partner-status').textContent = copy.waitingPartner || 'Aguardando parceiro…';
    document.querySelector('#lobby-ready-status').textContent = copy.waitingReady || 'Aguardando você ficar pronto.';
    document.querySelector('#orientation-prompt').textContent = copy.rotateDevice || 'Gire o aparelho para jogar na horizontal.';
    document.querySelector('#context-label').textContent = copy.interact || 'Interagir';
    document.querySelector('#touch-drawer [data-key="shift"]')?.setAttribute('aria-label', copy.run || 'Correr');
    const coopUnavailableNote = document.querySelector('#coop-unavailable-note');
    coopUnavailableNote.hidden = onlineEnabled;
    coopUnavailableNote.textContent = copy.coopUnavailableMessage || '';
    document.querySelector('#online-create').disabled = !onlineEnabled;
    document.querySelector('#online-room-code').disabled = !onlineEnabled;
    document.querySelector('#online-join').disabled = !onlineEnabled;
  }

  function persistOptions() {
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify({ ...state.options, appearance: state.appearance }));
    } catch (error) {
      console.error('Falha ao salvar opções da interface.', error);
    }
  }

  function resetVisualRoom(roomId) {
    let seed = 2166136261;
    for (const char of String(roomId)) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
    if (state.visualParticles) resetParticlePool(state.visualParticles, seed);
    state.visualRoom = roomId;
    state.dustTimer = 0;
    state.environmentTimer = 0;
  }

  function applyOptions() {
    const {
      volume, captions, reducedEffects, interfaceSize, controlSide, cleanHud, quality,
    } = state.options;
    audio.setVolume(volume);
    lighting.reduced = reducedEffects;
    interfaceUi?.setReducedEffects(reducedEffects);
    if (lighting.quality !== quality && visualConfig?.qualityProfiles?.[quality]) {
      lighting.setQuality(quality, visualConfig.qualityProfiles[quality]);
      if (state.visualParticles) {
        state.visualParticles = createParticlePool(
          visualConfig.qualityProfiles[quality].maxParticles,
          state.visualParticles.seed,
        );
      }
      resizeCanvas();
    }
    document.documentElement.classList.toggle('captions-off', !captions);
    document.documentElement.classList.toggle('ui-small', interfaceSize === 'small');
    document.documentElement.classList.toggle('ui-large', interfaceSize === 'large');
    document.documentElement.classList.toggle('controls-left', controlSide === 'left');
    document.documentElement.classList.toggle('clean-hud', cleanHud);
    document.querySelector('#volume-setting').value = String(volume);
    document.querySelector('#captions-setting').checked = captions;
    document.querySelector('#reduced-effects').checked = reducedEffects;
    document.querySelector('#ui-size-setting').value = interfaceSize;
    document.querySelector('#graphics-quality-setting').value = quality;
    document.querySelector('#control-side-setting').value = controlSide;
    document.querySelector('#clean-hud-setting').checked = cleanHud;
    document.querySelectorAll('[data-appearance]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.appearance === state.appearance));
    });
    document.querySelector('#lobby-character-preview').dataset.suit = state.appearance;
  }

  function loadOptions() {
    try {
      const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) || '{}');
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        const savedVolume = Number(saved.volume);
        state.options = {
          ...state.options,
          volume: Number.isFinite(savedVolume) ? clamp(savedVolume, 0, 1) : state.options.volume,
          captions: saved.captions !== false,
          reducedEffects: saved.reducedEffects === true,
          interfaceSize: ['small', 'medium', 'large'].includes(saved.interfaceSize) ? saved.interfaceSize : 'medium',
          controlSide: ['left', 'right'].includes(saved.controlSide) ? saved.controlSide : 'right',
          cleanHud: saved.cleanHud === true,
          quality: ['low', 'medium', 'high'].includes(saved.quality) ? saved.quality : 'medium',
        };
        state.appearance = ['amber', 'cyan', 'violet'].includes(saved.appearance) ? saved.appearance : 'amber';
      }
    } catch (error) {
      console.error('Falha ao ler opções da interface.', error);
    }
    applyOptions();
  }

  function openOptions(fromPanel = null) {
    state.optionsReturnPanel = fromPanel;
    if (fromPanel) fromPanel.hidden = true;
    optionsPanel.hidden = false;
  }

  function showMainMenu() {
    document.body.classList.add('menu-state');
    titleScreen.hidden = true;
    startPanel.hidden = false;
    coopPanel.hidden = true;
    lobbyPanel.hidden = true;
    state.gameActive = false;
    syncUiLock();
  }

  function updateLobbyState(players = {}) {
    state.lobbyPlayers = players;
    const partnerId = network?.playerId === 'player1' ? 'player2' : 'player1';
    const partner = players[partnerId];
    const copy = state.uiMessages?.menu || {};
    document.querySelector('#lobby-partner-status').textContent = partner?.connected
      ? `${copy.partnerConnected || 'Parceiro conectado'}${partner.ready ? ` · ${copy.partnerReady || 'pronto'}` : ''}`
      : copy.waitingPartner || 'Aguardando parceiro…';
    const readyStatus = document.querySelector('#lobby-ready-status');
    const allReady = state.lobbyReady && partner?.connected && partner.ready;
    if (allReady) {
      readyStatus.textContent = copy.bothReady || 'Equipe pronta. Entrando…';
      lobbyPanel.hidden = true;
      document.body.classList.remove('menu-state');
    } else if (state.lobbyReady) {
      readyStatus.textContent = copy.waitingOtherReady || 'Pronto. Aguardando o parceiro.';
    }
    if (partner?.appearance) {
      document.querySelector('.partner-avatar').dataset.appearance = partner.appearance;
    }
    syncUiLock();
  }

  function actorAnimation(actor) {
    const isPlayer = actor === state.player || actor === state.player2;
    if (isPlayer && actor.downed) return 'crouch';
    if (actor.dead || (!isPlayer && actor.state === 'morto')) {
      return isPlayer ? 'idle' : (actor.deathTime > 0 ? 'death' : 'dead');
    }
    if (!isPlayer && actor.state === 'dormindo') return 'dead';
    if (!isPlayer && actor.hitFlash > 0) return 'hit';
    if (!isPlayer && actor.screamTime > 0) return 'scream';
    if (!isPlayer && actor.attackTime > 0) return 'attack';
    if (actor.attack > 0) return 'attack';
    if (!isPlayer && actor.state === 'atordoado') return 'hit';
    if (!isPlayer && (actor.state === 'oculto' || actor.emergeTime > 0) && actor.type === 'rastejante') return 'crawl';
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
      ...(state.map.objects || []).filter(o => o.solid && o !== except
        && !(o.type === 'door' && o.state === 'open')
        && !(o.open && isHideable(o))).map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h }))
    ];
  }

  function blocked(x, y, radius, rects) {
    return rects.some(rect => circleOverlapsRect(x, y, radius, rect));
  }

  function moveAxis(actor, amount, axis, rects) {
    if (!amount) return;
    const start = actor[axis];
    const candidate = start + amount;
    const collides = position => blocked(
      axis === 'x' ? position : actor.x,
      axis === 'y' ? position : actor.y,
      actor.radius,
      rects,
    );
    if (!collides(candidate)) {
      actor[axis] = candidate;
      return;
    }

    let clear = 0;
    let hit = 1;
    for (let iteration = 0; iteration < 8; iteration += 1) {
      const midpoint = (clear + hit) / 2;
      if (collides(start + amount * midpoint)) hit = midpoint;
      else clear = midpoint;
    }
    if (clear > 0) actor[axis] = start + amount * clear;
  }

  function move(actor, dx, dy, except) {
    const rects = solidRects(except);
    moveAxis(actor, dx, 'x', rects);
    moveAxis(actor, dy, 'y', rects);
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

  function isHideable(object) {
    return object?.interaction === 'open'
      && (object.hideable || object.sprite === 'locker' || object.sprite === 'armario-medico');
  }

  function findHideExit(player, object) {
    for (let radius = 24; radius <= 96; radius += 8) {
      for (const [dx, dy] of [[radius, 0], [0, radius], [-radius, 0], [0, -radius]]) {
        const point = { x: object.x + object.w / 2 + dx, y: object.y + object.h / 2 + dy };
        if (!blocked(point.x, point.y, player.radius, object)) return point;
      }
    }
    return null;
  }

  function toggleHide(player) {
    const object = player.hidden
      ? state.map.objects.find(item => item.id === player.hidingObjectId)
      : state.map.objects
        .filter(item => isHideable(item) && item.open)
        .sort((a, b) => distanceToRect(player.x, player.y, a) - distanceToRect(player.x, player.y, b))[0];
    if (!object || (!player.hidden && distanceToRect(player.x, player.y, object) > 52)) {
      dialog.textContent = player.hidden ? 'Nao foi possivel sair do esconderijo.' : 'Abra um armario para se esconder.';
      return false;
    }
    const exitPosition = player.hidden ? findHideExit(player, object) : null;
    if (player.hidden && !exitPosition) {
      dialog.textContent = 'Nao ha espaco livre para sair do esconderijo.';
      return false;
    }
    const next = setHidden(player, object, {
      exitPosition,
      noiseRadius: state.enemyDefinition.survival.hideNoiseRadius,
    });
    if (!next.ok) {
      dialog.textContent = next.message;
      return false;
    }
    Object.assign(player, next.player);
    dialog.textContent = next.message;
    notifyNoise({ ...next.noise, position: { x: next.noise.x, y: next.noise.y }, room: state.room });
    return true;
  }

  function tryRevive(actor, pressed, dt) {
    const partner = actor === state.player ? state.player2 : state.player;
    if (!partner?.downed || distance(actor, partner) > 54) return false;
    const result = advanceRevive(
      partner.reviveProgress || 0,
      dt,
      pressed,
      state.enemyDefinition.survival.reviveSeconds,
    );
    partner.reviveProgress = result.progress;
    if (result.complete) {
      Object.assign(partner, revivePlayer(partner, state.enemyDefinition.survival.reviveHealthPercent));
      actor.reviveProgress = 0;
      dialog.textContent = `${actorLabel(actor)} reviveu ${actorLabel(partner)}.`;
      emitNoise('pickup', actor, 1.5);
    } else if (pressed) {
      progress.textContent = `Reanimando: ${Math.ceil(result.progress * 10) / 10} / ${state.enemyDefinition.survival.reviveSeconds} s`;
    } else {
      progress.textContent = '';
    }
    return pressed || result.cancelled;
  }

  function throwFromSlot(actor, slot) {
    const itemId = actor.inventory[slot];
    const definition = state.itemDefinitions.items[itemId];
    const next = throwInventoryItem({
      inventory: actor.inventory,
      slot,
      player: actor,
      map: state.map,
      item: definition,
      id: `drop-${state.room}-${++state.world.dropCounter}`,
      maxDistance: state.enemyDefinition.survival.throwMaxCells * (state.map.tileSize || 32),
    });
    if (!next.ok) {
      dialog.textContent = next.message;
      return false;
    }
    actor.inventory = next.inventory;
    syncEquipmentAfterInventoryChange(actor);
    state.map.objects.push(next.object);
    dialog.textContent = next.message;
    notifyNoise({ ...next.noise, position: { x: next.noise.x, y: next.noise.y }, room: state.room });
    renderInventory();
    return true;
  }

  function syncEquipmentAfterInventoryChange(actor) {
    if (actor.equippedWeapon !== 'punho' && !actor.inventory.includes(actor.equippedWeapon)) {
      actor.equippedWeapon = 'punho';
    }
    if (actor.equippedTool && !actor.keyItems.includes(actor.equippedTool)) {
      actor.equippedTool = null;
    }
  }

  function sectorName() {
    const sectorId = sectorForMap(state.power, state.transit?.sourceRoom || state.room);
    return state.powerDefinition?.sectors?.[sectorId]?.name || sectorId || 'desconhecido';
  }

  function currentPowerState() {
    return powerState(state.power, sectorForMap(state.power, state.transit?.sourceRoom || state.room));
  }

  function localObjectiveFacts() {
    const rooms = { ...state.world.rooms };
    if (state.room && state.map) rooms[state.room] = { objects: state.map.objects || [] };
    const savedObjects = Object.values(rooms).flatMap(room => room.objects || []);
    const readTerminals = Object.keys(runner?.flags || {})
      .filter(key => key.startsWith('terminalRead:'))
      .map(key => key.slice('terminalRead:'.length));
    return {
      items: [...new Set([state.player, state.player2].filter(Boolean).flatMap(actor =>
        [...(actor.inventory || []), ...(actor.keyItems || [])].filter(Boolean)))],
      openDoors: savedObjects.filter(object => object.state === 'open' || object.open)
        .map(object => object.id),
      readTerminals,
      power: state.power?.states || {},
      visitedRooms: state.objectiveProgress?.visitedRooms || [],
      flags: runner?.flags || {},
    };
  }

  function updateMissionObjectives(dt = 0) {
    if (!state.objectiveDefinition || !state.objectiveProgress) return;
    const previousId = state.currentObjectiveId;
    const result = advanceObjectives(
      state.objectiveDefinition,
      state.objectiveProgress,
      localObjectiveFacts(),
      dt,
    );
    state.currentObjectiveId = result.current?.id || null;
    state.objective = result.current?.title || '';
    state.objectiveDescription = result.current?.description || '';
    state.objectiveRoom = result.current?.target?.room || null;
    state.objectiveTarget = result.current?.target?.object || null;
    if (result.changed) {
      state.objectiveNoticeUntil = state.time + 5;
      state.objectiveExpandedUntil = state.time + 5;
      state.objectiveExpanded = false;
      objectiveUpdate.textContent = `OBJETIVO ATUALIZADO · ${result.current?.title || 'CAPÍTULO CONCLUÍDO'}`;
      if (state.gameActive && !onlineMode) persistGame();
    }
    if (result.chapter1Complete) {
      if (runner && !runner.flags.chapter1Complete) {
        runner.flags.chapter1Complete = true;
        runner.saveFlags();
      }
      if (state.gameActive) showChapterEnd();
    }
    if (result.hintDue && state.currentObjectiveId
      && state.autoHintObjectiveId !== state.currentObjectiveId) {
      state.autoHintObjectiveId = state.currentObjectiveId;
      showCurrentObjectiveHint();
    }
    if (previousId !== state.currentObjectiveId && state.currentObjectiveId) {
      state.autoHintObjectiveId = null;
    }
  }

  function currentDoorDefinition(door) {
    const definition = door?.door;
    const variant = !onlineMode && !localTwo ? definition?.solo : definition?.cooperative;
    return variant ? { ...definition, ...variant } : definition;
  }

  function applySectorLighting() {
    const current = currentPowerState();
    let settings = {
      off: { state: 'off', level: 0.02, pulse: false },
      emergencia: { state: 'emergency', level: 0.3, pulse: true, pulseHz: 0.5 },
      auxiliar: { state: 'on', level: 0.55, pulse: false },
      principal: { state: 'on', level: 1, pulse: false },
    }[current];
    if (settings && state.transit) settings = { ...settings, level: Math.min(settings.level, 0.34) };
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
    if (event) notifyNoise({ ...event, room: state.room });
    return event;
  }

  function notifyNoise(event) {
    if (!event || !state.enemyDefinition) return;
    const position = event.position || { x: event.x, y: event.y };
    const noise = {
      ...event,
      x: position.x,
      y: position.y,
      position,
      room: event.room || state.room,
    };
    runner?.noise(noise);
    if (noise.room !== state.room) return;
    state.zombies = state.zombies.map(enemy => applyNoise(enemy, noise, state.enemyDefinition));
  }

  function captureCurrentRoom() {
    if (!state.map || !state.room) return;
    state.world.rooms[state.room] = snapshotRoomWorld(state.map, state.zombies, state.world.dropCounter);
  }

  function persistGame() {
    if (onlineMode || !state.gameActive || !state.player || state.transit
      || (!localTwo && state.player.downed)) return false;
    captureCurrentRoom();
    const flags = { ...(runner?.flags || {}) };
    const readings = Object.fromEntries(Object.entries(flags).filter(([key]) => key.startsWith('terminalRead:') || key.startsWith('terminalRecord:')));
    const snapshot = createSaveSnapshot({
      room: state.room,
      players: [state.player, state.player2].filter(Boolean),
      power: { states: { ...state.power.states } },
      flags,
      objective: state.objective || '',
      objectiveRoom: state.objectiveRoom,
      objectiveProgress: state.objectiveProgress,
      time: state.time,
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
    if (params.get('debug') !== '1' || onlineMode) return;
    Object.defineProperty(window, '__SOBREVIVA_DEBUG__', {
      configurable: false,
      enumerable: false,
      get: () => {
        const snapshot = JSON.parse(JSON.stringify({
          room: state.room,
          camera: {
            x: state.cameraX, y: state.cameraY, zoom: state.cameraRenderZoom,
            displayZoom: state.cameraZoom,
            offsetX: state.cameraRenderOffsetX, offsetY: state.cameraRenderOffsetY,
            viewportWidth: canvas.width, viewportHeight: canvas.height,
          },
          players: [state.player, state.player2].filter(Boolean).map(actor => ({
            id: actor.id, x: actor.x, y: actor.y, health: actor.health, downed: !!actor.downed,
            stunTime: actor.stunTime || 0, interactLatch: !!actor.interactLatch,
            attackCooldown: actor.attackCooldownTimer || 0,
            pushBlocked: !!actor.pushBlocked,
            inventory: actor.inventory, keyItems: actor.keyItems, flashlight: actor.flashlight,
            equippedWeapon: actor.equippedWeapon, hidden: !!actor.hidden,
            hidingObjectId: actor.hidingObjectId, bleedRemaining: actor.bleedRemaining,
          })),
          enemies: state.zombies.map(enemy => ({
            ...enemy,
            visionRadius: state.enemyDefinition?.types?.[enemy.type]?.visionRadius || 0,
            hearingRadius: state.enemyDefinition?.hearing?.steps
              * (state.enemyDefinition?.types?.[enemy.type]?.hearingMultiplier || 1) || 0,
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
              ? state.transit.connector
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
        Object.defineProperty(snapshot, 'createEnemy', {
          enumerable: false,
          value: (type, x, y) => debugCreateEnemy(type, x, y),
        });
        Object.defineProperty(snapshot, 'forceNoise', {
          enumerable: false,
          value: (source = 'run', radius = 180) => debugForceNoise(source, radius),
        });
        Object.defineProperty(snapshot, 'forceLight', {
          enumerable: false,
          value: (intensity = 1) => debugForceLight(intensity),
        });
        return freezeSnapshot(snapshot);
      },
    });
  }

  let debugEnemyCounter = 0;

  function debugCreateEnemy(type, x, y) {
    if (params.get('debug') !== '1' || onlineMode || !state.enemyDefinition?.types?.[type]) {
      return { ok: false, reason: 'debug-disabled-or-invalid-type' };
    }
    const candidates = [];
    if (Number.isFinite(x) && Number.isFinite(y)) candidates.push({ x, y });
    else {
      for (let radius = 16; radius <= 160; radius += 16) {
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          candidates.push({ x: state.player.x + dx * radius, y: state.player.y + dy * radius });
        }
      }
    }
    const point = candidates.find(candidate => candidate.x > 20 && candidate.y > 20
      && candidate.x < state.map.width - 20 && candidate.y < state.map.height - 20
      && !blocked(candidate.x, candidate.y, Math.max(8, 12 * state.enemyDefinition.types[type].scale)));
    if (!point) return { ok: false, reason: 'no-free-position' };
    debugEnemyCounter += 1;
    const stateName = type === 'rastejante' ? 'oculto' : type === 'adormecido' ? 'dormindo' : 'patrulha';
    const enemy = createEnemy({
      id: `debug-${type}-${debugEnemyCounter}`, type, x: point.x, y: point.y,
      initialState: stateName, patrol: [],
    }, state.enemyDefinition, state.room);
    state.zombies.push(enemy);
    return { ok: true, id: enemy.id, position: point };
  }

  function debugForceNoise(source = 'run', radius = 180) {
    if (params.get('debug') !== '1' || onlineMode || !state.player) return { ok: false };
    notifyNoise({
      type: 'ruido', source, radius: Math.max(0, Number(radius) || 0),
      x: state.player.x, y: state.player.y,
      position: { x: state.player.x, y: state.player.y }, room: state.room,
    });
    return { ok: true };
  }

  function debugForceLight(intensity = 1) {
    if (params.get('debug') !== '1' || onlineMode || !state.player) return { ok: false };
    const light = {
      x: state.player.x, y: state.player.y,
      radius: state.player.flashlight.radius || 190,
      intensity: clamp(Number(intensity) || 0, 0, 1),
    };
    state.zombies = state.zombies.map(enemy => applyLight(enemy, light, state.enemyDefinition));
    if (light.intensity > 0.3) {
      runner?.lightSeen({ type: 'luz_vista', room: state.room, position: { x: light.x, y: light.y } });
    }
    return { ok: true };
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
    updateMissionObjectives();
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
    const corridorDestinations = state.transit
      ? connectedDestinations(state.navigation, state.transit.sourceRoom, routeContext())
      : [];
    if (state.transit) {
      corridorDestinations.push({
        id: state.transit.sourceRoom,
        name: state.navigation.rooms[state.transit.sourceRoom]?.name || state.transit.sourceRoom,
        connectionId: state.transit.connectionId,
        allowed: true,
        message: 'Voltar pela porta de entrada',
      });
    }
    const entries = onlineMode
      ? state.onlineDestinations
      : state.transit
        ? corridorDestinations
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
      button.disabled = !destination.allowed;
      button.title = destination.message || '';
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
    const connection = state.navigation.connections.find(item => item.id === connectionId);
    if (!connection) return null;
    const corridorGroup = state.navigation.rooms[state.room]?.corridor;
    if (!corridorGroup || !state.navigation.corridors[corridorGroup]) {
      throw new Error(`Conexao ${connectionId} referencia um corredor inexistente.`);
    }
    const id = `corredor-rede-${corridorGroup}`;
    const url = mapDataUrl(id);
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (response.ok) return url;
    if (response.status === 404) return null;
    throw new Error(`Nao foi possivel verificar o corredor ${id}: HTTP ${response.status}`);
  }

  async function travelTo(destination, connectionId, { corridorDoor = false } = {}) {
    if (onlineMode) {
      if (!state.onlineDestinations.some(route => route.id === destination && route.allowed)) {
        dialog.textContent = 'Destino indisponível nesta conexão.';
        return;
      }
      state.pendingTravel = destination;
      shipMapPanel.hidden = true;
      return;
    }
    const connection = state.navigation.connections.find(item => item.id === connectionId);
    const returningToSource = !!state.transit && destination === state.transit.sourceRoom;
    const access = returningToSource
      ? { allowed: true, message: '' }
      : state.transit && corridorDoor
        ? reachableRooms(state.navigation, state.transit.sourceRoom, routeContext()).has(destination)
          ? { allowed: true, message: '' }
          : {
            allowed: false,
            message: connectedDestinations(
              state.navigation, state.transit.sourceRoom, routeContext(),
            ).find(route => route.id === destination)?.message
              || 'Acesso bloqueado pela progressão da história.',
          }
        : evaluateRouteRequirements(connection?.requirements, routeContext());
    if (!access.allowed) {
      dialog.textContent = destination === 'ponte'
        ? 'Acesso negado: energia principal offline'
        : access.message;
      return;
    }
    if (destination === 'ponte' && !returningToSource
      && !hasRequiredPower(powerState(state.power, 'navegacao'), 'principal')) {
      dialog.textContent = 'Acesso negado: energia principal offline';
      return;
    }
    if (state.transit && !corridorDoor) {
      const connector = state.map.spawn?.connectors?.[destination];
      if (!connector) {
        dialog.textContent = 'Esta porta nao esta disponivel neste corredor.';
        return;
      }
      state.transit.destination = destination;
      state.transit.connectionId = connectionId;
      state.transit.requirements = connection?.requirements || {};
      state.transit.connector = connector;
      shipMapPanel.hidden = true;
      syncUiLock();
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
          captureCurrentRoom();
          state.transit = null;
          await loadRoom(destination, { spawnPoint: 'entry' });
        } else {
          const corridorUrl = await corridorMapFor(connectionId);
          if (corridorUrl) {
            await loadRoom(`corredor-${connectionId}`, {
              mapUrl: corridorUrl,
              transitRoute: {
                connectionId,
                destination,
                sourceRoom: state.room,
                requirements: connection?.requirements || {},
              },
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

  async function enterCorridor() {
    const sourceRoom = state.room;
    const route = connectedDestinations(state.navigation, sourceRoom, routeContext())[0];
    if (!route) {
      dialog.textContent = 'Não há um corredor conectado a esta sala.';
      return;
    }
    try {
      const corridorUrl = await corridorMapFor(route.connectionId);
      if (!corridorUrl) {
        dialog.textContent = 'O mapa do corredor não está disponível.';
        return;
      }
      state.transitioning = true;
      transitionFade.classList.add('active');
      persistGame();
      state.transitionTimer = setTimeout(async () => {
        try {
          await loadRoom(`corredor-${route.connectionId}`, {
            mapUrl: corridorUrl,
            transitRoute: {
              connectionId: route.connectionId,
              destination: sourceRoom,
              sourceRoom,
              requirements: {},
            },
          });
          state.transitioning = false;
          transitionFade.classList.remove('active');
          persistGame();
        } catch (error) {
          state.transitioning = false;
          transitionFade.classList.remove('active');
          console.error('Falha ao carregar o corredor.', error);
          dialog.textContent = `Falha ao carregar o corredor: ${error.message}`;
        }
      }, 300);
    } catch (error) {
      console.error('Falha ao verificar o corredor.', error);
      dialog.textContent = `Falha ao verificar o corredor: ${error.message}`;
    }
  }

  function getConnectorInteraction(player) {
    if (!player || player.downed || onlineMode || state.transitioning || state.gameOver
      || !shipMapPanel.hidden || !state.connectorArmed) return null;
    const inside = connector => connector
      && player.x >= connector.x - player.radius
      && player.x <= connector.x + connector.w + player.radius
      && player.y >= connector.y - player.radius
      && player.y <= connector.y + connector.h + player.radius;
    if (!state.transit) {
      const connector = state.navigation.rooms[state.room]?.connector;
      return inside(connector)
        ? { kind: 'roomEntrance', allowed: true, label: 'Entrar no corredor' }
        : null;
    }

    const routes = connectedDestinations(state.navigation, state.transit.sourceRoom, routeContext());
    const reachable = reachableRooms(state.navigation, state.transit.sourceRoom, routeContext());
    const doors = (state.map.corridorDoors || []).map(door => {
      const connector = state.map.spawn?.connectors?.[door.roomId];
      if (!inside(connector)) return null;
      const returning = door.roomId === state.transit.sourceRoom;
      const route = routes.find(entry => entry.id === door.roomId);
      return {
        kind: 'corridorDoor',
        destination: door.roomId,
        connectionId: returning ? state.transit.connectionId : route?.connectionId || state.transit.connectionId,
        allowed: returning || reachable.has(door.roomId),
        returning,
        label: state.navigation.rooms[door.roomId]?.name || door.label || door.roomId,
        message: route?.message || 'Acesso bloqueado pela progressão da história.',
        distance: distanceToRect(player.x, player.y, connector),
      };
    }).filter(Boolean).sort((a, b) => a.distance - b.distance);
    return doors[0] || null;
  }

  function updateConnector() {
    state.nearbyConnector = null;
    if (!state.map || state.transitioning || state.gameOver || !shipMapPanel.hidden || onlineMode) return;
    const roomConfig = state.transit
      ? { connector: state.map.spawn?.connectors?.[state.transit.sourceRoom] }
      : state.navigation.rooms[state.room];
    if (!roomConfig?.connector) return;
    if (!state.connectorArmed) {
      const player = state.player;
      const inside = player && player.x >= roomConfig.connector.x - player.radius
        && player.x <= roomConfig.connector.x + roomConfig.connector.w + player.radius
        && player.y >= roomConfig.connector.y - player.radius
        && player.y <= roomConfig.connector.y + roomConfig.connector.h + player.radius;
      if (!inside) state.connectorArmed = true;
      return;
    }
    state.nearbyConnector = getConnectorInteraction(state.player);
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
      equippedWeapon: saved.equippedWeapon || 'punho',
      equippedTool: saved.equippedTool === 'ferramenta' && saved.keyItems?.includes('ferramenta')
        && (!saved.equippedWeapon || saved.equippedWeapon === 'punho') ? 'ferramenta' : null,
      flashlight: saved.flashlight || actor.flashlight,
      bleedRemaining: saved.bleedRemaining ?? (saved.downed ? state.enemyDefinition?.survival?.bleedSeconds || 30 : 0),
      bleedExpired: !!saved.bleedExpired,
      hidden: !!saved.hidden,
      hidingObjectId: saved.hidingObjectId || null,
      reviveProgress: Math.max(0, Number(saved.reviveProgress) || 0),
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
    const definition = currentDoorDefinition(door);
    const nearbyPlayers = [state.player, state.player2].filter(actor => actor
      && !actor.downed && (!actor.room || actor.room === player.room)
      && distanceToRect(actor.x, actor.y, door) <= 72).length;
    return checkDoorAccess(definition, {
      keyItems: player.keyItems,
      power: state.power.states[definition?.powerSector]
        || powerState(state.power, sectorForMap(state.power, state.room)),
      nearbyPlayers,
      ...options,
    });
  }

  function applyPuzzleEffects(effects) {
    for (const [sector, nextState] of Object.entries(effects.power || {})) {
      changePower(sector, nextState);
    }
    if (runner && effects.flags) {
      Object.assign(runner.flags, effects.flags);
      runner.saveFlags();
    }
  }

  function activatePuzzle(player, object) {
    const result = activateTimedPuzzle(
      state.map.objects,
      player,
      object,
      state.time,
      localTwo ? 'cooperative' : 'solo',
    );
    if (!result.handled) return false;
    if (result.message) dialog.textContent = result.message;
    if (result.ok) emitPanelSparks(object);
    if (result.complete) applyPuzzleEffects(result.effects);
    return true;
  }

  function activatePowerAction(player, object) {
    const action = object.powerAction;
    if (action.keyItem && !player.keyItems.includes(action.keyItem)) {
      dialog.textContent = `${action.keyItem} necessário.`;
      return true;
    }
    const changes = action.states || { [action.sector]: action.state };
    for (const [sector, nextState] of Object.entries(changes)) changePower(sector, nextState);
    if (action.flags && runner) {
      Object.assign(runner.flags, action.flags);
      runner.saveFlags();
    }
    emitPanelSparks(object);
    dialog.textContent = 'Energia auxiliar restaurada.';
    return true;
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
    if (result.record.radio && !result.alreadyRead) {
      interfaceUi.enqueue({
        text: result.record.radio.text,
        speaker: result.record.radio.speaker || 'ORION-IA',
        channel: 'ORION-7 · CANAL AUTOMÁTICO',
        category: 'communication',
        mode: 'radio',
        portrait: false,
        priority: 100,
      });
    }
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
    const connectorAction = player === state.player ? getConnectorInteraction(player) : null;
    if (connectorAction) {
      if (!connectorAction.allowed) {
        dialog.textContent = connectorAction.message || 'Esta porta continua bloqueada.';
      } else if (connectorAction.kind === 'roomEntrance') {
        enterCorridor();
      } else {
        travelTo(connectorAction.destination, connectorAction.connectionId, { corridorDoor: true });
      }
      return;
    }
    const object = nearestInteractive(player);
    if (!object) return;
    runner?.interact({ object: object.id, room: state.room });
    if (object.interaction === 'door') {
      const definition = currentDoorDefinition(object);
      if (definition?.kind === 'manual') {
        player.manualDoor = object;
        player.manualProgress = 0;
        dialog.textContent = `Segure E por ${object.door.holdSeconds || 2} s para abrir.`;
        return;
      }
      if (definition?.kind === 'code') { startCodeEntry(object, player); return; }
      openDoor(player, object);
    } else if (object.interaction === 'button') {
      const target = state.map.objects.find(o => o.id === object.target);
      if (!target) {
        console.error(`Botao ${object.id} referencia porta inexistente ${object.target}`);
        dialog.textContent = 'Painel sem resposta.';
        return;
      }
      const definition = currentDoorDefinition(target);
      if (definition?.kind === 'code') { startCodeEntry(target, player); return; }
      if (definition?.kind === 'manual') {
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
      if (object.puzzle && activatePuzzle(player, object)) return;
      if (object.powerAction && activatePowerAction(player, object)) return;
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
    const weapon = state.itemDefinitions.items[actor.equippedWeapon]?.weapon
      || state.itemDefinitions.items.punho.weapon;
    const result = resolveWeaponAttack(actor, state.zombies, weapon, solidRects());
    state.zombies = result.enemies;
    if (result.hitIds.length) audio.play('hit');
    notifyNoise({
      type: 'ruido', source: 'attack', radius: result.noiseRadius,
      x: actor.x, y: actor.y, position: { x: actor.x, y: actor.y }, room: state.room,
    });
  }

  function updateActor(actor, command, dt) {
    if (!actor || actor.downed) return;
    const throwPressed = command.throw && !actor.throwLatch;
    if (actor.hidden) {
      if (command.hide && !actor.hideLatch) toggleHide(actor);
      actor.hideLatch = command.hide;
      actor.moving = false;
      actor.running = false;
      actor.interactLatch = command.interact;
      actor.attackLatch = command.attack;
      actor.throwLatch = command.throw;
      return;
    }
    if (command.hide && !actor.hideLatch) {
      toggleHide(actor);
      actor.hideLatch = command.hide;
      if (actor.hidden) return;
    }
    actor.hideLatch = command.hide;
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
      actor.throwLatch = command.throw;
      updateManualDoor(actor, false, dt);
      return;
    }
    const speed = actor.crouch ? 35 : actor.running ? 112 : 72;
    move(actor, command.x / len * speed * dt, command.y / len * speed * dt);
    if (actor.moving && actor === state.player) emitWalkingDust(actor, dt);
    actor.noiseCooldown = Math.max(0, (actor.noiseCooldown || 0) - dt);
    if (actor.running && actor.moving && actor.noiseCooldown <= 0) {
      emitNoise('run', actor);
      actor.noiseCooldown = .85;
    } else if (actor.moving && actor.stepNoiseCooldown <= 0) {
      emitNoise('steps', actor);
      actor.stepNoiseCooldown = 1.1;
    }
    actor.stepNoiseCooldown = Math.max(0, (actor.stepNoiseCooldown || 0) - dt);
    if (command.interact) {
      const reviving = tryRevive(actor, true, dt);
      if (!actor.interactLatch && !actor.pushBlocked && !reviving) interact(actor);
      if (actor.interactLatch && actor.pushing && !pushObject(actor, actor.pushing, dt)) {
        actor.pushing = null;
        actor.pushBlocked = true;
        emitNoise('impact', actor);
      }
    } else {
      tryRevive(actor, false, dt);
      actor.pushing = null;
      actor.pushBlocked = false;
    }
    updateManualDoor(actor, command.interact, dt);
    actor.interactLatch = command.interact;
    actor.attack = Math.max(0, actor.attack - dt);
    actor.attackCooldownTimer = Math.max(0, (actor.attackCooldownTimer || 0) - dt);
    if (command.attack && !actor.attackLatch && actor.attackCooldownTimer <= 0) {
      const weapon = state.itemDefinitions.items[actor.equippedWeapon]?.weapon
        || state.itemDefinitions.items.punho.weapon;
      actor.attack = .38;
      actor.attackCooldownTimer = weapon.cooldown;
      hitZombies(actor);
    }
    actor.attackLatch = command.attack;
    actor.throwLatch = !!command.throw;
    if (throwPressed) {
      const slot = actor.inventory.findIndex(itemId => state.itemDefinitions.items[itemId]?.category === 'common');
      if (slot >= 0) throwFromSlot(actor, slot);
    }
  }

  function enemyTarget(enemy, players) {
    const selected = players.find(player => player.id === enemy.targetId && !player.hidden);
    if (selected) return selected;
    const living = players.filter(player => !player.downed && !player.hidden);
    const candidates = living.length ? living : players.filter(player => player.downed && !player.hidden);
    return candidates.sort((a, b) => distance(enemy, a) - distance(enemy, b))[0] || null;
  }

  function moveEnemyAlongPath(enemy, goal, dt, speed) {
    if (!goal) {
      enemy.moving = false;
      return;
    }
    enemy.pathTimer = Math.max(0, (enemy.pathTimer || 0) - dt);
    if (enemy.pathTimer <= 0 || !Array.isArray(enemy.path)) {
      enemy.path = findPath(state.map, enemy, goal, { gridSize: 16, radius: enemy.radius }) || [];
      enemy.pathIndex = 0;
      enemy.pathTimer = 0.4;
    }
    while (enemy.pathIndex < enemy.path.length
      && distance(enemy, enemy.path[enemy.pathIndex]) < 8) enemy.pathIndex += 1;
    const waypoint = enemy.path[enemy.pathIndex];
    if (!waypoint) {
      enemy.moving = distance(enemy, goal) > 24;
      if (!enemy.moving && enemy.state === 'patrulha' && enemy.patrol.length) {
        enemy.patrolIndex = (enemy.patrolIndex + 1) % enemy.patrol.length;
        enemy.pathTimer = 0;
      }
      return;
    }
    const dx = waypoint.x - enemy.x;
    const dy = waypoint.y - enemy.y;
    const length = Math.hypot(dx, dy) || 1;
    enemy.direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    enemy.moving = true;
    move(enemy, dx / length * speed * dt, dy / length * speed * dt);
  }

  function openInvestigatedLocker(enemy) {
    if (!enemy.investigateObjectId) return;
    const locker = state.map.objects.find(object => object.id === enemy.investigateObjectId);
    if (!locker || distanceToRect(enemy.x, enemy.y, locker) > 40) return;
    locker.open = true;
    if (locker.spriteOpen) locker.sprite = locker.spriteOpen;
    for (const player of [state.player, state.player2].filter(actor => actor?.hidden && actor.hidingObjectId === locker.id)) {
      player.hidden = false;
      player.hidingObjectId = null;
      player.x = locker.x + locker.w + player.radius + 2;
      player.y = locker.y + locker.h / 2;
      dialog.textContent = 'O infectado encontrou o esconderijo.';
      notifyNoise({ type: 'ruido', source: 'impact', radius: 128, x: player.x, y: player.y, position: { x: player.x, y: player.y }, room: state.room });
    }
    enemy.investigateObjectId = null;
  }

  function attackPlayer(enemy, target, type) {
    const knockback = type.behaviors.includes('push') ? 24 : 10;
    const hit = resolveEnemyHit(target, enemy, type.damage, knockback);
    if (target.downed) {
      target.bleedRemaining = hit.bleedRemaining;
      target.bleedExpired = target.bleedRemaining === 0;
      return;
    }
    target.health = hit.health;
    target.hitFlash = 0.3;
    target.stunTime = 0.3;
    move(target, hit.push.x, hit.push.y);
    if (hit.downed) {
      target.downed = true;
      target.bleedRemaining = state.enemyDefinition.survival.bleedSeconds;
      target.bleedExpired = false;
      target.hidden = false;
      target.hidingObjectId = null;
      target.pushing = null;
      target.moving = false;
      dialog.textContent = !localTwo && !onlineMode
        ? 'Você caiu. A expedição terminou.'
        : `${target.id === 'player2' ? 'J2' : 'J1'} CAÍDO — segure E junto do parceiro para reanimar.`;
    }
  }

  function updateEnemies(dt) {
    const players = [state.player, state.player2].filter(Boolean).map(player => ({
      id: player.id, x: player.x, y: player.y, downed: player.downed,
      hidden: player.hidden, running: player.running, noiseLevel: player.running ? 1 : 0,
    }));
    const obstacles = solidRects();
    for (let index = 0; index < state.zombies.length; index += 1) {
      let enemy = state.zombies[index];
      const type = state.enemyDefinition.types[enemy.type] || state.enemyDefinition.types.comum;
      if (enemy.dead || enemy.state === 'morto') {
        const result = updateEnemyAI(enemy, dt, { definition: state.enemyDefinition, players, obstacles });
        state.zombies[index] = result.enemy;
        continue;
      }
      const seenByLight = [state.player, state.player2].filter(Boolean)
        .some(actor => flashlightSees(actor.flashlight, actor, enemy, state.time));
      if (seenByLight && !enemy.lightSeen) {
        runner?.lightSeen({ type: 'luz_vista', room: state.room, position: { x: enemy.x, y: enemy.y } });
      }
      if (seenByLight) {
        for (const actor of [state.player, state.player2].filter(Boolean)) {
          if (flashlightSees(actor.flashlight, actor, enemy, state.time)) {
            enemy = applyLight(enemy, {
              x: actor.x, y: actor.y, radius: actor.flashlight.radius,
              intensity: actor.flashlight.intensity,
            }, state.enemyDefinition, dt);
          }
        }
      }
      enemy.lightSeen = seenByLight;
      const result = updateEnemyAI(enemy, dt, {
        definition: state.enemyDefinition,
        players,
        obstacles,
      });
      enemy = result.enemy;
      state.zombies[index] = enemy;
      if (result.screamed) {
        audio.play('scream');
        notifyNoise({
          type: 'ruido', source: 'scream', radius: state.enemyDefinition.hearing.scream,
          x: enemy.x, y: enemy.y, position: { x: enemy.x, y: enemy.y }, room: state.room,
        });
      }
      if (enemy.dead || enemy.state === 'atordoado') continue;
      const target = enemyTarget(enemy, [state.player, state.player2].filter(Boolean));
      if (enemy.state === 'atacar' && target && distance(enemy, target) <= 38) {
        enemy.moving = false;
        if (enemy.attackTimer <= 0) {
          enemy.attackTime = 0.42;
          enemy.attackTimer = type.attackCooldown;
          attackPlayer(enemy, target, type);
        }
        continue;
      }
      if (enemy.state === 'perseguir' && target) {
        moveEnemyAlongPath(enemy, target, dt, enemy.speed || type.runSpeed);
      } else if (enemy.state === 'investigar') {
        openInvestigatedLocker(enemy);
        moveEnemyAlongPath(enemy, enemy.lastKnown, dt, enemy.speed || type.walkSpeed);
      } else if (enemy.state === 'patrulha' && enemy.patrol.length) {
        moveEnemyAlongPath(enemy, enemy.patrol[enemy.patrolIndex % enemy.patrol.length], dt, enemy.speed || type.walkSpeed);
      } else {
        enemy.moving = false;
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

  function bindItemTooltip(element) {
    const show = () => {
      const label = element.dataset.tooltip;
      if (!label || !itemTooltip) return;
      itemTooltip.textContent = label;
      itemTooltip.hidden = false;
      const bounds = element.getBoundingClientRect();
      itemTooltip.style.left = `${clamp(bounds.left + bounds.width / 2, 12, window.innerWidth - 12)}px`;
      itemTooltip.style.top = `${Math.max(12, bounds.top - 8)}px`;
    };
    const hide = () => {
      clearTimeout(itemTooltipTimer);
      clearTimeout(itemTooltipHideTimer);
      if (itemTooltip) itemTooltip.hidden = true;
    };
    element.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') show();
    });
    element.addEventListener('pointerleave', hide);
    element.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch') return;
      clearTimeout(itemTooltipTimer);
      itemTooltipTimer = setTimeout(show, 500);
    });
    element.addEventListener('pointerup', () => {
      clearTimeout(itemTooltipTimer);
      if (itemTooltip && !itemTooltip.hidden) {
        itemTooltipHideTimer = setTimeout(hide, 1300);
      }
    });
    element.addEventListener('pointercancel', hide);
    element.addEventListener('blur', hide);
  }

  function createItemIcon(itemId, scale = 2) {
    const icon = document.createElement('canvas');
    icon.width = 16 * scale;
    icon.height = 16 * scale;
    icon.className = 'item-icon';
    icon.setAttribute('aria-hidden', 'true');
    const iconContext = icon.getContext('2d');
    iconContext.imageSmoothingEnabled = false;
    const rect = itemArtRect(state.itemArt?.metadata, itemId, 'icon');
    if (state.itemArt?.icons && rect) {
      iconContext.drawImage(
        state.itemArt.icons,
        rect.x, rect.y, rect.w, rect.h,
        0, 0, icon.width, icon.height,
      );
    } else {
      const itemName = state.itemDefinitions?.items?.[itemId]?.name || itemId;
      iconContext.fillStyle = '#283941';
      iconContext.fillRect(scale, scale, 14 * scale, 14 * scale);
      iconContext.fillStyle = '#c9a24a';
      iconContext.font = `bold ${10 * scale}px monospace`;
      iconContext.textAlign = 'center';
      iconContext.textBaseline = 'middle';
      iconContext.fillText(itemName.slice(0, 1).toUpperCase(), 8 * scale, 8 * scale);
    }
    return icon;
  }

  function renderInventory() {
    if (!inventoryContent) return;
    inventoryContent.replaceChildren();
    const actors = [state.player, onlineMode ? null : state.player2].filter(Boolean);
    const hasLocalPartner = !!state.player2;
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
        const label = itemId ? state.itemDefinitions.items[itemId]?.name || itemId : 'Vazio';
        name.className = 'inventory-item-name';
        name.textContent = `${slot + 1}. ${label}`;
        if (itemId) {
          const icon = createItemIcon(itemId);
          bindItemTooltip(icon);
          icon.dataset.tooltip = label;
          icon.title = label;
          row.append(icon);
        }
        row.append(name);
        if (itemId) {
          const actions = document.createElement('span');
          actions.className = 'inventory-actions';
          const definition = state.itemDefinitions.items[itemId];
          const isEquippedWeapon = itemId === actor.equippedWeapon;
          const availableActions = definition?.weapon && !onlineMode
            ? [[isEquippedWeapon ? 'unequip' : 'equip', isEquippedWeapon ? 'Guardar' : 'Equipar']]
            : [['use', isEquippedWeapon ? 'Equipado' : 'Usar']];
          if (definition.category === 'common' && definition.throwable) availableActions.push(['throw', 'Arremessar']);
          availableActions.push(['drop', 'Largar'], ['transfer', 'Entregar']);
          for (const [action, label] of availableActions) {
            if (action === 'transfer' && !hasLocalPartner) continue;
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            button.dataset.action = action;
            button.dataset.player = String(playerIndex);
            button.dataset.slot = String(slot);
            if (action === 'use' && itemId === actor.equippedWeapon) button.disabled = true;
            button.setAttribute('aria-label', `${label}: ${action === 'equip' ? 'Equipar' : action === 'unequip' ? 'Guardar' : action}`);
            actions.append(button);
          }
          row.append(actions);
        }
        section.append(row);
      });
      const keyHeading = document.createElement('p');
      keyHeading.className = 'key-items';
      keyHeading.textContent = 'Itens-chave';
      section.append(keyHeading);
      const keyList = document.createElement('div');
      keyList.className = 'key-item-list';
      if (!actor.keyItems.length) {
        const empty = document.createElement('p');
        empty.className = 'key-items';
        empty.textContent = 'Nenhum';
        keyList.append(empty);
      }
      actor.keyItems.forEach(itemId => {
        const row = document.createElement('div');
        row.className = 'key-item-row';
        const label = state.itemDefinitions.items[itemId]?.name || itemId;
        const icon = createItemIcon(itemId);
        bindItemTooltip(icon);
        icon.dataset.tooltip = label;
        icon.title = label;
        const name = document.createElement('span');
        name.textContent = label;
        row.append(icon, name);
        if (itemId === 'ferramenta' && !onlineMode) {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.action = actor.equippedTool === itemId ? 'unequip-tool' : 'equip-tool';
          button.dataset.player = String(playerIndex);
          button.dataset.item = itemId;
          button.textContent = actor.equippedTool === itemId ? 'Guardar' : 'Equipar';
          button.disabled = actor.equippedTool !== itemId
            && actor.equippedWeapon && actor.equippedWeapon !== 'punho';
          row.append(button);
        }
        keyList.append(row);
      });
      section.append(keyList);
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
      const weapon = document.createElement('p');
      weapon.className = 'key-items';
      weapon.textContent = `Arma equipada: ${state.itemDefinitions.items[actor.equippedWeapon]?.name || 'Punhos'}`;
      section.append(weapon);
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
    if (onlineMode) {
      state.pendingIntents ||= [];
      if (action === 'use') state.pendingIntents.push({ type: 'use', slot: Number(button.dataset.slot) });
      if (action === 'drop' || action === 'throw') {
        state.pendingIntents.push({ type: 'drop', slot: Number(button.dataset.slot) });
      }
      if (action === 'transfer') {
        state.pendingIntents.push({ type: 'transfer', slot: Number(button.dataset.slot) });
      }
      if (action === 'transfer-key') {
        state.pendingIntents.push({ type: 'transfer-key', itemId: button.dataset.item });
      }
      return;
    }
    if (action === 'use') {
      const result = useInventoryItem(actor.inventory, Number(button.dataset.slot), actor, state.itemDefinitions.items);
      if (!result.ok) dialog.textContent = result.message;
      else {
        actor.inventory = result.inventory;
        actor.flashlight = result.actor.flashlight;
        actor.equippedWeapon = result.actor.equippedWeapon || actor.equippedWeapon;
        if (result.actor.equippedTool !== undefined) actor.equippedTool = result.actor.equippedTool;
        syncEquipmentAfterInventoryChange(actor);
        dialog.textContent = result.message;
      }
    } else if (action === 'equip' || action === 'unequip') {
      const result = equipHeldItem(
        actor,
        action === 'equip' ? actor.inventory[Number(button.dataset.slot)] : 'punho',
        state.itemDefinitions.items,
      );
      if (!result.ok) dialog.textContent = result.message;
      else {
        Object.assign(actor, result.actor);
        dialog.textContent = result.message;
      }
    } else if (action === 'equip-tool' || action === 'unequip-tool') {
      const result = equipHeldItem(
        actor,
        action === 'equip-tool' ? button.dataset.item : 'punho',
        state.itemDefinitions.items,
      );
      if (!result.ok) dialog.textContent = result.message;
      else {
        Object.assign(actor, result.actor);
        dialog.textContent = result.message;
      }
    } else if (action === 'throw') {
      throwFromSlot(actor, Number(button.dataset.slot));
    } else if (action === 'drop') {
      const result = removeInventoryItem(actor.inventory, Number(button.dataset.slot));
      if (!result.ok) return;
      actor.inventory = result.inventory;
      syncEquipmentAfterInventoryChange(actor);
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
      else {
        actor.inventory = result.from;
        partner.inventory = result.to;
        syncEquipmentAfterInventoryChange(actor);
        syncEquipmentAfterInventoryChange(partner);
        dialog.textContent = result.message;
      }
    } else if (action === 'transfer-key') {
      const partner = actor === state.player ? (onlineMode ? null : state.player2) : state.player;
      if (!partner) return;
      const result = transferKeyItem(actor.keyItems, partner.keyItems, button.dataset.item);
      if (!result.ok) dialog.textContent = result.message;
      else {
        actor.keyItems = result.from;
        partner.keyItems = result.to;
        syncEquipmentAfterInventoryChange(actor);
        syncEquipmentAfterInventoryChange(partner);
        dialog.textContent = result.message;
      }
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
      chapterEndPanel, gameMenuPanel,
      coopPanel, optionsPanel,
    ].some(panel => panel && !panel.hidden);
  }

  function closePanel(panel) {
    if (panel) panel.hidden = true;
    if (panel === coopPanel && !onlineMode) startPanel.hidden = false;
    if (panel === gameMenuPanel) document.querySelector('#game-menu-toggle').setAttribute('aria-expanded', 'false');
    if (panel === optionsPanel && state.optionsReturnPanel) {
      state.optionsReturnPanel.hidden = false;
      if (state.optionsReturnPanel === gameMenuPanel) {
        document.querySelector('#game-menu-toggle').setAttribute('aria-expanded', 'true');
      }
      state.optionsReturnPanel = null;
    }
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
      id, x, y, radius: PLAYER_COLLISION_RADIUS, direction: 'down', health: 100, maxHealth: 100,
      flashlight: createFlashlightState({ seed, radius: lantern.radius, flicker: lantern.flicker }),
      equippedWeapon: 'punho', equippedTool: null, hidden: false, hidingObjectId: null,
      downed: false, bleedRemaining: 0, bleedExpired: false, reviveProgress: 0,
      inventory: [null, null, null, null], keyItems: [], flashlightLatch: false,
      moving: false, running: false, crouch: false, attack: 0,
    };
  }

  function updateCamera(dt = 0, snap = false) {
    if (!state.player || !state.map) return;
    const cameraTarget = {
      ...state.player,
      y: state.player.y - (FRAME_H * SCALE) / 2 + 12,
    };
    const camera = updateCameraView(
      {
        x: state.cameraX, y: state.cameraY, zoom: state.cameraRenderZoom,
        initialized: state.cameraInitialized,
      },
      cameraTarget,
      state.map,
      { width: canvas.width, height: canvas.height, renderScale: state.canvasScale },
      visualConfig.camera,
      dt,
      snap || !state.debugCameraSmoothing,
    );
    state.cameraX = camera.x;
    state.cameraY = camera.y;
    state.cameraZoom = camera.zoom;
    state.cameraRenderZoom = camera.renderZoom;
    state.cameraInitialized = camera.initialized;
  }

  function startCameraShake(strength, duration) {
    const requestedDuration = Number(duration);
    const safeDuration = Number.isFinite(requestedDuration) && requestedDuration > 0
      ? requestedDuration
      : 0.4;
    state.cameraShake = safeDuration;
    state.cameraShakeDuration = safeDuration;
    state.cameraStrength = Math.max(0, Number(strength) || 0);
  }

  function advanceCameraShake(dt) {
    state.cameraShake = Math.max(0, state.cameraShake - Math.max(0, Number(dt) || 0));
    if (state.cameraShake === 0) {
      state.cameraShakeDuration = 0;
      state.cameraStrength = 0;
    }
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
    const roomId = transitRoute
      ? baseMap.id || `corredor-${transitRoute.connectionId}`
      : id;
    state.transit = transitRoute ? {
      ...transitRoute,
      sourceRoom: transitRoute.sourceRoom || state.room,
      entry: baseMap.spawn?.doors?.[transitRoute.sourceRoom || state.room]
        || baseMap.spawn?.[transitRoute.entrySide] || baseMap.spawn?.entry
        || baseMap.spawn?.player || { x: baseMap.width / 2, y: baseMap.height / 2 },
      connector: baseMap.spawn?.connectors?.[transitRoute.destination]
        || baseMap.spawn?.connectors?.[transitRoute.exitSide]
        || { x: baseMap.width - 128, y: baseMap.height / 2 - 32, w: 112, h: 64 },
    } : null;
    const savedRoom = state.world.rooms[roomId];
    const map = restoreRoomWorld(baseMap, savedRoom);
    for (const object of map.objects || []) {
      if (object.interaction !== 'door' && object.type !== 'door') continue;
      object.spriteClosed ||= object.sprite || 'porta-fechada';
      object.spriteOpen ||= 'porta-aberta';
      object.sprite = object.state === 'open' ? object.spriteOpen : object.spriteClosed;
    }
    state.room = roomId;
    state.map = map;
    resetVisualRoom(roomId);
    state.mapImage = await loadImage(mapImageUrl(map.image));
    applySectorLighting();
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
    if (transitRoute) {
      const direction = state.transit.connector.x >= state.transit.entry.x ? 'right' : 'left';
      state.player.direction = direction;
      if (state.player2) state.player2.direction = direction;
    }
    updateCamera(0, true);
    state.zombies = onlineMode ? []
      : savedRoom
      ? JSON.parse(JSON.stringify(savedRoom.zombies || []))
    : enemiesFromSpawns(roomId, state.spawnDefinition, state.enemyDefinition, localTwo ? 2 : 1);
    if (savedRoom) state.world.dropCounter = Math.max(state.world.dropCounter, Number(savedRoom.dropCounter) || 0);
    state.connectorArmed = false;
    if (!transitRoute) recordObjectiveRoom(state.objectiveProgress, id);
    updateMissionObjectives();
    // A primeira sala é carregada antes do EventRunner existir.
    // Nas transições seguintes, o evento de entrada é disparado normalmente.
    if (!transitRoute && !onlineMode) runner?.trigger('onEnterRoom', { room: id });
  }

  function getPlayerHandPose(actor, frameData, animation) {
    const frameIndex = Math.floor(frameData.sx / FRAME_W);
    const storedPose = state.playerHands?.animations?.[animation]?.[actor.direction]?.[frameIndex];
    return storedPose || fallbackPlayerHandPose(animation, actor.direction, frameIndex);
  }

  function handWorldPosition(actor, hand) {
    const scale = SCALE;
    return {
      x: actor.x - FRAME_W * scale / 2 + Number(hand.x) * scale,
      y: actor.y - FRAME_H * scale + 12 * scale + Number(hand.y) * scale,
    };
  }

  function heldAssetFrame(asset, itemId) {
    let frame = asset.held ?? asset.empunhado ?? asset.sprite ?? asset.frame ?? asset.position ?? asset;
    if (!Number.isFinite(Number(frame?.x))) {
      const variant = itemId === 'lanterna_ligada' ? 'ligada' : 'apagada';
      frame = frame?.[variant] || frame?.ligada || frame?.apagada;
    }
    return frame && typeof frame === 'object' ? frame : null;
  }

  function drawHeldItem(renderContext, actor, frameData, layer) {
    if (actor.downed || !state.itemArt) return;
    const animation = actorAnimation(actor);
    const hand = getPlayerHandPose(actor, frameData, animation);
    if (!hand?.visible || hand.layer !== layer) return;
    const itemId = selectHeldItemId(actor, state.itemDefinitions?.items);
    if (!itemId) return;
    const asset = itemArtEntry(state.itemArt.metadata, itemId);
    const rect = itemArtRect(state.itemArt.metadata, itemId, 'held');
    const assetFrame = asset && heldAssetFrame(asset, itemId);
    if (!asset || !assetFrame || !rect) return;
    const angle = Number(hand.angle);
    if (!Number.isFinite(angle)) return;
    const grip = assetFrame.grip || assetFrame.empunhadura || asset.grip || asset.empunhadura
      || { x: 0, y: rect.h / 2 };
    const sourceLength = Number(assetFrame.length ?? assetFrame.comprimento
      ?? asset.length ?? asset.comprimento);
    const itemScale = (sourceLength > 0 ? sourceLength / rect.w : 1) * SCALE;
    const width = rect.w * itemScale;
    const height = rect.h * itemScale;
    const gripX = Number(grip.x) * itemScale;
    const gripY = Number(grip.y) * itemScale;
    if (![gripX, gripY, width, height].every(Number.isFinite)) return;
    const position = handWorldPosition(actor, hand.hand);
    const mirrored = actor.direction === 'left';
    const renderAngle = actor.direction === 'left' ? -angle
      : actor.direction === 'down' ? angle + 90
        : actor.direction === 'up' ? angle - 90 : angle;
    renderContext.save();
    renderContext.translate(position.x, position.y);
    renderContext.rotate(renderAngle * Math.PI / 180);
    renderContext.scale(mirrored ? -1 : 1, 1);
    if (actor.direction === 'up' || actor.direction === 'down') renderContext.scale(0.35, 1);
    renderContext.imageSmoothingEnabled = false;
    renderContext.drawImage(
      state.itemArt.held,
      rect.x, rect.y, rect.w, rect.h,
      mirrored ? gripX - width : -gripX, -gripY, width, height,
    );
    renderContext.restore();
  }

  function drawHandDebug(actor, frameData) {
    if (params.get('debug') !== '1' || actor.downed) return;
    const hand = getPlayerHandPose(actor, frameData, actorAnimation(actor));
    if (!hand?.hand) return;
    const position = handWorldPosition(actor, hand.hand);
    ctx.save();
    ctx.fillStyle = '#ff3030';
    ctx.fillRect(position.x - 1.5, position.y - 1.5, 3, 3);
    ctx.restore();
  }

  function drawActor(actor, sheet, meta, prefix) {
    const isPlayer = actor === state.player || actor === state.player2;
    const animation = actorAnimation(actor);
    const animationData = meta.animations[`${prefix}-${animation}-${actor.direction}`]
      || meta.animations[`${prefix}-idle-down`];
    let f;
    if (!isPlayer && actor.riseTime > 0 && animation === 'death') {
      const count = animationData.end - animationData.start + 1;
      const elapsed = Math.max(0, 0.9 - actor.riseTime);
      const offset = Math.min(count - 1, Math.floor(elapsed * animationData.frameRate));
      const index = animationData.end - offset;
      f = { sx: (index % meta.meta.columns) * FRAME_W, sy: Math.floor(index / meta.meta.columns) * FRAME_H };
    } else {
      f = frame(meta, prefix, animation, actor.direction, actor.dead ? actor.deathClock || 0 : state.time);
    }
    const scale = SCALE * (isPlayer ? 1 : actor.scale || 1);
    const w = FRAME_W * scale, h = FRAME_H * scale;
    if (isPlayer) drawHeldItem(ctx, actor, f, 'back');
    ctx.save();
    if (!isPlayer) {
      const style = {
        comum: [-4, 1.02, 0.98],
        rastejante: [34, 1.22, 0.82],
        mutante: [-52, 1.55, 1.08],
        adormecido: [154, 0.78, 0.7],
      }[actor.type] || [0, 1, 1];
      let seed = Number(actor.variantSeed) >>> 0;
      if (!seed) {
        seed = 2166136261;
        for (const char of String(actor.id || actor.type)) {
          seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
        }
      }
      seed = (Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) >>> 0);
      const hueVariation = seed % 31 - 15;
      const saturationVariation = ((seed >>> 8) % 17 - 8) / 100;
      const brightnessVariation = ((seed >>> 16) % 13 - 6) / 100;
      ctx.filter = `hue-rotate(${style[0] + hueVariation}deg) `
        + `saturate(${Math.max(0.55, style[1] + saturationVariation)}) `
        + `brightness(${Math.max(0.5, style[2] + brightnessVariation)})`;
    }
    if (isPlayer && actor.downed) {
      ctx.translate(actor.x, actor.y);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(sheet, f.sx, f.sy, FRAME_W, FRAME_H, -w / 2, -h + 12, w, h);
    } else {
      ctx.drawImage(sheet, f.sx, f.sy, FRAME_W, FRAME_H, actor.x - w / 2, actor.y - h + 12, w, h);
    }
    ctx.restore();
    if (isPlayer) {
      drawHeldItem(ctx, actor, f, 'front');
      drawHandDebug(actor, f);
    }
    return f;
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

  function emitPanelSparks(object) {
    const pool = state.visualParticles;
    if (!pool || state.options.reducedEffects) return;
    const count = state.options.quality === 'low' ? 3 : 6;
    const centerX = object.x + object.w / 2;
    const centerY = object.y + object.h / 2;
    for (let index = 0; index < count; index += 1) {
      const angle = nextParticleRandom(pool) * Math.PI * 2;
      const speed = 16 + nextParticleRandom(pool) * 34;
      const life = 0.18 + nextParticleRandom(pool) * 0.28;
      emitParticle(pool, {
        type: 'spark',
        x: centerX,
        y: centerY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        size: 1 + nextParticleRandom(pool) * 1.5,
        alpha: 0.9,
      });
    }
  }

  function emitWalkingDust(actor, dt) {
    const pool = state.visualParticles;
    if (!pool || state.options.reducedEffects) return;
    state.dustTimer -= dt;
    if (state.dustTimer > 0) return;
    state.dustTimer = actor.running
      ? visualConfig.particles.runInterval
      : visualConfig.particles.walkInterval;
    const direction = DIR[actor.direction] || DIR.down;
    const spread = nextParticleRandom(pool) * 10 - 5;
    emitParticle(pool, {
      type: 'dust',
      x: actor.x - direction[0] * 8 + spread,
      y: actor.y + 7 - direction[1] * 5,
      vx: -direction[0] * (actor.running ? 8 : 4) + spread,
      vy: -direction[1] * 5 - 2,
      life: 0.38 + nextParticleRandom(pool) * 0.18,
      size: 1.2 + nextParticleRandom(pool),
      alpha: actor.running ? 0.24 : 0.16,
    });
  }

  function updateVisualParticles(dt) {
    const pool = state.visualParticles;
    if (!pool || !state.map || !state.room) return;
    if (state.visualRoom !== state.room) resetVisualRoom(state.room);
    updateParticlePool(pool, dt, { width: state.map.width, height: state.map.height });
    if (state.options.reducedEffects) return;
    const interval = Math.max(0.25, Number(visualConfig.particles.environmentInterval) || 0.55);
    if (state.room !== 'engenharia' && state.room !== 'reator') return;
    state.environmentTimer -= dt;
    if (state.environmentTimer > 0) return;
    state.environmentTimer = interval;
    const emitters = state.map.objects.filter(object =>
      state.room === 'engenharia'
        ? object.sprite === 'motor' || object.sprite === 'bomba'
        : object.sprite === 'nucleo-reator' || object.sprite === 'motor');
    if (!emitters.length) return;
    const emitter = emitters[Math.floor(nextParticleRandom(pool) * emitters.length)];
    const x = emitter.x + emitter.w * (0.25 + nextParticleRandom(pool) * 0.5);
    const y = emitter.y + emitter.h * 0.8;
    emitParticle(pool, {
      type: 'steam',
      x, y,
      vx: nextParticleRandom(pool) * 7 - 3.5,
      vy: -9 - nextParticleRandom(pool) * 8,
      life: 0.7 + nextParticleRandom(pool) * 0.7,
      size: 2 + nextParticleRandom(pool) * 2,
      alpha: 0.16,
    });
    if (!state.options.reducedEffects && nextParticleRandom(pool) > 0.5) {
      emitParticle(pool, {
        type: 'smoke',
        x, y,
        vx: nextParticleRandom(pool) * 5 - 2.5,
        vy: -4 - nextParticleRandom(pool) * 5,
        life: 1.2 + nextParticleRandom(pool),
        size: 2 + nextParticleRandom(pool) * 2,
        alpha: 0.09,
      });
    }
  }

  function drawParticlePool() {
    const pool = state.visualParticles;
    if (!pool) return;
    for (const particle of pool.particles) {
      if (!particle.active) continue;
      const fade = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = particle.alpha * fade;
      if (particle.type === 'spark') {
        ctx.strokeStyle = '#ffd58b';
        ctx.lineWidth = Math.max(0.7, particle.size * 0.6);
        ctx.beginPath();
        ctx.moveTo(particle.x - particle.vx * 0.025, particle.y - particle.vy * 0.025);
        ctx.lineTo(particle.x, particle.y);
        ctx.stroke();
      } else {
        ctx.fillStyle = particle.type === 'steam' ? '#d9e3df'
          : particle.type === 'smoke' ? '#647175' : '#c7bd9c';
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size * fade, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawGroundShadow(x, y, width, opacity = 0.26) {
    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${opacity})`;
    ctx.beginPath();
    ctx.ellipse(x, y, width, Math.max(2, width * 0.22), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawObjectShadow(object) {
    if (!object.solid || object.h < 48 && object.sprite !== 'nucleo-reator') return;
    drawGroundShadow(
      object.x + object.w / 2 + 3,
      object.y + object.h - 1,
      Math.max(8, object.w * 0.4),
      0.2,
    );
  }

  function drawObjectEmission(object) {
    if (!state.debugLighting) return;
    const definition = object.lightSource
      || visualConfig.lighting.emissiveSprites?.[object.sprite];
    if (!definition) return;
    const pulse = definition.pulse && !state.options.reducedEffects
      ? 0.78 + 0.22 * Math.sin(state.time * (Number(definition.pulseHz) || 1) * Math.PI * 2)
      : 1;
    const strength = Number(definition.intensity) || 0.16;
    const centerX = object.x + object.w / 2;
    const centerY = definition.origin === 'center'
      ? object.y + object.h / 2
      : object.y + object.h * 0.72;
    const radius = Math.max(object.w, object.h, Number(definition.radius) * 0.42) * pulse;
    const color = definition.color || '255,220,170';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (state.options.reducedEffects ? 0.45 : 0.78) * pulse;
    const glow = ctx.createRadialGradient(centerX, centerY, 1, centerX, centerY, radius);
    glow.addColorStop(0, `rgba(${color},${Math.min(0.3, strength)})`);
    glow.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);
    if (object.sprite === 'tela' && !state.options.reducedEffects) {
      ctx.fillStyle = `rgba(${color},0.12)`;
      const scanY = object.y + ((Math.sin(state.time * 17) + 1) * 0.5) * object.h;
      ctx.fillRect(object.x, scanY, object.w, 1);
    }
    ctx.restore();
  }

  function drawWorldObject(object) {
    drawObjectShadow(object);
    if (object.itemPickup) {
      ctx.fillStyle = '#e4ad63';
      ctx.beginPath();
      ctx.arc(object.x + object.w / 2, object.y + object.h / 2, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#080b10';
      ctx.font = 'bold 10px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText((state.itemDefinitions.items[object.loot?.[0]]?.name || '?').slice(0, 1),
        object.x + object.w / 2, object.y + object.h / 2 + 4);
    } else {
      const sprite = state.atlas.sprites[object.sprite];
      if (sprite) FurnitureAtlas.draw(ctx, sprite, object);
    }
    drawObjectEmission(object);
  }

  function drawCorridorDoorIndicators() {
    const doors = state.map?.corridorDoors;
    if (!state.transit || !Array.isArray(doors) || !doors.length) return;
    const reachable = reachableRooms(state.navigation, state.transit.sourceRoom, routeContext());
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '10px monospace';
    for (const door of doors) {
      const selected = door.roomId === state.transit.destination;
      const returnDoor = door.roomId === state.transit.sourceRoom;
      const available = returnDoor || reachable.has(door.roomId);
      const color = selected || returnDoor ? '#5ed5de' : available ? '#e5b34f' : '#9a4a4b';
      ctx.fillStyle = '#091119';
      ctx.fillRect(door.x - 52, 248, 104, 34);
      ctx.fillStyle = color;
      ctx.fillText(door.label, door.x, 260);
      ctx.fillRect(door.x - 38, 266, 76, 4);
      ctx.fillStyle = available ? '#b7c8cd' : '#9a7778';
      ctx.fillText(
        returnDoor ? 'VOLTAR' : selected ? 'ROTA' : available ? 'ACESSO' : 'BLOQUEADA',
        door.x,
        280,
      );
    }
    ctx.restore();
  }

  function setHudText(id, value) {
    const element = document.querySelector(id);
    if (element && element.textContent !== value) element.textContent = value;
  }

  function createHudSlots() {
    const container = document.querySelector('#hud-inventory-slots');
    container.replaceChildren();
    for (let index = 0; index < 4; index += 1) {
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'hud-slot';
      slot.dataset.slot = String(index);
      slot.setAttribute('aria-label', `Abrir inventário, espaço ${index + 1}`);
      const number = document.createElement('span');
      number.className = 'hud-slot-number';
      number.textContent = String(index + 1);
      const empty = document.createElement('span');
      empty.className = 'hud-slot-empty';
      empty.textContent = '—';
      slot.append(number, empty);
      bindItemTooltip(slot);
      slot.addEventListener('click', () => {
        inventoryPanel.hidden = false;
        renderInventory();
      });
      container.append(slot);
    }
  }

  function updateInterfaceHud() {
    if (!state.player || !state.itemDefinitions) return;
    const player = state.player;
    const health = clamp(Math.round(Number(player.health) || 0), 0, 100);
    const healthFill = document.querySelector('#hud-health-fill');
    const healthTrack = healthFill.parentElement;
    const healthWidth = `${health}%`;
    if (healthFill.style.width !== healthWidth) healthFill.style.width = healthWidth;
    healthTrack.setAttribute('aria-valuenow', String(health));
    setHudText('#hud-health-text', `${health}${player.downed ? ' · CAÍDO' : ''}`);
    setHudText('#hud-player-name', onlineMode ? 'VOCÊ · ORION-7' : 'TRIPULANTE · ORION-7');
    const flashlight = player.flashlight?.has
      ? player.flashlight.on ? (player.flashlight.intensity < 0.3 ? 'LUZ · FALHA' : 'LUZ · ON') : 'LUZ · OFF'
      : 'LUZ · AUSENTE';
    setHudText('#hud-flashlight', flashlight);
    document.querySelector('#hud-flashlight').dataset.on = String(!!player.flashlight?.on);

    const itemData = state.itemDefinitions.items || {};
    for (const slot of document.querySelectorAll('.hud-slot')) {
      const index = Number(slot.dataset.slot);
      const itemId = player.inventory?.[index];
      const label = itemId ? itemData[itemId]?.name || itemId : '—';
      if (slot.dataset.item !== (itemId || '')) {
        slot.dataset.item = itemId || '';
        slot.querySelector('.item-icon')?.remove();
        slot.querySelector('.hud-slot-empty')?.remove();
        if (itemId) slot.append(createItemIcon(itemId, 2));
        else {
          const empty = document.createElement('span');
          empty.className = 'hud-slot-empty';
          empty.textContent = '—';
          slot.append(empty);
        }
      }
      slot.dataset.filled = String(!!itemId);
      const tooltip = itemId ? `${label} · abrir inventário` : 'Espaço vazio';
      slot.dataset.tooltip = tooltip;
      slot.title = tooltip;
      slot.setAttribute('aria-label', `Espaço ${index + 1}: ${tooltip}`);
    }
    const sectorPower = powerState(state.power, sectorForMap(state.power, state.room));
    const sectorMarker = document.querySelector('#hud-sector');
    sectorMarker.dataset.power = sectorPower === 'principal' ? 'on'
      : sectorPower === 'off' ? 'off'
        : sectorPower === 'auxiliar' ? 'partial' : 'emergency';
    sectorMarker.title = `${sectorName()} · Energia ${sectorPower}`;
    sectorMarker.setAttribute('aria-label', `${sectorName()} · Energia ${sectorPower}`);

    const contextButton = document.querySelector('#context-interaction');
    const connectorTarget = state.nearbyConnector || getConnectorInteraction(player);
    const target = connectorTarget ? null : nearestInteractive(player);
    contextButton.hidden = !state.gameActive || (!target && !connectorTarget) || !gameMenuPanel.hidden
      || !startPanel.hidden || !coopPanel.hidden || !lobbyPanel.hidden || !optionsPanel.hidden;
    if (connectorTarget) {
      const label = connectorTarget.kind === 'roomEntrance'
        ? connectorTarget.label
        : connectorTarget.allowed
          ? `${connectorTarget.returning ? 'Voltar' : 'Entrar'}: ${connectorTarget.label}`
          : 'Acesso bloqueado';
      setHudText('#context-icon', connectorTarget.allowed ? '↗' : '⊘');
      setHudText('#context-label', label);
      contextButton.setAttribute('aria-label', label);
    } else if (target) {
      const actionCopy = state.uiMessages?.menu?.actions || {};
      const actions = {
        door: ['↗', actionCopy.door || 'Abrir'],
        button: ['◉', actionCopy.button || 'Ativar'],
        open: [target.open ? '□' : '▣', target.open ? actionCopy.close || 'Fechar' : actionCopy.open || 'Abrir'],
        use: ['⌕', actionCopy.use || 'Usar'],
        pickup: ['＋', actionCopy.pickup || 'Pegar'],
        push: ['⇆', actionCopy.push || 'Empurrar'],
      };
      const [icon, label] = actions[target.interaction] || ['↗', actionCopy.other || 'Interagir'];
      setHudText('#context-icon', icon);
      setHudText('#context-label', target.name || label);
      contextButton.setAttribute('aria-label', `${label}: ${target.name || target.id || ''}`);
    }

    const needs = [];
    const threshold = Number(state.uiMessages?.hud?.criticalNeedThreshold) || 20;
    for (const [key, label] of [['hunger', 'FOME'], ['thirst', 'SEDE']]) {
      if (Number(player.stats?.[key] ?? state.stats?.[key]) <= threshold) {
        needs.push(`${label} CRÍTICA`);
      }
    }
    if (Number(player.stats?.fatigue ?? state.stats?.fatigue) >= 100 - threshold) needs.push('FADIGA CRÍTICA');
    const needElement = document.querySelector('#hud-need-alerts');
    needElement.hidden = needs.length === 0;
    setHudText('#hud-need-alerts', needs.join(' · '));

    const partner = onlineMode ? state.onlinePartner : state.player2;
    const partnerHud = document.querySelector('#partner-hud');
    partnerHud.hidden = !partner || (!onlineMode && !localTwo);
    document.querySelector('#quick-signals').hidden = !onlineMode;
    if (partner) {
      setHudText('#hud-partner-name', String(partner.name || (onlineMode ? 'PARCEIRO' : 'ACOMPANHANTE')).toUpperCase());
      const partnerHealth = clamp(Math.round(Number(partner.health) || 0), 0, 100);
      setHudText('#hud-partner-health', `${partnerHealth}${partner.downed ? ' · CAÍDO' : ''}`);
      const fill = document.querySelector('#hud-partner-fill');
      const fillWidth = `${partnerHealth}%`;
      if (fill.style.width !== fillWidth) fill.style.width = fillWidth;
      if (!onlineMode || (partner.connected && partner.room === state.room)) {
        const dx = partner.x - player.x;
        const dy = partner.y - player.y;
        const angle = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
        const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
        const arrow = arrows[Math.round(angle / (Math.PI / 4)) % 8];
        const partnerX = partner.x * state.cameraRenderZoom + state.cameraRenderOffsetX;
        const partnerY = partner.y * state.cameraRenderZoom + state.cameraRenderOffsetY;
        const offscreen = partnerX < 0 || partnerX > canvas.width || partnerY < 0 || partnerY > canvas.height;
        setHudText('#hud-partner-direction',
          `${offscreen ? `${arrow} ` : ''}${Math.round(Math.hypot(dx, dy) / 32)} CÉLULAS`);
      } else {
        setHudText('#hud-partner-direction', partner.connected ? `→ ${partner.room || 'OUTRA SALA'}` : 'SEM SINAL · AGUARDANDO');
      }
    }
    if (onlineMode) {
      const partnerId = network?.playerId === 'player1' ? 'player2' : 'player1';
      const lobbyStatus = state.lobbyPlayers[partnerId];
      const partnerStatus = document.querySelector('#lobby-partner-status');
      const copy = state.uiMessages?.menu || {};
      partnerStatus.textContent = lobbyStatus?.connected
        ? `${copy.partnerConnected || 'Parceiro conectado'}${lobbyStatus.ready ? ` · ${copy.partnerReady || 'pronto'}` : ''}`
        : copy.waitingPartner || 'Aguardando parceiro…';
    }
    const orientationPrompt = document.querySelector('#orientation-prompt');
    const portraitTouch = matchMedia('(pointer: coarse) and (orientation: portrait)').matches;
    orientationPrompt.hidden = !state.gameActive || !lobbyPanel.hidden || !portraitTouch;

    const currentObjective = objectiveById(state.objectiveDefinition, state.currentObjectiveId);
    if (onlineMode && state.objectiveProgress?.hintDue && currentObjective
      && state.autoHintObjectiveId !== currentObjective.id) {
      state.autoHintObjectiveId = currentObjective.id;
      showCurrentObjectiveHint();
    }
    objectiveArrow.hidden = !currentObjective?.target;
    if (!objectiveArrow.hidden) {
      let point = null;
      if (currentObjective.target.room === state.room) {
        const target = state.map?.objects.find(object => object.id === currentObjective.target.object);
        if (target) point = { x: target.x + target.w / 2, y: target.y + target.h / 2 };
      } else {
        const connector = state.navigation?.rooms?.[state.room]?.connector;
        if (connector) point = { x: connector.x + connector.w / 2, y: connector.y + connector.h / 2 };
      }
      if (!point) objectiveArrow.hidden = true;
      else {
        const direction = (Math.atan2(point.y - player.y, point.x - player.x) + Math.PI * 2) % (Math.PI * 2);
        const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
        objectiveArrow.textContent = arrows[Math.round(direction / (Math.PI / 4)) % 8];
        objectiveArrow.setAttribute('aria-label', currentObjective.target.room === state.room
          ? `Direção para ${currentObjective.target.object}`
          : `Direção para o conector de ${state.room}`);
      }
    }
    objectiveText.textContent = currentObjective?.title || '';
    objectiveDescription.textContent = currentObjective?.description || '';
    objectiveUpdate.hidden = !currentObjective || state.time >= state.objectiveNoticeUntil;
    objectivePanel.hidden = !currentObjective;
    const objectiveExpanded = !!currentObjective
      && (state.time < state.objectiveExpandedUntil || state.objectiveExpanded);
    objectivePanel.classList.toggle('objective-recent', objectiveExpanded);
    objectivePanel.setAttribute('aria-expanded', String(objectiveExpanded));
    const objectiveList = document.querySelector('#objective-completed-list');
    const completedKey = state.objectiveProgress?.completed?.join('|') || '';
    if (state.hudCache.completedObjectives !== completedKey) {
      state.hudCache.completedObjectives = completedKey;
      objectiveList.replaceChildren();
      for (const id of state.objectiveProgress?.completed || []) {
        const objective = objectiveById(state.objectiveDefinition, id);
        if (!objective) continue;
        const item = document.createElement('li');
        item.textContent = objective.title;
        objectiveList.append(item);
      }
      if (!objectiveList.childElementCount) {
        const item = document.createElement('li');
        item.textContent = 'Nenhum objetivo concluído.';
        objectiveList.append(item);
      }
    }
    setHudText('#objective-primary-list', currentObjective
      ? `${currentObjective.title} — ${currentObjective.description}`
      : 'Capítulo concluído.');

    const power = currentPowerState();
    const playerStatus = `${onlineMode ? 'VOCÊ' : 'J1'} · VIDA ${health}% · ${player.inventory.filter(Boolean).length}/4 SLOTS`;
    const partnerStatus = partner
      ? ` · ${partner.name || 'PARCEIRO'} ${Math.round(Number(partner.health) || 0)}%${onlineMode && !partner.connected ? ' · OFFLINE' : ''}`
      : '';
    const statusText = onlineMode
      ? `SALA ${network?.room || '—'} · ${state.networkStatus} · ${playerStatus}${partnerStatus}`
      : `ORION-7 · ${state.room} · ${sectorName()} (${power}) · ${playerStatus}${partnerStatus}`;
    setHudText('#status', statusText);
    const alertLevel = Math.max(0, ...state.zombies.map(enemy => Number(enemy.alert) || 0));
    interfaceUi?.setInterference(alertLevel);
  }

  function draw() {
    if (!state.map || !state.mapImage) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const zoom = state.cameraRenderZoom;
    const viewport = { width: canvas.width, height: canvas.height };
    const shakeScale = state.options.reducedEffects ? 0.28 : 1;
    const shakeEnvelope = state.cameraShakeDuration > 0
      ? clamp(state.cameraShake / state.cameraShakeDuration, 0, 1)
      : 0;
    const shakeStrength = state.debugCameraShake && state.cameraShake > 0
      ? Math.min(Number(visualConfig.camera.shakeMax) || 8, state.cameraStrength)
        * shakeEnvelope * state.canvasScale * shakeScale
      : 0;
    const devicePixelRatio = Math.max(0.1, Number(window.devicePixelRatio) || 1);
    const renderPixelStep = state.canvasScale / devicePixelRatio;
    const renderOffset = cameraRenderOffset(
      { x: state.cameraX, y: state.cameraY, zoom },
      state.map,
      viewport,
      {
        x: Math.sin(state.time * 47) * shakeStrength * 0.5,
        y: Math.cos(state.time * 53) * shakeStrength * 0.5,
      },
      renderPixelStep,
    );
    state.cameraRenderOffsetX = renderOffset.x;
    state.cameraRenderOffsetY = renderOffset.y;
    ctx.save();
    ctx.translate(renderOffset.x, renderOffset.y);
    ctx.scale(zoom, zoom);
    ctx.drawImage(state.mapImage, 0, 0, state.map.width, state.map.height);
    drawCorridorDoorIndicators();
    const renderables = (state.map.objects || []).map(object => ({
      kind: 'object', object, depth: object.y + object.h,
    }));
    for (const enemy of state.zombies) {
      if (!enemy.hidden) renderables.push({ kind: 'enemy', actor: enemy, depth: enemy.y + 12 });
    }
    if (state.player) renderables.push({ kind: 'player', actor: state.player, label: 'J1', depth: state.player.y + 12 });
    if (state.player2) renderables.push({ kind: 'player', actor: state.player2, label: 'J2', depth: state.player2.y + 12 });
    renderables.sort((a, b) => a.depth - b.depth);
    for (const renderable of renderables) {
      if (renderable.kind === 'object') {
        drawWorldObject(renderable.object);
        continue;
      }
      const { actor } = renderable;
      drawGroundShadow(actor.x, actor.y + 11, 12 * (actor.scale || 1));
      drawActor(
        actor,
        renderable.kind === 'enemy'
          ? sheets.zombie
          : actor === state.player ? sheets.player : sheets.playerBase,
        renderable.kind === 'enemy' ? sheets.zombieMeta : sheets.playerMeta,
        renderable.kind === 'enemy' ? 'zombie' : 'player',
      );
      if (renderable.label) drawDownedWarning(actor, renderable.label);
    }
    drawParticlePool();
    if (params.get('debug') === '1' && !onlineMode) drawEnemyDebugOverlay();

    function drawEnemyDebugOverlay() {
      for (const enemy of state.zombies) {
        if (enemy.dead) continue;
        const type = state.enemyDefinition.types[enemy.type];
        ctx.save();
        ctx.strokeStyle = enemy.state === 'perseguir' ? '#ff4c4c' : '#f7c65a';
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.y, type.visionRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.setLineDash([5, 4]);
        ctx.arc(enemy.x, enemy.y, enemy.hearingRadius || 90, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(enemy.x, enemy.y);
        for (const point of enemy.path || []) ctx.lineTo(point.x, point.y);
        ctx.strokeStyle = '#6de0ff';
        ctx.stroke();
        ctx.font = '12px monospace';
        ctx.fillText(`${enemy.type} ${enemy.state} ${enemy.alert.toFixed(2)}`, enemy.x + 12, enemy.y - 12);
        ctx.restore();
      }
    }
    ctx.restore();
    const lightingCollisions = state.map.lightingOccluders
      || (state.map.movementMode === 'side' ? [] : state.map.collisions || []);
    const obstacles = [
      ...lightingCollisions,
      ...(state.map.objects || []).filter(object => object.solid
        && !(object.type === 'door' && object.state === 'open')
        && !(object.interaction === 'open' && object.open)),
    ];
    const lightSources = collectEmissiveSources(
      state.map.objects,
      visualConfig.lighting.emissiveSprites,
      state.time,
      state.map.lightSources,
    );
    if (state.debugLighting) {
      lighting.draw(ctx, {
        roomId: state.room,
        map: state.map,
        cameraX: state.cameraX,
        cameraY: state.cameraY,
        zoom,
        renderOffsetX: renderOffset.x,
        renderOffsetY: renderOffset.y,
        players: [state.player, state.player2].filter(Boolean).map(player => {
          const visual = state.visualFlashlights[player.id];
          return {
            ...player,
            flashlight: {
              ...player.flashlight,
              on: visual ? visual.intensity > 0.001 : player.flashlight?.on,
              intensity: visual?.intensity ?? player.flashlight?.intensity,
              renderRadius: visual?.radius ?? player.flashlight?.renderRadius,
            },
          };
        }),
        obstacles,
        sources: lightSources,
        time: state.time,
      });
    }
    const alertLevel = Math.max(0, ...state.zombies.map(enemy => Number(enemy.alert) || 0));
    const healthTension = state.player?.health < 35
      ? clamp((35 - state.player.health) / 35, 0, 1) * 0.45
      : 0;
    const tension = Math.max(alertLevel, healthTension, clamp(state.cameraShake * 1.5, 0, 1));
    if (state.debugLighting) lighting.applyPostProcess(ctx, tension, state.time);
    if (params.get('debug') === '1') {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(0,0,0,.68)';
      ctx.fillRect(6, 6, Math.min(canvas.width - 12, 340), 42);
      ctx.fillStyle = '#d8e6db';
      ctx.font = '12px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${state.fps} FPS · ${state.options.quality.toUpperCase()}`, 12, 22);
      ctx.font = '10px monospace';
      ctx.fillText(
        `1 Tremor ${state.debugCameraShake ? 'ON' : 'OFF'} · 2 Suave ${state.debugCameraSmoothing ? 'ON' : 'OFF'} · 3 Luz ${state.debugLighting ? 'ON' : 'OFF'}`,
        12,
        38,
      );
      ctx.restore();
    }
  }

  const audio = new AudioBus(window.AudioContext || window.webkitAudioContext);
  const lighting = new LightingSystem(canvas.width, canvas.height);
  const sheets = {};
  let runner;
  let   network = null;
  let wakeLock = null;

  async function applySavedPlayerAppearance() {
    let serialized;
    try {
      serialized = localStorage.getItem(PLAYER_APPEARANCE_KEY);
    } catch (error) {
      console.error('Não foi possível ler o visual salvo do personagem.', error);
      return false;
    }
    if (!serialized || serialized === state.customPlayerSpriteData) return false;

    let appearance;
    try {
      appearance = JSON.parse(serialized);
    } catch (error) {
      console.error('O visual salvo do personagem está inválido.', error);
      return false;
    }
    if (appearance?.version !== 1 || typeof appearance.spriteData !== 'string'
      || !appearance.spriteData.startsWith('data:image/png;base64,')) {
      console.error('O visual salvo não contém um spritesheet PNG compatível.');
      return false;
    }

    try {
      sheets.player = await loadImage(appearance.spriteData);
    } catch (error) {
      console.error('Não foi possível carregar o spritesheet personalizado.', error);
      return false;
    }
    state.customPlayerSpriteData = serialized;
    if (appearance.handData?.animations) state.playerHands = appearance.handData;
    if (interfaceUi && sheets.playerMeta) interfaceUi.setPortrait(sheets.player, sheets.playerMeta);
    return true;
  }

  function openPlayerStudio() {
    const url = new URL('./tools/sprite-studio/player-studio/index.html', document.baseURI);
    const studioWindow = window.open(url.href, '_blank');
    if (!studioWindow) {
      console.error('O navegador bloqueou a janela do editor de personagem.');
      dialog.textContent = 'Permita a abertura do editor para montar o personagem.';
    }
  }

  function returnToMainMenuAfterAppearance() {
    if (state.gameActive && !onlineMode) persistGame();
    network?.close();
    network = null;
    gameMenuPanel.hidden = true;
    optionsPanel.hidden = true;
    document.querySelector('#game-menu-toggle')?.setAttribute('aria-expanded', 'false');
    showMainMenu();
  }

  function announcePlayerAppearance() {
    const text = 'VISUAL DO PERSONAGEM ATUALIZADO';
    if (interfaceUi) {
      interfaceUi.enqueue({
        id: 'playerAppearanceApplied',
        text,
        category: 'confirmation',
        mode: 'notice',
        priority: 80,
        duration: 3,
      });
    } else {
      document.querySelector('#save-message').textContent = text;
    }
  }

  function refreshPlayerAppearance({ returnToMenu = false } = {}) {
    applySavedPlayerAppearance().then(applied => {
      if (!applied) return;
      announcePlayerAppearance();
      if (returnToMenu) returnToMainMenuAfterAppearance();
    });
  }

  window.addEventListener('storage', event => {
    if (event.key !== PLAYER_APPEARANCE_KEY || !event.newValue) return;
    let returnToMenu = false;
    try {
      returnToMenu = JSON.parse(event.newValue).returnToMenu === true;
    } catch (error) {
      console.error('Não foi possível ler a ação do visual salvo.', error);
    }
    refreshPlayerAppearance({ returnToMenu });
  });

  function resizeCanvas() {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const profile = visualConfig?.qualityProfiles?.[state.options.quality]
      || { renderScale: 0.88 };
    const deviceScale = Math.min(window.devicePixelRatio || 1, 1.5);
    const scale = deviceScale * (Number(profile.renderScale) || 0.88);
    const width = Math.max(1, Math.round(bounds.width * scale));
    const height = Math.max(1, Math.round(bounds.height * scale));
    state.canvasScale = scale;
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = false;
    lighting.resize(width, height);
    if (state.map && state.player) updateCamera(0, true);
  }

  window.addEventListener('resize', resizeCanvas, { passive: true });
  if ('ResizeObserver' in window) {
    new ResizeObserver(resizeCanvas).observe(canvas);
  }
  window.visualViewport?.addEventListener('resize', resizeCanvas, { passive: true });

  async function activateMobilePlay() {
    try {
      await audio.ensure();
    } catch (error) {
      console.error('Falha ao ativar áudio.', error);
    }
    if (screen.orientation?.lock) {
      screen.orientation.lock('landscape').catch(error => console.info('Orientação paisagem indisponível.', error));
    }
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(error => console.info('Tela cheia indisponível.', error));
    }
    if (navigator.wakeLock?.request && !wakeLock) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } catch (error) {
        console.info('Wake Lock indisponível.', error);
      }
    }
  }

  function setupRunner(definition) {
    runner = new EventRunner(definition, {
      lights: { set: step => lighting.set(step) }, audio,
      power: { set: (sector, power) => changePower(sector, power) },
      flashlight: { set: step => configureFlashlights(step) },
      camera: { shake: startCameraShake },
      input: { lock: value => { state.inputLocked = value; }, isLocked: () => state.inputLocked },
      objective: { set: (text, room) => {
        state.objective = text;
        state.objectiveRoom = room;
        objectiveText.textContent = text;
        document.querySelector('#objective-primary-list').textContent = text || 'Nenhum objetivo ativo.';
      } },
      dialog: {
        show: (speaker, text) => interfaceUi.enqueue({
          text,
          speaker,
          channel: 'ORION-7 · CANAL INTERNO',
          category: 'communication',
          mode: speaker?.toLowerCase().includes('transmissão automática') ? 'radio' : 'subtitle',
          portrait: !speaker?.toLowerCase().includes('transmissão automática'),
          priority: speaker?.toLowerCase().includes('transmissão automática') ? 95 : 45,
        }),
        hint: text => interfaceUi.enqueue({ text, category: 'information', mode: 'subtitle', duration: 3.5 }),
      },
      thought: text => interfaceUi.enqueue({
        text,
        speaker: 'PENSAMENTO',
        channel: 'ORION-7 · CANAL INTERNO',
        category: 'communication',
        mode: 'subtitle',
        portrait: false,
        priority: 55,
      }),
      spawn: step => {
        if (step.room !== state.room) return;
        const type = state.enemyDefinition.types[step.type] ? step.type : 'comum';
        const enemy = createEnemy({
          id: step.id || `event-${state.room}-${state.zombies.length + 1}`,
          type, x: step.x, y: step.y,
          speed: step.speed,
          initialState: step.initialState || 'investigar',
          patrol: step.patrol || [],
        }, state.enemyDefinition, state.room);
        state.zombies.push(enemy);
      },
      allowSkip: () => true,
      log: console.warn,
    }, { storageKey: 'sobreviva.orion.flags', storage: window.localStorage });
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
    const result = migrateSave(raw, { maxPlayers: localTwo ? 2 : 1 });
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
    state.zombies = [];
    state.transit = null;
    state.gameOver = false;
    state.gameActive = true;
    state.autosaveElapsed = 0;
    state.time = 0;
    state.objective = '';
    state.objectiveRoom = null;
    state.objectiveTarget = null;
    state.objectiveDescription = '';
    state.objectiveProgress = createObjectiveState(state.objectiveDefinition);
    state.currentObjectiveId = null;
    state.autoHintObjectiveId = null;
    state.chapterEndShown = false;
    state.chapterEndPending = false;
    state.flashlightInstability = 0;
    state.connectorArmed = false;
    state.inputLocked = false;
    state.startScreenRequested = false;
    document.body.classList.remove('menu-state');
    titleScreen.hidden = true;
    startPanel.hidden = true;
    coopPanel.hidden = true;
    optionsPanel.hidden = true;
    lobbyPanel.hidden = true;
    gameOverPanel.hidden = true;
    chapterEndPanel.hidden = true;
    shipMapPanel.hidden = true;
    objectiveText.textContent = '';
    document.querySelector('#objective-primary-list').textContent = 'Nenhum objetivo ativo.';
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
    state.objectiveProgress = createObjectiveState(state.objectiveDefinition, saved.objectiveProgress);
    recordObjectiveRoute(
      state.objectiveProgress, state.navigation, state.navigation.startRoom, saved.room,
    );
    state.time = Math.max(0, Number(saved.time) || 0);
    state.objective = saved.objective || '';
    state.objectiveRoom = saved.objectiveRoom || null;
    state.world.dropCounter = Math.max(state.world.dropCounter, Number(saved.world.dropCounter) || 0);
    const fallback = state.navigation.rooms[saved.room]?.entry || state.navigation.rooms[state.navigation.startRoom].entry;
    state.player = restorePlayer(saved.players[0], saved.players[0]?.id || 'player1', fallback);
    state.player2 = saved.players[1]
      && localTwo
      ? restorePlayer(saved.players[1], 'player2', { x: fallback.x + 28, y: fallback.y })
      : null;
    state.currentObjectiveId = state.objectiveProgress.currentId;
    if (runner) {
      runner.flags = { ...saved.flags, ...saved.readings };
      runner.queue = null;
      runner.current = 0;
      runner.wait = 0;
      if (!runner.flags.introDone && !onlineMode) delete runner.flags['event:prologue-start'];
      runner.saveFlags();
    }
    objectiveText.textContent = state.objective || '';
    document.querySelector('#objective-primary-list').textContent = state.objective || 'Nenhum objetivo ativo.';
    startPanel.hidden = true;
    document.body.classList.remove('menu-state');
    titleScreen.hidden = true;
    state.gameActive = true;
    state.gameOver = false;
    state.autosaveElapsed = 0;
    loadRoom(saved.room, {
      entry: { x: state.player.x, y: state.player.y },
      preservePositions: true,
    }).then(() => {
      if (state.objective) objectiveText.textContent = state.objective;
      if (!runner.flags.introDone && !onlineMode) runner.trigger('onStart');
      updateMissionObjectives();
      syncUiLock();
      persistGame();
    }).catch(error => {
      console.error('Falha ao continuar a partida.', error);
      state.gameActive = false;
      dialog.textContent = `Falha ao carregar o save: ${error.message}`;
    });
  }

  function retryGame() {
    const saved = readSaveCandidate();
    if (!saved) {
      dialog.textContent = 'Nenhum autosave disponível para tentar novamente.';
      return;
    }
    state.saveCandidate = saved;
    gameOverPanel.hidden = true;
    continueGame();
  }

  function showGameOver() {
    if (state.gameOver) return;
    state.gameOver = true;
    gameOverPanel.hidden = false;
    syncUiLock();
  }

  function showChapterEnd() {
    if (state.chapterEndShown || !chapterEndPanel) return;
    state.chapterEndPending = true;
  }

  function updateChapterEnd() {
    if (!state.chapterEndPending || interfaceUi?.active || interfaceUi?.queue.length) return;
    state.chapterEndPending = false;
    state.chapterEndShown = true;
    chapterEndPanel.hidden = false;
    syncUiLock();
  }

  function showCurrentObjectiveHint() {
    const objective = objectiveById(state.objectiveDefinition, state.currentObjectiveId);
    if (!objective?.hint || !interfaceUi) return;
    interfaceUi.enqueue({
      id: 'objectiveHint',
      text: objective.hint,
      category: 'information',
      mode: 'notice',
      priority: 70,
    });
  }

  function returnToMenu() {
    if (!onlineMode) persistGame();
    network?.close();
    location.assign('./index.html');
  }

  function createSessionToken() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  async function applyOnlineSnapshot(message) {
    if (!message.player || message.playerId !== network?.playerId) return;
    if (message.mapId && message.mapId !== state.room) {
      await loadRoom(message.mapId, {
        entry: { x: message.player.x, y: message.player.y },
        preservePositions: true,
      });
    }
    if (!state.player) state.player = createPlayer(message.playerId, message.player.x, message.player.y);
    Object.assign(state.player, message.player);
    state.player.id = message.playerId;
    state.onlinePartner = (message.players || []).find(player => player.id !== message.playerId) || null;
    state.player2 = state.onlinePartner?.connected && state.onlinePartner?.room === state.room
      ? Object.assign(
        state.player2 || createPlayer(state.onlinePartner.id, state.onlinePartner.x, state.onlinePartner.y),
        state.onlinePartner,
      )
      : null;
    state.onlineDestinations = message.destinations || [];
    if (state.map && Array.isArray(message.objects)) {
      state.map.objects = message.objects;
      state.world.rooms[state.room] ||= {};
      state.world.rooms[state.room].objects = message.objects;
    }
    if (message.power) state.power = createPowerGrid(state.powerDefinition, message.power);
    if (message.objectiveProgress) {
      const previousId = state.currentObjectiveId;
      state.objectiveProgress = message.objectiveProgress;
      state.currentObjectiveId = message.objectiveProgress.currentId || null;
      state.objectiveTarget = message.objectiveTarget || null;
      state.objectiveDescription = message.objectiveDescription || '';
      if (previousId !== state.currentObjectiveId && previousId) {
        state.objectiveNoticeUntil = state.time + 5;
        state.objectiveExpandedUntil = state.time + 5;
        state.objectiveExpanded = false;
        objectiveUpdate.textContent = `OBJETIVO ATUALIZADO · ${message.objective || 'CAPÍTULO CONCLUÍDO'}`;
        state.autoHintObjectiveId = null;
      }
    }
    if (typeof message.objective === 'string') {
      state.objective = message.objective;
      objectiveText.textContent = message.objective || '';
    }
    state.inputLocked = !!message.inputLocked;
    if (message.paused) dialog.textContent = 'Partida pausada: aguardando o parceiro reconectar.';
    else if (dialog.textContent.startsWith('Partida pausada:')) dialog.textContent = '';
    for (const output of message.eventOutput || []) {
      if (output.type === 'event') {
        const eventStep = output.step;
        if (eventStep.type === 'lights') lighting.set(eventStep);
        else if (eventStep.type === 'sfx') audio.play(eventStep.name);
        else if (eventStep.type === 'alarm') audio.setAlarm(eventStep.enabled);
        else if (eventStep.type === 'ventilation') audio.setVentilation(eventStep.level);
        else if (eventStep.type === 'cameraShake') {
          startCameraShake(eventStep.strength || 2, eventStep.duration || 0.4);
        }
      } else if (output.type === 'thought') {
        interfaceUi.enqueue({
          text: output.text || '',
          speaker: 'PENSAMENTO',
          channel: 'ORION-7 · CANAL INTERNO',
          category: 'communication',
          mode: 'subtitle',
          portrait: false,
          priority: 55,
        });
      } else {
        const speaker = output.speaker || '';
        const automatic = output.type === 'radio'
          || speaker.toLowerCase().includes('transmissão automática');
        interfaceUi.enqueue({
          text: output.text || '',
          speaker,
          channel: automatic ? 'ORION-7 · CANAL AUTOMÁTICO' : 'ORION-7 · CANAL INTERNO',
          category: 'communication',
          mode: automatic ? 'radio' : 'subtitle',
          portrait: !automatic,
          priority: automatic ? 95 : 45,
        });
        if (output.type === 'pa') state.inputLocked = true;
      }
    }
    for (const entry of message.messages || []) {
      if (entry.playerId !== message.playerId) continue;
      if (entry.type === 'flashlightFailure') {
        audio.play('flashlight-failure');
      } else if (entry.terminal) {
        document.querySelector('#terminal-title').textContent = entry.terminal.title || 'Terminal';
        document.querySelector('#terminal-text').textContent = entry.terminal.text || '';
        terminalPanel.hidden = false;
        syncUiLock();
      } else if (entry.text) {
        interfaceUi.enqueue({
          text: entry.text,
          category: interfaceUi.categoryFor(entry.text),
          mode: 'notice',
        });
        if (entry.text.toLowerCase().includes('codigo')) codePanel.hidden = false;
      }
    }
    if (message.flags?.chapter1Complete) {
      terminalPanel.hidden = true;
      showChapterEnd();
    }
    if (!inventoryPanel.hidden) renderInventory();
    if (!state.onlineDestinations.length) {
      state.lastDestinationPromptKey = null;
    } else {
      const promptKey = `${state.room}:${state.onlineDestinations.map(route => route.id).join(',')}`;
      if (!message.paused && state.lastDestinationPromptKey !== promptKey) {
        state.lastDestinationPromptKey = promptKey;
        openShipMap();
      }
    }
  }

  async function boot() {
    const [definition, playerMeta, zombieMeta, playerSheet, zombieSheet, atlas, powerDefinition, itemDefinitions, terminalDefinitions, navigation, enemyDefinition, spawnDefinition, uiMessages, objectiveDefinition, loadedVisualConfig, playerHands, itemArt] = await Promise.all([
      loadJson(dataUrl(DATA_FILES.events)), loadJson(spriteUrl(SPRITE_FILES.playerMeta)), loadJson(spriteUrl(SPRITE_FILES.zombieMeta)),
      loadImage(spriteUrl(SPRITE_FILES.playerImage)), loadImage(spriteUrl(SPRITE_FILES.zombieImage)),
      FurnitureAtlas.load(spriteUrl(SPRITE_FILES.objectAtlasMeta)),
      loadJson(dataUrl(DATA_FILES.sectors)), loadJson(dataUrl(DATA_FILES.items)),
      loadJson(dataUrl(DATA_FILES.terminals)), loadJson(dataUrl(DATA_FILES.navigation)),
      loadJson(dataUrl(DATA_FILES.enemies)), loadJson(dataUrl(DATA_FILES.spawns)),
      loadJson(dataUrl(DATA_FILES.uiMessages)), loadJson(dataUrl(DATA_FILES.objectives)),
      loadJson(dataUrl(DATA_FILES.visualConfig)),
      loadOptionalJson(spriteUrl(SPRITE_FILES.playerHands)), loadOptionalItemArt(),
    ]);
    visualConfig = loadedVisualConfig;
    state.playerHands = playerHands?.animations ? playerHands : null;
    state.itemArt = itemArt;
    lighting.configure(visualConfig.lighting);
    lighting.setQuality('medium', visualConfig.qualityProfiles.medium);
    resizeCanvas();
    state.uiMessages = uiMessages;
    interfaceUi = new OrionInterface({
      notice: document.querySelector('#notice-card'),
      noticeIcon: document.querySelector('#notice-icon'),
      noticeLabel: document.querySelector('#notice-label'),
      noticeText: document.querySelector('#notice-text'),
      radio: document.querySelector('#radio-panel'),
      radioChannel: document.querySelector('#radio-channel'),
      radioName: document.querySelector('#radio-name'),
      radioText: document.querySelector('#radio-text'),
      radioPortrait: document.querySelector('#radio-portrait'),
      subtitle: document.querySelector('#subtitle-panel'),
      subtitleText: document.querySelector('#subtitle-text'),
    }, uiMessages);
    interfaceUi.setPortrait(playerSheet, playerMeta);
    applyMenuCopy(uiMessages);
    loadOptions();
    state.visualParticles = createParticlePool(
      visualConfig.qualityProfiles[state.options.quality].maxParticles,
      0x4f52494f,
    );
    createHudSlots();
    document.body.classList.toggle('debug-ui', params.get('debug') === '1');
    if (localTwo) {
      document.querySelector('#controls-hint').textContent =
        'J1: WASD/E/ESPAÇO/SHIFT/C/F · J2: IJKL/UOPM/N';
    }
    state.powerDefinition = powerDefinition;
    state.power = createPowerGrid(powerDefinition);
    state.itemDefinitions = itemDefinitions;
    state.terminalDefinitions = terminalDefinitions;
    state.navigation = navigation;
    state.enemyDefinition = enemyDefinition;
    state.spawnDefinition = spawnDefinition;
    state.objectiveDefinition = objectiveDefinition;
    state.objectiveProgress = createObjectiveState(objectiveDefinition);
    sheets.playerMeta = playerMeta; sheets.zombieMeta = zombieMeta;
    sheets.playerBase = playerSheet; sheets.player = playerSheet; sheets.zombie = zombieSheet;
    await applySavedPlayerAppearance();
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
      if (params.get('debug') === '1') startPanel.hidden = false;
      else {
        startPanel.hidden = true;
        titleScreen.hidden = false;
        document.body.classList.add('menu-state');
      }
      state.gameActive = false;
      syncUiLock();
    } else {
      if (saved) {
        document.querySelector('#save-message').textContent = `Sala do save desconhecida: ${saved.room}. Inicie uma nova partida.`;
      }
      if (onlineMode) {
        state.gameActive = true;
      } else if (state.saveReadFailed) {
        startPanel.hidden = params.get('debug') !== '1';
        titleScreen.hidden = params.get('debug') === '1';
        document.body.classList.toggle('menu-state', params.get('debug') !== '1');
        document.querySelector('#continue-game').hidden = true;
        state.gameActive = false;
        syncUiLock();
      } else if (params.get('debug') === '1') {
        await beginNewGame();
      } else {
        startPanel.hidden = true;
        titleScreen.hidden = false;
        document.body.classList.add('menu-state');
        state.gameActive = false;
      }
    }
    if (onlineMode) {
      titleScreen.hidden = true;
      startPanel.hidden = true;
      document.body.classList.add('menu-state');
    }
    if (!onlineMode && params.get('menu') === '1') showMainMenu();
    document.querySelector('#skip-prologue').disabled = false;
    if (onlineMode) {
      const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = params.get('ws') || `${wsProtocol}//${location.host}`;
      const requestedRoom = params.get('room');
      const tokenKey = requestedRoom ? `sobreviva.orion.token.${requestedRoom}` : null;
      let savedToken = null;
      try {
        savedToken = tokenKey ? localStorage.getItem(tokenKey) : null;
      } catch (error) {
        console.error('Falha ao ler o token da sala; a reconexão após recarregar ficará indisponível.', error);
      }
      const sessionToken = savedToken || createSessionToken();
      network = new OrionNetwork(wsUrl, {
        status: text => { state.networkStatus = `Online: ${text}`; },
        welcome: welcome => {
          try {
            localStorage.setItem(`sobreviva.orion.token.${welcome.room}`, welcome.token);
          } catch (error) {
            console.error('Falha ao salvar o token da sala.', error);
          }
          const nextUrl = new URL(location.href);
          nextUrl.searchParams.set('online', '1');
          nextUrl.searchParams.set('room', welcome.room);
          nextUrl.searchParams.delete('action');
          history.replaceState(null, '', nextUrl);
          const shareLink = document.querySelector('#online-share');
          shareLink.href = nextUrl.href;
          shareLink.textContent = `${uiMessages.menu?.share || 'Compartilhar link'} · ${welcome.room}`;
          shareLink.hidden = false;
          document.querySelector('#lobby-room-code').textContent = welcome.room;
          const roomCode = document.querySelector('#pause-room-code');
          roomCode.textContent = `SALA ${welcome.room}`;
          roomCode.hidden = false;
          state.networkStatus = `Sala ${welcome.room} · Compartilhe: ${location.href}`;
          titleScreen.hidden = true;
          lobbyPanel.hidden = false;
          document.body.classList.add('menu-state');
          network.setLobbyState(false, state.appearance);
          updateLobbyState({});
        },
        error: text => {
          dialog.textContent = text;
          document.querySelector('#lobby-partner-status').textContent = text;
        },
        message: message => {
          if (message.type === 'snapshot') applyOnlineSnapshot(message)
            .catch(error => { console.error('Falha ao aplicar snapshot online.', error); });
          if (message.type === 'lobby') updateLobbyState(message.players || {});
          if (message.type === 'partner' && !message.connected) {
            dialog.textContent = 'Partida pausada: aguardando o parceiro reconectar.';
          }
          if (message.type === 'signal') {
            const text = uiMessages.quickSignals[message.signal];
            if (text) interfaceUi.enqueue({
              id: 'quickSignal',
              text: `${String(message.name || 'PARCEIRO').toUpperCase()} · ${text}`,
              category: 'communication',
              mode: 'notice',
              priority: 65,
            });
          }
        }
      });
      network.connect(requestedRoom ? 'join' : (params.get('action') === 'join' ? 'join' : 'create'),
        requestedRoom, sessionToken);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          network?.reconnectIfNeeded();
          if (wakeLock === null) activateMobilePlay();
        }
      });
    }
    loading.classList.add('ready'); requestAnimationFrame(loop);
  }

  function loop(now) {
    const dt = Math.min(.05, (now - (state.last || now)) / 1000); state.last = now; state.time += dt;
    state.fpsFrames += 1;
    state.fpsElapsed += dt;
    if (state.fpsElapsed >= 0.5) {
      state.fps = Math.round(state.fpsFrames / state.fpsElapsed);
      state.fpsFrames = 0;
      state.fpsElapsed = 0;
    }
    interfaceUi.update(dt);
    updateChapterEnd();
    state.hudUpdateElapsed += dt;
    if (state.hudUpdateElapsed >= 0.1) {
      state.hudUpdateElapsed %= 0.1;
      updateInterfaceHud();
    }
    state.accessDeniedCooldown = Math.max(0, state.accessDeniedCooldown - dt);
    const gamepads = navigator.getGamepads?.() || [];
    const touchCommand = { x: state.touchVector.x, y: state.touchVector.y };
    const p1Command = mergeCommands(
      mergeCommands(keyboardCommand(keys), touchCommand),
      gamepadCommand(gamepadAt(gamepads, 0)),
    );
    const p1Movement = state.map?.movementMode === 'side'
      ? { ...p1Command, y: 0 }
      : p1Command;
    const acceptsInput = state.gameActive && !state.gameOver && !state.transitioning
      && !state.inputLocked && (onlineMode
        ? lobbyPanel.hidden && gameMenuPanel.hidden && optionsPanel.hidden && coopPanel.hidden
          && startPanel.hidden && shipMapPanel.hidden && terminalPanel.hidden && codePanel.hidden
          && chapterEndPanel.hidden
        : !state.uiLocked);
    if (acceptsInput && !onlineMode) {
      updateActor(state.player, p1Movement, dt);
      if (state.player2 && !onlineMode) {
        const p2Command = mergeCommands(
          keyboardCommand(keys, 1),
          gamepadCommand(gamepadAt(gamepads, 1)),
        );
        updateActor(
          state.player2,
          state.map?.movementMode === 'side' ? { ...p2Command, y: 0 } : p2Command,
          dt,
        );
      }
    }
    if (network) {
      state.networkInputTime += dt;
      if (state.networkInputTime >= 1 / 30) {
        state.networkInputTime %= 1 / 30;
        network.input({
          x: acceptsInput ? p1Command.x : 0,
          y: acceptsInput ? p1Command.y : 0,
          interact: acceptsInput && p1Command.interact,
          attack: acceptsInput && p1Command.attack,
          run: acceptsInput && p1Command.run,
          crouch: acceptsInput && p1Command.crouch,
          flashlight: acceptsInput && p1Command.flashlight,
          hide: acceptsInput && p1Command.hide,
          throw: acceptsInput && p1Command.throw,
          travel: state.pendingTravel,
          code: state.pendingDoorCode,
          intents: state.pendingIntents || [],
        });
        state.pendingTravel = null;
        if (state.pendingDoorCode && p1Command.interact) state.pendingDoorCode = '';
        state.pendingIntents = [];
      }
    }
    for (const actor of [state.player, state.player2].filter(Boolean)) {
      if (!onlineMode) {
        const result = updateFlashlight(actor.flashlight, dt, {
          instability: sectorFlashlightInstability(),
          forceFailure: !!actor.flashlight.forceFailurePending,
          reducedEffects: lighting.reduced,
        });
        actor.flashlight = result.state;
        if (result.failed) audio.play('flashlight-failure');
        if (actor.flashlight.on) actor.flashlight.forceFailurePending = false;
      }
      const flashlight = actor.flashlight || {};
      const targetIntensity = flashlight.on ? clamp(Number(flashlight.intensity) || 0, 0, 1) : 0;
      const previousIntensity = state.visualFlashlights[actor.id]?.intensity ?? targetIntensity;
      const blend = 1 - Math.exp(-18 * Math.max(0, dt));
      const intensity = previousIntensity + (targetIntensity - previousIntensity) * blend;
      const radius = flashlightRadius({
        ...flashlight,
        on: intensity > 0.001,
        has: flashlight.has,
        intensity,
      }, state.time);
      state.visualFlashlights[actor.id] = { intensity, radius };
    }
    if (!onlineMode && state.gameActive && !state.gameOver && !state.uiLocked) {
      updateEnemies(dt);
      updateButtons(dt);
      runner.update(dt);
      runner.timer({ time: state.time, room: state.room });
    }
    if (!onlineMode && state.gameActive && !state.gameOver && !state.uiLocked) {
      updateMissionObjectives(dt);
    }
    if (state.gameActive && !state.gameOver && !state.uiLocked) updateVisualParticles(dt);
    lighting.update(dt);
    advanceCameraShake(dt);
    transitionIfNeeded();
    if (!onlineMode) updateConnector();
    if (!onlineMode && state.gameActive && !state.transit) {
      state.autosaveElapsed += dt;
      if (state.autosaveElapsed >= 10) {
        state.autosaveElapsed %= 10;
        persistGame();
      }
    }
    const activeActors = [state.player, state.player2].filter(Boolean);
    if (!onlineMode) {
      if (!localTwo && state.player?.downed) {
        showGameOver();
      } else {
        for (const actor of activeActors) {
          if (actor.downed) Object.assign(actor, advanceBleed(actor, dt, state.enemyDefinition.survival.bleedSeconds));
        }
        if (allPlayersDowned(activeActors) || activeActors.some(actor => actor.bleedExpired)) showGameOver();
      }
    }
    updateCamera(dt);
    draw();
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (params.get('debug') === '1' && ['1', '2', '3'].includes(k)) {
      if (!e.repeat) {
        if (k === '1') state.debugCameraShake = !state.debugCameraShake;
        if (k === '2') state.debugCameraSmoothing = !state.debugCameraSmoothing;
        if (k === '3') state.debugLighting = !state.debugLighting;
      }
      e.preventDefault();
      return;
    }
    keys.add(k);
    if (k === 'escape') {
      const active = [gameMenuPanel, codePanel, terminalPanel, inventoryPanel].find(panel => panel && !panel.hidden);
      if (active) closePanel(active);
      else if (state.gameActive) {
        gameMenuPanel.hidden = false;
        document.querySelector('#game-menu-toggle').setAttribute('aria-expanded', 'true');
        syncUiLock();
      } else runner?.skip();
    }
    if (k === 'e' || k === ' ') e.preventDefault();
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  document.addEventListener('pointerdown', () => {
    document.body.classList.remove('touch-idle');
    clearTimeout(state.touchActivityTimer);
    state.touchActivityTimer = setTimeout(() => document.body.classList.add('touch-idle'), 3000);
  });
  document.querySelectorAll('[data-key]').forEach(button => {
    const key = button.dataset.key;
    const down = event => { event.preventDefault(); keys.add(key); };
    const up = event => { event.preventDefault(); keys.delete(key); };
    button.addEventListener('pointerdown', down); button.addEventListener('pointerup', up); button.addEventListener('pointercancel', up); button.addEventListener('pointerleave', up);
  });
  const virtualStick = document.querySelector('#virtual-stick');
  const stickThumb = document.querySelector('#virtual-stick-thumb');
  function updateVirtualStick(event) {
    const bounds = virtualStick.getBoundingClientRect();
    const radius = Math.max(1, Math.min(bounds.width, bounds.height) / 2 - 12);
    let x = (event.clientX - (bounds.left + bounds.width / 2)) / radius;
    let y = (event.clientY - (bounds.top + bounds.height / 2)) / radius;
    const magnitude = Math.hypot(x, y);
    if (magnitude > 1) { x /= magnitude; y /= magnitude; }
    if (Math.hypot(x, y) < 0.18) x = y = 0;
    state.touchVector = { x, y };
    stickThumb.style.transform = `translate(calc(-50% + ${x * radius}px), calc(-50% + ${y * radius}px))`;
  }
  virtualStick?.addEventListener('pointerdown', event => {
    event.preventDefault();
    virtualStick.setPointerCapture(event.pointerId);
    updateVirtualStick(event);
    activateMobilePlay();
  });
  virtualStick?.addEventListener('pointermove', event => {
    if (virtualStick.hasPointerCapture(event.pointerId)) updateVirtualStick(event);
  });
  const releaseVirtualStick = event => {
    if (virtualStick?.hasPointerCapture(event.pointerId)) virtualStick.releasePointerCapture(event.pointerId);
    state.touchVector = { x: 0, y: 0 };
    if (stickThumb) stickThumb.style.transform = 'translate(-50%,-50%)';
  };
  virtualStick?.addEventListener('pointerup', releaseVirtualStick);
  virtualStick?.addEventListener('pointercancel', releaseVirtualStick);
  document.querySelector('#inventory-toggle')?.addEventListener('click', () => {
    inventoryPanel.hidden = !inventoryPanel.hidden;
    if (!inventoryPanel.hidden) renderInventory();
    syncUiLock();
  });
  document.querySelector('#game-menu-toggle')?.addEventListener('click', event => {
    gameMenuPanel.hidden = !gameMenuPanel.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!gameMenuPanel.hidden));
    syncUiLock();
  });
  document.querySelector('#game-menu-close')?.addEventListener('click', () => closePanel(gameMenuPanel));
  gameMenuPanel?.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.id === 'game-menu-close') return;
    gameMenuPanel.hidden = true;
    document.querySelector('#game-menu-toggle').setAttribute('aria-expanded', 'false');
    syncUiLock();
  });
  document.querySelector('#touch-inventory')?.addEventListener('click', () => {
    inventoryPanel.hidden = !inventoryPanel.hidden;
    if (!inventoryPanel.hidden) renderInventory();
    syncUiLock();
  });
  document.querySelector('#online-create')?.addEventListener('click', () => {
    if (!onlineEnabled) return;
    const url = new URL(location.href);
    url.searchParams.set('online', '1');
    url.searchParams.set('action', 'create');
    location.assign(url);
  });
  document.querySelector('#online-join-form')?.addEventListener('submit', event => {
    event.preventDefault();
    if (!onlineEnabled) return;
    const room = document.querySelector('#online-room-code')?.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(room || '')) {
      dialog.textContent = 'Digite um código de sala válido com 5 caracteres.';
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('online', '1');
    url.searchParams.set('room', room);
    url.searchParams.delete('action');
    location.assign(url);
  });
  document.querySelector('#online-room-code')?.addEventListener('input', event => {
    event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  });
  document.querySelector('#readings-toggle')?.addEventListener('click', showReadings);
  document.querySelector('#map-toggle')?.addEventListener('click', openShipMap);
  document.querySelector('#objectives-toggle')?.addEventListener('click', () => {
    objectivesPanel.hidden = !objectivesPanel.hidden;
  });
  document.querySelector('#quick-signals')?.addEventListener('click', event => {
    const button = event.target.closest('button[data-signal]');
    if (!button || !network) return;
    network.signal(button.dataset.signal);
  });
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
  document.querySelector('#title-start')?.addEventListener('click', async () => {
    await activateMobilePlay();
    showMainMenu();
  });
  document.querySelector('#open-coop')?.addEventListener('click', () => {
    startPanel.hidden = true;
    coopPanel.hidden = false;
    syncUiLock();
  });
  document.querySelector('#open-options')?.addEventListener('click', () => {
    openOptions(startPanel);
    syncUiLock();
  });
  document.querySelector('#customize-player-start')?.addEventListener('click', openPlayerStudio);
  document.querySelector('#customize-player-lobby')?.addEventListener('click', openPlayerStudio);
  document.querySelector('#pause-options')?.addEventListener('click', () => {
    openOptions(gameMenuPanel);
    syncUiLock();
  });
  document.querySelector('#pause-quit')?.addEventListener('click', () => {
    persistGame();
    network?.close();
    location.assign('./index.html');
  });
  document.querySelector('#lobby-ready')?.addEventListener('click', async () => {
    await activateMobilePlay();
    state.lobbyReady = true;
    network?.setLobbyState(true, state.appearance);
    updateLobbyState(state.lobbyPlayers);
  });
  document.querySelector('.appearance-picker')?.addEventListener('click', event => {
    const button = event.target.closest('button[data-appearance]');
    if (!button) return;
    state.appearance = button.dataset.appearance;
    state.lobbyReady = false;
    network?.setLobbyState(false, state.appearance);
    persistOptions();
    applyOptions();
    document.querySelector('#lobby-ready-status').textContent =
      state.uiMessages?.menu?.waitingReady || 'Aguardando você ficar pronto.';
  });
  document.querySelector('#online-share')?.addEventListener('click', async event => {
    if (!navigator.share) return;
    event.preventDefault();
    try {
      await navigator.share({ title: 'Sobreviva — Orion-7', url: event.currentTarget.href });
    } catch (error) {
      if (error.name !== 'AbortError') {
        console.error('Falha ao compartilhar convite da sala.', error);
        dialog.textContent = 'Não foi possível compartilhar agora. Use o link da sala.';
      }
    }
  });
  document.querySelector('#restart-game')?.addEventListener('click', retryGame);
  document.querySelector('#objective-hint')?.addEventListener('click', showCurrentObjectiveHint);
  document.querySelector('#return-main-menu')?.addEventListener('click', returnToMenu);
  document.querySelector('#code-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const door = state.pendingCodeDoor;
    const actor = state.pendingCodeActor;
    const code = document.querySelector('#door-code').value;
    closePanel(codePanel);
    if (onlineMode) {
      state.pendingDoorCode = code;
      dialog.textContent = 'Código enviado. Interaja novamente com a porta.';
      return;
    }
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
    updateMissionObjectives();
    persistGame();
  });
  document.querySelector('#volume-setting')?.addEventListener('input', event => {
    state.options.volume = clamp(Number(event.target.value), 0, 1);
    applyOptions();
    persistOptions();
  });
  document.querySelector('#captions-setting')?.addEventListener('change', event => {
    state.options.captions = event.target.checked;
    applyOptions();
    persistOptions();
  });
  document.querySelector('#reduced-effects')?.addEventListener('change', event => {
    state.options.reducedEffects = event.target.checked;
    applyOptions();
    persistOptions();
  });
  document.querySelector('#ui-size-setting')?.addEventListener('change', event => {
    state.options.interfaceSize = event.target.value;
    applyOptions();
    persistOptions();
  });
  document.querySelector('#graphics-quality-setting')?.addEventListener('change', event => {
    state.options.quality = event.target.value;
    applyOptions();
    persistOptions();
  });
  document.querySelector('#control-side-setting')?.addEventListener('change', event => {
    state.options.controlSide = event.target.value;
    applyOptions();
    persistOptions();
  });
  document.querySelector('#clean-hud-setting')?.addEventListener('change', event => {
    state.options.cleanHud = event.target.checked;
    applyOptions();
    persistOptions();
  });
  document.querySelector('#objective')?.addEventListener('click', () => {
    const expanded = objectivePanel.getAttribute('aria-expanded') === 'true';
    state.objectiveExpanded = !expanded;
    state.objectiveExpandedUntil = 0;
    objectivePanel.setAttribute('aria-expanded', String(state.objectiveExpanded));
    objectivePanel.classList.toggle('objective-recent', state.objectiveExpanded);
  });
  document.querySelector('#touch-drawer-toggle')?.addEventListener('click', event => {
    const drawer = document.querySelector('#touch-drawer');
    drawer.hidden = !drawer.hidden;
    event.currentTarget.setAttribute('aria-expanded', String(!drawer.hidden));
  });
  window.addEventListener('pagehide', persistGame);
  boot().catch(error => { loading.textContent = `Erro: ${error.message}`; console.error(error); });
})();
