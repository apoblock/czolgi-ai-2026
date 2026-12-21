import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/engine/Terrain';
import { Vehicle } from '../src/entities/Vehicle';

describe('gleba burial', () => {
  it('keeps a vehicle on its original support after dirt is piled on top', () => {
    const terrain = new Terrain(200, 160);
    terrain.grid.fill(0);

    const surfaceY = 100;
    for (let x = 0; x < terrain.width; x++) {
      for (let y = surfaceY; y < terrain.height; y++) {
        terrain.grid[y * terrain.width + x] = Terrain.COLORS.DIRT;
      }
    }

    const tank = new Vehicle('p0v0', 0, 'VALKYRIE', '#66fcf1', 'tank', 80);
    tank.snapToTerrain(terrain);
    const restingY = tank.y;

    terrain.addCircle(80, 78, 28);
    expect(terrain.getTerrainHeight(80)).toBeLessThan(surfaceY);

    tank.snapToTerrain(terrain);

    expect(tank.y).toBe(restingY);
    expect(terrain.getSupportHeight(80, Math.round(tank.y + tank.height))).toBe(surfaceY);
  });

  it('cannot move at all when gleba has surrounded the hull with dirt', () => {
    const terrain = new Terrain(200, 160);
    terrain.grid.fill(0);

    const surfaceY = 100;
    for (let x = 0; x < terrain.width; x++) {
      for (let y = surfaceY; y < terrain.height; y++) {
        terrain.grid[y * terrain.width + x] = Terrain.COLORS.DIRT;
      }
    }

    const tank = new Vehicle('p0v0', 0, 'VALKYRIE', '#66fcf1', 'tank', 80);
    tank.snapToTerrain(terrain);
    const startX = tank.x;

    terrain.addCircle(80, 78, 28);
    tank.snapToTerrain(terrain);

    expect(tank.isSurroundedByDirt(terrain)).toBe(true);
    expect(tank.move(-1, terrain)).toBe(false);
    expect(tank.move(1, terrain)).toBe(false);
    expect(tank.x).toBe(startX);
  });
});
