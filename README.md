# HOUSE OF STONE — Championship Curling

[![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/sidodadi-dev/curling-game-01/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/sidodadi-dev/curling-game-01/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

A complete curling game in the browser, built for the make.fun bounty
[Make the best curling game](https://make.fun/bounty/best-curling-game-20261228-2125).
Open `game/index.html` in any desktop browser — no build step, no network,
no assets. Every stone, ring, sweeper and sound is drawn or synthesised
in code.

## The game

You skip a fictional club against an AI skip who actually reads the house
and plays a plan, not just a shot: for every stone it builds candidate
draws, centre and corner guards, freezes, take-outs, peels and — with
hammer late in the end — deliberate blank-end plays, runs each through
the same physics you watch with the hog-line and free-guard-zone rules
applied, and throws the best one, with delivery error scaled by
difficulty and the club's rating. The lead without hammer opens with a
corner guard, guards protect counting stones, freezes answer buried
shot stones, and a cheap single with hammer is refused in favour of
blanking the end and keeping the hammer. Aggressive clubs hit; patient
clubs guard.

The match is presented like a broadcast. A **House Cam** inset magnifies
the house and guard zone at all times during play — stones in and near
the house drawn large, counting stones ringed in gold, guard zone shaded
and labelled, a locator showing which part of the sheet is magnified.
Beside it a **tactical HUD** names the current shot plan (draw, guard,
freeze, take-out, peel, blank end) live as you aim, with each team's
stones remaining, the hammer, and who is counting. The header carries
the end, score and hammer in big type; hog line, centre line, tee line,
back line and the free-guard zone are labelled on the ice itself.

Real curling structure throughout: 8 stones per team per end, hammer to
the team that did not score, blank ends keep the hammer, extra end when
tied, hog-line violations removed, and the free-guard-zone rule enforced
for the first five stones. Stones curl more as they slow; sweeping holds
the line and adds distance, leaving a brush trail and ice spray on the
pebbled ice. The stones are dark polished granite with a pale running
band — team colour lives only on the small handle grip, as on a real
sheet — and the sweepers and skip are player silhouettes skating beside
the stone, brooms working. The arena has a crowd stand, advertising
boards, a faint far house at the delivery end, a centre-ice sponsor
mark under the ice, roof-light reflections and raking pebble texture.

New in this version: a **Season League** (eleven fixtures, one against
every other club, with a full 12-club table — played, won, lost, points
for/against, league points — saved between visits; the other five
matches each round are played off-sheet from club ratings), a **ghost
trajectory** (the last shot's real dashed path stays on the ice for the
next skip to read, toggle with G), **per-team shot statistics** in the
tactical panel (draws/guards/take-outs played and counting percentage
for both clubs, AI included), and an **ice-wear map** (lanes polish
glossy as stones run them and bend a stone a touch more late in a
match, so the sheet visibly changes under you).

## Depth, in numbers

- **12 fictional teams** with distinct colours, skip/lead ratings and
  temperaments (Granite Foxes, Silent Pebbles, Ember Jackals, …)
- **6 rinks** whose ice genuinely changes the physics — friction and curl
  from heavy Old Mill to swingy Glasshouse
- **6 modes**: Quick Match vs AI, 8-team Tournament (quarter/semi/final
  bracket), Season League (11 fixtures, persistent 12-club table),
  12 Challenge positions, 6 Practice drills, 2-player local
- **Ghost trajectory + shot stats + ice wear**: last shot's path left
  dashed on the ice (G toggles), per-team draw/guard/take-out counts
  and counting % in the tactical HUD, polished wear lanes that bend
  stones slightly more as a match goes on
- **Matches** of 2/4/6/8/10 ends with per-end scoreboard, hammer tracking
  and extra ends
- **Shot craft**: mouse aim with dotted prediction, weight meter with
  guard/draw/hack/take-out/peel zones, curl either way, active sweeping;
  draws, guards, take-outs, freezes, raises and hit-and-rolls all emerge
  from the physics
- **Broadcast presentation**: always-on House Cam zoom inset, tactical
  shot-plan HUD, stones-remaining icons, labelled lines and guard zone,
  pebbled ice with frost, scratches and light sheen
- **24 achievements**, career statistics, versioned local save, last-shot
  replay, per-end shot history and a commentary booth with 40+ lines
- **Procedural WebAudio**: stone rumble, granite crack, brush hiss,
  scoring chime, mute toggle

## Controls

- Mouse over the sheet aims; wheel or ↑/↓ sets weight (or drag the meter)
- Q / E flips the curl; ←/→ fine-aims
- Space (or RELEASE) throws; then **hold** Space / SWEEP to sweep
- R replays the last shot · G toggles the ghost line · P/Esc pauses ·
  M mutes · Enter continues
- Touch works throughout

## Source layout

One job per file under `game/src/`:

- `engine-foundation.js` — fixed-step clock, seeded RNG, action input,
  versioned save, particle pool
- `teams-and-venues.js` — the 12 clubs and 6 ice profiles
- `challenges-and-achievements.js` — 12 challenges, 6 drills, 24
  achievements, commentary lines
- `stone-physics.js` — sheet geometry, friction, curl, collisions,
  hog-line and free-guard-zone rules, end scoring
- `match-rules.js` — ends, hammer, turn order, shot classification
- `ai-skip.js` — candidate-shot search through the real physics, with
  tactical guard/freeze/blank-end valuation
- `audio-procedural.js` — all sound, synthesised
- `render-sheet.js` — the rink from above: pebbled ice, rings, granite
  stones, sweepers, and the House Cam inset
- `main-game.js` — scenes, modes, input, tactical HUD and shot plans

The physics, match rules and AI are pure modules with no DOM, so they run
headless in Node for balance testing (AI vs AI over full ends) exactly as
they run in the browser.

## Handing in

`main.ts` copies `game/` and `screenshots/` to the output directory
(`MAKEFUN_OUTPUT_DIR`, or `/output` in the grader) and writes
`dossier.json` with the vendored `buildDossier` from
`vendor/makefun-game.ts`.

## License

MIT — see `LICENSE`.
