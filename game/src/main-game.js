// main-game.js — HOUSE OF STONE, a championship curling game.
// Scenes: menu, match play, tournament bracket, challenges, practice
// drills, achievements and help. Five ways to play share one sheet and
// one physics: Quick Match vs the AI skip, an 8-team Tournament, twelve
// Challenge positions, Practice drills, and 2-player local hot-seat.
// Matches use real curling structure — 8 stones per team per end,
// hammer to the team that did not score, blank ends keep the hammer,
// extra end when tied — with hog-line and free-guard-zone rules live.
// During play a broadcast House Cam inset magnifies the house at all
// times, beside a tactical HUD naming the current shot plan, the
// stones each team has left, and who is counting.

import {
  createFixedStepClock, createRandomKit, createActionInput,
  createVersionedSave, createParticlePool, clamp, STEP_SECONDS,
} from './engine-foundation.js';
import { TEAMS, VENUES, teamById, venueById, venuePaceLabel } from './teams-and-venues.js';
import {
  CHALLENGES, PRACTICE_DRILLS, ACHIEVEMENTS, COMMENTARY,
} from './challenges-and-achievements.js';
import {
  SHEET, createStone, cloneStones, deliverStone, stepStones, allStonesResting,
  simulateShot, scoreEnd, shotRockTeam, isInHouse, isFreeGuardZoneStone,
  distanceToButton, applyHogLineRule, applyFreeGuardZoneRule, stoneSpeed,
} from './stone-physics.js';
import {
  createMatch, nextThrower, recordStoneThrown, closeEnd, classifyShot, SHOT_LABELS,
} from './match-rules.js';
import { chooseAiShot } from './ai-skip.js';
import { createCurlingAudio } from './audio-procedural.js';
import {
  VIEW, SHEET_RECT, TACTICAL_RECT, worldToScreen, screenToWorld, drawSheet,
  drawStone, drawHouseCam, drawSweepers, drawSkipInHouse, drawBrushTrail,
  drawPredictionPath, drawAimMarker, drawPanel, drawButton, roundRectPath,
  drawGhostPath,
} from './render-sheet.js';

// ---------------------------------------------------------------- setup
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const random = createRandomKit(Number(params.get('seed')) || 987654321);
const clock = createFixedStepClock();
const particles = createParticlePool(420);
const audio = createCurlingAudio();

const save = createVersionedSave({
  key: 'house-of-stone-save',
  version: 1,
  defaults: {
    stats: {
      matches: 0, wins: 0, ends: 0, stones: 0, takeouts: 0, draws: 0,
      guards: 0, sweepSeconds: 0, venuesPlayed: [], challengesDone: [],
      achievements: [], drillsFinished: 0,
      // Season league (v3): null until a season is started, then
      // { fixtures, round, results, table } — persisted between visits.
      season: null, seasonsWon: 0,
    },
    settings: {
      teamId: 'granite-foxes', opponentId: 'silent-pebbles',
      venueId: 'kingsway', ends: 4, difficulty: 'medium',
    },
  },
  migrate: (old) => (old && old.data) || {},
});
const saved = save.load();
const stats = saved.stats;
const settings = saved.settings;
// Saves from before v3 have no season fields; add them in place.
if (!('season' in stats)) stats.season = null;
if (!('seasonsWon' in stats)) stats.seasonsWon = 0;
const persist = () => save.store({ stats, settings });

const input = createActionInput({
  ArrowLeft: 'aimLeft', KeyA: 'aimLeft',
  ArrowRight: 'aimRight', KeyD: 'aimRight',
  ArrowUp: 'weightUp', KeyW: 'weightUp',
  ArrowDown: 'weightDown', KeyS: 'weightDown',
  Space: 'action', KeyQ: 'curlLeft', KeyE: 'curlRight',
  KeyR: 'replay', KeyM: 'mute', KeyP: 'pause', Escape: 'pause',
  KeyG: 'ghost',
  Enter: 'confirm',
});

// ------------------------------------------------------------- game state
const S = {
  scene: 'menu', // menu | play | tournament | season | challenges | practice | achievements | help
  time: 0,
  buttons: [],
  pointer: { x: 0, y: 0, down: false },
  toast: null,
  paused: false,
  frozenForScreenshot: false,
  // play session
  mode: 'quick', // quick | tournament | season | challenge | practice | twoplayer
  match: null,
  profiles: [TEAMS[0], TEAMS[1]],
  venue: VENUES[0],
  humanTeams: [true, false],
  stones: [],
  phase: 'aim', // aim | ai-wait | sliding | end-result | match-result | replay | done
  phaseTimer: 0,
  aim: { angle: -0.045, weight: 43, curl: 1 },
  thrownId: null,
  deliveredThisEnd: 0,
  snapshotBefore: null,
  sweepSteps: [],
  stepIndex: 0,
  sweepingNow: false,
  aiPlan: null,
  currentPlan: null, // {kind, label, team} for the tactical HUD
  livePlan: null, // inferred plan while the player is aiming
  trail: [],
  commentary: 'Welcome to the sheet. Call your shot, skip.',
  history: [],
  lastShotReplay: null,
  endSummary: null,
  challenge: null,
  drill: null,
  drillPoints: 0,
  stonesInHand: 0,
  tournament: null,
  matchContext: { trailedBy3: false, scoredEveryEnd: true },
  replayReturn: null,
  // v3 depth: ghost trajectory of the last shot (dashed line left on
  // the ice for the next skip to read), per-team shot statistics for
  // the match, and the ice-wear map (polished lanes that bend a stone
  // a touch more as the match wears the sheet).
  ghostPath: [],
  ghostTeam: 0,
  ghostOn: true,
  shotStats: null,
  iceWear: null,
};

const WEAR_COLS = 52;
const WEAR_ROWS = 18;
function freshIceWear() {
  return { cols: WEAR_COLS, rows: WEAR_ROWS, cells: new Float32Array(WEAR_COLS * WEAR_ROWS) };
}
function wearAt(wx, wy) {
  if (!S.iceWear) return 0;
  const cx = Math.floor((wx / 25.5) * WEAR_COLS);
  const cy = Math.floor(((wy + 4.9) / 9.8) * WEAR_ROWS);
  if (cx < 0 || cx >= WEAR_COLS || cy < 0 || cy >= WEAR_ROWS) return 0;
  return S.iceWear.cells[cy * WEAR_COLS + cx];
}
function addWear(wx, wy, amount) {
  if (!S.iceWear) return;
  const cx = Math.floor((wx / 25.5) * WEAR_COLS);
  const cy = Math.floor(((wy + 4.9) / 9.8) * WEAR_ROWS);
  if (cx < 0 || cx >= WEAR_COLS || cy < 0 || cy >= WEAR_ROWS) return;
  const index = cy * WEAR_COLS + cx;
  S.iceWear.cells[index] = Math.min(2.2, S.iceWear.cells[index] + amount);
}
function freshShotStats() {
  const blank = () => ({
    thrown: 0, draw: 0, guard: 0, freeze: 0, takeout: 0, peel: 0,
    hitRoll: 0, inHouse: 0, countingAfter: 0,
  });
  return [blank(), blank()];
}

const weightToSpeed = (weight) => 4.5 + (weight / 100) * 11;
const speedToWeight = (speed) => clamp(((speed - 4.5) / 11) * 100, 0, 100);

function toast(text) {
  S.toast = { text, until: S.time + 3.4 };
}

function unlockAchievement(id) {
  if (stats.achievements.includes(id)) return;
  stats.achievements.push(id);
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  toast(`Achievement unlocked: ${def ? def.name : id}`);
  persist();
}

function say(category) {
  const lines = COMMENTARY[category];
  if (lines && lines.length) S.commentary = random.pick(lines);
}

// ---------------------------------------------------------- match control
function startMatch({ mode, profileA, profileB, venue, ends, humanTeams }) {
  S.mode = mode;
  S.profiles = [profileA, profileB];
  S.venue = venue;
  S.humanTeams = humanTeams;
  S.match = createMatch({
    teamA: profileA, teamB: profileB, venue, totalEnds: ends,
    hammerTeam: random.chance(0.5) ? 0 : 1,
  });
  S.matchContext = { trailedBy3: false, scoredEveryEnd: true };
  S.ghostPath = [];
  S.shotStats = freshShotStats();
  S.iceWear = freshIceWear();
  if (!stats.venuesPlayed.includes(venue.id)) {
    stats.venuesPlayed.push(venue.id);
    if (stats.venuesPlayed.length >= 4) unlockAchievement('ice-tourist');
  }
  S.scene = 'play';
  S.paused = false;
  beginEnd();
  S.commentary = `${profileA.name} vs ${profileB.name} at ${venue.name}. `
    + `${S.profiles[S.match.hammerTeam].name} hold the hammer.`;
}

function beginEnd() {
  S.stones = [];
  S.trail = [];
  S.history = [];
  S.deliveredThisEnd = 0;
  S.lastShotReplay = null;
  S.endSummary = null;
  S.currentPlan = null;
  S.livePlan = null;
  particles.clear();
  prepareTurn();
}

function currentThrowerTeam() {
  if (S.mode === 'challenge' || S.mode === 'practice') return 0;
  return nextThrower(S.match);
}

function prepareTurn() {
  const team = currentThrowerTeam();
  if (team < 0) return;
  resetAimForTeam(team);
  if (S.humanTeams[team]) {
    S.phase = 'aim';
  } else {
    S.phase = 'ai-wait';
    S.phaseTimer = 0.85;
    S.aiPlan = null;
  }
}

function resetAimForTeam(team) {
  // Default call: a draw to the button, aim offset against the curl.
  S.aim.curl = 1;
  S.aim.angle = -0.052;
  S.aim.weight = speedToWeight(Math.sqrt(2 * S.venue.friction * (SHEET.teeX - SHEET.hackX)));
  void team;
}

const PLAN_LABELS = {
  draw: 'DRAW',
  guard: 'GUARD',
  freeze: 'FREEZE',
  takeout: 'TAKE-OUT',
  'takeout-rollout': 'PEEL',
  'hit-and-roll': 'HIT & ROLL',
  blank: 'BLANK END',
  through: 'THROUGH',
  short: 'SHORT',
  raise: 'RAISE',
};

/**
 * Name the shot the player is currently aiming, from the same physics
 * prediction the dotted line draws: a stone finishing touching theirs
 * is a freeze, a through stone with hammer on the last rock is a
 * blank-end play, and so on. The tactical HUD shows this live, so the
 * plan changes as the aim and weight change.
 */
function inferShotPlan(team, prediction) {
  let kind = classifyShot(S.stones, prediction.stones, prediction.thrownId, team);
  const thrown = prediction.stones.find((s) => s.id === prediction.thrownId);
  if (thrown && isInHouse(thrown)) {
    const touching = prediction.stones.some((s) => s.team !== team
      && isInHouse(s)
      && Math.hypot(s.x - thrown.x, s.y - thrown.y) < 1.0);
    if (touching && kind === 'draw') kind = 'freeze';
  }
  if (kind === 'through' && S.match && S.match.hammerTeam === team
    && S.match.stonesThrown[team] === 7) {
    kind = 'blank';
  }
  return { kind, label: PLAN_LABELS[kind] || kind.toUpperCase(), team };
}

