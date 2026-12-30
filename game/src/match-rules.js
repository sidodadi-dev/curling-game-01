// match-rules.js — ends, hammer, turn order and the scoreboard.
// Pure state transitions, no physics and no drawing: the browser game and
// the headless AI-vs-AI bot drive matches through these same functions.
//
// Real curling order: the team without hammer throws first, teams
// alternate, and the hammer team throws the last stone of the end.
// Eight stones per team. Score and you give up the hammer; blank the
// end and the hammer stays where it is. Tied after the last end means
// an extra end, hammer to the team that did not score last.

export const STONES_PER_TEAM_PER_END = 8;

export function createMatch({ teamA, teamB, venue, totalEnds, hammerTeam = 1 }) {
  return {
    teamA, teamB, venue,
    totalEnds,
    endNumber: 1,
    hammerTeam,
    score: [0, 0],
    endScores: [], // {end, scoringTeam, points, hammerTeam}
    stonesThrown: [0, 0],
    finished: false,
    winner: -1,
    extraEndPlayed: false,
  };
}

/** Whose stone is next, or -1 when the end is complete. */
export function nextThrower(match) {
  const [a, b] = match.stonesThrown;
  if (a >= STONES_PER_TEAM_PER_END && b >= STONES_PER_TEAM_PER_END) return -1;
  const first = 1 - match.hammerTeam;
  // The non-hammer team leads each pair of stones.
  if (match.stonesThrown[first] <= match.stonesThrown[match.hammerTeam]) return first;
  return match.hammerTeam;
}

export const stonesRemainingFor = (match, team) =>
  STONES_PER_TEAM_PER_END - match.stonesThrown[team];

export function recordStoneThrown(match, team) {
  match.stonesThrown[team] += 1;
}

/**
 * Close an end with the scoreEnd() result from stone-physics.
 * Updates score, hammer and end number; decides the match or calls
 * for an extra end. Returns a summary the UI can announce.
 */
export function closeEnd(match, endResult) {
  const { scoringTeam, points } = endResult;
  const wasExtraEnd = match.endNumber > match.totalEnds;
  match.endScores.push({
    end: match.endNumber,
    scoringTeam,
    points,
    hammerTeam: match.hammerTeam,
  });
  if (scoringTeam >= 0) {
    match.score[scoringTeam] += points;
    // Scoring hands the hammer over; a blank end keeps it.
    match.hammerTeam = 1 - scoringTeam;
  }
  const summary = {
    end: match.endNumber,
    scoringTeam,
    points,
    blank: scoringTeam < 0,
    steal: scoringTeam >= 0 && scoringTeam !== match.endScores[match.endScores.length - 1].hammerTeam,
    matchOver: false,
    extraEndNext: false,
  };
  const endsDone = match.endNumber >= match.totalEnds;
  if (endsDone && match.score[0] !== match.score[1]) {
    match.finished = true;
    match.winner = match.score[0] > match.score[1] ? 0 : 1;
    summary.matchOver = true;
  } else if (endsDone && match.score[0] === match.score[1]) {
    // Extra end: hammer belongs to the team that did not score last,
    // which the update above already arranged (or kept, on a blank).
    match.extraEndPlayed = true;
    summary.extraEndNext = true;
    if (wasExtraEnd && scoringTeam < 0) summary.extraEndNext = true;
  }
  match.endNumber += 1;
  match.stonesThrown = [0, 0];
  return summary;
}

/** Classify a delivered shot for history, stats and commentary. */
export function classifyShot(before, after, thrownId, team) {
  const thrown = after.find((s) => s.id === thrownId);
  const removedOpponent = before.filter((b) => b.team !== team && !b.removed)
    .some((b) => {
      const now = after.find((s) => s.id === b.id);
      return now && now.removed;
    });
  const movedOpponent = before.filter((b) => b.team !== team && !b.removed)
    .some((b) => {
      const now = after.find((s) => s.id === b.id);
      return now && Math.hypot(now.x - b.x, now.y - b.y) > 0.8;
    });
  if (!thrown || thrown.removed) {
    return removedOpponent ? 'takeout-rollout' : 'through';
  }
  const inHouse = Math.hypot(thrown.x - 21.5, thrown.y) <= 2.26;
  const guardZone = thrown.x > 17 && thrown.x < 21.5 && !inHouse;
  if (removedOpponent || movedOpponent) return inHouse ? 'takeout' : 'hit-and-roll';
  if (inHouse) return 'draw';
  if (guardZone) return 'guard';
  return 'short';
}

export const SHOT_LABELS = {
  draw: 'Draw',
  guard: 'Guard',
  takeout: 'Take-out',
  'takeout-rollout': 'Take-out (roll out)',
  'hit-and-roll': 'Hit & roll',
  through: 'Through the house',
  short: 'Short',
  freeze: 'Freeze',
  raise: 'Raise',
};
