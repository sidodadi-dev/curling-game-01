// challenges-and-achievements.js — twelve set-piece ends, six practice
// drills, twenty-four achievements and the commentary booth.
// A challenge is a frozen position: stones already on the sheet, a small
// number of stones in hand, and one clear target. Coordinates use the
// stone-physics sheet (tee at x=21.5, y=0). Team 0 is always the player.

export const CHALLENGES = [
  { id: 'first-draw', name: '1 · First Draw', stonesInHand: 2, venue: 'kingsway',
    goal: 'Finish with shot rock in the house.', goalType: 'shot-rock',
    setup: [{ team: 1, x: 20.6, y: 1.1 }],
    hint: 'Draw weight, a touch of curl, and trust the dotted line.' },
  { id: 'guard-the-door', name: '2 · Guard the Door', stonesInHand: 2, venue: 'foundry',
    goal: 'End with a guard in front AND shot rock.', goalType: 'guard-and-shot',
    setup: [{ team: 1, x: 22.3, y: -0.9 }],
    hint: 'First stone short of the house, second stone behind it.' },
  { id: 'the-peel', name: '3 · The Peel', stonesInHand: 1, venue: 'old-mill',
    goal: 'Remove the red guard from play.', goalType: 'remove-guards',
    setup: [{ team: 1, x: 18.9, y: 0.1 }, { team: 1, x: 21.5, y: 0.2 }],
    hint: 'Hit weight straight through it. Heavy ice forgives nothing.' },
  { id: 'freeze-frame', name: '4 · Freeze Frame', stonesInHand: 2, venue: 'aurora-hall',
    goal: 'Freeze onto their shot stone and steal shot rock.', goalType: 'shot-rock',
    setup: [{ team: 1, x: 21.4, y: 0.15 }, { team: 1, x: 19.2, y: -0.95 }],
    hint: 'Come in soft and lean on their stone — or draw around the guard.' },
  { id: 'double-trouble', name: '5 · Double Trouble', stonesInHand: 2, venue: 'kingsway',
    goal: 'Score 2 or more.', goalType: 'score-at-least', target: 2,
    setup: [{ team: 1, x: 22.6, y: 1.2 }, { team: 0, x: 20.9, y: -0.6 }],
    hint: 'You already count one. The second stone makes the end.' },
  { id: 'the-blank', name: '6 · Keep the Hammer', stonesInHand: 1, venue: 'northlight',
    goal: 'Blank the end: no stone of either team in the house.', goalType: 'blank',
    setup: [{ team: 1, x: 21.6, y: -0.4 }],
    hint: 'One hit, clean house, hammer stays yours next end.' },
  { id: 'raise-the-roof', name: '7 · Raise the Roof', stonesInHand: 2, venue: 'glasshouse',
    goal: 'Promote your guard into shot rock.', goalType: 'shot-rock',
    setup: [{ team: 0, x: 19.0, y: 0.05 }, { team: 1, x: 21.7, y: 0.5 }],
    hint: 'Strike your own guard square and ride it into the rings.' },
  { id: 'corner-pocket', name: '8 · Corner Pocket', stonesInHand: 2, venue: 'kingsway',
    goal: 'Score 2 or more from the wings.', goalType: 'score-at-least', target: 2,
    setup: [{ team: 1, x: 21.5, y: 0.1 }, { team: 0, x: 20.4, y: 1.5 }, { team: 0, x: 20.4, y: -1.5 }],
    hint: 'Remove the middle stone and both wings count.' },
  { id: 'the-steal', name: '9 · Steal the End', stonesInHand: 1, venue: 'aurora-hall',
    goal: 'Steal: finish scoring without the hammer stone.', goalType: 'score-at-least', target: 1,
    setup: [{ team: 1, x: 19.3, y: -1.3 }, { team: 1, x: 22.4, y: 1.0 }, { team: 0, x: 21.9, y: -0.5 }],
    hint: 'Their last stone is coming. Bury yours where it cannot be hit.' },
  { id: 'triple-threat', name: '10 · Triple Threat', stonesInHand: 2, venue: 'glasshouse',
    goal: 'Score 3 or more.', goalType: 'score-at-least', target: 3,
    setup: [{ team: 0, x: 21.0, y: 0.7 }, { team: 0, x: 22.1, y: -0.8 }, { team: 1, x: 23.2, y: 1.4 }],
    hint: 'Two counting already. Guard the house or add a third.' },
  { id: 'through-the-port', name: '11 · Through the Port', stonesInHand: 1, venue: 'northlight',
    goal: 'Thread the port and take shot rock.', goalType: 'shot-rock',
    setup: [{ team: 1, x: 19.2, y: 0.95 }, { team: 1, x: 19.2, y: -0.95 }, { team: 1, x: 21.6, y: 0.3 }],
    hint: 'The gap is a stone and a half wide. Weight is everything.' },
  { id: 'championship-point', name: '12 · Championship Point', stonesInHand: 1, venue: 'kingsway',
    goal: 'Score 2 with the last stone to win the title.', goalType: 'score-at-least', target: 2,
    setup: [{ team: 1, x: 21.5, y: 0.05 }, { team: 0, x: 20.7, y: -1.0 }, { team: 0, x: 22.4, y: 0.9 }, { team: 1, x: 19.0, y: 0.6 }],
    hint: 'Hit their shot stone and stay. The arena holds its breath.' },
];

