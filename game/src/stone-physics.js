// stone-physics.js — how granite behaves on ice, and nothing else.
// Pure functions over plain stone objects: no DOM, no rendering, no match
// bookkeeping. The browser game, the AI skip and the headless balance bot
// all step stones through this exact code, so a shot the AI predicts is
// the shot the player watches.
//
// Sheet geometry (stylised, compressed for a landscape screen): x runs
// from the hack (left) to the far house (right), y across the sheet.
//   hack x=2 · near hog x=5.5 · far hog x=17 · tee (button) x=21.5
//   back line x=23.7 · sheet ends x=25.5, half-width 4.25

export const SHEET = {
  hackX: 2,
  nearHogX: 5.5,
  farHogX: 17,
  teeX: 21.5,
  teeY: 0,
  backLineX: 23.7,
  endX: 25.5,
  halfWidth: 4.25,
  houseRadius: 1.9,
  stoneRadius: 0.36,
};

const REST_SPEED = 0.045; // below this a stone is considered stopped
const COLLISION_RESTITUTION = 0.92; // granite is lively, not perfect

let nextStoneId = 1;

export function createStone(team, x, y) {
  return {
    id: nextStoneId++,
    team, // 0 or 1
    x, y,
    vx: 0, vy: 0,
    spin: 0, // -1 curls one way, +1 the other; 0 = no turn
    angle: 0, // handle orientation, for drawing
    removed: false,
    touchedStone: false, // for the hog-line rule
    delivered: false,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

export const stoneSpeed = (s) => Math.hypot(s.vx, s.vy);
export const distanceToButton = (s) => Math.hypot(s.x - SHEET.teeX, s.y - SHEET.teeY);
export const isInHouse = (s) =>
  !s.removed && distanceToButton(s) <= SHEET.houseRadius + SHEET.stoneRadius;

/** A guard: in play, in front of the house, between hog line and tee. */
export function isFreeGuardZoneStone(s) {
  return !s.removed
    && s.x > SHEET.farHogX
    && s.x < SHEET.teeX
    && !isInHouse(s)
    && Math.abs(s.y) < SHEET.halfWidth;
}

export function isOutOfPlay(s) {
  return s.x > SHEET.endX || s.x < 0.2 || Math.abs(s.y) > SHEET.halfWidth + 0.1;
}

/**
 * Launch a stone from the hack. angle in radians (0 = straight down the
 * sheet), speed in units/s, curlDirection -1/+1 for the handle turn.
 */
export function deliverStone(stones, team, angle, speed, curlDirection) {
  const stone = createStone(team, SHEET.hackX, 0);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = curlDirection;
  stone.delivered = true;
  stones.push(stone);
  return stone;
}

/**
 * Advance every stone one fixed step. Sweeping (when sweepStoneId names
 * the sliding stone) polishes the ice ahead of it: friction drops, so the
 * stone runs farther, and the curl straightens, so it holds its line —
 * exactly the two things real sweeping does.
 * Returns collision events [{a, b, impact}] for sound and statistics.
 */
export function stepStones(stones, dt, venue, sweepStoneId = null) {
  const events = [];
  for (const s of stones) {
    if (s.removed) continue;
    const speed = stoneSpeed(s);
    if (speed <= 0) continue;

    const sweeping = sweepStoneId === s.id;
    const friction = venue.friction * (sweeping ? 0.87 : 1);

    // Curl: lateral acceleration perpendicular to travel. It strengthens
    // as the stone slows — the late bend every curler watches for — and
    // sweeping holds it straighter.
    if (s.spin !== 0) {
      const bend = venue.curl * (sweeping ? 0.5 : 1)
        * Math.min(0.55, 1.7 / (speed + 1.2));
      const px = -s.vy / speed;
      const py = s.vx / speed;
      s.vx += px * bend * s.spin * dt;
      s.vy += py * bend * s.spin * dt;
    }

    // Friction opposes motion; a stone slower than one step of friction
    // simply stops where physics says it should.
    const newSpeed = Math.max(0, speed - friction * dt);
    if (newSpeed < REST_SPEED) {
      s.vx = 0; s.vy = 0;
    } else {
      const scale = newSpeed / speed;
      s.vx *= scale;
      s.vy *= scale;
    }

    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * dt * 1.6;
    if (isOutOfPlay(s)) s.removed = true;
  }

  // Stone-on-stone: equal masses, elastic-ish exchange along the line of
  // centres. A dead-centre hit stops the shooter and sends the target;
  // a thin clip deflects both — take-outs and raises emerge from this.
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.removed) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.removed) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = SHEET.stoneRadius * 2;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist || distSq === 0) continue;
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      // Separate the overlap so stones never fuse.
      const overlap = (minDist - dist) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const relative = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (relative <= 0) continue; // already parting
      const impulse = relative * COLLISION_RESTITUTION;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      a.touchedStone = true;
      b.touchedStone = true;
      events.push({ a: a.id, b: b.id, impact: relative });
    }
  }
  return events;
}

