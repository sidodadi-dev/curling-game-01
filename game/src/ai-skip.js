// ai-skip.js — the opposing skip thinks in candidate shots, and in plans.
// For every turn it builds a hand of plausible shots (draws to several
// spots in the house, centre and corner guards, freezes onto the shot
// stone, take-outs and peels, and — with hammer late in the end —
// deliberate blank-end plays), plays each one through the real physics
// on a clone with the hog-line and free-guard-zone rules applied, scores
// the resulting position, and throws the best — with delivery error and
// candidate sloppiness scaled by difficulty and the team's rating.
//
// Position value alone makes every skip a hitter: a draw to the button
// outscores a guard on the spot, even though the guard is what makes
// the next three stones count. So candidates also earn tactical value
// for the situation they create — a guard protecting counting stones,
// a corner guard from the lead without hammer, a freeze when the shot
// stone is buried, a blank that keeps the hammer instead of a cheap
// single. Aggressive clubs still hit; patient clubs still guard.

import {
  SHEET, simulateShot, scoreEnd, isInHouse, isFreeGuardZoneStone,
  distanceToButton, speedToStopAt, speedToArriveAt,
  applyFreeGuardZoneRule, applyHogLineRule,
} from './stone-physics.js';

const DIFFICULTY = {
  easy: { angleError: 0.013, speedError: 0.05, pickFromTop: 5, candidates: 'few' },
  medium: { angleError: 0.0065, speedError: 0.026, pickFromTop: 3, candidates: 'most' },
  hard: { angleError: 0.0028, speedError: 0.012, pickFromTop: 1, candidates: 'all' },
};

/**
 * How good is this position for `team`? Counting stones dominate, then
 * house presence by closeness, then guards; a stone buried behind a
 * friendly guard earns extra because it is hard to remove, and a guard
 * standing in front of a friendly house stone earns extra for the same
 * reason from the other side.
 */
