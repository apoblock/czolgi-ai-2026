import { beforeEach, describe, expect, it } from 'vitest';
import { stubAudio } from './helpers';
import { Game } from '../src/engine/Game';
import { Terrain } from '../src/engine/Terrain';
import { Vehicle } from '../src/entities/Vehicle';

function makeSlopeTerrain(): Terrain {
  const terrain = new Terrain(240, 180);
  terrain.grid.fill(0);

  for (let x = 0; x < terrain.width; x++) {
    const surfaceY = 130 - Math.floor(x / 3);
    for (let y = Math.max(20, surfaceY); y < terrain.height; y++) {
      terrain.grid[y * terrain.width + x] = Terrain.COLORS.DIRT;
    }
  }

  return terrain;
}

function settle(game: Game) {
  game.state = 'falling';
  game.isTerrainFalling = true;
  game.isVehiclesFalling = false;

  for (let i = 0; i < 400; i++) {
    game.simulateGravityAndFalls(1 / 60);
    if (!game.isTerrainFalling && !game.isVehiclesFalling) break;
  }
}

describe('tank crater settling', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('slides into the crater until the ground under the hull is no steeper than 60 degrees', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.vehiclesPerPlayerSetting = 1;
    game.placementTypeSetting = 'random';
    game.initLobbyPlayers();
    game.startCampaign();
    game.closeShopAndStart();

    const terrain = makeSlopeTerrain();
    terrain.destroyCircle(118, terrain.getTerrainHeight(118), 16);
    game.terrain = terrain;

    const tank = new Vehicle('p0v0', 0, 'APOLLO', '#ff00ff', 'tank', 142);
    tank.y = 0;
    tank.snapToTerrain(terrain);
    game.vehicles = [tank];

    expect(tank.x).toBe(142);
    expect(tank.isGroundSteeperThan(terrain, 60)).toBe(true);

    settle(game);

    expect(tank.x).toBeGreaterThan(110);
    expect(tank.x).toBeLessThan(126);
    expect(Math.abs(tank.groundAngle)).toBeLessThanOrEqual(60);
    expect(tank.isGroundSteeperThan(terrain, 60)).toBe(false);
    expect(game.isVehiclesFalling).toBe(false);
  });
});