export const PRACTICE_DRILLS = [
  { id: 'draw-to-button', name: 'Draw to the Button', stones: 8, venue: 'kingsway',
    goal: '8 draws. Points shrink with distance from the button.', scoring: 'button' },
  { id: 'guard-line', name: 'Guard Line', stones: 8, venue: 'foundry',
    goal: 'Stop each stone in the guard zone, centre line.', scoring: 'guard' },
  { id: 'takeout-alley', name: 'Take-out Alley', stones: 8, venue: 'old-mill',
    goal: 'A target stone waits on the button. Remove it, stay in the house.', scoring: 'takeout' },
  { id: 'freeze-touch', name: 'Freeze Touch', stones: 8, venue: 'aurora-hall',
    goal: 'Stop touching the target stone without moving it far.', scoring: 'freeze' },
  { id: 'weight-ladder', name: 'Weight Ladder', stones: 8, venue: 'glasshouse',
    goal: 'Alternate: guard, draw, guard, draw. Feel the weight change.', scoring: 'ladder' },
  { id: 'curl-school', name: 'Curl School', stones: 8, venue: 'glasshouse',
    goal: 'Draw around the guard to the button on swingy ice.', scoring: 'button' },
];

export const ACHIEVEMENTS = [
  { id: 'first-stone', name: 'First Stone', desc: 'Deliver your first stone.' },
  { id: 'first-win', name: 'First Win', desc: 'Win a match.' },
  { id: 'hammer-time', name: 'Hammer Time', desc: 'Score with the hammer in an end.' },
  { id: 'the-steal', name: 'The Steal', desc: 'Score an end without the hammer.' },
  { id: 'blank-keeper', name: 'Blank Keeper', desc: 'Blank an end to keep the hammer.' },
  { id: 'big-end', name: 'Big End', desc: 'Score 3 or more in one end.' },
  { id: 'four-bagger', name: 'Four-Bagger', desc: 'Score 4 or more in one end.' },
  { id: 'takeout-artist', name: 'Take-out Artist', desc: 'Remove 10 opponent stones.' },
  { id: 'draw-master', name: 'Draw Master', desc: 'Land 15 draws in the house.' },
  { id: 'button-kisser', name: 'Button Kisser', desc: 'Stop a stone within a whisker of the button.' },
  { id: 'guardian', name: 'Guardian', desc: 'Place 10 guards in the free-guard zone.' },
  { id: 'sweeper', name: 'Sweeper', desc: 'Sweep for 30 seconds in total.' },
  { id: 'extra-end', name: 'Extra End', desc: 'Play an extra end.' },
  { id: 'comeback', name: 'Comeback', desc: 'Win after trailing by 3 or more.' },
  { id: 'shutout', name: 'Shutout', desc: 'Win a match without conceding a point.' },
  { id: 'tournament-champ', name: 'Champion', desc: 'Win the 8-team tournament.' },
  { id: 'challenge-ace', name: 'Challenge Ace', desc: 'Complete 6 challenges.' },
  { id: 'challenge-master', name: 'Challenge Master', desc: 'Complete all 12 challenges.' },
  { id: 'drill-sergeant', name: 'Drill Sergeant', desc: 'Finish a practice drill.' },
  { id: 'century', name: 'Century', desc: 'Deliver 100 stones in your career.' },
  { id: 'marathon', name: 'Marathon', desc: 'Play 10 matches.' },
  { id: 'ice-tourist', name: 'Ice Tourist', desc: 'Play on 4 different rinks.' },
  { id: 'giant-killer', name: 'Giant Killer', desc: 'Beat a team rated 90+ on Hard.' },
  { id: 'perfect-end', name: 'Perfect End', desc: 'Score in every end of a match.' },
];