function releaseShot(team, angle, speed, curl, kindLabel) {
  S.snapshotBefore = cloneStones(S.stones);
  const stone = deliverStone(S.stones, team, angle, speed, curl);
  S.thrownId = stone.id;
  // Ghost trajectory starts fresh with every delivery; the finished
  // line stays on the ice for the next skip until the next release.
  S.ghostPath = [{ x: stone.x, y: stone.y }];
  S.ghostTeam = team;
  S.sweepSteps = [];
  S.stepIndex = 0;
  S.deliveredThisEnd += 1;
  S.phase = 'sliding';
  S.pendingKind = kindLabel || null;
  if (kindLabel) {
    S.currentPlan = {
      kind: kindLabel, label: PLAN_LABELS[kindLabel] || kindLabel.toUpperCase(), team,
    };
  } else if (S.livePlan && S.livePlan.team === team) {
    S.currentPlan = S.livePlan;
  }
  audio.release();
  if (team === 0) {
    stats.stones += 1;
    if (stats.stones === 1) unlockAchievement('first-stone');
    if (stats.stones >= 100) unlockAchievement('century');
    persist();
  }
}

function releaseHumanShot() {
  const team = currentThrowerTeam();
  releaseShot(team, S.aim.angle, weightToSpeed(S.aim.weight), S.aim.curl, null);
}

function planAiShot() {
  const team = currentThrowerTeam();
  const profile = S.profiles[team];
  const match = S.match;
  S.aiPlan = chooseAiShot(S.stones, team, S.venue, profile, settings.difficulty, random, {
    lastStone: match.stonesThrown[team] === 7,
    hasHammer: match.hammerTeam === team,
    stonesDelivered: S.deliveredThisEnd,
    scoreDiff: match.score[team] - match.score[1 - team],
    endsLeft: Math.max(0, match.totalEnds - match.endNumber + 1),
    myStonesLeft: 8 - match.stonesThrown[team],
    oppStonesLeft: 8 - match.stonesThrown[1 - team],
    endNumber: match.endNumber,
    totalEnds: match.totalEnds,
  });
  S.currentPlan = {
    kind: S.aiPlan.kind,
    label: PLAN_LABELS[S.aiPlan.kind] || S.aiPlan.kind.toUpperCase(),
    team,
  };
  S.aim.angle = S.aiPlan.angle;
  S.aim.weight = speedToWeight(S.aiPlan.speed);
  S.aim.curl = S.aiPlan.curl;
  S.phase = 'ai-aim';
  S.phaseTimer = 0.75;
}

function aiShouldSweep() {
  if (!S.aiPlan) return false;
  const stone = S.stones.find((s) => s.id === S.thrownId);
  if (!stone || stone.removed) return false;
  if (S.aiPlan.kind === 'takeout' || S.aiPlan.kind === 'blank') return false;
  const stopX = stone.x + (stone.vx * stone.vx) / (2 * S.venue.friction);
  return stopX < S.aiPlan.targetX - 0.25 && stone.x < S.aiPlan.targetX;
}

// ------------------------------------------------------------ shot settle
function settleShot() {
  const team = S.stones.find((s) => s.id === S.thrownId)?.team ?? 0;
  const before = S.snapshotBefore || [];
  const freeGuardFired = applyFreeGuardZoneRule(
    S.stones, before, S.thrownId, S.deliveredThisEnd);
  const thrown = S.stones.find((s) => s.id === S.thrownId);
  const hogFired = thrown ? applyHogLineRule(thrown) : false;

  const kind = classifyShot(before, S.stones, S.thrownId, team);
  S.history.push({
    team, kind,
    label: `${S.profiles[team].short} · ${SHOT_LABELS[kind] || kind}`,
  });
  // Per-team shot statistics for the tactical panel: what each club
  // has actually played this match, and how often it left a stone
  // counting. Recorded for both teams, AI included.
  if (!S.shotStats) S.shotStats = freshShotStats();
  const tally = S.shotStats[team];
  tally.thrown += 1;
  if (kind === 'draw') tally.draw += 1;
  else if (kind === 'guard') tally.guard += 1;
  else if (kind === 'freeze') tally.freeze += 1;
  else if (kind === 'takeout') tally.takeout += 1;
  else if (kind === 'takeout-rollout') tally.peel += 1;
  else if (kind === 'hit-and-roll') tally.hitRoll += 1;
  if (thrown && !thrown.removed && isInHouse(thrown)) tally.inHouse += 1;
  if (scoreEnd(S.stones).scoringTeam === team) tally.countingAfter += 1;
  S.lastShotReplay = {
    before: cloneStones(before),
    after: cloneStones(S.stones),
    shot: {
      team,
      angle: S.aim.angle,
      speed: weightToSpeed(S.aim.weight),
      curl: S.aim.curl,
    },
    sweepSteps: [...S.sweepSteps],
  };
  audio.setSlideSpeed(0);
  audio.setSweeping(false);

  // Career stats + commentary for the player's own stones.
  if (team === 0) {
    if (kind === 'takeout' || kind === 'takeout-rollout') {
      stats.takeouts += 1;
      if (stats.takeouts >= 10) unlockAchievement('takeout-artist');
    }
    if (kind === 'draw') {
      stats.draws += 1;
      if (stats.draws >= 15) unlockAchievement('draw-master');
    }
    if (kind === 'guard') {
      stats.guards += 1;
      if (stats.guards >= 10) unlockAchievement('guardian');
    }
    if (thrown && !thrown.removed && distanceToButton(thrown) < 0.3) {
      unlockAchievement('button-kisser');
    }
    persist();
  }
  if (freeGuardFired) say('freeGuard');
  else if (hogFired) say('hogViolation');
  else if (kind === 'takeout' || kind === 'takeout-rollout') say('takeoutGood');
  else if (kind === 'draw') say('drawGood');
  else if (kind === 'guard') say('guardGood');
  else if (kind === 'through') say('drawLong');
  else if (kind === 'short') say('drawShort');
  else if (kind === 'hit-and-roll') say('takeoutMiss');

  if (S.mode === 'challenge') return settleChallengeShot(kind);
  if (S.mode === 'practice') return settlePracticeShot(kind);

  recordStoneThrown(S.match, team);
  if (nextThrower(S.match) < 0) return finishEnd();
  prepareTurn();
}

function finishEnd() {
  const result = scoreEnd(S.stones);
  const hammerBefore = S.match.hammerTeam;
  const summary = closeEnd(S.match, result);
  S.endSummary = { ...summary, result, hammerBefore };
  S.phase = 'end-result';
  stats.ends += 1;
  if (S.match.score[1] - S.match.score[0] >= 3) S.matchContext.trailedBy3 = true;
  if (!(summary.scoringTeam === 0)) S.matchContext.scoredEveryEnd = false;
  if (summary.scoringTeam === 0 && hammerBefore === 0) unlockAchievement('hammer-time');
  if (summary.steal && summary.scoringTeam === 0) unlockAchievement('the-steal');
  if (summary.blank && hammerBefore === 0) unlockAchievement('blank-keeper');
  if (summary.scoringTeam === 0 && summary.points >= 3) unlockAchievement('big-end');
  if (summary.scoringTeam === 0 && summary.points >= 4) unlockAchievement('four-bagger');
  if (summary.extraEndNext) { unlockAchievement('extra-end'); say('extraEnd'); }
  else if (summary.steal) say('steal');
  else if (summary.points >= 3) say('bigEnd');
  else if (summary.blank) say('blank');
  if (summary.points > 0) audio.scoreChime(summary.points >= 3);
  persist();
}

function continueAfterEnd() {
  if (S.endSummary && S.endSummary.matchOver) {
    finishMatch();
  } else {
    beginEnd();
  }
}

function finishMatch() {
  S.phase = 'match-result';
  const won = S.match.winner === 0;
  stats.matches += 1;
  if (won && S.mode !== 'twoplayer') {
    stats.wins += 1;
    unlockAchievement('first-win');
    if (S.matchContext.trailedBy3) unlockAchievement('comeback');
    if (S.match.score[1] === 0) unlockAchievement('shutout');
    if (S.matchContext.scoredEveryEnd) unlockAchievement('perfect-end');
    if (S.profiles[1].skipSkill >= 90 && settings.difficulty === 'hard') {
      unlockAchievement('giant-killer');
    }
  }
  if (stats.matches >= 10) unlockAchievement('marathon');
  say('matchWin');
  persist();
}

// ------------------------------------------------------- challenge & drill
function startChallenge(challenge) {
  S.mode = 'challenge';
  S.challenge = challenge;
  S.venue = venueById(challenge.venue);
  S.profiles = [teamById(settings.teamId), TEAMS.find((t) => t.id !== settings.teamId)];
  S.humanTeams = [true, false];
  S.stones = challenge.setup.map((s) => createStone(s.team, s.x, s.y));
  S.stonesInHand = challenge.stonesInHand;
  S.deliveredThisEnd = 99; // free-guard rule does not apply to set pieces
  S.shotStats = freshShotStats();
  S.iceWear = freshIceWear();
  S.ghostPath = [];
  S.trail = [];
  S.history = [];
  S.lastShotReplay = null;
  S.scene = 'play';
  S.paused = false;
  S.commentary = `${challenge.name} — ${challenge.goal} ${challenge.hint}`;
  resetAimForTeam(0);
  S.phase = 'aim';
}

function challengeGoalMet() {
  const c = S.challenge;
  const result = scoreEnd(S.stones);
  switch (c.goalType) {
    case 'shot-rock': return result.scoringTeam === 0;
    case 'guard-and-shot':
      return result.scoringTeam === 0
        && S.stones.some((s) => s.team === 0 && isFreeGuardZoneStone(s));
    case 'remove-guards':
      return !S.stones.some((s) => s.team === 1 && isFreeGuardZoneStone(s) && !s.removed)
        && S.stones.filter((s) => s.team === 1 && !s.removed).length
          < c.setup.filter((s) => s.team === 1).length;
    case 'score-at-least':
      return result.scoringTeam === 0 && result.points >= c.target;
    case 'blank':
      return !S.stones.some((s) => isInHouse(s));
    default: return false;
  }
}

function settleChallengeShot() {
  S.stonesInHand -= 1;
  if (S.stonesInHand > 0) {
    resetAimForTeam(0);
    S.phase = 'aim';
    return;
  }
  const met = challengeGoalMet();
  S.phase = 'done';
  S.challengeResult = met;
  if (met) {
    if (!stats.challengesDone.includes(S.challenge.id)) {
      stats.challengesDone.push(S.challenge.id);
    }
    if (stats.challengesDone.length >= 6) unlockAchievement('challenge-ace');
    if (stats.challengesDone.length >= 12) unlockAchievement('challenge-master');
    audio.scoreChime(true);
    persist();
  }
}

function startDrill(drill) {
  S.mode = 'practice';
  S.drill = drill;
  S.venue = venueById(drill.venue);
  S.profiles = [teamById(settings.teamId), TEAMS[5]];
  S.humanTeams = [true, false];
  S.stones = [];
  if (drill.scoring === 'takeout') S.stones.push(createStone(1, SHEET.teeX, 0));
  if (drill.scoring === 'freeze') S.stones.push(createStone(1, 21.6, 0.2));
  if (drill.scoring === 'button' && drill.id === 'curl-school') {
    S.stones.push(createStone(1, 19.0, 0));
  }
  S.drillTargetId = S.stones.length ? S.stones[0].id : null;
  S.stonesInHand = drill.stones;
  S.drillPoints = 0;
  S.deliveredThisEnd = 99;
  S.shotStats = freshShotStats();
  S.iceWear = freshIceWear();
  S.ghostPath = [];
  S.trail = [];
  S.history = [];
  S.lastShotReplay = null;
  S.scene = 'play';
  S.paused = false;
  S.commentary = `${drill.name} — ${drill.goal}`;
  resetAimForTeam(0);
  S.phase = 'aim';
}

