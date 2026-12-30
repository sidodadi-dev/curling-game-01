// ai-skip.js — the opposing skip thinks in candidate shots.
// For every turn it builds a hand of plausible shots (draws to several
// spots in the house, guards, freezes, take-outs on the stones that
// matter), plays each one through the real physics on a clone, scores
// the resulting position, and throws the best — with delivery error and
// candidate sloppiness scaled by difficulty and the team's rating.
// Aggressive clubs get a bonus for hitting; patient clubs for guarding.

import {
  SHEET, simulateShot, scoreEnd, isInHouse, isFreeGuardZoneStone,
  distanceToButton, speedToStopAt, speedToArriveAt,
} from './stone-physics.js';

const DIFFICULTY = {
  easy: { angleError: 0.013, speedError: 0.05, pickFromTop: 5, candidates: 'few' },
  medium: { angleError: 0.0065, speedError: 0.026, pickFromTop: 3, candidates: 'most' },
  hard: { angleError: 0.0028, speedError: 0.012, pickFromTop: 1, candidates: 'all' },
};

/**
 * How good is this position for `team`? Counting stones dominate, then
 * house presence by closeness, then guards; a stone buried behind a
 * guard earns a little extra because it is hard to remove.
 */
export function evaluatePosition(stones, team) {
  const end = scoreEnd(stones);
  let value = 0;
  if (end.scoringTeam === team) value += 3.2 * end.points;
  else if (end.scoringTeam >= 0) value -= 3.2 * end.points;

  for (const s of stones) {
    if (s.removed) continue;
    const mine = s.team === team;
    const sign = mine ? 1 : -1;
    if (isInHouse(s)) {
      value += sign * Math.max(0.15, 2.3 - distanceToButton(s)) * 0.85;
      // Buried behind a friendly guard on the same line: safer stone.
      const guard = stones.find((g) => g.team === s.team && isFreeGuardZoneStone(g)
        && Math.abs(g.y - s.y) < 0.55 && g.x < s.x);
      if (guard) value += sign * 0.45;
    } else if (isFreeGuardZoneStone(s)) {
      value += sign * (0.85 - Math.abs(s.y) * 0.15);
    }
  }
  return value;
}

/**
 * Calibrate angle+speed so an empty-sheet stone stops at (tx, ty) with
 * the chosen curl. Two correction passes against the real physics beat
 * any closed-form guess, because curl bends more as the stone slows.
 */
function calibrateDraw(tx, ty, curl, venue) {
  const dist = Math.hypot(tx - SHEET.hackX, ty);
  let angle = Math.atan2(ty, tx - SHEET.hackX);
  let speed = speedToStopAt(dist, venue);
  for (let pass = 0; pass < 3; pass++) {
    const sim = simulateShot([], { team: 0, angle, speed, curl }, venue);
    const stone = sim.stones[0];
    const errY = stone.y - ty;
    const errX = stone.x - tx;
    angle -= errY / dist;
    speed *= Math.sqrt(Math.max(0.2, (dist - errX) / dist));
  }
  return { angle, speed };
}

/** Calibrate a hit: arrive at the target stone still moving, on line. */
function calibrateHit(target, curl, residualSpeed, venue) {
  const dist = Math.hypot(target.x - SHEET.hackX, target.y);
  let angle = Math.atan2(target.y, target.x - SHEET.hackX);
  const speed = speedToArriveAt(dist, residualSpeed, venue);
  for (let pass = 0; pass < 3; pass++) {
    const sim = simulateShot([], { team: 0, angle, speed, curl }, venue);
    // Where does the path cross the target's x? Nudge the angle to match.
    let crossY = sim.path[sim.path.length - 1].y;
    for (let i = 1; i < sim.path.length; i++) {
      if (sim.path[i].x >= target.x) {
        const a = sim.path[i - 1];
        const b = sim.path[i];
        const t = (target.x - a.x) / Math.max(0.001, b.x - a.x);
        crossY = a.y + (b.y - a.y) * t;
        break;
      }
    }
    angle -= (crossY - target.y) / dist;
  }
  return { angle, speed };
}

