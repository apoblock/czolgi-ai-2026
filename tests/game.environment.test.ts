import { beforeEach, describe, expect, it } from 'vitest';
import { startMatch, stubAudio } from './helpers';
import { Game } from '../src/engine/Game';

function settle(game: Game) {
  for (let i = 0; i < 500; i++) {
    game.update(1 / 60);
    if (game.state === 'replay') game.isReplaySkipRequested = true;
    if (game.state === 'play' || game.state === 'round-over' || game.state === 'shop') break;
  }
}

describe('environment phase', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('runs lightning after the player turn and before the next vehicle', () => {
    const game = new Game();
    startMatch(game, { vehiclesPerPlayer: 1 });
    const firstId = game.activeVehicle!.id;
    game.lightningChance = 1;

    game.finalizeTurn();

    expect(game.inEnvironmentPhase).toBe(true);
    expect(game.state).toBe('lightning');

    settle(game);

    expect(game.inEnvironmentPhase).toBe(false);
    expect(game.state).toBe('play');
    expect(game.activeVehicle!.id).not.toBe(firstId);
  });

  it('does not pay any player for environment damage', () => {
    const game = new Game();
    startMatch(game, { vehiclesPerPlayer: 1 });
    const money = game.players.map(player => player.money);
    const victim = game.vehicles.find(v => v.playerIndex !== game.activeVehicle!.playerIndex)!;

    game.applyLightningDamage([{
      vehicleId: victim.id,
      playerName: victim.playerName,
      damageDealt: 60,
      killed: false,
      fallDamage: false,
    }]);

    expect(game.players.map(player => player.money)).toEqual(money);
  });
});
