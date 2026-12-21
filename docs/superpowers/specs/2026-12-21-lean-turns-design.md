# Lean turns and shared rules

## Goal

Make Czolgi easier to follow: one place for tuning numbers, fewer duplicated combat paths, and a separate environment phase so lightning is not a special case inside a player turn.

## Branch

`refactor/lean-turns` starts from `origin/main` plus the laser visibility/focus/self-hit commit.

## Constants

Put match and physics tuning in `src/engine/constants.ts`:

- starting money default
- max wind and wind acceleration
- max slope degrees
- lightning chance, duration, damage
- fall damage threshold and scale
- replay damage threshold
- hit/kill/elimination/round/draw money
- laser linger, beam width, max ray length

Lobby settings can still override starting money, rounds, and turn limits.

## Slope check

Rename `isGroundSteeperThan45` to `isGroundSteeperThan(terrain, degree)`. Callers pass `MAX_SLOPE_DEG`.

## Turn flow

1. Player turn: move/fire, settle, optional shot replay.
2. Environment phase: at most one event. Today that event is lightning, rolled with the existing chance.
3. Environment damage credits no player.
4. If the environment event is replay-worthy, replay it after it settles.
5. Then the next surviving vehicle plays.
6. Wind stays for the whole round.

Future environment events plug into the same phase. Only one event runs per phase.

## Combat and replay

One helper applies damage reports: scoreboard, optional money, floating text, kills. Player shots award money. Environment events do not.

Live impacts and replay playback share the same terrain/VFX application for explosions, gleba, and laser.

## Shop

Human and computer buys go through `Game.purchaseWeapon`. Stock reset lives on `Game`.

## Cleanup

- Shared test helpers for audio stubs and match setup
- Remove unused Vite leftovers
- Rebuild the terrain bitmap when terrain changes, not every animation frame
- Keep `main.ts` thinner by moving shop/lobby/HUD wiring into small UI modules if that stays straightforward

## Out of scope

Formal state-machine framework, removing the game singleton, new environment events beyond lightning.
