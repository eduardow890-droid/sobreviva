const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function nextRandom(state) {
  let value = state.rng >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  state.rng = value >>> 0 || 0x6d2b79f5;
  return state.rng / 0x100000000;
}

function randomBetween(state, range) {
  return range[0] + nextRandom(state) * (range[1] - range[0]);
}

function randomInteger(state, range) {
  return Math.floor(randomBetween(state, [range[0], range[1] + 1]));
}

function normalizedRange(range, fallback) {
  if (!Array.isArray(range) || range.length !== 2) return fallback;
  const first = Number(range[0]);
  const second = Number(range[1]);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return fallback;
  return [Math.max(0, Math.min(first, second)), Math.max(first, second)];
}

function scheduleFailure(state, instability) {
  const minInterval = Number(state.flicker.minInterval) || 6;
  const maxInterval = Number(state.flicker.maxInterval) || 14;
  const factor = 1 + clamp(instability, 0, 1) * 2;
  const interval = randomBetween(state, [minInterval, maxInterval]) / factor;
  state.nextFailure = state.clock + interval;
  state.scheduledInstability = clamp(instability, 0, 1);
}

function startFailure(state, instability, reducedEffects) {
  const longChance = clamp(
    Number(state.flicker.longChance) + clamp(instability, 0, 1) * 0.35,
    0,
    1,
  );
  const isLong = nextRandom(state) < longChance;
  const pattern = {
    kind: isLong ? 'long' : 'short',
    phase: 'dark',
    timer: 0,
    timerTotal: 0,
    startIntensity: 1,
    targetIntensity: 0,
    completed: 0,
    total: 0,
    reducedEffects,
  };

  if (isLong) {
    pattern.timer = randomBetween(state, normalizedRange(state.flicker.blackoutMs, [300, 1200])) / 1000;
    pattern.timerTotal = pattern.timer;
    pattern.extraBlink = nextRandom(state) < 0.35;
    pattern.targetIntensity = reducedEffects ? Math.max(0.25, state.flicker.emberLevel) : state.flicker.emberLevel;
    state.intensity = pattern.targetIntensity;
  } else {
    pattern.total = randomInteger(state, normalizedRange(state.flicker.stutters, [2, 5]));
    pattern.timer = randomBetween(state, normalizedRange(state.flicker.stutterMs, [60, 160])) / 1000;
    pattern.timerTotal = pattern.timer;
    pattern.targetIntensity = reducedEffects ? 0.45 : 0;
    state.intensity = pattern.targetIntensity;
  }
  state.pattern = pattern;
  return true;
}

function finishFailure(state, instability) {
  state.pattern = null;
  state.intensity = 1;
  scheduleFailure(state, instability);
}

function advancePattern(state, instability) {
  const pattern = state.pattern;
  if (pattern.phase === 'restore') {
    finishFailure(state, instability);
    return;
  }
  if (pattern.kind === 'long') {
    if (pattern.phase === 'dark' && pattern.extraBlink) {
      pattern.phase = 'extra';
      pattern.timer = randomBetween(state, normalizedRange(state.flicker.stutterMs, [60, 160])) / 1000;
      pattern.timerTotal = pattern.timer;
      pattern.startIntensity = state.intensity;
      pattern.targetIntensity = pattern.reducedEffects ? 0.45 : 0;
      state.intensity = pattern.targetIntensity;
      return;
    }
    pattern.phase = 'restore';
    pattern.timer = 0.12;
    pattern.timerTotal = pattern.timer;
    pattern.startIntensity = state.intensity;
    pattern.targetIntensity = 1;
    return;
  }

  if (pattern.phase === 'dark') {
    pattern.completed += 1;
    if (pattern.completed >= pattern.total) {
      pattern.phase = 'restore';
      pattern.timer = 0.12;
      pattern.timerTotal = pattern.timer;
      pattern.startIntensity = state.intensity;
      pattern.targetIntensity = 1;
      return;
    }
    pattern.phase = 'gap';
    pattern.timer = Math.max(0, 1 / 3 - pattern.timerTotal);
    pattern.timerTotal = pattern.timer;
    pattern.startIntensity = state.intensity;
    pattern.targetIntensity = 1;
    state.intensity = 1;
    return;
  }

  pattern.phase = 'dark';
  pattern.timer = randomBetween(state, normalizedRange(state.flicker.stutterMs, [60, 160])) / 1000;
  pattern.timerTotal = pattern.timer;
  pattern.startIntensity = 1;
  pattern.targetIntensity = pattern.reducedEffects ? 0.45 : 0;
  state.intensity = pattern.targetIntensity;
}

