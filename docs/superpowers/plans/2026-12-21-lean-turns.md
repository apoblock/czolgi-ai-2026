# Lean turns implementation plan

Work on `refactor/lean-turns`. Commit and push after each slice.

## 1. Shared rules and cleanup

- Add `src/engine/constants.ts` and use it from Game, AI, Vehicle, Physics, Renderer, main.
- Change slope checks to `isGroundSteeperThan(terrain, MAX_SLOPE_DEG)`.
- Fix comments that disagree with the code.
- Add `tests/helpers.ts` and reuse it.
- Delete `src/counter.ts` and unused `src/assets/*`.

Verify with `npm test`.

## 2. Combat and replay paths

- Add `applyCombatReports(reports, { awardMoney })`.
- Use it for laser, explosions, chain deaths, falls, and lightning.
- Share impact application between live fire and replay.

Verify with replay, fall, laser, and p0 tests.

## 3. Shop API

- Add `Game.resetWeaponStock()` and `Game.purchaseWeapon(playerIndex, weaponId)`.
- Call them from `main.ts`.
- Test successful buy, insufficient funds, and shared stock.

## 4. Environment phase

- After a player turn finishes, run at most one environment event.
- Lightning no longer starts inside `finalizeTurn` as part of the player turn.
- Environment replay is independent of the preceding shot replay.
- Update replay/p0 tests for the new order.

## 5. UI seams

- Mark terrain dirty on mutation and refresh the bitmap only then.
- Extract shop/lobby/HUD helpers from `main.ts` if the file stays easier to read.

Verify with `npm test` and a browser pass of shop, laser, lightning, and replay.
