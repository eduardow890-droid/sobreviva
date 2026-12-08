export function cameraZoomForViewport(config, width, height, renderScale = 1) {
  const cellSize = Math.max(1, Number(config.cellSize) || 32);
  const minCells = config.minVisibleCells || {};
  const scale = Math.max(0.1, Number(renderScale) || 1);
  const fitWidth = width / scale / (Math.max(1, Number(minCells.width) || 12) * cellSize);
  const fitHeight = height / scale / (Math.max(1, Number(minCells.height) || 7) * cellSize);
  const fit = Math.min(fitWidth, fitHeight);
  const preferred = Math.max(2, Math.min(3, Math.round(Number(config.zoom) || 2)));
  return fit >= 3 ? 3 : preferred;
}

export function updateCameraView(camera, target, map, viewport, config, dt = 0, snap = false) {
  const renderScale = Math.max(0.1, Number(viewport.renderScale) || 1);
  const zoom = cameraZoomForViewport(config, viewport.width, viewport.height, renderScale);
  const renderZoom = zoom * renderScale;
  const viewWidth = viewport.width / renderZoom;
  const viewHeight = viewport.height / renderZoom;
  const targetX = Math.max(0, Math.min(target.x - viewWidth / 2, map.width - viewWidth));
  const targetY = Math.max(0, Math.min(target.y - viewHeight / 2, map.height - viewHeight));
  const blend = snap || !camera.initialized
    ? 1
    : 1 - Math.exp(-Math.max(0, Number(config.smoothing) || 10) * Math.max(0, dt));
  const deadZone = Math.max(0, Number(config.deadZone) || 3);
  const deltaX = targetX - camera.x;
  const deltaY = targetY - camera.y;
  const followX = snap || Math.abs(deltaX) > deadZone ? deltaX : 0;
  const followY = snap || Math.abs(deltaY) > deadZone ? deltaY : 0;
  return {
    x: camera.x + followX * blend,
    y: camera.y + followY * blend,
    zoom,
    renderZoom,
    initialized: true,
  };
}

export function cameraOffsets(camera, map, viewport) {
  return {
    x: Math.max(0, (viewport.width - map.width * camera.zoom) / 2),
    y: Math.max(0, (viewport.height - map.height * camera.zoom) / 2),
  };
}

export function cameraRenderOffset(camera, map, viewport, shake = {}, pixelStep = 1) {
  const offsets = cameraOffsets(camera, map, viewport);
  const step = Math.max(0.001, Number(pixelStep) || 1);
  return {
    x: Math.round((offsets.x - camera.x * camera.zoom + (Number(shake.x) || 0)) / step) * step,
    y: Math.round((offsets.y - camera.y * camera.zoom + (Number(shake.y) || 0)) / step) * step,
  };
}

function validRect(rect) {
  return rect && Number.isFinite(rect.x) && Number.isFinite(rect.y)
    && Number.isFinite(rect.w) && Number.isFinite(rect.h) && rect.w > 0 && rect.h > 0;
}

function rayRectDistance(origin, direction, rect, maximum) {
  let near = 0;
  let far = maximum;
  for (let axis = 0; axis < 2; axis += 1) {
    const value = axis === 0 ? origin.x : origin.y;
    const delta = axis === 0 ? direction.x : direction.y;
    const minimum = axis === 0 ? rect.x : rect.y;
    const maximumEdge = axis === 0 ? rect.x + rect.w : rect.y + rect.h;
    if (Math.abs(delta) < 1e-8) {
      if (value < minimum || value > maximumEdge) return null;
      continue;
    }
    let first = (minimum - value) / delta;
    let second = (maximumEdge - value) / delta;
    if (first > second) [first, second] = [second, first];
    near = Math.max(near, first);
    far = Math.min(far, second);
    if (near > far) return null;
  }
  return far >= 0 && near <= maximum ? Math.max(0, near) : null;
}

