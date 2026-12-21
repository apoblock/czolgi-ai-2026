import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/engine/Game';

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
  game.totalRoundsSetting = 1;
  game.placementTypeSetting = 'random';
  game.lightningChance = 0;
  game.initLobbyPlayers();
  game.startCampaign();
  game.closeShopAndStart();
}

describe('laser beam', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('keeps the laser ray visible for a few seconds after firing', () => {
    const game = new Game();
    startMatch(game);
    game.playerWeaponsStock[game.activeVehicle!.playerIndex].laser = 1;

    game.fireWeapon('laser');

    expect(game.laserBeam).not.toBeNull();
    expect(game.laserBeamTimer).toBeGreaterThan(2);

    for (let i = 0; i < 60; i++) game.update(1 / 60);
    expect(game.laserBeam).not.toBeNull();

    for (let i = 0; i < 180; i++) game.update(1 / 60);
    expect(game.laserBeam).toBeNull();
  });

  it('keeps the shooting tank in focus while the laser ray is visible', () => {
    const game = new Game();
    startMatch(game);
    const shooter = game.activeVehicle!;
    game.playerWeaponsStock[shooter.playerIndex].laser = 1;

    game.fireWeapon('laser');

    for (let i = 0; i < 90; i++) game.update(1 / 60);

    expect(game.laserBeam).not.toBeNull();
    expect(game.activeVehicle?.id).toBe(shooter.id);
    expect(game.camera.targetX).toBeCloseTo(shooter.x, 0);
    expect(game.camera.targetY).toBeCloseTo(shooter.y, 0);

    for (let i = 0; i < 120; i++) game.update(1 / 60);
    expect(game.laserBeam).toBeNull();
    expect(game.activeVehicle?.id).not.toBe(shooter.id);
  });

  it('does not damage the tank that fired the laser', () => {
    const game = new Game();
    startMatch(game);
    const shooter = game.activeVehicle!;
    game.playerWeaponsStock[shooter.playerIndex].laser = 1;
    const healthBefore = shooter.health;

    game.fireWeapon('laser');

    expect(shooter.health).toBe(healthBefore);
    expect(shooter.destroyed).toBe(false);
  });

  it('still damages another vehicle standing in the laser ray', () => {
    const game = new Game();
    startMatch(game);
    const shooter = game.activeVehicle!;
    const target = game.vehicles.find(vehicle => vehicle.id !== shooter.id)!;
    game.playerWeaponsStock[shooter.playerIndex].laser = 1;

    shooter.x = 200;
    shooter.y = 300;
    shooter.groundAngle = 0;
    shooter.cannonAngle = 90;
    target.x = 420;
    target.y = 300;
    target.groundAngle = 0;

    const targetHealthBefore = target.health;
    game.fireWeapon('laser');

    expect(target.health).toBeLessThan(targetHealthBefore);
    expect(shooter.health).toBe(shooter.maxHealth);
  });
});
