import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/engine/Game';
import { chooseTarget, planShot, perceivedGroundAngle } from '../src/engine/AI';

function stubAudio() {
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
}

function startMatch(game: Game) {
  game.numPlayersSetting = 2;
  game.vehiclesPerPlayerSetting = 1;
  game.totalRoundsSetting = 2;
  game.maxTurnsSetting = 0;
  game.placementTypeSetting = 'random';
  game.lightningChance = 0;
  game.aiActionDelay = 0;
  game.initLobbyPlayers();
  game.players[1].kind = 'computer';
  game.players[1].aiLevel = 'cyborg';
  game.startCampaign();
  if (game.state === 'shop') game.closeShopAndStart();
}

function settleShot(game: Game) {
  for (let i = 0; i < 800; i++) {
    game.update(1 / 60);
    if (game.state === 'play' || game.state === 'round-over' || game.state === 'shop') break;
    if (game.state === 'replay') game.isReplaySkipRequested = true;
  }
}

describe('computer players', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('opens the shop for a mixed human and computer campaign', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.initLobbyPlayers();
    game.players[1].kind = 'computer';
    game.players[1].aiLevel = 'shooter';
    game.startCampaign();

    expect(game.state).toBe('shop');
    expect(game.players[1].kind).toBe('computer');
    expect(game.computerShopPurchases).toHaveLength(1);
    expect(game.computerShopPurchases[0].playerIndex).toBe(1);
    expect(game.computerShopPurchases[0].purchases.length).toBeGreaterThan(0);
  });

  it('keeps an all-computer shop open long enough to show purchases', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.vehiclesPerPlayerSetting = 1;
    game.placementTypeSetting = 'random';
    game.lightningChance = 0;
    game.initLobbyPlayers();
    game.players[0].kind = 'computer';
    game.players[0].aiLevel = 'shooter';
    game.players[1].kind = 'computer';
    game.players[1].aiLevel = 'cyborg';
    game.startCampaign();

    expect(game.state).toBe('shop');
    expect(game.computerShopPurchases).toHaveLength(2);
    expect(game.computerShopPurchases[0].purchases.length).toBeGreaterThan(0);

    for (let i = 0; i < 80; i++) game.update(1 / 60);
    expect(game.state).toBe('shop');

    for (let i = 0; i < 200; i++) game.update(1 / 60);
    expect(game.state).not.toBe('shop');
  });

  it('lets a computer vehicle fire on its turn', () => {
    const game = new Game();
    startMatch(game);

    const computer = game.vehicles.find(v => v.playerIndex === 1)!;
    game.activeVehicle = computer;
    game.activeVehicleIndex = game.turnOrder.indexOf(computer.id);
    game.state = 'play';
    game.beginComputerTurn();

    for (let i = 0; i < 10; i++) game.update(1 / 60);

    expect(['firing', 'falling', 'replay']).toContain(game.state);
    expect(game.aiMemory[computer.id]?.targetId).toBeTruthy();
  });

  it('adjusts the next shot after seeing where the first one landed', () => {
    const game = new Game();
    startMatch(game);
    game.wind = 0;

    const shooter = game.vehicles.find(v => v.playerIndex === 1)!;
    const target = game.vehicles.find(v => v.playerIndex === 0)!;
    shooter.x = 250;
    target.x = 850;
    shooter.snapToTerrain(game.terrain);
    target.snapToTerrain(game.terrain);

    const first = planShot(game, shooter, target, null, 'cyborg');
    const memory = {
      targetId: target.id,
      lastAngle: first.angle,
      lastPower: first.power,
      lastImpactX: target.x - 180,
      lastWind: 0,
      lastShooterX: shooter.x,
      lastTargetX: target.x,
      lastGroundAngle: shooter.groundAngle,
      shotsFired: 1,
    };

    const second = planShot(game, shooter, target, memory, 'cyborg');
    expect(second.power !== first.power || second.angle !== first.angle).toBe(true);
  });

  it('uses only integer angle and power, same as a human slider', () => {
    const game = new Game();
    startMatch(game);

    const shooter = game.vehicles.find(v => v.playerIndex === 1)!;
    const target = game.vehicles.find(v => v.playerIndex === 0)!;
    const shot = planShot(game, shooter, target, null, 'shooter');

    expect(Number.isInteger(shot.angle)).toBe(true);
    expect(Number.isInteger(shot.power)).toBe(true);

    game.activeVehicle = shooter;
    game.activeVehicleIndex = game.turnOrder.indexOf(shooter.id);
    game.state = 'play';
    game.beginComputerTurn();
    for (let i = 0; i < 10; i++) game.update(1 / 60);

    expect(Number.isInteger(shooter.cannonAngle)).toBe(true);
    expect(Number.isInteger(shooter.shootingPower)).toBe(true);
  });

  it('picks a new target after the old one is destroyed', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.vehiclesPerPlayerSetting = 2;
    game.placementTypeSetting = 'random';
    game.initLobbyPlayers();
    game.players[1].kind = 'computer';
    game.startCampaign();
    game.closeShopAndStart();

    const shooter = game.vehicles.find(v => v.id === 'p1v0')!;
    const firstTarget = game.vehicles.find(v => v.id === 'p0v0')!;
    firstTarget.destroyed = true;
    firstTarget.health = 0;

    const next = chooseTarget(game, shooter, firstTarget.id, 'shooter');
    expect(next).not.toBeNull();
    expect(next!.id).not.toBe(firstTarget.id);
    expect(next!.destroyed).toBe(false);
  });

  it('does not give the computer a perfect reading of tilt after a fall', () => {
    expect(perceivedGroundAngle(20, 0, 'moron')).not.toBe(20);
    expect(Math.abs(perceivedGroundAngle(20, 0, 'cyborg') - 20)).toBeGreaterThan(0);
  });
});