function drillShotPoints(kind) {
  const thrown = S.stones.find((s) => s.id === S.thrownId);
  const drill = S.drill;
  if (!thrown || thrown.removed) return 0;
  const dist = distanceToButton(thrown);
  switch (drill.scoring) {
    case 'button':
      return Math.max(0, Math.round(100 - dist * 45));
    case 'guard':
      return isFreeGuardZoneStone(thrown)
        ? Math.max(10, Math.round(100 - Math.abs(thrown.y) * 35)) : 0;
    case 'takeout': {
      const target = S.stones.find((s) => s.id === S.drillTargetId);
      const removed = !target || target.removed || !isInHouse(target);
      return (removed ? 70 : 0) + (isInHouse(thrown) ? 30 : 0);
    }
    case 'freeze': {
      const target = S.stones.find((s) => s.id === S.drillTargetId);
      if (!target) return 0;
      const gap = Math.hypot(thrown.x - target.x, thrown.y - target.y);
      return Math.max(0, Math.round(110 - Math.abs(gap - 0.74) * 90));
    }
    case 'ladder': {
      const wantGuard = (S.drill.stones - S.stonesInHand) % 2 === 0;
      if (wantGuard) return isFreeGuardZoneStone(thrown) ? 80 : 0;
      return Math.max(0, Math.round(100 - dist * 45));
    }
    default: return kind === 'draw' ? 50 : 0;
  }
}

function settlePracticeShot(kind) {
  const points = drillShotPoints(kind);
  S.drillPoints += points;
  S.commentary = `+${points} drill points. ${S.commentary}`;
  S.stonesInHand -= 1;
  // Fresh target for the next repetition where the drill needs one.
  if (S.stonesInHand > 0 && (S.drill.scoring === 'takeout' || S.drill.scoring === 'freeze')) {
    const target = S.stones.find((s) => s.id === S.drillTargetId);
    if (!target || target.removed || !isInHouse(target)) {
      const fresh = createStone(1, SHEET.teeX, 0);
      S.stones.push(fresh);
      S.drillTargetId = fresh.id;
    }
  }
  if (S.stonesInHand > 0) {
    resetAimForTeam(0);
    S.phase = 'aim';
    return;
  }
  S.phase = 'done';
  stats.drillsFinished += 1;
  unlockAchievement('drill-sergeant');
  persist();
}

// -------------------------------------------------------------- tournament
function startTournament() {
  const player = teamById(settings.teamId);
  const others = TEAMS.filter((t) => t.id !== player.id)
    .sort((a, b) => b.skipSkill - a.skipSkill).slice(0, 7);
  const seeds = [player, others[6], others[2], others[4],
    others[1], others[5], others[0], others[3]];
  S.tournament = {
    rounds: [
      [0, 1, 2, 3].map((i) => ({
        a: seeds[i * 2], b: seeds[i * 2 + 1], winner: null, score: null,
      })),
      [0, 1].map(() => ({ a: null, b: null, winner: null, score: null })),
      [{ a: null, b: null, winner: null, score: null }],
    ],
    roundIndex: 0,
    champion: null,
  };
  S.scene = 'tournament';
}

function simulateBracketMatch(match) {
  const skillA = match.a.skipSkill + match.a.leadSkill;
  const skillB = match.b.skipSkill + match.b.leadSkill;
  const aWins = random.next() < 0.5 + (skillA - skillB) / 220;
  const winnerScore = 4 + random.int(0, 4);
  const loserScore = random.int(0, winnerScore - 1);
  match.winner = aWins ? match.a : match.b;
  match.score = aWins ? [winnerScore, loserScore] : [loserScore, winnerScore];
}

function advanceTournament() {
  const t = S.tournament;
  const round = t.rounds[t.roundIndex];
  if (round.some((m) => !m.winner)) return;
  if (t.roundIndex === 2) {
    t.champion = round[0].winner;
    if (t.champion.id === settings.teamId) unlockAchievement('tournament-champ');
    return;
  }
  const next = t.rounds[t.roundIndex + 1];
  next.forEach((match, i) => {
    match.a = round[i * 2].winner;
    match.b = round[i * 2 + 1].winner;
  });
  t.roundIndex += 1;
}

function playTournamentMatch() {
  const t = S.tournament;
  const round = t.rounds[t.roundIndex];
  const mine = round.find((m) => m.a.id === settings.teamId || m.b.id === settings.teamId);
  if (!mine || mine.winner) return;
  const opponent = mine.a.id === settings.teamId ? mine.b : mine.a;
  startMatch({
    mode: 'tournament',
    profileA: teamById(settings.teamId),
    profileB: opponent,
    venue: venueById(settings.venueId),
    ends: 4,
    humanTeams: [true, false],
  });
}

function recordTournamentResult() {
  const t = S.tournament;
  const round = t.rounds[t.roundIndex];
  const mine = round.find((m) => m.a.id === settings.teamId || m.b.id === settings.teamId);
  if (mine && !mine.winner) {
    mine.winner = S.match.winner === 0 ? mine.a.id === settings.teamId ? mine.a : mine.b
      : mine.a.id === settings.teamId ? mine.b : mine.a;
    mine.score = mine.a.id === settings.teamId
      ? [...S.match.score] : [S.match.score[1], S.match.score[0]];
  }
  for (const match of round) {
    if (!match.winner) simulateBracketMatch(match);
  }
  advanceTournament();
  S.scene = 'tournament';
}

// ------------------------------------------------------------------ season
// Season league (v3): eleven fixtures, one against every other club,
// four ends each. The full 12-club table is kept in the versioned
// save, so a season survives between visits. When the player finishes
// a fixture, the other five matches of that round are simulated from
// club ratings, exactly like the tournament bracket's off-sheet games.
function blankSeasonTable() {
  const table = {};
  for (const team of TEAMS) {
    table[team.id] = { p: 0, w: 0, l: 0, pf: 0, pa: 0, pts: 0 };
  }
  return table;
}

function startSeason() {
  const playerId = settings.teamId;
  const opponents = TEAMS.filter((t) => t.id !== playerId)
    .sort((a, b) => a.skipSkill - b.skipSkill)
    .map((t) => t.id);
  stats.season = {
    playerId,
    fixtures: opponents,
    round: 0,
    results: [],
    table: blankSeasonTable(),
    championId: null,
  };
  persist();
  S.scene = 'season';
}

function seasonStandings() {
  const season = stats.season;
  if (!season) return [];
  return TEAMS.map((team) => ({ team, ...season.table[team.id] }))
    .sort((a, b) => b.pts - a.pts
      || (b.pf - b.pa) - (a.pf - a.pa)
      || b.pf - a.pf
      || b.team.skipSkill - a.team.skipSkill);
}

function recordSeasonResult(table, idA, idB, scoreA, scoreB) {
  const a = table[idA];
  const b = table[idB];
  a.p += 1; b.p += 1;
  a.pf += scoreA; a.pa += scoreB;
  b.pf += scoreB; b.pa += scoreA;
  if (scoreA > scoreB) { a.w += 1; b.l += 1; a.pts += 2; }
  else { b.w += 1; a.l += 1; b.pts += 2; }
}

function simulateSeasonRound(season) {
  // The ten clubs not in the player's fixture pair off by rotation.
  const others = TEAMS.map((t) => t.id)
    .filter((id) => id !== season.playerId
      && id !== season.fixtures[season.round - 1]);
  const shift = season.round % Math.max(1, others.length - 1);
  const rotated = others.slice(shift).concat(others.slice(0, shift));
  for (let i = 0; i + 1 < rotated.length; i += 2) {
    const a = teamById(rotated[i]);
    const b = teamById(rotated[i + 1]);
    const skillA = a.skipSkill + a.leadSkill;
    const skillB = b.skipSkill + b.leadSkill;
    const aWins = random.next() < 0.5 + (skillA - skillB) / 220;
    const winnerScore = 4 + random.int(0, 4);
    const loserScore = random.int(0, winnerScore - 1);
    recordSeasonResult(season.table, a.id, b.id,
      aWins ? winnerScore : loserScore,
      aWins ? loserScore : winnerScore);
  }
}

function playSeasonFixture() {
  const season = stats.season;
  if (!season || season.round >= season.fixtures.length) return;
  startMatch({
    mode: 'season',
    profileA: teamById(season.playerId),
    profileB: teamById(season.fixtures[season.round]),
    venue: venueById(settings.venueId),
    ends: 4,
    humanTeams: [true, false],
  });
}

function recordSeasonMatch() {
  const season = stats.season;
  if (!season) { S.scene = 'menu'; return; }
  const opponentId = season.fixtures[season.round];
  recordSeasonResult(season.table, season.playerId, opponentId,
    S.match.score[0], S.match.score[1]);
  season.results.push({
    opponentId, score: [...S.match.score], won: S.match.winner === 0,
  });
  season.round += 1;
  simulateSeasonRound(season);
  if (season.round >= season.fixtures.length) {
    season.championId = seasonStandings()[0].team.id;
    if (season.championId === season.playerId) {
      stats.seasonsWon += 1;
      toast('Season champions! The league table is yours.');
    }
  }
  persist();
  S.scene = 'season';
}

// ------------------------------------------------------------------ replay
function startReplay() {
  if (!S.lastShotReplay || S.phase !== 'aim') return;
  const replay = S.lastShotReplay;
  S.replayReturn = { stones: S.stones, trail: S.trail };
  S.stones = cloneStones(replay.before);
  S.trail = [];
  const stone = deliverStone(
    S.stones, replay.shot.team, replay.shot.angle, replay.shot.speed, replay.shot.curl);
  S.thrownId = stone.id;
  S.stepIndex = 0;
  S.phase = 'replay';
  S.commentary = 'Replay: watch the line and the sweep again.';
}

function finishReplay() {
  if (S.replayReturn) {
    S.stones = S.replayReturn.stones;
    S.trail = S.replayReturn.trail;
    S.replayReturn = null;
  }
  S.phase = 'aim';
}

