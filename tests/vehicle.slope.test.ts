import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/engine/Terrain';
import { Vehicle } from '../src/entities/Vehicle';

function makeSlopeTerrain(): Terrain {
  const terrain = new Terrain(200, 160);
  terrain.grid.fill(0);

  for (let x = 0; x < terrain.width; x++) {
    // Gentle rise: 1 pixel up every 4 columns.
    const surfaceY = 110 - Math.floor(x / 4);
    for (let y = surfaceY; y < terrain.height; y++) {
      terrain.grid[y * terrain.width + x] = Terrain.COLORS.DIRT;
    }
  }

  return terrain;
}

describe('tank slope movement', () => {
  it('keeps the hull on the surface after snapping onto a slope', () => {
    const terrain = makeSlopeTerrain();
    const tank = new Vehicle('p0v0', 0, 'VALKYRIE', '#ff00ff', 'tank', 80);
    tank.snapToTerrain(terrain);

    const surfaceY = terrain.getTerrainHeight(80);
    expect(tank.y + tank.height).toBeGreaterThanOrEqual(surfaceY - 1);
    expect(tank.y + tank.height).toBeLessThanOrEqual(surfaceY + 2);
  });

  it('does not drive the hull into a rising hillside', () => {
    const terrain = makeSlopeTerrain();
    const tank = new Vehicle('p0v0', 0, 'VALKYRIE', '#ff00ff', 'tank', 80);
    tank.snapToTerrain(terrain);

    for (let i = 0; i < 12; i++) {
      tank.move(1, terrain);
    }

    const surfaceY = terrain.getTerrainHeight(Math.round(tank.x));
    expect(tank.y + tank.height).toBeLessThanOrEqual(surfaceY + 2);
    expect(terrain.getTerrainHeight(Math.round(tank.x))).toBeGreaterThan(tank.y);
  });
});
