import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/engine/Game';
import { Terrain } from '../src/engine/Terrain';
import { Vehicle } from '../src/entities/Vehicle';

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

function makeSlopeTerrain(): Terrain {
  const terrain = new Terrain(200, 160);
  terrain.grid.fill(0);
  for (let x = 0; x < terrain.width; x++) {
    const surfaceY = 110 - Math.floor(x / 4);
    for (let y = surfaceY; y < terrain.height; y++) {
      terrain.grid[y * terrain.width + x] = Terrain.COLORS.DIRT;
    }
  }
  return terrain;
}

describe('bunker tilt', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('tilts a bunker to the slope under its hull', () => {
    const terrain = makeSlopeTerrain();
    const bunker = new Vehicle('p0v1', 0, 'VALKYRIE', '#66fcf1', 'bunker', 80);
    bunker.snapToTerrain(terrain);

    expect(Math.abs(bunker.groundAngle)).toBeGreaterThan(5);
    expect(bunker.move(1, terrain)).toBe(false);
  });

  it('tilts a bunker after a crater opens under it', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.vehiclesPerPlayerSetting = 2;
    game.placementTypeSetting = 'random';
    game.lightningChance = 0;
    game.initLobbyPlayers();
    game.startCampaign();
    game.closeShopAndStart();

    const bunker = game.vehicles.find(vehicle => vehicle.type === 'bunker')!;
    expect(bunker.groundAngle).toBe(0);

    game.terrain.destroyCircle(bunker.x + 8, bunker.y + bunker.height + 2, 18);
    game.state = 'falling';
    game.isTerrainFalling = true;
    game.isVehiclesFalling = false;
    game.shouldTriggerAutoReplay = false;

    for (let i = 0; i < 400; i++) {
      game.simulateGravityAndFalls(1 / 60);
      if (!game.isTerrainFalling && !game.isVehiclesFalling) break;
    }

    expect(Math.abs(bunker.groundAngle)).toBeGreaterThan(5);
  });
});