export function computeVisibilityPolygon(origin, obstacles, radius, rayCount = 96, ignoreId = null) {
  const maxDistance = Math.max(0, Number(radius) || 0);
  if (!maxDistance) return [];
  const relevant = obstacles.filter(rect => {
    if (!validRect(rect) || rect.id === ignoreId) return false;
    const inside = origin.x >= rect.x && origin.x <= rect.x + rect.w
      && origin.y >= rect.y && origin.y <= rect.y + rect.h;
    if (inside) return false;
    const x = Math.max(rect.x, Math.min(origin.x, rect.x + rect.w));
    const y = Math.max(rect.y, Math.min(origin.y, rect.y + rect.h));
    return Math.hypot(origin.x - x, origin.y - y) <= maxDistance;
  });
  const angles = [];
  const count = Math.max(16, Math.min(192, Math.floor(Number(rayCount) || 96)));
  for (let index = 0; index < count; index += 1) {
    angles.push((index / count) * Math.PI * 2);
  }
  const epsilon = 0.00015;
  const cornerAngles = [];
  for (const rect of relevant) {
    for (const [x, y] of [
      [rect.x, rect.y], [rect.x + rect.w, rect.y],
      [rect.x + rect.w, rect.y + rect.h], [rect.x, rect.y + rect.h],
    ]) {
      if (Math.hypot(origin.x - x, origin.y - y) > maxDistance) continue;
      const angle = (Math.atan2(y - origin.y, x - origin.x) + Math.PI * 2) % (Math.PI * 2);
      cornerAngles.push(
        (angle - epsilon + Math.PI * 2) % (Math.PI * 2),
        angle,
        (angle + epsilon) % (Math.PI * 2),
      );
    }
  }
  cornerAngles.sort((a, b) => a - b);
  const maximumRays = Math.max(count, 240);
  const cornerBudget = Math.min(cornerAngles.length, maximumRays - count);
  for (let index = 0; index < cornerBudget; index += 1) {
    const sample = Math.floor(index * cornerAngles.length / cornerBudget);
    angles.push(cornerAngles[sample]);
  }
  angles.sort((a, b) => a - b);

  const polygon = [];
  let previousAngle = NaN;
  for (const angle of angles) {
    if (Math.abs(angle - previousAngle) < 1e-7) continue;
    previousAngle = angle;
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    let distance = maxDistance;
    for (const rect of relevant) {
      const hit = rayRectDistance(origin, direction, rect, distance);
      if (hit != null && hit < distance) distance = hit;
    }
    polygon.push({
      x: origin.x + direction.x * distance,
      y: origin.y + direction.y * distance,
    });
  }
  return polygon;
}

export function collectEmissiveSources(objects, definitions, time, fixedSources = []) {
  const sources = [];
  for (const object of objects || []) {
    const definition = object.lightSource || definitions?.[object.sprite];
    if (!definition || object.hidden) continue;
    const pulse = definition.pulse
      ? 0.78 + 0.22 * Math.sin(time * (Number(definition.pulseHz) || 1) * Math.PI * 2)
      : 1;
    const x = object.x + object.w / 2;
    const y = definition.origin === 'center' ? object.y + object.h / 2 : object.y + object.h;
    sources.push({
      id: object.id,
      ignoreId: object.id,
      x,
      y,
      radius: Math.max(1, Number(definition.radius) || 64),
      intensity: Math.max(0, Number(definition.intensity) || 0.2) * pulse,
      color: definition.color || '255,220,170',
    });
  }
  for (const source of fixedSources || []) {
    const pulse = source.pulse
      ? 0.78 + 0.22 * Math.sin(time * (Number(source.pulseHz) || 1) * Math.PI * 2)
      : 1;
    sources.push({
      ...source,
      intensity: Math.max(0, Number(source.intensity) || 0.2) * pulse,
    });
  }
  return sources;
}

export function createParticlePool(capacity = 48, seed = 1) {
  const size = Math.max(1, Math.floor(Number(capacity) || 48));
  return {
    seed: (Number(seed) >>> 0) || 1,
    cursor: 0,
    particles: Array.from({ length: size }, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1,
      size: 1, alpha: 0.5, type: 'dust',
    })),
  };
}

export function nextParticleRandom(pool) {
  pool.seed = (Math.imul(pool.seed, 1664525) + 1013904223) >>> 0;
  return pool.seed / 0x100000000;
}

export function emitParticle(pool, values) {
  if (!pool?.particles?.length) return null;
  let index = pool.cursor;
  for (let offset = 0; offset < pool.particles.length; offset += 1) {
    const candidate = (pool.cursor + offset) % pool.particles.length;
    if (!pool.particles[candidate].active) {
      index = candidate;
      break;
    }
  }
  const particle = pool.particles[index];
  Object.assign(particle, {
    active: true,
    x: Number(values.x) || 0,
    y: Number(values.y) || 0,
    vx: Number(values.vx) || 0,
    vy: Number(values.vy) || 0,
    life: Math.max(0.01, Number(values.life) || 0.5),
    maxLife: Math.max(0.01, Number(values.life) || 0.5),
    size: Math.max(0.2, Number(values.size) || 1),
    alpha: Math.max(0, Math.min(1, Number(values.alpha) || 0.35)),
    type: values.type || 'dust',
  });
  pool.cursor = (index + 1) % pool.particles.length;
  return particle;
}

export function updateParticlePool(pool, dt, bounds = null) {
  const delta = Math.max(0, Number(dt) || 0);
  for (const particle of pool?.particles || []) {
    if (!particle.active) continue;
    particle.life -= delta;
    particle.x += particle.vx * delta;
    particle.y += particle.vy * delta;
    const damping = Math.exp(-1.6 * delta);
    particle.vx *= damping;
    particle.vy *= damping;
    if (particle.type === 'dust' || particle.type === 'smoke' || particle.type === 'steam') {
      particle.size += delta * (particle.type === 'dust' ? 1.2 : 2);
      particle.vy -= delta * (particle.type === 'steam' ? 3 : 1);
    }
    if (particle.life <= 0 || (bounds && (
      particle.x < 0 || particle.y < 0 || particle.x > bounds.width || particle.y > bounds.height
    ))) particle.active = false;
  }
}

export function resetParticlePool(pool, seed) {
  for (const particle of pool?.particles || []) particle.active = false;
  if (pool) pool.seed = (Number(seed) >>> 0) || 1;
}
