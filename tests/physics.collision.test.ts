import { describe, expect, it } from 'vitest';
import { PhysicsEngine } from '../src/engine/Physics';
import { Terrain } from '../src/engine/Terrain';
import { ActiveMissile } from '../src/engine/Weapons';

describe('missile collision', () => {
  it('hits a thin terrain wall even when the shell steps over it in one frame', () => {
    const terrain = new Terrain(200, 120);
    terrain.grid.fill(0);

    // One-pixel vertical wall that a fast shell can skip with a point sample.
    for (let y = 0; y < terrain.height; y++) {
      terrain.grid[y * terrain.width + 100] = Terrain.COLORS.ROCK;
    }

    const missile = new ActiveMissile(90, 40, 0, 0, 'default', 'p0v0');
    missile.prevX = 90;
    missile.prevY = 40;
    missile.x = 110;
    missile.y = 40;

    const physics = new PhysicsEngine();
    const hit = physics.checkCollision(missile, terrain, []);

    expect(hit).toBe('terrain');
    expect(missile.x).toBe(100);
  });
});
