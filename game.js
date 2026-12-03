(() => {
  'use strict';

  let W = 640;
  let H = 448;
  const FRAME_W = 32;
  const FRAME_H = 40;
  const ACTOR_SCALE = 1.6;
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const loading = document.querySelector('#loading');
  const status = document.querySelector('#status');

  ctx.imageSmoothingEnabled = false;

  const keys = new Set();
  const state = {
    time: 0,
    last: 0,
    showCollisions: false,
    player: null,
    zombies: [],
    map: null,
    mapData: null,
    playerMeta: null,
    zombieMeta: null,
    playerSheet: null,
    zombieSheet: null,
    zombieAltSheet: null,
    furniture: null,
  };

  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const DIR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const ACTION_DURATION = { open: .6, pickup: .8 };

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Não foi possível carregar ${src}`));
      image.src = src;
    });
  }

  function buildCollisions(mapData) {
    if (mapData.coordinateSystem === 'pixels') {
      return;
    }
    mapData._legacySolids = mapData.theme === 'apartment'
      ? ApartmentMap.collisions(mapData)
      : buildLegacyCollisions(mapData);
  }

  function hitbox(object) {
    const h = object.hitbox;
    return h ? { x: object.x + h.x, y: object.y + h.y, w: h.w, h: h.h }
      : { x: object.x, y: object.y, w: object.w, h: object.h };
  }

  function isSolid(object) {
    return object.solid && !(object.type === 'door' && object.open);
  }

  function getSolids(except = null) {
    const data = state.mapData;
    if (!data) return [];
    if (data.coordinateSystem !== 'pixels') return (data._legacySolids || []);
    return [
      ...(data.collisions || []).map(c => ({ ...c, kind: c.kind || 'wall' })),
      ...(data.objects || [])
        .filter(object => object !== except && isSolid(object))
        .map(object => ({ ...hitbox(object), kind: 'object' }))
    ];
  }

  function buildLegacyCollisions(mapData) {
    const tile = mapData.tileSize;
    const solids = [];
    for (let y = 0; y < mapData.height; y++) for (let x = 0; x < mapData.width; x++) {
      if (mapData.collision?.[y]?.[x]) solids.push({ x: x * tile, y: y * tile, w: tile, h: tile, kind: 'collision' });
    }
    for (const object of mapData.objects || []) if (object.solid) solids.push({ x: object.x * tile, y: object.y * tile, w: object.w * tile, h: object.h * tile, kind: 'object' });
    return solids;
  }

  async function loadAssets() {
    const mapData = await fetch('assets/apartamento-vazio.json').then(r => r.json());
    const [map, playerMeta, zombieMeta, playerSheet, zombieSheet, zombieAltSheet, furniture] = await Promise.all([
      loadImage(`assets/${mapData.background || mapData.image || 'apartVazio.png'}`),
      fetch('assets/player.json').then(r => r.json()),
      fetch('assets/zombie.json').then(r => r.json()),
      loadImage('assets/player.png'),
      loadImage('assets/zombie.png'),
      loadImage('assets/zombie1.png'),
      FurnitureAtlas.load('assets/moveis-novo.json'),
    ]);
    state.map = map;
    state.mapData = mapData;
    state.furniture = furniture;
    const pixelMap = mapData.coordinateSystem === 'pixels';
    W = pixelMap ? mapData.width : mapData.width * mapData.tileSize;
    H = pixelMap ? mapData.height : mapData.height * mapData.tileSize;
    canvas.width = W;
    canvas.height = H;
    buildCollisions(mapData);
    state.playerMeta = playerMeta;
    state.zombieMeta = zombieMeta;
    state.playerSheet = playerSheet;
    state.zombieSheet = zombieSheet;
    state.zombieAltSheet = zombieAltSheet;
  }

  function animation(meta, prefix, name, direction) {
    return meta.animations[`${prefix}-${name}-${direction}`];
  }

  function spriteFrame(meta, prefix, name, direction, elapsed) {
    const anim = animation(meta, prefix, name, direction);
    const count = anim.end - anim.start + 1;
    const frame = anim.start + Math.floor(elapsed * anim.frameRate) % count;
    return {
      sx: (frame % meta.meta.columns) * FRAME_W,
      sy: Math.floor(frame / meta.meta.columns) * FRAME_H,
    };
  }

  function actorAnimation(actor) {
    if (actor.attack > 0) return 'attack';
    if (actor.action?.type) return actor.action.type;
    if (actor.pushing) return 'push';
    if (actor.crouch && actor === state.player) return 'crouch';
    if (actor.moving) return actor.running ? 'run' : 'walk';
    return 'idle';
  }

  function circleRectCollision(x, y, radius, rect) {
    const px = clamp(x, rect.x, rect.x + rect.w);
    const py = clamp(y, rect.y, rect.y + rect.h);
    return Math.hypot(x - px, y - py) < radius;
  }

  function blocked(x, y, radius = 10, except = null) {
    return getSolids(except).some(rect => circleRectCollision(x, y, radius, rect));
  }

  function moveActor(actor, dx, dy, except = null) {
    const nx = actor.x + dx;
    const ny = actor.y + dy;
    if (!blocked(nx, actor.y, actor.radius, except)) actor.x = nx;
    if (!blocked(actor.x, ny, actor.radius, except)) actor.y = ny;
    actor.x = clamp(actor.x, actor.radius + 8, W - actor.radius - 8);
    actor.y = clamp(actor.y, actor.radius + 8, H - actor.radius - 8);
  }

  function rectHitsAny(rect, solids) {
    return solids.some(other =>
      rect.x < other.x + other.w && rect.x + rect.w > other.x &&
      rect.y < other.y + other.h && rect.y + rect.h > other.y
    );
  }

  function inBounds(rect) {
    return rect.x >= 48 && rect.y >= 48 &&
      rect.x + rect.w <= W - 48 && rect.y + rect.h <= H - 48;
  }

  function directionFrom(dx, dy, fallback) {
    if (Math.abs(dx) < .01 && Math.abs(dy) < .01) return fallback;
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
    return dy < 0 ? 'up' : 'down';
  }

  function createPlayer() {
    const spawn = state.mapData?.spawn?.player || { x: 9, y: 25 };
    const tile = state.mapData?.tileSize || 16;
    const pixelMap = state.mapData?.coordinateSystem === 'pixels';
    return { x: pixelMap ? spawn.x : spawn.x * tile, y: pixelMap ? spawn.y : spawn.y * tile, radius: 18, direction: 'up', moving: false, running: false, crouch: false, attack: 0, health: 100, hitFlash: 0, action: null, pushing: null, pushTimer: 0 };
  }

  function createZombies() {
    const tile = state.mapData?.tileSize || 16;
    const spawns = state.mapData?.zombies || state.mapData?.spawn?.zombies || [{ x: 34, y: 6 }, { x: 14, y: 13 }, { x: 34, y: 24 }, { x: 22, y: 12 }];
    const pixelMap = state.mapData?.coordinateSystem === 'pixels';
    return spawns.map((spawn, index) => ({
      x: pixelMap ? spawn.x : spawn.x * tile, y: pixelMap ? spawn.y : spawn.y * tile, radius: 18,
      direction: index % 2 ? 'down' : 'left', moving: false, running: false,
      attack: 0, cooldown: index * .5, health: 100, variant: index === 1 ? 1 : 0,
    }));
  }

  function resetGame() {
    state.player = createPlayer();
    state.zombies = createZombies();
    state.time = 0;
  }

  function interactionType(object) {
    if (object.interaction) return object.interaction;
    if (object.open && object.spriteClosed) return 'open';
    const definition = state.furniture?.sprites[object.sprite];
    if (definition?.interaction) return definition.interaction;
    if (['planta-grande', 'tapete'].includes(object.sprite)) return null;
    if (['guarda-roupa', 'geladeira', 'bancada'].includes(object.sprite)) return 'open';
    if (object.movable && object.solid) return 'push';
    return null;
  }

  function findTarget(player) {
    const vector = DIR[player.direction] || DIR.down;
    const px = player.x + vector[0] * (player.radius + 14);
    const py = player.y + vector[1] * (player.radius + 14);
    let best = null;
    let bestDistance = 46;
    for (const object of state.mapData?.objects || []) {
      if (!interactionType(object)) continue;
      const r = hitbox(object);
      const cx = clamp(px, r.x, r.x + r.w);
      const cy = clamp(py, r.y, r.y + r.h);
      const d = Math.hypot(px - cx, py - cy);
      if (d < bestDistance) { best = object; bestDistance = d; }
    }
    return best;
  }

  function startInteraction(player, object = findTarget(player)) {
    if (!object || player.action) return;
    const type = interactionType(object);
    if (type === 'push') {
      player.pushing = object;
      player.pushTimer = 0;
      return;
    }
    if (!ACTION_DURATION[type]) return;
    player.action = { type, target: object, t: 0, done: false };
  }

  function applyInteraction(object, type) {
    if (type === 'open') {
      object.open = !object.open;
      const definition = state.furniture?.sprites[object.sprite];
      if (object.open) {
        object.spriteClosed ||= object.sprite;
        if (definition?.spriteOpen && state.furniture.sprites[definition.spriteOpen]) object.sprite = definition.spriteOpen;
      } else if (object.spriteClosed) object.sprite = object.spriteClosed;
    }
    if (type === 'pickup') object.pickedUp = true;
  }

  function tryPush(player, object) {
    const direction = DIR[player.direction] || DIR.down;
    const weight = object.weight || 1;
    const amount = 12 / (1 + weight * .6);
    const current = hitbox(object);
    const next = { ...current, x: current.x + direction[0] * amount, y: current.y + direction[1] * amount };
    const solids = getSolids(object);
    if (!inBounds(next) || rectHitsAny(next, solids)) return false;
    if (blocked(player.x + direction[0] * amount, player.y + direction[1] * amount, player.radius, object)) return false;
    object.x += direction[0] * amount;
    object.y += direction[1] * amount;
    player.x += direction[0] * amount;
    player.y += direction[1] * amount;
    return true;
  }

  function updatePlayer(dt) {
    const p = state.player;
    p.attack = Math.max(0, p.attack - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.attack > 0) { p.moving = false; return; }

    if (p.action) {
      p.moving = false;
      p.action.t += dt;
      const duration = ACTION_DURATION[p.action.type] || .6;
      if (!p.action.done && p.action.t >= duration * .5) {
        applyInteraction(p.action.target, p.action.type);
        p.action.done = true;
      }
      if (p.action.t >= duration) p.action = null;
      return;
    }

    if (p.pushing) {
      p.moving = false;
      if (!keys.has('e')) { p.pushing = null; return; }
      p.pushTimer -= dt;
      if (p.pushTimer <= 0) { tryPush(p, p.pushing); p.pushTimer = .18; }
      return;
    }

    const x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    const len = Math.hypot(x, y) || 1;
    p.moving = x !== 0 || y !== 0;
    p.running = keys.has('shift') && !keys.has('c');
    p.crouch = keys.has('c');
    if (p.moving) p.direction = directionFrom(x, y, p.direction);
    const speed = p.crouch ? 42 : p.running ? 120 : 78;
    moveActor(p, x / len * speed * dt, y / len * speed * dt);
  }

  function attackPlayer() {
    const p = state.player;
    if (p.attack > 0 || p.action || p.pushing) return;
    p.attack = .43;
    for (const z of state.zombies) {
      if (z.health <= 0 || distance(p, z) > 42) continue;
      const dx = z.x - p.x;
      const dy = z.y - p.y;
      const facing = directionFrom(dx, dy, p.direction);
      if (facing === p.direction) {
        z.health -= 34;
        z.hitFlash = .15;
      }
    }
  }

  function updateZombies(dt) {
    const p = state.player;
    for (const z of state.zombies) {
      if (z.health <= 0) continue;
      z.attack = Math.max(0, z.attack - dt);
      z.cooldown = Math.max(0, z.cooldown - dt);
      z.hitFlash = Math.max(0, (z.hitFlash || 0) - dt);
      const dx = p.x - z.x;
      const dy = p.y - z.y;
      const d = Math.hypot(dx, dy);
      z.direction = directionFrom(dx, dy, z.direction);
      if (d < 28) {
        z.moving = false;
        if (z.cooldown === 0) {
          z.attack = .55;
          z.cooldown = 1.15;
          p.health = Math.max(0, p.health - 8);
          p.hitFlash = .2;
        }
      } else {
        z.moving = true;
        const speed = d < 150 ? 34 : 24;
        moveActor(z, dx / d * speed * dt, dy / d * speed * dt);
      }
    }
  }

  function drawActor(actor, sheet, meta, prefix) {
    const dead = actor.health <= 0;
    const name = dead ? (prefix === 'zombie' ? 'dead' : 'idle') : actorAnimation(actor);
    const t = state.time;
    const frame = spriteFrame(meta, prefix, name, actor.direction, t);
    const drawW = FRAME_W * ACTOR_SCALE;
    const drawH = FRAME_H * ACTOR_SCALE;
    ctx.save();
    ctx.translate(Math.round(actor.x - drawW / 2), Math.round(actor.y - drawH + 12));
    if (actor.hitFlash > 0) ctx.globalAlpha = .55 + Math.sin(t * 40) * .25;
    ctx.drawImage(sheet, frame.sx, frame.sy, FRAME_W, FRAME_H, 0, 0, drawW, drawH);
    ctx.restore();
  }

  function drawFurniture() {
    if (!state.furniture) return;
    const objects = [...(state.mapData.objects || [])].sort((a, b) => {
      const afloor = a.sprite === 'tapete' ? -1 : 0;
      const bfloor = b.sprite === 'tapete' ? -1 : 0;
      return afloor - bfloor || (a.y + a.h) - (b.y + b.h);
    });
    for (const object of objects) {
      const sprite = state.furniture.sprites[object.sprite];
      if (!sprite) continue;
      FurnitureAtlas.draw(ctx, sprite, object);
    }
  }

  function drawInteractionPrompt() {
    const target = findTarget(state.player);
    if (!target) return;
    const type = interactionType(target);
    const label = type === 'push' ? 'E · empurrar' : type === 'open' ? 'E · abrir' : 'E · interagir';
    const x = target.x + target.w / 2;
    const y = target.y - 10;
    ctx.save();
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const width = ctx.measureText(label).width + 14;
    ctx.fillStyle = 'rgba(8, 12, 16, .86)';
    ctx.fillRect(x - width / 2, y - 19, width, 22);
    ctx.fillStyle = '#f4d39a';
    ctx.fillText(label, x, y - 3);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(state.map, 0, 0, W, H);
    drawFurniture();
    drawInteractionPrompt();
    if (state.showCollisions) {
      for (const solid of getSolids()) { ctx.fillStyle = solid.kind === 'object' ? 'rgba(255, 150, 50, .20)' : 'rgba(255, 80, 70, .12)'; ctx.fillRect(solid.x, solid.y, solid.w, solid.h); }
    }
    const actors = [...state.zombies, state.player].sort((a, b) => a.y - b.y);
    for (const actor of actors) {
      if (actor === state.player) drawActor(actor, state.playerSheet, state.playerMeta, 'player');
      else drawActor(actor, actor.variant ? state.zombieAltSheet : state.zombieSheet, state.zombieMeta, 'zombie');
    }
    const alive = state.zombies.filter(z => z.health > 0).length;
    status.textContent = `Vida: ${state.player.health} · Zumbis ativos: ${alive}/${state.zombies.length}`;
  }

  function loop(time) {
    const dt = Math.min(.05, (time - state.last) / 1000 || 0);
    state.last = time;
    state.time += dt;
    updatePlayer(dt);
    updateZombies(dt);
    draw();
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift'].includes(key)) event.preventDefault();
    keys.add(key);
    if (key === 'e' && !event.repeat) startInteraction(state.player);
    if (key === ' ') attackPlayer();
  });
  window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
  document.querySelector('#reset-game').onclick = resetGame;
  document.querySelector('#toggle-collisions').onclick = event => {
    state.showCollisions = !state.showCollisions;
    event.currentTarget.textContent = state.showCollisions ? 'Ocultar colisões' : 'Mostrar colisões';
  };
  document.querySelector('#fullscreen').onclick = () => {
    const target = document.documentElement;
    if (!document.fullscreenElement) target.requestFullscreen?.();
    else document.exitFullscreen?.();
  };

  loadAssets().then(() => {
    resetGame();
    loading.classList.add('ready');
    requestAnimationFrame(loop);
  }).catch(error => {
    loading.innerHTML = `<strong>Não foi possível iniciar o mapa</strong><br><small>${error.message}<br>Abra pelo servidor local: http://localhost:8000/game.html</small>`;
    loading.classList.remove('ready');
    console.error(error);
  });
})();
