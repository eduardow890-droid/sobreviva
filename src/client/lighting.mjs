import { computeVisibilityPolygon } from '../shared/orion-visuals.mjs';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class LightingSystem {
  constructor(width, height, config = {}) {
    this.config = config;
    this.state = { state: 'on', level: 1, pulse: false };
    this.reduced = false;
    this.quality = 'medium';
    this.profile = { lightingScale: 0.52, postScale: 0.5, rayCount: 80, maxSources: 5 };
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.memoryCanvas = document.createElement('canvas');
    this.memoryCtx = this.memoryCanvas.getContext('2d');
    this.postCanvas = document.createElement('canvas');
    this.postCtx = this.postCanvas.getContext('2d');
    this.grainCanvas = document.createElement('canvas');
    this.grainCanvas.width = 64;
    this.grainCanvas.height = 64;
    this.createGrain();
    this.cache = new Map();
    this.geometryKey = '';
    this.memoryRoom = '';
    this.memoryTimer = 0;
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.resize(width, height);
  }

  createGrain() {
    const context = this.grainCanvas.getContext('2d');
    const image = context.createImageData(this.grainCanvas.width, this.grainCanvas.height);
    let seed = 0x4f52494f;
    for (let index = 0; index < image.data.length; index += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const value = seed & 0xff;
      image.data[index] = value;
      image.data[index + 1] = value;
      image.data[index + 2] = value;
      image.data[index + 3] = 255;
    }
    context.putImageData(image, 0, 0);
  }

  configure(config) {
    this.config = config || {};
    this.cache.clear();
    this.geometryKey = '';
  }

  setQuality(quality, profile) {
    this.quality = quality;
    this.profile = profile || this.profile;
    this.resize(this.viewportWidth, this.viewportHeight);
  }

  resize(width, height) {
    this.viewportWidth = Math.max(1, Math.round(width));
    this.viewportHeight = Math.max(1, Math.round(height));
    this.canvas.width = Math.max(1, Math.round(this.viewportWidth * this.profile.lightingScale));
    this.canvas.height = Math.max(1, Math.round(this.viewportHeight * this.profile.lightingScale));
    this.postCanvas.width = Math.max(1, Math.round(this.viewportWidth * this.profile.postScale));
    this.postCanvas.height = Math.max(1, Math.round(this.viewportHeight * this.profile.postScale));
    this.memoryRoom = '';
    this.memoryCanvas.width = 1;
    this.memoryCanvas.height = 1;
    this.cache.clear();
    this.geometryKey = '';
  }

  set(value) {
    Object.assign(this.state, value);
  }

  update(dt) {
    this.memoryTimer += Math.max(0, Number(dt) || 0);
  }

  ensureRoomMemory(roomId, map) {
    if (this.memoryRoom === roomId
      && this.memoryCanvas.width > 1 && this.memoryCanvas.height > 1) return;
    const scale = clamp(Number(this.config.memoryScale) || 0.25, 0.1, 0.5);
    this.memoryCanvas.width = Math.max(1, Math.ceil(map.width * scale));
    this.memoryCanvas.height = Math.max(1, Math.ceil(map.height * scale));
    this.memoryCtx.clearRect(0, 0, this.memoryCanvas.width, this.memoryCanvas.height);
    this.memoryRoom = roomId;
    this.memoryTimer = 0;
  }

  getPolygon(source, obstacles, time) {
    const cached = this.cache.get(source.id);
    const interval = Math.max(0.04, Number(this.config.updateInterval) || 0.08);
    const occlusionRadius = Number(source.occlusionRadius) || source.radius;
    const moved = !cached || Math.hypot(source.x - cached.x, source.y - cached.y) > 2;
    const changed = !cached || Math.abs(occlusionRadius - cached.radius) > 2;
    if (!cached || moved || changed || time - cached.time >= interval) {
      const polygon = computeVisibilityPolygon(
        source, obstacles, occlusionRadius, this.profile.rayCount, source.ignoreId,
      );
      this.cache.set(source.id, {
        x: source.x, y: source.y, radius: occlusionRadius, polygon, time,
      });
      return polygon;
    }
    return cached.polygon;
  }

  draw(target, {
    roomId, map, zoom, renderOffsetX, renderOffsetY,
    players = [], obstacles = [], sources = [], time = 0,
  }) {
    const level = clamp(Number(this.state.level) || 0, 0, 1);
    const darkness = 1 - level;
    const emergency = this.state.state === 'emergency';
    if (darkness <= 0.01 && !emergency) return;
    this.ensureRoomMemory(roomId, map);

    const geometryKey = obstacles.map(rect =>
      `${rect.id || ''}:${rect.x},${rect.y},${rect.w},${rect.h}`).join('|');
    if (geometryKey !== this.geometryKey) {
      this.geometryKey = geometryKey;
      this.cache.clear();
    }
    const scaleX = this.canvas.width / this.viewportWidth;
    const scaleY = this.canvas.height / this.viewportHeight;
    const context = this.ctx;
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.fillStyle = `rgba(0,0,0,${clamp(darkness * 0.96, 0, 0.96)})`;
    context.fillRect(0, 0, this.canvas.width, this.canvas.height);

    if (emergency && !this.reduced) {
      const pulseHz = Math.max(0.1, Number(this.state.pulseHz) || 0.5);
      const pulse = 0.5 + 0.5 * Math.sin(time * Math.PI * 2 * pulseHz);
      context.fillStyle = `rgba(118,12,12,${(Number(this.config.emergencyAmbient) || 0.18) * (0.45 + pulse * 0.55)})`;
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    if (this.config.memoryEnabled !== false && this.memoryTimer >= 0.18) {
      this.memoryTimer %= 0.18;
      const playerSources = players.filter(player => player.flashlight?.on)
        .map(player => ({
          ...player,
          id: `memory:${player.id}`,
          radius: player.flashlight.renderRadius || 0,
          occlusionRadius: player.flashlight.radius,
        }));
      const memoryScaleX = this.memoryCanvas.width / map.width;
      const memoryScaleY = this.memoryCanvas.height / map.height;
      const memoryContext = this.memoryCtx;
      memoryContext.save();
      memoryContext.globalAlpha = 0.12;
      memoryContext.fillStyle = '#fff';
      for (const player of playerSources) {
        const polygon = this.getPolygon(player, obstacles, time);
        if (polygon.length < 3) continue;
        memoryContext.beginPath();
        polygon.forEach((point, index) => {
          const x = point.x * memoryScaleX;
          const y = point.y * memoryScaleY;
          if (index === 0) memoryContext.moveTo(x, y);
          else memoryContext.lineTo(x, y);
        });
        memoryContext.closePath();
        memoryContext.fill();
      }
      memoryContext.restore();
    }

    const project = point => ({
      x: (point.x * zoom + renderOffsetX) * scaleX,
      y: (point.y * zoom + renderOffsetY) * scaleY,
    });
    const memoryAlpha = clamp(Number(this.config.memoryOpacity ?? 0.14), 0, 0.35);
    if (memoryAlpha > 0) {
      context.save();
      context.globalCompositeOperation = 'destination-out';
      context.globalAlpha = memoryAlpha;
      context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      context.translate(renderOffsetX, renderOffsetY);
      context.scale(zoom, zoom);
      context.drawImage(this.memoryCanvas, 0, 0, map.width, map.height);
      context.restore();
    }

    const sortedSources = [
      ...players.filter(player => player.flashlight?.on && player.flashlight.intensity > 0)
        .map(player => ({
          ...player, id: `player:${player.id}`, radius: player.flashlight.renderRadius || 0,
          occlusionRadius: player.flashlight.radius,
          intensity: player.flashlight.intensity, color: '255,235,182',
        })),
      ...sources
        .map(source => ({
          ...source,
          distance: Math.hypot(
            source.x - (this.viewportWidth / 2 - renderOffsetX) / zoom,
            source.y - (this.viewportHeight / 2 - renderOffsetY) / zoom,
          ),
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, this.profile.maxSources),
    ];
    for (const source of sortedSources) {
      if (source.radius <= 0 || source.intensity <= 0) continue;
      const polygon = this.getPolygon(source, obstacles, time);
      if (polygon.length < 3) continue;
      const center = project(source);
      const radius = source.radius * zoom * scaleX;
      context.save();
      context.beginPath();
      polygon.forEach((point, index) => {
        const projected = project(point);
        if (index === 0) context.moveTo(projected.x, projected.y);
        else context.lineTo(projected.x, projected.y);
      });
      context.closePath();
      context.clip();
      const gradient = context.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius);
      const softEdge = clamp(Number(this.config.softEdge) || 0.16, 0.05, 0.4);
      gradient.addColorStop(0, 'rgba(0,0,0,.98)');
      gradient.addColorStop(1 - softEdge, 'rgba(0,0,0,.78)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      context.globalCompositeOperation = 'destination-out';
      context.globalAlpha = clamp(Number(source.intensity) || 0, 0, 1);
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(center.x, center.y, radius, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }

    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    const targetSmoothing = target.imageSmoothingEnabled;
    target.imageSmoothingEnabled = true;
    target.drawImage(this.canvas, 0, 0, this.viewportWidth, this.viewportHeight);
    target.imageSmoothingEnabled = targetSmoothing;
  }

  applyPostProcess(target, tension, time) {
    if (this.reduced || tension < (Number(this.config.postProcess?.minimumTension) || 0.22)) return;
    const strength = clamp(tension, 0, 1);
    const width = this.viewportWidth;
    const height = this.viewportHeight;
    const context = target;
    this.postCtx.clearRect(0, 0, this.postCanvas.width, this.postCanvas.height);
    this.postCtx.drawImage(context.canvas, 0, 0, this.postCanvas.width, this.postCanvas.height);
    const vignette = clamp(Number(this.config.postProcess?.vignette) || 0.3, 0, 0.6) * strength;
    const chromatic = clamp(Number(this.config.postProcess?.chromatic) || 0.045, 0, 0.1) * strength;

    if (chromatic > 0.001) {
      const shift = Math.max(1, Math.round(width * chromatic * 0.08));
      context.save();
      context.globalCompositeOperation = 'screen';
      context.globalAlpha = chromatic;
      context.filter = 'sepia(1) saturate(4) hue-rotate(-35deg)';
      context.drawImage(this.postCanvas, -shift, 0, width, height);
      context.filter = 'sepia(1) saturate(4) hue-rotate(155deg)';
      context.drawImage(this.postCanvas, shift, 0, width, height);
      context.restore();
    }

    if (vignette > 0.001) {
      const radius = Math.max(width, height) * 0.76;
      const gradient = context.createRadialGradient(
        width / 2, height / 2, radius * 0.24,
        width / 2, height / 2, radius,
      );
      gradient.addColorStop(0, 'rgba(0,0,0,0)');
      gradient.addColorStop(1, `rgba(0,0,0,${vignette})`);
      context.save();
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
      context.restore();
    }

    const grain = clamp(Number(this.config.postProcess?.grain) || 0.035, 0, 0.08) * strength;
    if (grain > 0.001) {
      const pattern = context.createPattern(this.grainCanvas, 'repeat');
      if (pattern) {
        context.save();
        context.globalAlpha = grain;
        context.globalCompositeOperation = 'soft-light';
        context.fillStyle = pattern;
        context.translate(Math.floor(time * 17) % 64, Math.floor(time * 13) % 64);
        context.fillRect(0, 0, width, height);
        context.restore();
      }
    }
  }
}
