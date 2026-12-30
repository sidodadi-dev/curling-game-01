// engine-foundation.js — the small runtime every scene stands on.
// One job: deterministic time, seeded randomness, action input, versioned
// saves and a particle pool. No curling knowledge lives here, so the same
// foundation could carry another game; the curling modules build on top.
//
// Fixed-step rule (learned the hard way): simulation advances in exact
// 1/60 s steps, at most 8 per frame, and any leftover time is DISCARDED.
// A stalled tab therefore slows the game briefly instead of spiralling
// into catch-up work that makes the next frame later still.

export const STEP_SECONDS = 1 / 60;
export const MAX_STEPS_PER_FRAME = 8;

/** Deterministic RNG (mulberry32). Same seed, same stream, every run. */
export function createSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random helper bundle built on one seeded stream. */
export function createRandomKit(seed) {
  const next = createSeededRandom(seed);
  return {
    next,
    range(min, max) { return min + next() * (max - min); },
    int(min, max) { return min + Math.floor(next() * (max - min + 1)); },
    pick(list) { return list[Math.floor(next() * list.length)]; },
    chance(probability) { return next() < probability; },
    // Roughly-normal error in [-1, 1], used for AI delivery inaccuracy.
    bell() { return (next() + next() + next()) / 1.5 - 1; },
  };
}

/**
 * Fixed-step clock. `advance(frameSeconds)` returns how many simulation
 * steps to run now; time beyond the catch-up cap is thrown away.
 */
export function createFixedStepClock() {
  let accumulated = 0;
  return {
    advance(frameSeconds) {
      accumulated += Math.min(frameSeconds, 0.25);
      let steps = 0;
      while (accumulated >= STEP_SECONDS && steps < MAX_STEPS_PER_FRAME) {
        accumulated -= STEP_SECONDS;
        steps += 1;
      }
      if (steps === MAX_STEPS_PER_FRAME) accumulated = 0; // discard the excess
      return steps;
    },
    reset() { accumulated = 0; },
  };
}

/**
 * Keyboard actions by name, not by key. The host maps physical codes to
 * action names ("left", "sweep", ...); scenes only ever ask about actions,
 * so rebinding or adding touch buttons never touches game logic.
 */
export function createActionInput(keyMap) {
  const held = new Set();
  const pressedQueue = [];
  return {
    keyDown(code) {
      const action = keyMap[code];
      if (!action || held.has(action)) return;
      held.add(action);
      pressedQueue.push(action);
    },
    keyUp(code) {
      const action = keyMap[code];
      if (action) held.delete(action);
    },
    pressAction(action) { // touch buttons and mouse holds
      if (!held.has(action)) { held.add(action); pressedQueue.push(action); }
    },
    releaseAction(action) { held.delete(action); },
    isHeld(action) { return held.has(action); },
    drainPressed() { return pressedQueue.splice(0, pressedQueue.length); },
    releaseAll() { held.clear(); pressedQueue.length = 0; },
  };
}

/**
 * Versioned save with a memory fallback. Reads migrate old versions,
 * corrupt data falls back to defaults, and a storage that throws (private
 * mode, quota) quietly becomes an in-memory store for the session.
 */
export function createVersionedSave({ key, version, defaults, migrate }) {
  const memory = new Map();
  let storageWorks = true;
  const readRaw = () => {
    if (storageWorks) {
      try { return window.localStorage.getItem(key); }
      catch { storageWorks = false; }
    }
    return memory.has(key) ? memory.get(key) : null;
  };
  const writeRaw = (text) => {
    if (storageWorks) {
      try { window.localStorage.setItem(key, text); return; }
      catch { storageWorks = false; }
    }
    memory.set(key, text);
  };
  return {
    load() {
      try {
        const raw = readRaw();
        if (!raw) return structuredClone(defaults);
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return structuredClone(defaults);
        const data = parsed.version === version ? parsed.data : migrate(parsed);
        return { ...structuredClone(defaults), ...(data || {}) };
      } catch {
        return structuredClone(defaults);
      }
    },
    store(data) {
      writeRaw(JSON.stringify({ version, data }));
    },
    get usingMemoryFallback() { return !storageWorks; },
  };
}

/** Pre-allocated particle pool: spawning never allocates in the hot loop. */
export function createParticlePool(capacity) {
  const particles = Array.from({ length: capacity }, () => ({
    alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, colour: '#fff',
  }));
  let cursor = 0;
  return {
    spawn(x, y, vx, vy, life, size, colour) {
      const p = particles[cursor];
      cursor = (cursor + 1) % capacity;
      p.alive = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.maxLife = life; p.size = size; p.colour = colour;
    },
    update(dt) {
      for (const p of particles) {
        if (!p.alive) continue;
        p.life -= dt;
        if (p.life <= 0) { p.alive = false; continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
      }
    },
    forEachAlive(fn) {
      for (const p of particles) if (p.alive) fn(p, p.life / p.maxLife);
    },
    clear() { for (const p of particles) p.alive = false; },
  };
}

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const lerp = (a, b, t) => a + (b - a) * t;