export function createFlashlightState({
  seed = 1,
  radius = 190,
  flicker = {},
  has = false,
  on = false,
} = {}) {
  const normalizedSeed = (Number(seed) >>> 0) || 0x6d2b79f5;
  const state = {
    seed: normalizedSeed,
    rng: normalizedSeed,
    radius: Math.max(0, Number(radius) || 0),
    flicker: {
      minInterval: Number(flicker.minInterval) || 6,
      maxInterval: Number(flicker.maxInterval) || 14,
      stutters: normalizedRange(flicker.stutters, [2, 5]),
      stutterMs: normalizedRange(flicker.stutterMs, [60, 160]),
      blackoutMs: normalizedRange(flicker.blackoutMs, [300, 1200]),
      longChance: clamp(Number.isFinite(Number(flicker.longChance)) ? Number(flicker.longChance) : 0.15, 0, 1),
      emberLevel: clamp(Number.isFinite(Number(flicker.emberLevel)) ? Number(flicker.emberLevel) : 0.15, 0, 1),
    },
    has: !!has,
    on: !!on,
    instability: 0,
    intensity: on ? 1 : 0,
    clock: 0,
    nextFailure: null,
    pattern: null,
  };
  if (state.on) scheduleFailure(state, 0);
  return state;
}

export function toggleFlashlight(flashlight, { instability = flashlight?.instability || 0 } = {}) {
  if (!flashlight?.has) {
    return { ...flashlight, on: false, intensity: 0, message: 'Voce ainda nao tem uma lanterna.' };
  }
  if (flashlight.on) {
    return {
      ...flashlight,
      on: false,
      intensity: 0,
      nextFailure: null,
      pattern: null,
      message: 'Lanterna desligada.',
    };
  }

  const next = { ...flashlight, on: true, intensity: 1, pattern: null, instability };
  scheduleFailure(next, Number(instability) || 0);
  return { ...next, message: 'Lanterna ligada.' };
}

export function updateFlashlight(flashlight, dt, {
  instability = 0,
  forceFailure = false,
  reducedEffects = false,
} = {}) {
  if (!flashlight?.on || !flashlight.has) {
    return {
      state: { ...flashlight, intensity: 0, pattern: null, nextFailure: null },
      failed: false,
    };
  }

  const next = {
    ...flashlight,
    flicker: { ...flashlight.flicker },
    pattern: flashlight.pattern ? { ...flashlight.pattern } : null,
    clock: Number(flashlight.clock) || 0,
  };
  const level = clamp(Number(instability) || 0, 0, 1);
  let failed = false;
  let remaining = Math.max(0, Number(dt) || 0);

  if (!next.pattern && next.nextFailure != null && next.scheduledInstability !== level) {
    const oldFactor = 1 + clamp(next.scheduledInstability || 0, 0, 1) * 2;
    const newFactor = 1 + level * 2;
    const remainingInterval = Math.max(0, next.nextFailure - next.clock);
    next.nextFailure = next.clock + remainingInterval * oldFactor / newFactor;
    next.scheduledInstability = level;
  }

  if (forceFailure && !next.pattern) {
    failed = startFailure(next, level, reducedEffects);
  }

  while (remaining > 0) {
    if (!next.pattern) {
      if (next.nextFailure == null) scheduleFailure(next, level);
      const untilFailure = Math.max(0, next.nextFailure - next.clock);
      if (untilFailure > remaining) {
        next.clock += remaining;
        break;
      }
      next.clock += untilFailure;
      remaining -= untilFailure;
      failed = startFailure(next, level, reducedEffects) || failed;
      continue;
    }

    const timer = Math.max(0, Number(next.pattern.timer) || 0);
    if (timer > remaining) {
      next.pattern.timer = timer - remaining;
      next.clock += remaining;
      const progress = 1 - next.pattern.timer / Math.max(next.pattern.timerTotal, 0.0001);
      next.intensity = next.pattern.startIntensity
        + (next.pattern.targetIntensity - next.pattern.startIntensity) * progress;
      remaining = 0;
      break;
    }

    next.clock += timer;
    remaining -= timer;
    advancePattern(next, level);
  }

  return { state: next, failed };
}

export function flashlightRadius(flashlight, time = 0) {
  if (!flashlight?.has || !flashlight.on || flashlight.intensity <= 0) return 0;
  const seedPhase = (flashlight.seed >>> 0) / 0x100000000 * Math.PI * 2;
  const oscillation = 1 + 0.025 * Math.sin((Number(time) || 0) * Math.PI * 2 * 1.1 + seedPhase);
  return Math.max(0, flashlight.radius * flashlight.intensity * oscillation);
}

export function flashlightSees(flashlight, source, target, time = 0, minimumIntensity = 0.3) {
  if (!flashlight?.on || flashlight.intensity <= minimumIntensity) return false;
  return Math.hypot(target.x - source.x, target.y - source.y) <= flashlightRadius(flashlight, time);
}