export function evaluatePosition(stones, team) {
  const end = scoreEnd(stones);
  const counting = new Set(end.countingIds);
  let value = 0;
  if (end.scoringTeam === team) value += 3.0 * end.points;
  else if (end.scoringTeam >= 0) value -= 3.0 * end.points;

  for (const s of stones) {
    if (s.removed) continue;
    const mine = s.team === team;
    const sign = mine ? 1 : -1;
    if (isInHouse(s)) {
      value += sign * Math.max(0.12, 2.2 - distanceToButton(s)) * 0.8;
      // Buried behind a friendly guard on the same line: safer stone.
      const guard = stones.find((g) => g.team === s.team && isFreeGuardZoneStone(g)
        && Math.abs(g.y - s.y) < 0.8 && g.x < s.x);
      if (guard) value += sign * (counting.has(s.id) ? 0.7 : 0.45);
    } else if (isFreeGuardZoneStone(s)) {
      // Centre guards block the draw lane; corner guards protect the
      // corner of the house. Both are worth more than a wide guard.
      const centrality = Math.abs(s.y) < 0.45 ? 0.95
        : Math.abs(s.y) < 1.6 ? 0.78 : 0.5;
      value += sign * centrality;
      const protects = stones.some((h) => h.team === s.team && isInHouse(h)
        && Math.abs(h.y - s.y) < 0.8 && h.x > s.x);
      if (protects) value += sign * 0.5;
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

function buildCandidates(stones, team, venue, profile, level, context) {
  const candidates = [];
  const opponent = stones.filter((s) => s.team !== team && !s.removed);
  const opponentInHouse = opponent.filter(isInHouse)
    .sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const opponentGuards = opponent.filter(isFreeGuardZoneStone);
  const myStonesLeft = context.myStonesLeft ?? (context.lastStone ? 1 : 4);

  const drawSpots = [
    [SHEET.teeX, 0], [20.9, 0.65], [20.9, -0.65],
    [22.15, 0.6], [22.15, -0.6], [20.6, 1.25], [20.6, -1.25],
    [SHEET.teeX, 1.05], [SHEET.teeX, -1.05],
  ];
  // Guard spots must clear the house circle (front edge x=19.24 on the
  // centre line) or the stone counts as in the house, not as a guard.
  const guardSpots = [
    [18.85, 0], [19.35, 1.15], [19.35, -1.15],
    [18.35, 0], [18.7, 0.85], [18.7, -0.85],
  ];
  const spots = level === 'few' ? drawSpots.slice(0, 3) : drawSpots;
  const guards = level === 'few' ? guardSpots.slice(0, 2) : guardSpots;

  for (const [tx, ty] of spots) {
    for (const curl of [1, -1]) {
      const { angle, speed } = calibrateDraw(tx, ty, curl, venue);
      candidates.push({ kind: 'draw', angle, speed, curl, targetX: tx, targetY: ty });
    }
  }
  for (const [tx, ty] of guards) {
    for (const curl of [1, -1]) {
      const { angle, speed } = calibrateDraw(tx, ty, curl, venue);
      candidates.push({ kind: 'guard', angle, speed, curl, targetX: tx, targetY: ty });
    }
  }
  // Freeze: come to rest touching their shot stone, front or front-side,
  // so the next hit has nowhere clean to go. The second stone gets a
  // plain front freeze too — freezing the pair is a real call.
  if (opponentInHouse.length && level !== 'few') {
    const shot = opponentInHouse[0];
    const freezeSpots = [
      [shot.x - 0.76, shot.y],
      [shot.x - 0.62, shot.y + 0.37],
      [shot.x - 0.62, shot.y - 0.37],
    ];
    if (opponentInHouse[1]) {
      freezeSpots.push([opponentInHouse[1].x - 0.76, opponentInHouse[1].y]);
    }
    for (const [tx, ty] of freezeSpots) {
      for (const curl of [1, -1]) {
        const { angle, speed } = calibrateDraw(tx, ty, curl, venue);
        candidates.push({
          kind: 'freeze', angle, speed, curl, targetX: tx, targetY: ty,
          targetStoneId: shot.id,
        });
      }
    }
  }
  // Take-outs on the stones that matter: house stones first, then guards
  // (a peel when the house is empty and we hold hammer). The shot stone
  // also gets a peel-weight variant that rolls the shooter out too —
  // the hit you call when staying in the house only helps them.
  const hitTargets = [...opponentInHouse.slice(0, 3),
    ...(level === 'all' ? opponentGuards.slice(0, 2) : opponentGuards.slice(0, 1))];
  for (const target of hitTargets) {
    const residual = profile.aggression > 0.7 ? 6.0 : 4.8;
    for (const curl of [1, -1]) {
      const { angle, speed } = calibrateHit(target, curl, residual, venue);
      candidates.push({
        kind: 'takeout', angle, speed, curl, targetX: target.x,
        targetY: target.y, targetStoneId: target.id,
        targetWasGuard: isFreeGuardZoneStone(target),
      });
    }
  }
  if (opponentInHouse.length && level !== 'few') {
    const target = opponentInHouse[0];
    // A dead-centre peel stops the shooter where the target stood; to
    // roll out, the hit must be glancing — aim a third of a stone to
    // either side so the shooter deflects out of the house.
    for (const offset of [0.38, -0.38]) {
      for (const curl of [1, -1]) {
        const aimPoint = { x: target.x, y: target.y + offset };
        const { angle, speed } = calibrateHit(aimPoint, curl, 7.4, venue);
        candidates.push({
          kind: 'takeout', angle, speed, curl, targetX: target.x,
          targetY: target.y, targetStoneId: target.id, peel: true,
        });
      }
    }
  }
  // Blank-end plays, hammer only, late in the end: throw through the
  // house, or peel their stones out and roll out with them. Keeping the
  // hammer for the next end beats a cheap single — and beats conceding
  // a steal when there is no scoring chance left. A blank is only on
  // when the house is sparse enough for one stone to clear it; with a
  // crowded house the same peel is just a take-out, and is built above.
  const stonesInHouse = stones.filter(isInHouse).length;
  const ownInHouse = stones.filter((s) => s.team === team && isInHouse(s)).length;
  // With a stone of our own in the house a blank is already gone —
  // one peel cannot remove theirs and ours — so the blank call only
  // exists while our stones are guards or gone. It can start as early
  // as four stones left: peel theirs, peel the next draw, throw
  // through with the last, and the hammer survives the end.
  if (context.hasHammer && level !== 'few' && ownInHouse === 0
    && ((myStonesLeft <= 2 && stonesInHouse <= 3)
      || (myStonesLeft <= 4 && stonesInHouse <= 2 && opponentInHouse.length >= 1))) {
    for (const ty of [0.9, -0.9, 1.7, -1.7]) {
      for (const curl of [1, -1]) {
        const { angle, speed } = calibrateDraw(26.4, ty, curl, venue);
        candidates.push({
          kind: 'blank', angle, speed, curl, targetX: 26.4, targetY: ty,
        });
      }
    }
    for (const target of opponentInHouse.slice(0, 2)) {
      for (const offset of [0, 0.38, -0.38]) {
        for (const curl of [1, -1]) {
          const aimPoint = { x: target.x, y: target.y + offset };
          const { angle, speed } = calibrateHit(aimPoint, curl, 8.2, venue);
          candidates.push({
            kind: 'blank', angle, speed, curl, targetX: target.x,
            targetY: target.y, targetStoneId: target.id, peel: true,
          });
        }
      }
    }
  }
  return candidates;
}

/**
 * What keeping the hammer is worth right now, in the same units as
 * evaluatePosition. A blank is gold with ends to play and a tied game
 * (it buys an extra end with hammer); it is worthless when trailing in
 * the last end, where only points keep you alive.
 */
function blankEndValue(context, before) {
  const endsLeft = context.endsLeft ?? 4;
  const scoreDiff = context.scoreDiff ?? 0;
  let value;
  if (endsLeft <= 1) {
    value = scoreDiff > 0 ? 2.6 : scoreDiff === 0 ? 1.9 : -3.0;
  } else if (endsLeft === 2) {
    value = scoreDiff < -2 ? 0.6 : 2.0;
  } else {
    value = 2.6;
  }
  // Escaping a steal of two or more makes the blank worth more; giving
  // up a counting two of our own makes it a blunder.
  if (before.oppCounting >= 2) value += 0.8;
  if (before.myCounting >= 2) value -= 2.4;
  if (before.myCounting === 1) value -= 0.7;
  return value;
}

/**
 * Choose and "deliver" a shot: returns final angle/speed/curl with the
 * difficulty's error already applied, plus the intended kind for
 * commentary and sweeping decisions.
 */
export function chooseAiShot(stones, team, venue, profile, difficulty, random, context = {}) {
  const level = DIFFICULTY[difficulty] || DIFFICULTY.medium;
  const candidates = buildCandidates(stones, team, venue, profile, level.candidates, context);
  const beforeValue = evaluatePosition(stones, team);

  const delivered = context.stonesDelivered ?? 8;
  const myStonesLeft = context.myStonesLeft ?? (context.lastStone ? 1 : 4);
  const oppStonesLeft = context.oppStonesLeft ?? 4;
  const endBefore = scoreEnd(stones);
  const before = {
    myCounting: endBefore.scoringTeam === team ? endBefore.points : 0,
    oppCounting: endBefore.scoringTeam === 1 - team ? endBefore.points : 0,
    friendlyGuards: stones.filter((s) => s.team === team && isFreeGuardZoneStone(s)).length,
    friendlyInHouse: stones.filter((s) => s.team === team && isInHouse(s)).length,
    oppInHouse: stones.filter((s) => s.team !== team && isInHouse(s)).length,
  };
  const blankValue = blankEndValue(context, before);

  for (const c of candidates) {
    const sim = simulateShot(stones, { team, angle: c.angle, speed: c.speed, curl: c.curl }, venue);
    // The rules are part of the shot: a peel that removes a protected
    // guard restores the guard and removes the shooter, and a stone
    // short of the hog line comes off. Predict that, don't discover it.
    applyFreeGuardZoneRule(sim.stones, stones, sim.thrownId, delivered + 1);
    const thrown = sim.stones.find((s) => s.id === sim.thrownId);
    if (thrown) applyHogLineRule(thrown);

    c.value = evaluatePosition(sim.stones, team) - beforeValue;
    const endAfter = scoreEnd(sim.stones);
    const myAfter = endAfter.scoringTeam === team ? endAfter.points : 0;
    const oppAfter = endAfter.scoringTeam === 1 - team ? endAfter.points : 0;
    const thrownInHouse = thrown && isInHouse(thrown);
    const thrownIsGuard = thrown && isFreeGuardZoneStone(thrown);

    // Temperament: hitters hit, patient teams guard.
    if (c.kind === 'takeout') c.value += (profile.aggression - 0.5) * 0.7;
    if (c.kind === 'guard') c.value += (0.5 - profile.aggression) * 0.8;
    if (c.kind === 'draw' || c.kind === 'freeze') c.value += (0.5 - profile.aggression) * 0.25;

    if (c.kind === 'guard' && thrownIsGuard) {
      // Guards build ends early; late they only earn their keep by
      // protecting something that already counts.
      if (delivered < 4) c.value += 1.85;
      else if (delivered < 8) c.value += 0.8;
      // The lead without hammer opens with a corner guard and fishes
      // for a steal; the hammer team answers with a centre guard and
      // builds the big end behind it.
      if (!context.hasHammer && delivered < 2 && Math.abs(c.targetY) > 0.7) c.value += 1.0;
      if (context.hasHammer && before.oppCounting === 0 && delivered < 8) {
        c.value += Math.abs(c.targetY) < 0.5 ? 1.0 : 0.45;
      }
      const protectsCounting = sim.stones.some((s) => s.team === team
        && endAfter.countingIds.includes(s.id)
        && Math.abs(s.y - thrown.y) < 0.85 && s.x > thrown.x);
      const protectsHouse = sim.stones.some((s) => s.team === team
        && isInHouse(s) && Math.abs(s.y - thrown.y) < 0.85 && s.x > thrown.x);
      if (protectsCounting) c.value += 1.5;
      else if (protectsHouse) c.value += 0.7;
      if (before.myCounting >= 2) c.value += 0.8;
      // A third guard is decoration; a late guard that protects
      // nothing is a stone thrown away.
      if (before.friendlyGuards >= 2) c.value -= 1.2 * (before.friendlyGuards - 1);
      if (myStonesLeft <= 2 && !protectsCounting) c.value -= 1.4;
      if (before.oppCounting >= 2 && myStonesLeft <= 3 && !protectsCounting) c.value -= 0.8;
      // Guarding in front of their shot stone protects them, not us.
      const shieldsOpponent = sim.stones.some((s) => s.team !== team
        && isInHouse(s) && Math.abs(s.y - thrown.y) < 0.7 && s.x > thrown.x)
        && !protectsHouse;
      if (shieldsOpponent) c.value -= 0.9;
    }

    if (c.kind === 'draw' && thrownInHouse) {
      // A corner draw early is hard to remove cleanly; an exposed
      // button draw with four of theirs still to come is a gift.
      if (delivered < 6 && Math.abs(c.targetY) >= 0.9) c.value += 0.45;
      if (delivered < 6 && oppStonesLeft >= 4 && before.friendlyGuards === 0
        && distanceToButton(thrown) < 0.7) c.value -= 0.55;
      // The very first stones of an end belong in front of the house,
      // not in it: an opening draw is simply hit out, and the end is
      // built behind guards. (A draw behind our own guard is exempt.)
      if (delivered < 2 && before.friendlyGuards === 0) c.value -= 0.75;
      const buried = sim.stones.some((g) => g.team === team
        && isFreeGuardZoneStone(g) && Math.abs(g.y - thrown.y) < 0.8 && g.x < thrown.x);
      if (buried) c.value += 0.7;
    }

    if (c.kind === 'freeze' && thrownInHouse) {
      const target = sim.stones.find((s) => s.id === c.targetStoneId);
      const touching = target && !target.removed
        && Math.hypot(target.x - thrown.x, target.y - thrown.y) < 1.05;
      if (touching) {
        c.value += 0.7;
        if (before.oppCounting >= 1) c.value += 0.5;
        if (myStonesLeft <= 3) c.value += 0.5;
        // Freezing onto the second stone of the end ties our stone to
        // theirs before the end has a shape; guards and corner draws
        // come first unless their stone is already buried.
        if (delivered < 4) c.value -= 1.0;
        // Their stone is buried behind a guard: the freeze is the
        // shot, because the take-out lane is closed.
        const targetBuried = stones.some((g) => g.team !== team
          && isFreeGuardZoneStone(g) && target
          && Math.abs(g.y - target.y) < 0.8 && g.x < target.x);
        if (targetBuried) c.value += 0.45;
      }
    }

    if (c.kind === 'takeout') {
      // Hitting a protected guard early only removes our own stone;
      // the rule simulation already shows it, this keeps the skip
      // from even fancying the line.
      if (c.targetWasGuard && delivered < 5) c.value -= 1.0;
      // Peeling their guard once the zone opens, while we count or
      // hold hammer, reopens the house for the big end.
      if (c.targetWasGuard && delivered >= 6
        && (before.myCounting >= 1 || context.hasHammer)) c.value += 0.4;
      // A hit that leaves them still counting two, late, is worse
      // than freezing on and making them earn it.
      if (oppAfter >= 2 && myStonesLeft <= 2) c.value -= 0.5;
    }

    // Blank-end arithmetic, hammer only. Any shot that leaves the
    // house empty on the last stone keeps the hammer; a cheap single
    // gives it away. With two stones left, emptying the house sets
    // the blank up: they must draw in, and we peel again.
    if (context.hasHammer && myStonesLeft === 1) {
      if (endAfter.scoringTeam < 0) c.value += blankValue;
      else if (myAfter === 1) {
        const endsLeft = context.endsLeft ?? 4;
        const scoreDiff = context.scoreDiff ?? 0;
        // A single that wins or ties the last end is not cheap at all.
        c.value += endsLeft <= 1 && scoreDiff >= -1 ? 0.8 : -2.0;
      } else if (myAfter >= 2) c.value += 0.6;
    } else if (context.hasHammer && myStonesLeft === 2
      && endAfter.scoringTeam < 0 && (c.kind === 'blank' || c.kind === 'takeout')) {
      c.value += Math.max(0, blankValue) * 0.9;
    } else if (context.hasHammer && myStonesLeft >= 3
      && endAfter.scoringTeam < 0
      && (c.kind === 'blank' || c.kind === 'takeout')) {
      // Keeping the house clean with stones to play is how a blank is
      // manufactured: peel now, peel their draw, throw through last.
      // The bonus has to rival the swing of drawing in for one, or
      // the skip takes the cheap single every time.
      c.value += Math.max(0, blankValue) * 0.75;
    }
    if (context.hasHammer && myStonesLeft <= 4 && myStonesLeft > 1
      && (context.endsLeft ?? 4) > 1 && blankValue > 0
      && (c.kind === 'draw' || c.kind === 'freeze')) {
      // Shaping the end toward a single with hammer, stones still to
      // play, is how hammer gets given away for almost nothing. A
      // stone of ours in the house also kills the blank outright, so
      // when they count and we do not, drawing in behind them is
      // penalised too — peel and keep the blank alive instead.
      if (myAfter === 1) c.value -= 1.4;
      else if (myAfter === 0 && oppAfter >= 1 && thrownInHouse
        && before.myCounting === 0) c.value -= 0.8;
    }
    if (c.kind === 'blank' && endAfter.scoringTeam === 1 - team) {
      c.value -= 0.8; // the peel missed and the steal is still on
    }
    if (c.kind === 'blank' && endAfter.scoringTeam >= 0) {
      // A "blank" that leaves stones counting is a mislabelled peel;
      // the take-out candidates already cover that shot honestly.
      c.value -= 2.5;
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
    targetX: chosen.targetX, targetY: chosen.targetY, value: chosen.value,
    candidatesConsidered: candidates.length,
  };
}