function buildCandidates(stones, team, venue, profile, level) {
  const candidates = [];
  const opponent = stones.filter((s) => s.team !== team && !s.removed);
  const opponentInHouse = opponent.filter(isInHouse)
    .sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const opponentGuards = opponent.filter(isFreeGuardZoneStone);

  const drawSpots = [
    [SHEET.teeX, 0], [20.9, 0.65], [20.9, -0.65],
    [22.15, 0.6], [22.15, -0.6], [SHEET.teeX, 1.05], [SHEET.teeX, -1.05],
  ];
  // Guard spots must clear the house circle (front edge x=19.6 on the
  // centre line) or the stone counts as in the house, not as a guard.
  const guardSpots = [[18.8, 0], [19.3, 1.1], [19.3, -1.1], [18.3, 0]];
  const spots = level === 'few' ? drawSpots.slice(0, 3) : drawSpots;
  const guards = level === 'few' ? guardSpots.slice(0, 1) : guardSpots;

  for (const [tx, ty] of spots) {
    for (const curl of [1, -1]) {
      const { angle, speed } = calibrateDraw(tx, ty, curl, venue);
      candidates.push({ kind: 'draw', angle, speed, curl, targetX: tx });
    }
  }
  for (const [tx, ty] of guards) {
    for (const curl of [1, -1]) {
      const { angle, speed } = calibrateDraw(tx, ty, curl, venue);
      candidates.push({ kind: 'guard', angle, speed, curl, targetX: tx });
    }
  }
  // Freeze: come to rest touching their shot stone.
  if (opponentInHouse.length && level !== 'few') {
    const target = opponentInHouse[0];
    for (const curl of [1, -1]) {
      const { angle, speed } = calibrateDraw(target.x - 0.78, target.y, curl, venue);
      candidates.push({ kind: 'freeze', angle, speed, curl, targetX: target.x });
    }
  }
  // Take-outs on the stones that matter: house stones first, then guards
  // (a peel when the house is empty and we hold hammer).
  const hitTargets = [...opponentInHouse.slice(0, 3),
    ...(level === 'all' ? opponentGuards.slice(0, 2) : opponentGuards.slice(0, 1))];
  for (const target of hitTargets) {
    const residual = profile.aggression > 0.7 ? 6.4 : 5.0;
    for (const curl of [1, -1]) {
      const { angle, speed } = calibrateHit(target, curl, residual, venue);
      candidates.push({ kind: 'takeout', angle, speed, curl, targetX: target.x });
    }
  }
  return candidates;
}

/**
 * Choose and "deliver" a shot: returns final angle/speed/curl with the
 * difficulty's error already applied, plus the intended kind for
 * commentary and sweeping decisions.
 */
export function chooseAiShot(stones, team, venue, profile, difficulty, random, context = {}) {
  const level = DIFFICULTY[difficulty] || DIFFICULTY.medium;
  const candidates = buildCandidates(stones, team, venue, profile, level.candidates);
  const before = evaluatePosition(stones, team);

  for (const c of candidates) {
    const sim = simulateShot(stones, { team, angle: c.angle, speed: c.speed, curl: c.curl }, venue);
    c.value = evaluatePosition(sim.stones, team) - before;
    // Temperament: hitters hit, patient teams guard.
    if (c.kind === 'takeout') c.value += (profile.aggression - 0.5) * 0.9;
    if (c.kind === 'guard') c.value += (0.5 - profile.aggression) * 0.7;
    if (c.kind === 'draw' || c.kind === 'freeze') c.value += (0.5 - profile.aggression) * 0.25;
    // Early stones build the end: guards and draws before the hitting starts.
    if ((context.stonesDelivered ?? 8) < 4 && c.kind === 'guard') c.value += 0.55;
    if ((context.stonesDelivered ?? 8) < 2 && c.kind === 'draw') c.value += 0.3;
    // Last stone with hammer: a blank keeps the hammer and can be worth
    // more than a single point, especially late.
    if (context.lastStone && context.hasHammer) {
      const end = scoreEnd(sim.stones);
      if (end.scoringTeam < 0) c.value += 1.1;
      else if (end.scoringTeam === team && end.points === 1) c.value -= 0.35;
    }
    // Trailing late: chase the big end, not the safe single.
    if (context.scoreDiff < 0 && context.endsLeft <= 2 && c.kind === 'takeout') {
      c.value -= 0.3;
    }
  }
  candidates.sort((a, b) => b.value - a.value);
  const pickIndex = Math.min(
    candidates.length - 1,
    Math.floor(Math.pow(random.next(), 1.6) * level.pickFromTop),
  );
  const chosen = candidates[pickIndex];

  // Delivery error: difficulty sets the base, skip rating trims it.
  const skillTrim = 1.25 - (profile.skipSkill - 70) / 60;
  const angle = chosen.angle + random.bell() * level.angleError * skillTrim;
  const speed = chosen.speed * (1 + random.bell() * level.speedError * skillTrim);
  return {
    angle, speed, curl: chosen.curl, kind: chosen.kind,
    targetX: chosen.targetX, value: chosen.value,
    candidatesConsidered: candidates.length,
  };
}