// ------------------------------------------------------------------ update
function updateStep() {
  S.time += STEP_SECONDS;
  particles.update(STEP_SECONDS);
  for (const mark of S.trail) mark.alpha -= STEP_SECONDS * 0.09;
  S.trail = S.trail.filter((m) => m.alpha > 0);
  if (S.frozenForScreenshot || S.paused) return;

  if (S.scene !== 'play') return;

  if (S.phase === 'ai-wait') {
    S.phaseTimer -= STEP_SECONDS;
    if (S.phaseTimer <= 0) planAiShot();
    return;
  }
  if (S.phase === 'ai-aim') {
    S.phaseTimer -= STEP_SECONDS;
    if (S.phaseTimer <= 0) {
      const team = currentThrowerTeam();
      releaseShot(team, S.aiPlan.angle, S.aiPlan.speed, S.aiPlan.curl, S.aiPlan.kind);
    }
    return;
  }
  if (S.phase === 'aim') {
    if (input.isHeld('aimLeft')) S.aim.angle -= 0.55 * STEP_SECONDS;
    if (input.isHeld('aimRight')) S.aim.angle += 0.55 * STEP_SECONDS;
    if (input.isHeld('weightUp')) S.aim.weight = clamp(S.aim.weight + 26 * STEP_SECONDS, 0, 100);
    if (input.isHeld('weightDown')) S.aim.weight = clamp(S.aim.weight - 26 * STEP_SECONDS, 0, 100);
    S.aim.angle = clamp(S.aim.angle, -0.32, 0.32);
    return;
  }
  if (S.phase === 'sliding' || S.phase === 'replay') {
    const thrown = S.stones.find((s) => s.id === S.thrownId);
    let sweeping = false;
    if (S.phase === 'replay') {
      sweeping = S.lastShotReplay.sweepSteps.includes(S.stepIndex);
    } else if (thrown && S.humanTeams[thrown.team]) {
      sweeping = input.isHeld('action') || S.pointer.sweepHeld;
    } else {
      sweeping = aiShouldSweep();
    }
    S.sweepingNow = sweeping && thrown && stoneSpeed(thrown) > 0;
    if (S.sweepingNow) {
      S.sweepSteps.push(S.stepIndex);
      if (thrown.team === 0 && S.phase === 'sliding') {
        stats.sweepSeconds += STEP_SECONDS;
        if (stats.sweepSeconds >= 30) unlockAchievement('sweeper');
      }
      if (S.stepIndex % 2 === 0) {
        S.trail.push({
          x: thrown.x + thrown.vx * 0.06,
          y: thrown.y + thrown.vy * 0.06,
          angle: Math.atan2(thrown.vy, thrown.vx),
          alpha: 1,
        });
        if (S.trail.length > 280) S.trail.shift();
      }
      // Ice spray off the brushes: fine white particles kicked up
      // either side of the stone while the sweepers work.
      const speedNow = Math.max(0.001, stoneSpeed(thrown));
      const perpX = -thrown.vy / speedNow;
      const perpY = thrown.vx / speedNow;
      for (let i = 0; i < 3; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        particles.spawn(
          thrown.x + thrown.vx * 0.08 + perpX * side * 0.35,
          thrown.y + thrown.vy * 0.08 + perpY * side * 0.35,
          perpX * side * random.range(0.6, 1.6) - thrown.vx * 0.12,
          perpY * side * random.range(0.6, 1.6) - thrown.vy * 0.12,
          random.range(0.3, 0.65), random.range(1.4, 3.0),
          i === 0 ? '#ffffff' : 'rgba(170,220,250,0.95)');
      }
    }
    // Ghost line + ice wear: sample the running stone's path, polish
    // the lane it runs in, and let a well-worn lane bend the stone a
    // touch more with its turn (small, honest, and visible on the
    // wear map). Sweeping polishes faster than a bare running band.
    if (thrown && !thrown.removed && stoneSpeed(thrown) > 0) {
      if (S.stepIndex % 4 === 0 && S.phase === 'sliding') {
        S.ghostPath.push({ x: thrown.x, y: thrown.y });
        if (S.ghostPath.length > 220) S.ghostPath.shift();
      }
      addWear(thrown.x, thrown.y, S.sweepingNow ? 0.012 : 0.005);
      const worn = wearAt(thrown.x, thrown.y);
      if (worn > 0.25) {
        thrown.vy += (thrown.spin || 0) * worn * 0.010 * STEP_SECONDS;
      }
    }
    const events = stepStones(S.stones, STEP_SECONDS, S.venue,
      S.sweepingNow ? S.thrownId : null);
    S.stepIndex += 1;
    for (const event of events) {
      audio.collision(event.impact);
      const hit = S.stones.find((s) => s.id === event.b);
      if (hit) {
        for (let i = 0; i < 10; i++) {
          particles.spawn(hit.x, hit.y,
            random.range(-1.4, 1.4), random.range(-1.4, 1.4),
            random.range(0.25, 0.6), random.range(1.5, 3.2), '#dff2ff');
        }
      }
    }
    if (thrown && S.stepIndex % 5 === 0 && stoneSpeed(thrown) > 2) {
      particles.spawn(thrown.x, thrown.y,
        random.range(-0.4, 0.4), random.range(-0.4, 0.4),
        0.4, 2, 'rgba(190,225,250,0.9)');
    }
    audio.setSlideSpeed(thrown ? stoneSpeed(thrown) : 0);
    audio.setSweeping(S.sweepingNow);
    if (allStonesResting(S.stones)) {
      audio.setSlideSpeed(0);
      audio.setSweeping(false);
      if (S.phase === 'replay') {
        S.phase = 'replay-rest';
        S.phaseTimer = 0.9;
      } else {
        settleShot();
      }
    }
    return;
  }
  if (S.phase === 'replay-rest') {
    S.phaseTimer -= STEP_SECONDS;
    if (S.phaseTimer <= 0) finishReplay();
  }
}

function handlePressedActions() {
  for (const action of input.drainPressed()) {
    if (action === 'mute') {
      audio.toggleMute();
      toast(audio.muted ? 'Sound off' : 'Sound on');
    }
    if (action === 'pause' && S.scene === 'play') S.paused = !S.paused;
    if (S.paused) continue;
    if (action === 'curlLeft' && S.phase === 'aim') S.aim.curl = -1;
    if (action === 'curlRight' && S.phase === 'aim') S.aim.curl = 1;
    if (action === 'replay') startReplay();
    if (action === 'ghost') {
      S.ghostOn = !S.ghostOn;
      toast(S.ghostOn ? 'Ghost line on — last shot stays on the ice'
        : 'Ghost line off');
    }
    if (action === 'action' && S.scene === 'play' && S.phase === 'aim') {
      releaseHumanShot();
    }
    if (action === 'confirm') {
      if (S.phase === 'end-result') continueAfterEnd();
      else if (S.phase === 'match-result') leaveMatchResult();
    }
  }
}

function leaveMatchResult() {
  if (S.mode === 'tournament') recordTournamentResult();
  else if (S.mode === 'season') recordSeasonMatch();
  else S.scene = 'menu';
}

// ------------------------------------------------------------------- input
function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
    y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
  };
}

canvas.addEventListener('pointermove', (event) => {
  const pos = pointerPosition(event);
  S.pointer.x = pos.x;
  S.pointer.y = pos.y;
  if (S.scene === 'play' && S.phase === 'aim' && !S.paused) {
    const world = screenToWorld(pos.x, pos.y);
    if (world.x > SHEET.hackX + 1 && Math.abs(world.y) < SHEET.halfWidth + 1) {
      S.aim.angle = clamp(
        Math.atan2(world.y, world.x - SHEET.hackX), -0.32, 0.32);
      S.aimPoint = world;
    }
  }
  if (S.pointer.weightDrag) {
    S.aim.weight = clamp(((pos.x - 330) / 520) * 100, 0, 100);
  }
});

canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  const pos = pointerPosition(event);
  S.pointer.x = pos.x;
  S.pointer.y = pos.y;
  S.pointer.down = true;
  // Weight meter drag zone (drawn in the bottom panel during aim).
  if (S.scene === 'play' && S.phase === 'aim'
      && pos.x >= 330 && pos.x <= 850 && pos.y >= 548 && pos.y <= 596) {
    S.pointer.weightDrag = true;
    S.aim.weight = clamp(((pos.x - 330) / 520) * 100, 0, 100);
    return;
  }
  for (const button of [...S.buttons].reverse()) {
    if (button.disabled) continue;
    if (pos.x >= button.x && pos.x <= button.x + button.w
        && pos.y >= button.y && pos.y <= button.y + button.h) {
      audio.click();
      if (button.holdAction) {
        S.pointer.sweepHeld = true;
        S.pointer.holdButton = button;
      } else if (button.action) {
        button.action();
      }
      return;
    }
  }
});

function endPointer() {
  S.pointer.down = false;
  S.pointer.weightDrag = false;
  S.pointer.sweepHeld = false;
  S.pointer.holdButton = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (event) => {
  if (S.scene === 'play' && S.phase === 'aim') {
    S.aim.weight = clamp(S.aim.weight - Math.sign(event.deltaY) * 1.6, 0, 100);
    event.preventDefault();
  }
}, { passive: false });

window.addEventListener('keydown', (event) => {
  audio.unlock();
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code)) {
    event.preventDefault();
  }
  input.keyDown(event.code);
});
window.addEventListener('keyup', (event) => input.keyUp(event.code));
window.addEventListener('blur', () => input.releaseAll());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    input.releaseAll();
    if (S.scene === 'play' && S.phase === 'sliding') S.paused = true;
  }
});

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ------------------------------------------------------------------ drawing
function addButton(x, y, w, h, label, action, options = {}) {
  const button = { x, y, w, h, label, action, ...options };
  S.buttons.push(button);
  const hovered = S.pointer.x >= x && S.pointer.x <= x + w
    && S.pointer.y >= y && S.pointer.y <= y + h;
  drawButton(ctx, button, hovered);
  return button;
}

function text(str, x, y, size = 18, colour = '#f4faff', align = 'left', weight = 600) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawToast() {
  if (!S.toast || S.time > S.toast.until) return;
  drawPanel(ctx, 390, 18, 500, 44, 'rgba(146,104,0,0.94)');
  text(S.toast.text, 640, 41, 18, '#fff7e0', 'center', 800);
}

function drawHammerIcon(x, y, colour, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(-0.6);
  ctx.fillStyle = colour;
  roundRectPath(ctx, -4, -4, 30, 8, 3);
  ctx.fill();
  roundRectPath(ctx, 18, -13, 12, 26, 4);
  ctx.fill();
  ctx.restore();
}

