import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/engine/Terrain';
import { Vehicle } from '../src/entities/Vehicle';

function makeSteppedSlope(rise: number, run: number): Terrain {
  const terrain = new Terrain(200, 160);
  terrain.grid.fill(0);
  for (let x = 0; x < terrain.width; x++) {
    const surfaceY = x < 80 ? 120 : 120 - Math.floor(((x - 80) * rise) / run);
    for (let y = Math.max(10, surfaceY); y < terrain.height; y++) {
      terrain.grid[y * terrain.width + x] = Terrain.COLORS.DIRT;
    }
  }
  return terrain;
}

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

  it('cannot drive down a crater wall steeper than 60 degrees', () => {
    const terrain = new Terrain(240, 180);
    terrain.grid.fill(0);

    for (let x = 0; x < terrain.width; x++) {
      const surfaceY = 130 - Math.floor(x / 3);
      for (let y = Math.max(20, surfaceY); y < terrain.height; y++) {
        terrain.grid[y * terrain.width + x] = Terrain.COLORS.DIRT;
      }
    }
    terrain.destroyCircle(118, terrain.getTerrainHeight(118), 16);

    const tank = new Vehicle('p0v0', 0, 'APOLLO', '#ff00ff', 'tank', 142);
    tank.snapToTerrain(terrain);

    let moves = 0;
    while (moves < 20 && tank.move(-1, terrain)) {
      moves++;
    }

    expect(tank.x).toBeGreaterThan(130);
    expect(tank.move(-1, terrain)).toBe(false);
  });

  it('can climb a slope of about 56 degrees', () => {
    const terrain = makeSteppedSlope(3, 2);
    const tank = new Vehicle('p0v0', 0, 'APOLLO', '#ff00ff', 'tank', 66);
    tank.snapToTerrain(terrain);

    let climbs = 0;
    while (climbs < 20 && tank.move(1, terrain)) {
      climbs++;
    }

    expect(tank.x).toBeGreaterThan(90);
    expect(Math.abs(tank.groundAngle)).toBeGreaterThan(45);
    expect(Math.abs(tank.groundAngle)).toBeLessThanOrEqual(60);
  });

  it('can drive down a slope of about 56 degrees', () => {
    const terrain = makeSteppedSlope(3, 2);
    const tank = new Vehicle('p0v0', 0, 'APOLLO', '#ff00ff', 'tank', 100);
    tank.snapToTerrain(terrain);
    expect(Math.abs(tank.groundAngle)).toBeGreaterThan(45);
    expect(Math.abs(tank.groundAngle)).toBeLessThanOrEqual(60);

    expect(tank.move(-1, terrain)).toBe(true);
    expect(tank.x).toBe(98);
  });

  it('cannot climb a slope steeper than 60 degrees', () => {
    const terrain = makeSteppedSlope(3, 1);
    const tank = new Vehicle('p0v0', 0, 'APOLLO', '#ff00ff', 'tank', 66);
    tank.snapToTerrain(terrain);

    let climbs = 0;
    while (climbs < 30 && tank.move(1, terrain)) {
      climbs++;
    }

    expect(tank.x).toBeLessThan(90);
    expect(tank.move(1, terrain)).toBe(false);
  });

  it('cannot drive down a slope steeper than 60 degrees', () => {
    const terrain = makeSteppedSlope(3, 1);
    const tank = new Vehicle('p0v0', 0, 'APOLLO', '#ff00ff', 'tank', 100);
    tank.snapToTerrain(terrain);
    expect(Math.abs(tank.groundAngle)).toBeGreaterThan(60);

    expect(tank.move(-1, terrain)).toBe(false);
    expect(tank.x).toBe(100);
  });
});
