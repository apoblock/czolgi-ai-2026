import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/engine/Terrain';

const GRASS = 0xFF14FF39;

function makeSlopeTerrain(): Terrain {
  const terrain = new Terrain(200, 160);
  terrain.grid.fill(0);

  for (let x = 0; x < terrain.width; x++) {
    const surfaceY = 100 - Math.floor(x / 5);
    for (let y = surfaceY; y < terrain.height; y++) {
      const depth = y - surfaceY;
      terrain.grid[y * terrain.width + x] = depth <= 1 ? GRASS : Terrain.COLORS.DIRT;
    }
  }

  return terrain;
}

describe('bunker terrain leveling', () => {
  it('levels a grassy pad under the bunker and eases into the surrounding slope', () => {
    const terrain = makeSlopeTerrain();
    const cx = 80;
    const bunkerWidth = 24;
    const originalLeft = terrain.getTerrainHeight(cx - 42);
    const originalRight = terrain.getTerrainHeight(cx + 42);

    terrain.flatten(cx, bunkerWidth);

    const padY = terrain.getTerrainHeight(cx);
    const halfPad = Math.floor(bunkerWidth / 2) + 6;

    for (let x = cx - Math.floor(bunkerWidth / 2); x <= cx + Math.floor(bunkerWidth / 2); x++) {
      expect(terrain.getTerrainHeight(x)).toBe(padY);
      expect(terrain.getPixel(x, padY)).toBe(GRASS);
    }

    const halfPadCheck = Math.floor(bunkerWidth / 2) + 6;
    for (let x = cx - halfPadCheck - 18; x <= cx + halfPadCheck + 18; x++) {
      const surfaceY = terrain.getTerrainHeight(x);
      for (let y = surfaceY + 2; y < terrain.height; y++) {
        expect(terrain.getPixel(x, y)).not.toBe(GRASS);
      }
    }

    // Nearby hillside should blend toward the pad instead of a vertical cut.
    const leftBlend = terrain.getTerrainHeight(cx - halfPad);
    const rightBlend = terrain.getTerrainHeight(cx + halfPad);
    expect(Math.abs(leftBlend - padY)).toBeLessThan(Math.abs(originalLeft - padY) + 8);
    expect(terrain.getTerrainHeight(cx - 42)).toBe(originalLeft);
    expect(terrain.getTerrainHeight(cx + 42)).toBe(originalRight);
    expect(Math.abs(leftBlend - padY)).toBeLessThanOrEqual(Math.abs(terrain.getTerrainHeight(cx - halfPad - 4) - padY));
    expect(Math.abs(rightBlend - padY)).toBeLessThanOrEqual(Math.abs(terrain.getTerrainHeight(cx + halfPad + 4) - padY));
  });
});
