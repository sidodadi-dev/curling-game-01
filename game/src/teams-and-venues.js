// teams-and-venues.js — the fictional league: twelve clubs and six rinks.
// Teams differ in colours, skip/lead skill and temperament (aggression
// pushes the AI toward take-outs, patience toward guards and draws).
// Venues differ in ice: friction, curl strength and pace feed straight
// into stone-physics, so the same weight stops in a different place and
// the same turn bends more or less depending on where you play.

export const TEAMS = [
  { id: 'granite-foxes', name: 'Granite Foxes', short: 'FOX', city: 'Kirkwall',
    primary: '#e4572e', secondary: '#f2a03d', skipSkill: 88, leadSkill: 82,
    aggression: 0.72, style: 'Fearless hitters who chase the big end.' },
  { id: 'frost-harbour', name: 'Frost Harbour', short: 'FRH', city: 'Tromsø',
    primary: '#1d6fb8', secondary: '#9fd8f0', skipSkill: 91, leadSkill: 85,
    aggression: 0.38, style: 'Patient draw artists; guards first, always.' },
  { id: 'iron-birches', name: 'Iron Birches', short: 'IRB', city: 'Kuopio',
    primary: '#2e7d4f', secondary: '#b7e4c7', skipSkill: 84, leadSkill: 88,
    aggression: 0.5, style: 'Balanced and stubborn; rarely beat themselves.' },
  { id: 'velvet-comets', name: 'Velvet Comets', short: 'VEL', city: 'Sapporo',
    primary: '#7b2d8b', secondary: '#e0aaff', skipSkill: 86, leadSkill: 79,
    aggression: 0.81, style: 'Show-stone specialists, allergic to blank ends.' },
  { id: 'harbour-lights', name: 'Harbour Lights', short: 'HBL', city: 'Halifax',
    primary: '#f4b400', secondary: '#5f4636', skipSkill: 80, leadSkill: 84,
    aggression: 0.55, style: 'Old-school rink rats with a heavy peel.' },
  { id: 'silent-pebbles', name: 'Silent Pebbles', short: 'SIL', city: 'Bern',
    primary: '#37474f', secondary: '#eceff1', skipSkill: 93, leadSkill: 90,
    aggression: 0.3, style: 'The quiet dynasty. Precision over noise.' },
  { id: 'copper-wolves', name: 'Copper Wolves', short: 'COP', city: 'Flin Flon',
    primary: '#b87333', secondary: '#3e2723', skipSkill: 78, leadSkill: 76,
    aggression: 0.88, style: 'Hit everything that moves. Then hit it again.' },
  { id: 'aurora-stones', name: 'Aurora Stones', short: 'AUR', city: 'Reykjavík',
    primary: '#00a896', secondary: '#f0f3bd', skipSkill: 85, leadSkill: 81,
    aggression: 0.46, style: 'Feather draws under northern lights.' },
  { id: 'brick-owls', name: 'Brick Owls', short: 'OWL', city: 'Duluth',
    primary: '#8d6e63', secondary: '#d7ccc8', skipSkill: 76, leadSkill: 80,
    aggression: 0.62, style: 'Night-league grinders; ugly wins count double.' },
  { id: 'crimson-tides', name: 'Crimson Tides', short: 'CRI', city: 'St. John’s',
    primary: '#c1121f', secondary: '#fdf0d5', skipSkill: 89, leadSkill: 83,
    aggression: 0.66, style: 'Momentum surfers who smell a steal.' },
  { id: 'pale-archers', name: 'Pale Archers', short: 'PAL', city: 'Innsbruck',
    primary: '#90caf9', secondary: '#0d47a1', skipSkill: 82, leadSkill: 87,
    aggression: 0.42, style: 'Tick-shot surgeons; angles are their arrows.' },
  { id: 'ember-jackals', name: 'Ember Jackals', short: 'EMB', city: 'Almaty',
    primary: '#ff6d00', secondary: '#212121', skipSkill: 81, leadSkill: 74,
    aggression: 0.94, style: 'Chaos merchants. No house is safe.' },
];

export const teamById = (id) => TEAMS.find((t) => t.id === id) || TEAMS[0];

// Ice profiles. friction = deceleration in sheet-units/s²; curl = lateral
// bend strength; pace is a display label derived from friction.
export const VENUES = [
  { id: 'kingsway', name: 'Kingsway Arena', city: 'Winnipeg',
    friction: 2.2, curl: 1.0, sheetTint: '#eef6fb', boards: '#274156',
    note: 'Championship ice: true, keen, honest curl.' },
  { id: 'old-mill', name: 'Old Mill Rink', city: 'Kirkwall',
    friction: 2.55, curl: 0.78, sheetTint: '#f2f4ec', boards: '#4a4238',
    note: 'Heavy old ice. Stones die early; hit weight is king.' },
  { id: 'glasshouse', name: 'The Glasshouse', city: 'Sapporo',
    friction: 1.95, curl: 1.28, sheetTint: '#eaf7f7', boards: '#14532d',
    note: 'Slick and swingy — draws bend like bananas.' },
  { id: 'northlight', name: 'Northlight Dome', city: 'Tromsø',
    friction: 2.05, curl: 1.12, sheetTint: '#edf2fb', boards: '#1e3a5f',
    note: 'Fast with a late, sneaky finish.' },
  { id: 'foundry', name: 'Foundry Curling Club', city: 'Flin Flon',
    friction: 2.4, curl: 0.66, sheetTint: '#f5f1e8', boards: '#5d4037',
    note: 'Straight as a rail. Guards stay where you put them.' },
  { id: 'aurora-hall', name: 'Aurora Hall', city: 'Reykjavík',
    friction: 2.12, curl: 0.94, sheetTint: '#eefaf4', boards: '#134e4a',
    note: 'Kind ice for touch shots, cruel to the heavy hand.' },
];

export const venueById = (id) => VENUES.find((v) => v.id === id) || VENUES[0];

/** Human pace label for a venue, from its friction. */
export function venuePaceLabel(venue) {
  if (venue.friction < 2.0) return 'Very fast';
  if (venue.friction < 2.15) return 'Fast';
  if (venue.friction < 2.35) return 'Medium';
  return 'Heavy';
}
