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

function makeFlatTerrain(): Terrain {
  const terrain = new Terrain(240, 220);
  terrain.grid.fill(0);
  for (let x = 0; x < terrain.width; x++) {
    for (let y = 80; y < terrain.height; y++) {
      terrain.grid[y * terrain.width + x] = Terrain.COLORS.DIRT;
    }
  }
  return terrain;
}

function settle(game: Game) {
  game.state = 'falling';
  game.isTerrainFalling = true;
  game.isVehiclesFalling = false;
  for (let i = 0; i < 500; i++) {
    game.simulateGravityAndFalls(1 / 60);
    if (!game.isTerrainFalling && !game.isVehiclesFalling) break;
  }
}

describe('fall damage', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('damages a tank that drops into a deep crater and shows FALL text', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.vehiclesPerPlayerSetting = 1;
    game.placementTypeSetting = 'random';
    game.lightningChance = 0;
    game.initLobbyPlayers();
    game.startCampaign();
    game.closeShopAndStart();

    const terrain = makeFlatTerrain();
    game.terrain = terrain;

    const tank = new Vehicle('p0v0', 0, 'VALKYRIE', '#66fcf1', 'tank', 120);
    tank.snapToTerrain(terrain);
    game.vehicles = [tank];

    const startY = tank.y;
    const startHealth = tank.health;
    terrain.destroyCircle(120, 80, 40);

    settle(game);

    const fallTexts = game.particles.particles.filter(p => p.text?.startsWith('FALL'));
    const fallen = tank.y - startY;

    expect(fallen).toBeGreaterThan(20);
    expect(tank.health).toBeLessThan(startHealth);
    expect(fallTexts.length).toBeGreaterThan(0);
  });
});