function stonesRemainingDots(team, x, y, alignRight) {
  const thrown = S.match ? S.match.stonesThrown[team] : 0;
  for (let i = 0; i < 8; i++) {
    const cx = alignRight ? x - i * 20 : x + i * 20;
    ctx.beginPath();
    ctx.arc(cx, y, 7, 0, Math.PI * 2);
    if (i < 8 - thrown) {
      ctx.fillStyle = S.profiles[team].primary;
      ctx.fill();
      ctx.strokeStyle = '#e2f2ff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(226,242,255,0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
}

function drawPlayHeader() {
  const [a, b] = S.profiles;
  drawPanel(ctx, 36, 6, 470, 66);
  drawPanel(ctx, 774, 6, 470, 66);
  drawPanel(ctx, 518, 6, 244, 66, 'rgba(8,30,48,0.95)');

  ctx.beginPath(); ctx.arc(72, 38, 15, 0, Math.PI * 2);
  ctx.fillStyle = a.primary; ctx.fill();
  ctx.strokeStyle = a.secondary; ctx.lineWidth = 3; ctx.stroke();
  text(a.name, 98, 32, 21, '#ffffff', 'left', 800);
  text(S.mode === 'twoplayer' ? 'Player 1' : 'You', 98, 58, 14, '#bfe3ff');
  text(String(S.match ? S.match.score[0] : 0), 468, 46, 44, '#ffffff', 'right', 900);
  if (S.match) stonesRemainingDots(0, 240, 58, false);

  ctx.beginPath(); ctx.arc(1208, 38, 15, 0, Math.PI * 2);
  ctx.fillStyle = b.primary; ctx.fill();
  ctx.strokeStyle = b.secondary; ctx.lineWidth = 3; ctx.stroke();
  text(b.name, 1182, 32, 21, '#ffffff', 'right', 800);
  text(S.mode === 'twoplayer' ? 'Player 2' : `AI · ${settings.difficulty}`, 1182, 58, 14, '#bfe3ff', 'right');
  text(String(S.match ? S.match.score[1] : 0), 812, 46, 44, '#ffffff', 'left', 900);
  if (S.match) stonesRemainingDots(1, 1040, 58, true);

  if (S.mode === 'challenge') {
    text('CHALLENGE', 640, 30, 17, '#f4b400', 'center', 900);
    text(`${S.stonesInHand} stone${S.stonesInHand === 1 ? '' : 's'} in hand`, 640, 56, 16, '#ffffff', 'center', 700);
  } else if (S.mode === 'practice') {
    text('PRACTICE', 640, 30, 17, '#f4b400', 'center', 900);
    text(`${S.drillPoints} pts · ${S.stonesInHand} left`, 640, 56, 16, '#ffffff', 'center', 700);
  } else {
    const endLabel = S.match.endNumber > S.match.totalEnds
      ? 'EXTRA END' : `END ${S.match.endNumber} / ${S.match.totalEnds}`;
    text(endLabel, 640, 27, 25, '#ffffff', 'center', 900);
    const hammerProfile = S.profiles[S.match.hammerTeam];
    drawHammerIcon(552, 58, '#f4b400');
    text(`HAMMER: ${hammerProfile.short}`, 668, 58, 19, '#f4b400', 'center', 900);
  }
}

/**
 * Tactical HUD under the House Cam: the current shot plan in big type,
 * each team's stones remaining as filled/hollow stone icons, who holds
 * the hammer, and who is counting right now. Always on during play.
 */
function drawTacticalPanel() {
  const rect = TACTICAL_RECT;
  drawPanel(ctx, rect.x, rect.y, rect.w, rect.h, 'rgba(8,26,42,0.96)');
  const plan = (S.phase === 'aim' && S.livePlan) ? S.livePlan : S.currentPlan;
  text('SHOT PLAN', rect.x + 16, rect.y + 20, 13, '#7dd3fc', 'left', 900);
  if (plan) {
    const team = S.profiles[plan.team];
    ctx.beginPath();
    ctx.arc(rect.x + 112, rect.y + 20, 9, 0, Math.PI * 2);
    ctx.fillStyle = team.primary;
    ctx.fill();
    ctx.strokeStyle = team.secondary;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    text(`${team.short} · ${plan.label}`, rect.x + 128, rect.y + 20,
      23, '#ffffff', 'left', 900);
  } else {
    text('—', rect.x + 128, rect.y + 20, 23, '#94a3b8', 'left', 900);
  }

  const endNow = scoreEnd(S.stones);
  [0, 1].forEach((teamIndex) => {
    const rowY = rect.y + 50 + teamIndex * 27;
    const profile = S.profiles[teamIndex];
    ctx.beginPath();
    ctx.arc(rect.x + 22, rowY, 8, 0, Math.PI * 2);
    ctx.fillStyle = profile.primary;
    ctx.fill();
    ctx.strokeStyle = profile.secondary;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(profile.short, rect.x + 38, rowY, 16, '#ffffff', 'left', 900);
    // Stones remaining: filled mini-stones, hollow once thrown.
    let remaining;
    if (S.match) remaining = 8 - S.match.stonesThrown[teamIndex];
    else if (teamIndex === 0) remaining = S.stonesInHand;
    else remaining = S.stones.filter((s) => s.team === 1 && !s.removed).length;
    const total = S.match ? 8 : Math.max(remaining, 1);
    for (let i = 0; i < total; i++) {
      const cx = rect.x + 92 + i * 19;
      ctx.beginPath();
      ctx.arc(cx, rowY, 7, 0, Math.PI * 2);
      if (i < remaining) {
        ctx.fillStyle = profile.primary;
        ctx.fill();
        ctx.strokeStyle = '#e2f2ff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, rowY, 3, 0, Math.PI * 2);
        ctx.fillStyle = profile.secondary;
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(226,242,255,0.35)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    if (S.match && S.match.hammerTeam === teamIndex) {
      drawHammerIcon(rect.x + 250, rowY, '#f4b400', 0.62);
    }
    if (endNow.scoringTeam === teamIndex) {
      text(`+${endNow.points}`, rect.x + rect.w - 12, rowY,
        19, '#f4b400', 'right', 900);
    }
  });
  // Team shot statistics (v3): draws/guards/take-outs played and how
  // often each club left a stone counting, plus the ghost-line state.
  const tally = S.shotStats || freshShotStats();
  const pct = (t) => (t.thrown
    ? Math.round((t.countingAfter / t.thrown) * 100) : 0);
  text(`SHOTS D/G/T  ${S.profiles[0].short} ${tally[0].draw}/${tally[0].guard}/`
    + `${tally[0].takeout + tally[0].peel} · ${S.profiles[1].short} `
    + `${tally[1].draw}/${tally[1].guard}/${tally[1].takeout + tally[1].peel}`
    + ` · count ${pct(tally[0])}%/${pct(tally[1])}%`,
  rect.x + 16, rect.y + 104, 12.5, '#bfe3ff', 'left', 700);
  text(S.phase === 'sliding'
    ? 'GHOST: recording this shot line…'
    : S.ghostOn && S.ghostPath.length > 1
      ? `GHOST: ${S.profiles[S.ghostTeam].short} last shot on the ice · G toggles`
      : 'GHOST: press G to show the last shot line',
  rect.x + 16, rect.y + 122, 12, '#8fb8d8', 'left', 700);
}

// Zones calibrated to the physics: a guard stops around weight 37,
// a draw to the button around 44, hack weight reaches the back line.
const WEIGHT_ZONES = [
  { upTo: 40, label: 'GUARD', colour: '#38bdf8' },
  { upTo: 52, label: 'DRAW', colour: '#4ade80' },
  { upTo: 62, label: 'HACK', colour: '#facc15' },
  { upTo: 82, label: 'TAKE-OUT', colour: '#fb923c' },
  { upTo: 100, label: 'PEEL', colour: '#f87171' },
];

function drawWeightMeter() {
  const x = 330; const y = 556; const w = 520; const h = 34;
  text('WEIGHT', x, y - 16, 14, '#bfe3ff', 'left', 800);
  const speed = weightToSpeed(S.aim.weight);
  text(`${speed.toFixed(1)} m/s`, x + w, y - 16, 14, '#ffffff', 'right', 800);
  let start = 0;
  for (const zone of WEIGHT_ZONES) {
    const zx = x + (start / 100) * w;
    const zw = ((zone.upTo - start) / 100) * w;
    ctx.fillStyle = zone.colour;
    ctx.globalAlpha = 0.82;
    ctx.fillRect(zx, y, zw, h);
    ctx.globalAlpha = 1;
    text(zone.label, zx + zw / 2, y + h / 2, 12, '#0b1c2c', 'center', 900);
    start = zone.upTo;
  }
  const markerX = x + (S.aim.weight / 100) * w;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(markerX, y - 8);
  ctx.lineTo(markerX - 8, y - 20);
  ctx.lineTo(markerX + 8, y - 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(markerX - 2, y - 4, 4, h + 8);
}

function drawBottomPanel() {
  drawPanel(ctx, 36, 508, 1208, 200);
  // Commentary booth
  text('COMMENTARY', 60, 532, 13, '#7dd3fc', 'left', 900);
  wrapText(S.commentary, 60, 556, 250, 18, 3);
  // Recent shots
  text('THIS END', 60, 632, 13, '#7dd3fc', 'left', 900);
  S.history.slice(-3).forEach((entry, i) => {
    text(entry.label, 60, 656 + i * 20, 15, '#dbeafe');
  });
  if (!S.history.length) text('No stones yet', 60, 656, 15, '#94a3b8');

  const thrower = currentThrowerTeam();
  if (S.phase === 'aim' || S.phase === 'ai-aim' || S.phase === 'ai-wait') {
    drawWeightMeter();
    text(S.phase === 'aim'
      ? `${S.profiles[thrower].name} to throw — aim · weight · Q/E curl`
      : `${S.profiles[thrower].name} skip is calling the shot…`,
    590, 526, 16, '#ffffff', 'center', 700);
    if (S.phase === 'aim') {
      addButton(330, 608, 250, 52,
        S.aim.curl > 0 ? 'CURL: LOW SIDE ↷' : 'CURL: HIGH SIDE ↺',
        () => { S.aim.curl *= -1; },
        { sublabel: 'Q / E or tap to flip the turn' });
      addButton(600, 608, 250, 52, 'REPLAY LAST', startReplay,
        { disabled: !S.lastShotReplay, sublabel: 'R — watch it again' });
      addButton(884, 540, 336, 76, 'RELEASE STONE', releaseHumanShot,
        { colour: '#c1121f', sublabel: 'Space — then HOLD to sweep' });
      addButton(884, 628, 160, 44, S.paused ? 'RESUME' : 'PAUSE',
        () => { S.paused = !S.paused; });
      addButton(1060, 628, 160, 44, audio.muted ? 'SOUND ON' : 'MUTE',
        () => audio.toggleMute());
    }
  } else if (S.phase === 'sliding' || S.phase === 'replay') {
    const thrown = S.stones.find((s) => s.id === S.thrownId);
    const speed = thrown ? stoneSpeed(thrown) : 0;
    text(S.phase === 'replay' ? 'REPLAYING LAST SHOT'
      : S.sweepingNow ? 'SWEEP! SWEEP! SWEEP!' : 'Stone sliding…',
    590, 530, 24, S.sweepingNow ? '#f4b400' : '#ffffff', 'center', 900);
    drawWeightMeter();
    text(`Stone speed ${speed.toFixed(1)} m/s — sweeping holds the line and adds distance`,
      590, 624, 16, '#bfe3ff', 'center');
    if (S.phase === 'sliding' && thrown && S.humanTeams[thrown.team]) {
      addButton(884, 540, 336, 90,
        S.sweepingNow ? 'SWEEPING!' : 'HOLD TO SWEEP', null,
        { holdAction: true, colour: S.sweepingNow ? '#b45309' : '#1d6fb8',
          sublabel: 'or hold Space' });
    }
  } else {
    text('End complete — see the scoreboard.', 590, 560, 18, '#ffffff', 'center', 700);
  }
  text(`${S.venue.name}, ${S.venue.city} · ${venuePaceLabel(S.venue)} ice · ${S.venue.note}`,
    640, 692, 14, '#8fb8d8', 'center');
}

function wrapText(str, x, y, maxWidth, size, maxLines) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => {
    text(l, x, y + i * (size + 5), size, '#f4faff');
  });
}

function drawEndScoreTable(x, y) {
  if (!S.match) return;
  const ends = S.match.endScores;
  const cellW = 44;
  text('END', x, y, 13, '#7dd3fc', 'left', 900);
  ends.forEach((e, i) => text(String(e.end), x + 90 + i * cellW, y, 14, '#dbeafe', 'center', 800));
  text('TOT', x + 90 + ends.length * cellW, y, 13, '#f4b400', 'center', 900);
  [0, 1].forEach((team) => {
    const rowY = y + 30 + team * 32;
    ctx.beginPath(); ctx.arc(x + 8, rowY, 8, 0, Math.PI * 2);
    ctx.fillStyle = S.profiles[team].primary; ctx.fill();
    text(S.profiles[team].short, x + 22, rowY, 15, '#ffffff', 'left', 800);
    ends.forEach((e, i) => {
      const scored = e.scoringTeam === team;
      text(scored ? String(e.points) : '·', x + 90 + i * cellW, rowY, 16,
        scored ? '#f4b400' : '#64748b', 'center', 900);
    });
    text(String(S.match.score[team]), x + 90 + ends.length * cellW, rowY, 18,
      '#ffffff', 'center', 900);
  });
}

function drawOverlays() {
  if (S.paused) {
    ctx.fillStyle = 'rgba(4,12,20,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawPanel(ctx, 440, 220, 400, 280);
    text('PAUSED', 640, 268, 36, '#ffffff', 'center', 900);
    addButton(520, 306, 240, 54, 'RESUME', () => { S.paused = false; });
    addButton(520, 372, 240, 54, 'QUIT TO MENU', () => {
      S.paused = false;
      S.scene = 'menu';
    });
    return;
  }
  if (S.phase === 'end-result' && S.endSummary) {
    const s = S.endSummary;
    ctx.fillStyle = 'rgba(4,12,20,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawPanel(ctx, 330, 150, 620, 360);
    const title = s.blank ? `END ${s.end} — BLANK`
      : `${S.profiles[s.scoringTeam].name} SCORE ${s.points}`;
    text(title, 640, 196, 34, '#ffffff', 'center', 900);
    text(s.blank
      ? 'No score. The hammer stays where it is.'
      : s.steal ? 'A steal — points without the hammer!'
        : 'Points with the hammer, as drawn up.',
    640, 234, 18, '#bfe3ff', 'center');
    drawEndScoreTable(400, 282);
    text(s.matchOver ? 'That decides the match.'
      : s.extraEndNext ? 'Tied — extra end coming up!'
        : `Hammer next end: ${S.profiles[S.match.hammerTeam].name}`,
    640, 408, 18, '#f4b400', 'center', 800);
    addButton(500, 436, 280, 56,
      s.matchOver ? 'FINAL RESULT' : s.extraEndNext ? 'PLAY EXTRA END' : 'NEXT END',
      continueAfterEnd, { colour: '#c1121f' });
  }
  if (S.phase === 'match-result') {
    ctx.fillStyle = 'rgba(4,12,20,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawPanel(ctx, 300, 140, 680, 400);
    const winner = S.profiles[S.match.winner];
    text(`${winner.name} WIN`, 640, 196, 40, '#ffffff', 'center', 900);
    text(`${S.match.score[0]} — ${S.match.score[1]}`, 640, 248, 44, '#f4b400', 'center', 900);
    drawEndScoreTable(380, 302);
    text(S.commentary, 640, 432, 17, '#bfe3ff', 'center');
    addButton(500, 462, 280, 56,
      S.mode === 'tournament' ? 'BACK TO BRACKET'
        : S.mode === 'season' ? 'BACK TO LEAGUE TABLE' : 'BACK TO MENU',
      leaveMatchResult, { colour: '#c1121f' });
  }
  if (S.phase === 'done' && S.mode === 'challenge') {
    ctx.fillStyle = 'rgba(4,12,20,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawPanel(ctx, 340, 190, 600, 320);
    text(S.challengeResult ? 'CHALLENGE COMPLETE!' : 'NOT THIS TIME',
      640, 248, 36, S.challengeResult ? '#4ade80' : '#f87171', 'center', 900);
    text(S.challenge.goal, 640, 296, 19, '#ffffff', 'center', 700);
    text(`${stats.challengesDone.length} / 12 challenges complete`,
      640, 334, 17, '#bfe3ff', 'center');
    addButton(420, 372, 200, 54, 'TRY AGAIN', () => startChallenge(S.challenge));
    addButton(660, 372, 200, 54, 'ALL CHALLENGES',
      () => { S.scene = 'challenges'; }, { colour: '#1d6fb8' });
  }
  if (S.phase === 'done' && S.mode === 'practice') {
    ctx.fillStyle = 'rgba(4,12,20,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    drawPanel(ctx, 340, 190, 600, 320);
    text('DRILL COMPLETE', 640, 248, 36, '#ffffff', 'center', 900);
    text(`${S.drill.name}: ${S.drillPoints} points`, 640, 300, 24, '#f4b400', 'center', 800);
    text(S.drillPoints >= 560 ? 'Championship touch.'
      : S.drillPoints >= 360 ? 'Solid club form. Keep sweeping.'
        : 'The ice is honest. Run it again.',
    640, 342, 17, '#bfe3ff', 'center');
    addButton(420, 386, 200, 54, 'RUN AGAIN', () => startDrill(S.drill));
    addButton(660, 386, 200, 54, 'ALL DRILLS',
      () => { S.scene = 'practice'; }, { colour: '#1d6fb8' });
  }
}

function drawPlayScene() {
  drawSheet(ctx, S.venue, { wear: S.iceWear });
  if (S.ghostOn && S.phase !== 'sliding') {
    drawGhostPath(ctx, S.ghostPath, S.profiles[S.ghostTeam].primary);
  }
  drawBrushTrail(ctx, S.trail);
  const thrower = currentThrowerTeam();
  if ((S.phase === 'aim' || S.phase === 'ai-aim') && thrower >= 0) {
    const prediction = simulateShot(S.stones, {
      team: thrower, angle: S.aim.angle,
      speed: weightToSpeed(S.aim.weight), curl: S.aim.curl,
    }, S.venue);
    drawPredictionPath(ctx, prediction.path);
    if (S.phase === 'aim') S.livePlan = inferShotPlan(thrower, prediction);
    const aimPoint = S.aimPoint || { x: SHEET.teeX, y: 0 };
    drawAimMarker(ctx, aimPoint, S.profiles[thrower].primary);
    // Ghost stone in the hack, ready to deliver
    drawStone(ctx, { x: SHEET.hackX, y: 0, angle: S.aim.curl * 0.6, removed: false },
      S.profiles[thrower]);
  }
  drawSkipInHouse(ctx, S.profiles[thrower >= 0 ? thrower : 0], S.time);
  const endNow = scoreEnd(S.stones);
  for (const stone of S.stones) {
    drawStone(ctx, stone, S.profiles[stone.team], {
      counting: endNow.countingIds.includes(stone.id),
      shotRock: endNow.closestId === stone.id && S.phase === 'aim',
      time: S.time,
    });
  }
  if (S.phase === 'sliding' || S.phase === 'replay') {
    const thrown = S.stones.find((s) => s.id === S.thrownId);
    if (thrown) {
      drawSweepers(ctx, thrown, S.profiles[thrown.team], S.sweepingNow, S.time);
    }
  }
  particles.forEachAlive((p, lifeRatio) => {
    const s = worldToScreen(p.x, p.y);
    ctx.beginPath();
    ctx.arc(s.x, s.y, p.size, 0, Math.PI * 2);
    ctx.fillStyle = p.colour;
    ctx.globalAlpha = lifeRatio;
    ctx.fill();
    ctx.globalAlpha = 1;
  });
  drawPlayHeader();
  drawBottomPanel();
  // Broadcast rail: zoomed house inset + tactical HUD, always on.
  drawHouseCam(ctx, S.stones, S.profiles, {
    trail: S.trail,
    countingIds: endNow.countingIds,
    closestId: endNow.closestId,
    countingTeam: endNow.scoringTeam,
    countingPoints: endNow.points,
    showShotLabel: S.phase === 'aim' || S.phase === 'ai-aim',
    time: S.time,
  });
  drawTacticalPanel();
  drawOverlays();
}

// ------------------------------------------------------------- menu scenes
function cycleSetting(key, list, currentId) {
  const index = list.findIndex((item) => item.id === currentId);
  settings[key] = list[(index + 1) % list.length].id;
  persist();
}

function drawMenuScene() {
  const venue = venueById(settings.venueId);
  drawSheet(ctx, venue);
  ctx.fillStyle = 'rgba(5,16,27,0.9)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Decorative stones resting in the house behind the title
  drawStone(ctx, { x: 21.4, y: 0.3, angle: 0.7, removed: false }, teamById(settings.teamId));
  drawStone(ctx, { x: 20.7, y: -0.9, angle: 2.1, removed: false }, teamById(settings.opponentId));
  drawStone(ctx, { x: 19.5, y: 0.1, angle: 1.2, removed: false }, teamById(settings.teamId));

  text('HOUSE OF STONE', 64, 74, 58, '#ffffff', 'left', 900);
  text('Championship curling — draws, guards, take-outs and the hammer.',
    66, 118, 19, '#bfe3ff');
  drawHammerIcon(600, 66, '#f4b400');

  const modes = [
    ['QUICK MATCH', 'vs the AI skip', () => startMatch({
      mode: 'quick',
      profileA: teamById(settings.teamId),
      profileB: teamById(settings.opponentId),
      venue, ends: settings.ends, humanTeams: [true, false],
    })],
    ['TOURNAMENT', '8 teams · quarter, semi, final', startTournament],
    ['SEASON LEAGUE', stats.season && !stats.season.championId
      ? `round ${stats.season.round + 1} of 11 · table saved`
      : '11 fixtures · 12-club table · saved',
    () => { S.scene = 'season'; }],
    ['CHALLENGES', `12 set-piece ends · ${stats.challengesDone.length} done`,
      () => { S.scene = 'challenges'; }],
    ['PRACTICE DRILLS', '6 drills for weight and line',
      () => { S.scene = 'practice'; }],
    ['2-PLAYER LOCAL', 'hot-seat, same sheet', () => startMatch({
      mode: 'twoplayer',
      profileA: teamById(settings.teamId),
      profileB: teamById(settings.opponentId),
      venue, ends: settings.ends, humanTeams: [true, true],
    })],
  ];
  modes.forEach(([label, sub, action], i) => {
    addButton(64, 148 + i * 76, 400, 64, label, action,
      { sublabel: sub, colour: i === 0 ? '#c1121f' : undefined });
  });
  addButton(64, 612, 192, 48, 'ACHIEVEMENTS', () => { S.scene = 'achievements'; });
  addButton(272, 612, 192, 48, 'HOW TO PLAY', () => { S.scene = 'help'; });

  // Setup panel
  drawPanel(ctx, 512, 152, 704, 492);
  text('MATCH SETUP', 544, 188, 20, '#7dd3fc', 'left', 900);
  const yourTeam = teamById(settings.teamId);
  const opponent = teamById(settings.opponentId);
  const rows = [
    ['Your team', `${yourTeam.name} (${yourTeam.city})`,
      `Skip ${yourTeam.skipSkill} · Lead ${yourTeam.leadSkill} · ${yourTeam.style}`,
      () => cycleSetting('teamId', TEAMS, settings.teamId)],
    ['Opponent', `${opponent.name} (${opponent.city})`,
      `Skip ${opponent.skipSkill} · Lead ${opponent.leadSkill} · ${opponent.style}`,
      () => cycleSetting('opponentId', TEAMS, settings.opponentId)],
    ['Rink', `${venue.name} (${venue.city})`,
      `${venuePaceLabel(venue)} ice · ${venue.note}`,
      () => cycleSetting('venueId', VENUES, settings.venueId)],
    ['Ends', `${settings.ends} ends`, 'Hammer swaps on a score; blank keeps it.',
      () => {
        const options = [2, 4, 6, 8, 10];
        settings.ends = options[(options.indexOf(settings.ends) + 1) % options.length];
        persist();
      }],
    ['AI difficulty', settings.difficulty.toUpperCase(),
      'The skip reads the house and plans every shot.',
      () => {
        const options = ['easy', 'medium', 'hard'];
        settings.difficulty = options[(options.indexOf(settings.difficulty) + 1) % 3];
        persist();
      }],
  ];
  rows.forEach(([label, value, note, action], i) => {
    const y = 208 + i * 82;
    text(label.toUpperCase(), 544, y, 13, '#7dd3fc', 'left', 900);
    addButton(544, y + 10, 640, 42, `${value}  ▸`, action);
    text(note, 544, y + 64, 13, '#8fb8d8');
  });
  text(`Career: ${stats.matches} matches · ${stats.wins} wins · ${stats.stones} stones · `
    + `${stats.takeouts} take-outs · ${stats.achievements.length}/24 achievements`,
  544, 624, 15, '#dbeafe');
}

function drawTournamentScene() {
  drawSheet(ctx, venueById(settings.venueId));
  ctx.fillStyle = 'rgba(5,16,27,0.9)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text('TOURNAMENT', 64, 62, 44, '#ffffff', 'left', 900);
  text('Eight clubs, one house. Win three matches to lift the stone.',
    66, 104, 18, '#bfe3ff');
  const t = S.tournament;
  const roundNames = ['QUARTER-FINALS', 'SEMI-FINALS', 'FINAL'];
  const colX = [64, 500, 936];
  t.rounds.forEach((round, r) => {
    text(roundNames[r], colX[r], 152, 17, '#f4b400', 'left', 900);
    round.forEach((match, i) => {
      const y = 182 + i * (r === 0 ? 112 : r === 1 ? 224 : 448) + (r === 1 ? 56 : r === 2 ? 168 : 0);
      drawPanel(ctx, colX[r], y, 300, 96);
      const lineFor = (team, score, isWinner, rowY) => {
        if (!team) {
          text('To be decided', colX[r] + 18, rowY, 17, '#64748b');
          return;
        }
        ctx.beginPath(); ctx.arc(colX[r] + 24, rowY, 10, 0, Math.PI * 2);
        ctx.fillStyle = team.primary; ctx.fill();
        text(team.name + (team.id === settings.teamId ? ' (you)' : ''),
          colX[r] + 44, rowY, 17, isWinner ? '#4ade80' : '#ffffff', 'left', isWinner ? 900 : 600);
        if (score !== null && score !== undefined) {
          text(String(score), colX[r] + 278, rowY, 20, '#f4b400', 'right', 900);
        }
      };
      lineFor(match.a, match.score ? match.score[0] : null,
        match.winner && match.a && match.winner.id === match.a.id, y + 28);
      lineFor(match.b, match.score ? match.score[1] : null,
        match.winner && match.b && match.winner.id === match.b.id, y + 66);
    });
  });
  if (t.champion) {
    text(t.champion.id === settings.teamId
      ? 'CHAMPIONS! The house is yours.'
      : `${t.champion.name} take the title.`,
    640, 640, 30, '#f4b400', 'center', 900);
    addButton(500, 664, 280, 48, 'BACK TO MENU', () => { S.scene = 'menu'; });
  } else {
    const mine = t.rounds[t.roundIndex].find(
      (m) => (m.a && m.a.id === settings.teamId) || (m.b && m.b.id === settings.teamId));
    if (mine && !mine.winner) {
      const opponent = mine.a.id === settings.teamId ? mine.b : mine.a;
      addButton(430, 636, 420, 60, `PLAY ${roundNames[t.roundIndex].slice(0, -1)} vs ${opponent.name}`,
        playTournamentMatch, { colour: '#c1121f' });
    } else {
      text('Your run ends here. The bracket plays on without you.',
        640, 650, 19, '#f87171', 'center', 800);
      addButton(500, 672, 280, 44, 'BACK TO MENU', () => { S.scene = 'menu'; });
    }
  }
  addButton(64, 664, 180, 48, 'MENU', () => { S.scene = 'menu'; });
}

function drawSeasonScene() {
  drawSheet(ctx, venueById(settings.venueId));
  ctx.fillStyle = 'rgba(5,16,27,0.92)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text('SEASON LEAGUE', 64, 56, 42, '#ffffff', 'left', 900);
  const season = stats.season;
  if (!season) {
    text('Eleven fixtures — one against every other club, four ends each.',
      66, 100, 19, '#bfe3ff');
    text('The 12-club table is saved between visits. Two points a win; '
      + 'the other five matches each round are played off-sheet.',
    66, 128, 17, '#8fb8d8');
    addButton(64, 168, 420, 64, `START SEASON AS ${teamById(settings.teamId).name.toUpperCase()}`,
      startSeason, { colour: '#c1121f', sublabel: 'fixtures ordered weakest to strongest' });
    addButton(64, 648, 200, 50, 'BACK', () => { S.scene = 'menu'; });
    return;
  }
  const player = teamById(season.playerId);
  const finished = season.round >= season.fixtures.length;
  text(finished
    ? `Season complete — ${teamById(season.championId).name} are champions.`
    : `Round ${season.round + 1} of ${season.fixtures.length} · `
      + `${player.name} (you) · table saved automatically`,
  66, 98, 18, '#bfe3ff');
  // League table, left.
  drawPanel(ctx, 64, 126, 640, 470);
  const cols = [['#', 88], ['CLUB', 128], ['P', 430], ['W', 472],
    ['L', 514], ['PF', 556], ['PA', 600], ['PTS', 652]];
  cols.forEach(([label, x]) => text(label, x, 152, 14, '#7dd3fc',
    label === 'CLUB' ? 'left' : 'center', 900));
  seasonStandings().forEach((row, i) => {
    const y = 186 + i * 34;
    const isPlayer = row.team.id === season.playerId;
    if (isPlayer) {
      roundRectPath(ctx, 76, y - 15, 616, 30, 8);
      ctx.fillStyle = 'rgba(193,18,31,0.35)';
      ctx.fill();
    }
    text(String(i + 1), 88, y, 16, i === 0 ? '#f4b400' : '#dbeafe', 'center', 900);
    ctx.beginPath(); ctx.arc(112, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = row.team.primary; ctx.fill();
    text(row.team.name + (isPlayer ? ' (you)' : ''), 128, y, 17,
      '#ffffff', 'left', isPlayer ? 900 : 600);
    text(String(row.p), 430, y, 16, '#dbeafe', 'center', 700);
    text(String(row.w), 472, y, 16, '#4ade80', 'center', 700);
    text(String(row.l), 514, y, 16, '#f87171', 'center', 700);
    text(String(row.pf), 556, y, 16, '#dbeafe', 'center', 700);
    text(String(row.pa), 600, y, 16, '#dbeafe', 'center', 700);
    text(String(row.pts), 652, y, 18, '#f4b400', 'center', 900);
  });
  // Fixtures and results, right.
  drawPanel(ctx, 728, 126, 488, 470);
  text('YOUR FIXTURES', 756, 152, 15, '#7dd3fc', 'left', 900);
  season.fixtures.forEach((opponentId, i) => {
    const y = 186 + i * 34;
    const result = season.results[i];
    const opponent = teamById(opponentId);
    text(`R${i + 1}`, 756, y, 14, '#8fb8d8', 'left', 800);
    ctx.beginPath(); ctx.arc(796, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = opponent.primary; ctx.fill();
    text(opponent.name, 812, y, 16,
      result ? (result.won ? '#4ade80' : '#f87171') : '#ffffff',
      'left', i === season.round ? 900 : 600);
    text(result ? `${result.score[0]}–${result.score[1]} ${result.won ? 'W' : 'L'}`
      : i === season.round ? 'NEXT' : '—',
    1188, y, 15, result ? '#f4b400' : '#7dd3fc', 'right', 900);
  });
  if (finished) {
    text(season.championId === season.playerId
      ? 'CHAMPIONS! Start a new season to defend it.'
      : `${teamById(season.championId).name} take the league.`,
    640, 628, 24, '#f4b400', 'center', 900);
    addButton(430, 656, 420, 52, 'START NEW SEASON', startSeason,
      { colour: '#c1121f' });
  } else {
    const next = teamById(season.fixtures[season.round]);
    addButton(430, 624, 420, 60,
      `PLAY ROUND ${season.round + 1} vs ${next.name.toUpperCase()}`,
      playSeasonFixture,
      { colour: '#c1121f', sublabel: '4 ends · winner takes 2 points' });
  }
  addButton(64, 640, 180, 52, 'MENU', () => { S.scene = 'menu'; });
  if (!finished && season.round > 0) {
    addButton(1036, 640, 180, 52, 'RESTART', startSeason);
  }
}

function drawChallengeListScene() {
  drawSheet(ctx, venueById(settings.venueId));
  ctx.fillStyle = 'rgba(5,16,27,0.9)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text('CHALLENGES', 64, 60, 42, '#ffffff', 'left', 900);
  text('Frozen positions, one clear target. Free-guard rule rests here.',
    66, 100, 18, '#bfe3ff');
  CHALLENGES.forEach((challenge, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const done = stats.challengesDone.includes(challenge.id);
    addButton(64 + col * 392, 140 + row * 122, 372, 106,
      `${done ? '✓ ' : ''}${challenge.name}`,
      () => startChallenge(challenge),
      { sublabel: challenge.goal, colour: done ? '#14532d' : undefined });
  });
  addButton(64, 648, 200, 50, 'BACK', () => { S.scene = 'menu'; });
}

function drawPracticeListScene() {
  drawSheet(ctx, venueById(settings.venueId));
  ctx.fillStyle = 'rgba(5,16,27,0.9)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text('PRACTICE DRILLS', 64, 60, 42, '#ffffff', 'left', 900);
  text('Eight stones each. Weight, line and touch — scored honestly.',
    66, 100, 18, '#bfe3ff');
  PRACTICE_DRILLS.forEach((drill, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    addButton(64 + col * 592, 150 + row * 140, 572, 122,
      drill.name, () => startDrill(drill),
      { sublabel: drill.goal });
  });
  addButton(64, 648, 200, 50, 'BACK', () => { S.scene = 'menu'; });
}

function drawAchievementsScene() {
  drawSheet(ctx, venueById(settings.venueId));
  ctx.fillStyle = 'rgba(5,16,27,0.9)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text('ACHIEVEMENTS & CAREER', 64, 58, 40, '#ffffff', 'left', 900);
  text(`${stats.matches} matches · ${stats.wins} wins · ${stats.ends} ends · `
    + `${stats.stones} stones · ${stats.takeouts} take-outs · ${stats.draws} draws · `
    + `${stats.guards} guards · ${Math.round(stats.sweepSeconds)}s sweeping`,
  66, 98, 17, '#bfe3ff');
  ACHIEVEMENTS.forEach((achievement, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 64 + col * 592;
    const y = 132 + row * 44;
    const unlocked = stats.achievements.includes(achievement.id);
    drawPanel(ctx, x, y, 572, 38,
      unlocked ? 'rgba(20,83,45,0.9)' : 'rgba(10,24,38,0.75)');
    text(unlocked ? '★' : '☆', x + 24, y + 19, 20,
      unlocked ? '#f4b400' : '#64748b', 'center', 900);
    text(achievement.name, x + 48, y + 19, 17,
      unlocked ? '#ffffff' : '#94a3b8', 'left', 800);
    text(achievement.desc, x + 240, y + 19, 14,
      unlocked ? '#dbeafe' : '#64748b');
  });
  addButton(64, 664, 200, 46, 'BACK', () => { S.scene = 'menu'; });
}

function drawHelpScene() {
  drawSheet(ctx, venueById(settings.venueId));
  ctx.fillStyle = 'rgba(5,16,27,0.9)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text('HOW TO PLAY', 64, 60, 42, '#ffffff', 'left', 900);
  const lines = [
    ['Aim', 'Move the mouse over the sheet — the dotted line predicts the stone, curl included.'],
    ['Weight', 'Mouse wheel or ↑/↓ (or drag the meter). Guard < Draw < Hack < Take-out < Peel.'],
    ['Curl', 'Q / E flips the turn. The stone bends more as it slows — aim off to allow for it.'],
    ['Release', 'Space or the red button. Then HOLD Space (or the SWEEP button) to sweep:'],
    ['', 'sweeping makes the stone run farther and hold a straighter line.'],
    ['Scoring', 'Closest stone to the button scores; one point per stone closer than theirs.'],
    ['Hammer', 'Last stone of the end. Score and you give it up; blank and you keep it.'],
    ['Rules', 'Stones short of the hog line untouched come off. Guards in the free-guard'],
    ['', 'zone cannot be removed by the first five stones — the shooter comes off instead.'],
    ['Keys', 'R replay · G ghost line · P/Esc pause · M mute · Enter continue.'],
    ['House Cam', 'The zoomed house inset and shot-plan HUD stay on screen all match:'],
    ['', 'counting stones ringed in gold, guard zone shaded, plan named live.'],
    ['Ghost', 'The dashed line is the last shot\'s real path — read the ice from it.'],
    ['Season', '11 fixtures, 12-club table saved between visits, 2 points a win.'],
    ['Ice wear', 'Lanes polish as stones run and bend a touch more late in a match.'],
  ];
  lines.forEach(([label, body], i) => {
    const y = 118 + i * 36;
    if (label) text(label.toUpperCase(), 64, y, 16, '#f4b400', 'left', 900);
    text(body, 220, y, 18, '#e2f2ff');
  });
  addButton(64, 628, 240, 54, 'BACK TO MENU', () => { S.scene = 'menu'; },
    { colour: '#c1121f' });
}

// ------------------------------------------------------- screenshot states
// Deterministic scenes for the entry screenshots (?shot=cover etc.).
// These are real game states, frozen mid-action, not mock-ups.
function setupScreenshotState(kind) {
  S.frozenForScreenshot = true;
  if (kind === 'menu') {
    S.scene = 'menu';
    return;
  }
  if (kind === 'season') {
    // Mid-season: five rounds played, player second, table tight.
    startSeason();
    const season = stats.season;
    const playerId = season.playerId;
    const scripted = [
      [6, 2, true], [5, 4, true], [3, 5, false], [7, 3, true], [4, 4, true],
    ];
    scripted.forEach(([pf, pa, won], i) => {
      const opponentId = season.fixtures[i];
      const score = won ? [Math.max(pf, pa + 1), Math.min(pf, pa)] : [pf, pa];
      recordSeasonResult(season.table, playerId, opponentId, score[0], score[1]);
      season.results.push({ opponentId, score, won });
      season.round = i + 1;
      simulateSeasonRound(season);
    });
    S.scene = 'season';
    return;
  }
  if (kind === 'tournament') {
    startTournament();
    const t = S.tournament;
    // Player won the quarter-final; other results are in.
    t.rounds[0].forEach((match, i) => {
      if (i === 0) {
        match.winner = match.a;
        match.score = [6, 3];
      } else {
        simulateBracketMatch(match);
      }
    });
    advanceTournament();
    S.scene = 'tournament';
    return;
  }
  // cover + tactical + end: a live end, both teams in the house and
  // guarding, brush trail down, House Cam and tactical HUD on show.
  S.mode = 'quick';
  S.profiles = [teamById('granite-foxes'), teamById('frost-harbour')];
  S.venue = venueById('kingsway');
  S.humanTeams = [true, false];
  S.match = createMatch({
    teamA: S.profiles[0], teamB: S.profiles[1], venue: S.venue,
    totalEnds: 8, hammerTeam: 0,
  });
  S.match.endNumber = 6;
  S.match.score = [4, 3];
  S.match.endScores = [
    { end: 1, scoringTeam: 0, points: 2, hammerTeam: 0 },
    { end: 2, scoringTeam: 1, points: 1, hammerTeam: 1 },
    { end: 3, scoringTeam: 0, points: 1, hammerTeam: 0 },
    { end: 4, scoringTeam: 1, points: 2, hammerTeam: 1 },
    { end: 5, scoringTeam: 0, points: 1, hammerTeam: 0 },
  ];
  S.match.stonesThrown = [5, 6];
  S.stones = [
    createStone(0, 18.95, 0.15), // centre guard
    createStone(1, 19.3, -1.15), // corner guard
    createStone(0, 19.6, 1.5), // corner guard, other side
    createStone(1, 18.4, 0.95), // long guard
    createStone(0, 21.15, 0.55), // in the house, second shot
    createStone(1, 21.75, -0.35), // shot rock for now
    createStone(0, 22.35, 1.0),
    createStone(1, 20.55, 1.35),
    createStone(1, 22.7, -1.15),
    createStone(1, 20.2, -0.55),
    createStone(0, 22.9, 0.15),
  ];
  S.stones.forEach((stone, i) => { stone.angle = 0.6 + i * 0.83; });
  S.history = [
    { team: 0, kind: 'guard', label: 'FOX · Guard' },
    { team: 1, kind: 'freeze', label: 'FRH · Freeze' },
    { team: 0, kind: 'draw', label: 'FOX · Draw' },
  ];
  S.shotStats = [
    { thrown: 5, draw: 2, guard: 2, freeze: 0, takeout: 1, peel: 0, hitRoll: 0, inHouse: 3, countingAfter: 3 },
    { thrown: 6, draw: 2, guard: 2, freeze: 1, takeout: 1, peel: 0, hitRoll: 0, inHouse: 4, countingAfter: 3 },
  ];
  S.iceWear = freshIceWear();
  for (let i = 0; i < 90; i++) {
    addWear(4 + i * 0.2, Math.sin(i * 0.16) * 0.55, 0.16);
    addWear(6 + i * 0.17, 0.8 + Math.cos(i * 0.13) * 0.4, 0.10);
  }
  S.ghostPath = [];
  for (let i = 0; i <= 40; i++) {
    S.ghostPath.push({
      x: 2.4 + i * 0.47,
      y: -0.95 + i * 0.028 + Math.sin(i * 0.22) * 0.10,
    });
  }
  S.ghostTeam = 1;
  S.scene = 'play';
  if (kind === 'cover') {
    // The selling moment: a draw at full slide just short of the
    // house, sweepers working either side, brush trail behind it,
    // shot rock blue and the score 4–3 in the sixth with hammer.
    const sliding = createStone(0, 18.55, -0.48);
    sliding.vx = 5.3;
    sliding.vy = 0.30;
    sliding.spin = 1;
    sliding.angle = 0.9;
    S.stones.push(sliding);
    S.thrownId = sliding.id;
    S.phase = 'sliding';
    S.sweepingNow = true;
    S.trail = [];
    for (let i = 0; i < 34; i++) {
      S.trail.push({
        x: 18.37 - i * 0.42,
        y: -0.48 - i * 0.016 + Math.sin(i * 0.7) * 0.05,
        angle: 0.04,
        alpha: 1 - i / 38,
      });
    }
    S.currentPlan = { kind: 'draw', label: 'DRAW', team: 0 };
    S.commentary = 'Drawn around the guard — sweepers are on it, line looks true.';
  } else if (kind === 'tactical') {
    // Mid-end decision: laying another guard in front of the house,
    // prediction dotted, shot plan named live in the tactical HUD.
    S.phase = 'aim';
    S.aim.angle = -0.045;
    S.aim.weight = 36;
    S.aim.curl = 1;
    S.aimPoint = { x: 18.2, y: 0.25 };
    S.trail = [];
    for (let i = 0; i < 20; i++) {
      S.trail.push({
        x: 19.1 - i * 0.42,
        y: 0.62 - i * 0.012 + Math.sin(i * 0.7) * 0.04,
        angle: 0.03,
        alpha: 0.85 - i / 30,
      });
    }
    S.commentary = 'Another guard in front — protect the house and make them come around.';
  } else {
    // end result
    const result = scoreEnd(S.stones);
    S.match.hammerTeam = 1;
    S.endSummary = {
      end: 6, scoringTeam: result.scoringTeam, points: result.points,
      blank: false, steal: false, matchOver: false, extraEndNext: false,
      result, hammerBefore: 1,
    };
    S.match.endScores.push(
      { end: 6, scoringTeam: result.scoringTeam, points: result.points, hammerTeam: 1 });
    if (result.scoringTeam >= 0) S.match.score[result.scoringTeam] += result.points;
    S.match.hammerTeam = 1 - result.scoringTeam;
    S.currentPlan = { kind: 'freeze', label: 'FREEZE', team: 1 };
    S.phase = 'end-result';
    S.commentary = 'Measured twice. The house decides.';
  }
}

// -------------------------------------------------------------------- boot
function draw() {
  S.buttons = [];
  if (S.scene === 'menu') drawMenuScene();
  else if (S.scene === 'play') drawPlayScene();
  else if (S.scene === 'tournament') drawTournamentScene();
  else if (S.scene === 'season') drawSeasonScene();
  else if (S.scene === 'challenges') drawChallengeListScene();
  else if (S.scene === 'practice') drawPracticeListScene();
  else if (S.scene === 'achievements') drawAchievementsScene();
  else if (S.scene === 'help') drawHelpScene();
  drawToast();
}

let lastTimestamp = performance.now();
function frame(now) {
  const frameSeconds = (now - lastTimestamp) / 1000;
  lastTimestamp = now;
  handlePressedActions();
  const steps = clock.advance(frameSeconds);
  for (let i = 0; i < steps; i++) updateStep();
  draw();
  requestAnimationFrame(frame);
}

if (shotMode) setupScreenshotState(shotMode);
requestAnimationFrame(frame);

// Small handle for automated playtesting (same actions a player can take).
window.__houseOfStone = {
  state: () => ({
    scene: S.scene, phase: S.phase, mode: S.mode,
    score: S.match ? [...S.match.score] : null,
    end: S.match ? S.match.endNumber : null,
    stonesInPlay: S.stones.filter((s) => !s.removed).length,
    thrower: S.scene === 'play' ? currentThrowerTeam() : null,
    commentary: S.commentary,
    paused: S.paused,
    ghostPoints: S.ghostPath.length,
    shotStats: S.shotStats,
    season: stats.season ? {
      round: stats.season.round,
      fixtures: stats.season.fixtures.length,
      championId: stats.season.championId,
      leader: seasonStandings()[0]?.team.id || null,
    } : null,
  }),
  startSeason: () => startSeason(),
  playSeasonFixture: () => playSeasonFixture(),
  togglePause: () => { S.paused = !S.paused; },
  leaveMatchResult: () => leaveMatchResult(),
  startQuickMatch: (ends = 2) => startMatch({
    mode: 'quick', profileA: teamById(settings.teamId),
    profileB: teamById(settings.opponentId),
    venue: venueById(settings.venueId), ends, humanTeams: [true, false],
  }),
  setAim: (angle, weight, curl) => {
    S.aim.angle = angle; S.aim.weight = weight; S.aim.curl = curl;
  },
  release: () => { if (S.phase === 'aim') releaseHumanShot(); },
  setSweep: (on) => { S.pointer.sweepHeld = on; },
  continueAfterEnd: () => { if (S.phase === 'end-result') continueAfterEnd(); },
};