// The commentary booth: lines keyed by what just happened. The game picks
// one at random (seeded) so no two ends sound the same.
export const COMMENTARY = {
  drawGood: [
    'Beautiful weight — that stone parks itself in the rings.',
    'Drawn to the button like it was on a string.',
    'Soft hands, softer ice. That is a textbook draw.',
    'The skip nods. That is exactly where it was called.',
    'It curls, it settles, it counts. Lovely touch.',
    'Feather weight, granite heart. Shot rock changes hands.',
  ],
  drawShort: [
    'Heavy ice wins that one — it dies before the house.',
    'Just short. The sweepers gave it everything.',
    'That needed another foot of weight.',
    'It comes up light and the guard zone swallows it.',
  ],
  drawLong: [
    'Too much weight — through the house it goes.',
    'That one had somewhere else to be.',
    'Long and gone. The back line is unforgiving.',
    'A draw with take-out ambitions. It sails away.',
  ],
  takeoutGood: [
    'CRACK! Clean take-out, shooter stays.',
    'That is how you clear a house. Granite on granite.',
    'Hit and stick — the crowd loves that sound.',
    'Removed with authority. The end turns on that shot.',
    'Perfect line, perfect weight. Their stone is history.',
  ],
  takeoutMiss: [
    'Thin clip — both stones wander off.',
    'It grazes past. The house breathes again.',
    'A whisper of contact, and nothing changes.',
    'That needed to be a touch fuller on the nose.',
  ],
  guardGood: [
    'A guard on the centre line. Now the house has a door.',
    'Planted in front — come and get it, if you can.',
    'That guard will be trouble for the rest of the end.',
    'Textbook corner guard. The plan is taking shape.',
  ],
  steal: [
    'A steal! Points without the hammer — that stings.',
    'They take the end the hard way. Momentum shifts.',
    'Stolen point. The hammer team stares at the ice.',
  ],
  bigEnd: [
    'A crooked number goes up! That end breaks the match open.',
    'Three on the board — the bench is on its feet.',
    'That is a big end in any league on Earth.',
  ],
  blank: [
    'Blank end. Hammer stays, tension rises.',
    'Nothing counts, everything matters next end.',
    'A deliberate blank — chess on ice.',
  ],
  hogViolation: [
    'Hog-line violation! It never crossed, so it comes off.',
    'Short of the hog line untouched — removed by rule.',
  ],
  freeGuard: [
    'Free-guard zone! The guard is restored, the shooter removed.',
    'You cannot peel that guard yet — the rulebook says so.',
  ],
  matchWin: [
    'Handshakes all round. What a match of curling.',
    'The house belongs to them tonight.',
  ],
  extraEnd: [
    'Tied! We go to an extra end — winner takes all.',
    'An extra end. One stone could decide everything.',
  ],
};

export function commentaryLineCount() {
  return Object.values(COMMENTARY).reduce((sum, lines) => sum + lines.length, 0);
}
