import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/engine/Game';
import { Vehicle } from '../src/entities/Vehicle';

function startHotseatMatch(game: Game) {
  game.numPlayersSetting = 2;
  game.vehiclesPerPlayerSetting = 2;
  game.totalRoundsSetting = 2;
  game.maxTurnsSetting = 0;
  game.placementTypeSetting = 'random';
  game.initLobbyPlayers();
  game.playerWeaponsStock[0].heavy = 2;
  game.playerWeaponsStock[1].heavy = 2;
  game.startCampaign();
  game.closeShopAndStart();
}

describe('P0 match rules', () => {
  beforeEach(() => {
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      currentTime = 0;
      destination = {};
      sampleRate = 44100;
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
          connect() {},
          start() {},
          stop() {},
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
            linearRampToValueAtTime() {},
          },
          connect() {},
        };
      }
      createBuffer() {
        return { getChannelData: () => new Float32Array(8) };
      }
      createBufferSource() {
        return { buffer: null, connect() {}, start() {}, stop() {} };
      }
      createBiquadFilter() {
        return {
          type: 'lowpass',
          frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect() {},
        };
      }
      resume() {}
    });
  });

  it('opens the shop before round 1 so players can gear up', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.vehiclesPerPlayerSetting = 2;
    game.totalRoundsSetting = 2;
    game.placementTypeSetting = 'random';
    game.initLobbyPlayers();
    game.startCampaign();

    expect(game.state).toBe('shop');
    expect(game.currentRound).toBe(1);
    expect(game.vehicles).toHaveLength(0);

    game.players[0].money -= 1200;
    game.playerWeaponsStock[0].heavy += 1;
    game.closeShopAndStart();

    expect(game.state).toBe('play');
    expect(game.currentRound).toBe(1);
    expect(game.playerWeaponsStock[0].heavy).toBe(1);
    expect(game.vehicles[0].weapons.heavy).toBe(1);
  });

  it('shares one weapon stock across a player\'s vehicles', () => {
    const game = new Game();
    startHotseatMatch(game);

    const playerVehicles = game.vehicles.filter(v => v.playerIndex === 0);
    expect(playerVehicles).toHaveLength(2);
    expect(playerVehicles[0].weapons).toBe(game.playerWeaponsStock[0]);
    expect(playerVehicles[1].weapons).toBe(game.playerWeaponsStock[0]);

    game.activeVehicle = playerVehicles[0];
    game.state = 'play';
    game.fireWeapon('heavy');

    expect(game.playerWeaponsStock[0].heavy).toBe(1);
    expect(playerVehicles[1].weapons.heavy).toBe(1);
  });

  it('keeps leftover special weapons into the next round', () => {
    const game = new Game();
    startHotseatMatch(game);

    game.playerWeaponsStock[0].cluster = 3;
    game.finalizeRound(new Set([0]));
    game.closeShopAndStart();

    expect(game.currentRound).toBe(2);
    expect(game.playerWeaponsStock[0].cluster).toBe(3);
    expect(game.vehicles[0].weapons.cluster).toBe(3);
  });

  it('skips the shop after the final round', () => {
    const game = new Game();
    startHotseatMatch(game);
    game.currentRound = 2;
    game.totalRoundsSetting = 2;

    game.finalizeRound(new Set([0]));
    expect(game.state).toBe('round-over');
    game.continueAfterRoundResult();

    expect(game.state).toBe('match-over');
  });

  it('does not pay the shooter for lightning damage', () => {
    const game = new Game();
    startHotseatMatch(game);

    const shooter = game.activeVehicle as Vehicle;
    const shooterMoney = game.players[shooter.playerIndex].money;
    const victim = game.vehicles.find(v => v.playerIndex !== shooter.playerIndex)!;
    victim.health = 100;

    game.applyLightningDamage([{
      vehicleId: victim.id,
      playerName: victim.playerName,
      damageDealt: 60,
      killed: false,
      fallDamage: false,
    }]);

    expect(game.players[shooter.playerIndex].money).toBe(shooterMoney);
  });

  it('advances to the next vehicle after lightning instead of ending another turn', () => {
    const game = new Game();
    startHotseatMatch(game);

    const firstId = game.activeVehicle!.id;
    const turnsBefore = game.currentTurnCount;

    game.resolveWeatherAndAdvance();

    expect(game.currentTurnCount).toBe(turnsBefore);
    expect(game.activeVehicle!.id).not.toBe(firstId);
    expect(game.state).toBe('play');
  });
});
