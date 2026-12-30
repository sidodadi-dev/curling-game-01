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

You skip a fictional club against an AI skip who actually reads the house:
for every shot it builds candidate draws, guards, freezes and take-outs,
plays each through the same physics you watch, and throws the best one —
with delivery error scaled by difficulty and the club's rating. Aggressive
clubs hit; patient clubs guard.

Real curling structure throughout: 8 stones per team per end, hammer to
the team that did not score, blank ends keep the hammer, extra end when
tied, hog-line violations removed, and the free-guard-zone rule enforced
for the first five stones. Stones curl more as they slow; sweeping holds
the line and adds distance, leaving a brush trail on the ice.

## Depth, in numbers

- **12 fictional teams** with distinct colours, skip/lead ratings and
  temperaments (Granite Foxes, Silent Pebbles, Ember Jackals, …)
- **6 rinks** whose ice genuinely changes the physics — friction and curl
  from heavy Old Mill to swingy Glasshouse
- **5 modes**: Quick Match vs AI, 8-team Tournament (quarter/semi/final
  bracket), 12 Challenge positions, 6 Practice drills, 2-player local
- **Matches** of 2/4/6/8/10 ends with per-end scoreboard, hammer tracking
  and extra ends
- **Shot craft**: mouse aim with dotted prediction, weight meter with
  guard/draw/hack/take-out/peel zones, curl either way, active sweeping;
  draws, guards, take-outs, freezes, raises and hit-and-rolls all emerge
  from the physics
- **24 achievements**, career statistics, versioned local save, last-shot
  replay, per-end shot history and a commentary booth with 40+ lines
- **Procedural WebAudio**: stone rumble, granite crack, brush hiss,
  scoring chime, mute toggle

## Controls

- Mouse over the sheet aims; wheel or ↑/↓ sets weight (or drag the meter)
- Q / E flips the curl; ←/→ fine-aims
- Space (or RELEASE) throws; then **hold** Space / SWEEP to sweep
- R replays the last shot · P/Esc pauses · M mutes · Enter continues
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
- `ai-skip.js` — candidate-shot search through the real physics
- `audio-procedural.js` — all sound, synthesised
- `render-sheet.js` — the rink from above: ice, rings, stones, sweepers
- `main-game.js` — scenes, modes, input and HUD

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