export const allStonesResting = (stones) =>
  stones.every((s) => s.removed || stoneSpeed(s) === 0);

/**
 * Simulate a whole shot on a clone: deliver, step at 60 Hz until rest.
 * Used for the player's dotted prediction line and for every AI candidate.
 * sweepPlan(stepIndex, stone) may return true to sweep that step.
 */
export function simulateShot(stonesBefore, shot, venue, sweepPlan = null) {
  const stones = cloneStones(stonesBefore);
  const thrown = deliverStone(stones, shot.team, shot.angle, shot.speed, shot.curl);
  const path = [{ x: thrown.x, y: thrown.y }];
  const collisions = [];
  let steps = 0;
  const maxSteps = 60 * 25; // a shot can never run away
  while (!allStonesResting(stones) && steps < maxSteps) {
    const sweeping = sweepPlan ? sweepPlan(steps, thrown) : false;
    const events = stepStones(stones, 1 / 60, venue, sweeping ? thrown.id : null);
    collisions.push(...events);
    steps += 1;
    if (steps % 4 === 0 && !thrown.removed) path.push({ x: thrown.x, y: thrown.y });
  }
  path.push({ x: thrown.x, y: thrown.y });
  return { stones, thrownId: thrown.id, path, collisions, steps, seconds: steps / 60 };
}

/**
 * Score a finished end: only one team scores, one point per stone closer
 * to the button than the opponent's best. Blank end = no points.
 */
export function scoreEnd(stones) {
  const inHouse = stones.filter(isInHouse)
    .sort((a, b) => distanceToButton(a) - distanceToButton(b));
  if (inHouse.length === 0) {
    return { scoringTeam: -1, points: 0, countingIds: [], closestId: null };
  }
  const scoringTeam = inHouse[0].team;
  const opponentBest = inHouse.find((s) => s.team !== scoringTeam);
  const counting = inHouse.filter((s) => s.team === scoringTeam
    && (!opponentBest || distanceToButton(s) < distanceToButton(opponentBest)));
  return {
    scoringTeam,
    points: counting.length,
    countingIds: counting.map((s) => s.id),
    closestId: inHouse[0].id,
  };
}

/** Who currently holds shot rock (closest stone), or -1 for an empty house. */
export function shotRockTeam(stones) {
  const inHouse = stones.filter(isInHouse)
    .sort((a, b) => distanceToButton(a) - distanceToButton(b));
  return inHouse.length ? inHouse[0].team : -1;
}

/**
 * Hog-line rule: a delivered stone that stops short of the far hog line
 * without touching another stone is removed from play.
 */
export function applyHogLineRule(thrown) {
  if (!thrown.removed && !thrown.touchedStone
      && thrown.x - SHEET.stoneRadius < SHEET.farHogX) {
    thrown.removed = true;
    return true;
  }
  return false;
}

/**
 * Free-guard-zone rule, simplified but faithful: during the first five
 * stones of an end, an opponent guard in the zone may not be removed from
 * play. If it was, the guard is restored to where it stood and the
 * delivered stone is removed instead.
 * snapshot = stone positions before the shot (clone).
 * Returns true when the rule fired.
 */
export function applyFreeGuardZoneRule(stones, snapshot, thrownId, stonesDeliveredThisEnd) {
  if (stonesDeliveredThisEnd > 5) return false;
  const thrown = stones.find((s) => s.id === thrownId);
  if (!thrown) return false;
  let fired = false;
  for (const before of snapshot) {
    if (before.team === thrown.team || before.removed) continue;
    if (!isFreeGuardZoneStone(before)) continue;
    const now = stones.find((s) => s.id === before.id);
    if (now && now.removed) {
      now.removed = false;
      now.x = before.x; now.y = before.y;
      now.vx = 0; now.vy = 0;
      fired = true;
    }
  }
  if (fired) thrown.removed = true;
  return fired;
}

/** Speed needed to stop after travelling `distance` on this ice. */
export function speedToStopAt(distance, venue) {
  return Math.sqrt(2 * venue.friction * Math.max(0.1, distance));
}

/** Speed needed to arrive at `distance` still moving at residualSpeed. */
export function speedToArriveAt(distance, residualSpeed, venue) {
  return Math.sqrt(residualSpeed * residualSpeed + 2 * venue.friction * Math.max(0.1, distance));
}
