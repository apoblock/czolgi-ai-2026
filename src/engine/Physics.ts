// Physics Engine - Handles collisions, explosions, damage, and environmental hazards

import { Terrain } from './Terrain';
import { Vehicle } from '../entities/Vehicle';
import { ActiveMissile } from './Weapons';
import { GRAVITY, LIGHTNING_DAMAGE } from './constants';

export interface DamageReport {
  vehicleId: string;
  playerName: string;
  damageDealt: number;
  killed: boolean;
  fallDamage: boolean;
}

export class PhysicsEngine {
  gravity: number = GRAVITY;

  // Check if a missile collides with terrain or any vehicle
  // Returns the vehicle collided with, or 'terrain', or null
  checkCollision(
    missile: ActiveMissile,
    terrain: Terrain,
    vehicles: Vehicle[]
  ): Vehicle | 'terrain' | null {
    const startX = missile.prevX;
    const startY = missile.prevY;
    const endX = missile.x;
    const endY = missile.y;
    const distance = Math.hypot(endX - startX, endY - startY);
    const steps = Math.max(1, Math.ceil(distance));

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sampleX = startX + (endX - startX) * t;
      const sampleY = startY + (endY - startY) * t;
      const mx = Math.round(sampleX);
      const my = Math.round(sampleY);

      // Bottom of the map counts as a hit so shells cannot skip the floor.
      if (my >= terrain.height) {
        missile.x = sampleX;
        missile.y = sampleY;
        return 'terrain';
      }

      for (const vehicle of vehicles) {
        if (vehicle.destroyed || vehicle.id === missile.ownerVehicleId && missile.trail.length < 5) {
          // Prevent hitting self immediately on launch
          continue;
        }

        const halfW = vehicle.width / 2;
        const left = vehicle.x - halfW;
        const right = vehicle.x + halfW;
        const top = vehicle.y;
        const bottom = vehicle.y + vehicle.height;

        if (sampleX >= left && sampleX <= right && sampleY >= top && sampleY <= bottom) {
          missile.x = sampleX;
          missile.y = sampleY;
          return vehicle;
        }
      }

      if (terrain.isSolid(mx, my)) {
        missile.x = sampleX;
        missile.y = sampleY;
        return 'terrain';
      }
    }

    return null;
  }

  // Apply explosion damage to all vehicles within a radius
  // Damage drops off linearly with distance
  applyExplosionDamage(
    cx: number,
    cy: number,
    radius: number,
    maxDamage: number,
    vehicles: Vehicle[]
  ): DamageReport[] {
    const reports: DamageReport[] = [];

    for (const vehicle of vehicles) {
      if (vehicle.destroyed) continue;

      // Distance from center of explosion to center of vehicle
      const vx = vehicle.x;
      const vy = vehicle.y + vehicle.height / 2;
      
      const dx = vx - cx;
      const dy = vy - cy;
      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance <= radius) {
        // Linear damage dropoff
        const pct = 1 - distance / radius;
        const damage = Math.round(maxDamage * pct);
        
        if (damage > 0) {
          const wasDestroyedBefore = vehicle.destroyed;
          vehicle.takeDamage(damage);
          
          reports.push({
            vehicleId: vehicle.id,
            playerName: vehicle.playerName,
            damageDealt: damage,
            killed: vehicle.destroyed && !wasDestroyedBefore,
            fallDamage: false
          });
        }
      }
    }

    return reports;
  }

  // Generates points representing a lightning bolt zigzagging from top to bottom
  // Returns points, and applies terrain destruction and damage along its path
  triggerLightning(
    terrain: Terrain,
    vehicles: Vehicle[]
  ): { points: { x: number; y: number }[]; reports: DamageReport[] } {
    const reports: DamageReport[] = [];
    const points: { x: number; y: number }[] = [];
    
    // Choose random starting x-coordinate at the top
    let curX = Math.random() * (terrain.width * 0.8) + (terrain.width * 0.1);
    let curY = 0;
    points.push({ x: curX, y: curY });

    const stepY = 12; // vertical advancement size
    const maxDev = 16; // maximum horizontal zigzag deviation

    const affectedVehicles: Set<string> = new Set();

    while (curY < terrain.height) {
      // Zigzag step
      curY += stepY;
      curX += (Math.random() * 2 - 1) * maxDev;
      
      // Clamp to screen bounds
      if (curX < 0) curX = 0;
      if (curX >= terrain.width) curX = terrain.width - 1;

      points.push({ x: curX, y: curY });

      // Destroy a small line of terrain along the path
      const lastPt = points[points.length - 2];
      terrain.drillLine(Math.round(lastPt.x), Math.round(lastPt.y), Math.round(curX), Math.round(curY), 6);

      // Check if lightning hits any vehicle
      for (const vehicle of vehicles) {
        if (vehicle.destroyed || affectedVehicles.has(vehicle.id)) continue;

        // Bounding box collision check
        const halfW = vehicle.width / 2;
        if (
          curX >= vehicle.x - halfW - 10 &&
          curX <= vehicle.x + halfW + 10 &&
          curY >= vehicle.y - 10 &&
          curY <= vehicle.y + vehicle.height + 10
        ) {
          // Lightning strike does massive damage!
          const damage = LIGHTNING_DAMAGE;
          const wasDestroyedBefore = vehicle.destroyed;
          vehicle.takeDamage(damage);
          affectedVehicles.add(vehicle.id);

          reports.push({
            vehicleId: vehicle.id,
            playerName: vehicle.playerName,
            damageDealt: damage,
            killed: vehicle.destroyed && !wasDestroyedBefore,
            fallDamage: false
          });
        }
      }
    }

    return { points, reports };
  }
}
export const physics = new PhysicsEngine();
