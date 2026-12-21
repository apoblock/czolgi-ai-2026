import type { Game } from './Game';
import type { Vehicle } from '../entities/Vehicle';
import { physics } from './Physics';
import { ActiveMissile, WEAPONS } from './Weapons';
import { WIND_ACCEL } from './constants';

export type PlayerKind = 'human' | 'computer';
export type AiLevel = 'moron' | 'shooter' | 'cyborg';

export interface AiMemory {
  targetId: string;
  lastAngle: number;
  lastPower: number;
  lastImpactX: number | null;
  lastWind: number;
  lastShooterX: number;
  lastTargetX: number;
  lastGroundAngle: number;
  shotsFired: number;
}

export interface PlannedShot {
  angle: number;
  power: number;
  weaponId: string;
}

export interface ShopPurchase {
  weaponId: string;
  count: number;
}

const LEVEL = {
  moron: { aimError: 16, powerError: 16, windKnowledge: 0, tiltKnowledge: 0.2, moveKnowledge: 0.15, searchStep: 12 },
  shooter: { aimError: 6, powerError: 7, windKnowledge: 0.55, tiltKnowledge: 0.55, moveKnowledge: 0.6, searchStep: 6 },
  cyborg: { aimError: 2, powerError: 2.5, windKnowledge: 1, tiltKnowledge: 0.8, moveKnowledge: 0.9, searchStep: 3 },
} as const;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randRange(span: number): number {
  return (Math.random() * 2 - 1) * span;
}

export function perceivedGroundAngle(current: number, lastKnown: number, level: AiLevel): number {
  const knowledge = LEVEL[level].tiltKnowledge;
  return lastKnown + (current - lastKnown) * knowledge;
}

function perceivedWind(game: Game, memory: AiMemory | null, level: AiLevel): number {
  if (!memory) return level === 'moron' ? 0 : game.wind;
  return memory.lastWind + (game.wind - memory.lastWind) * LEVEL[level].windKnowledge;
}

function muzzleFor(vehicle: Vehicle, cannonAngle: number, groundAngle: number) {
  const relAngleRad = (cannonAngle * Math.PI) / 180;
  const groundAngleRad = (groundAngle * Math.PI) / 180;
  const ly = -vehicle.height / 2;
  const barrelLength = 16;
  const lMuzzleX = Math.sin(relAngleRad) * barrelLength;
  const lMuzzleY = ly - Math.cos(relAngleRad) * barrelLength;
  const cosG = Math.cos(groundAngleRad);
  const sinG = Math.sin(groundAngleRad);
  const rMuzzleX = lMuzzleX * cosG - lMuzzleY * sinG;
  const rMuzzleY = lMuzzleX * sinG + lMuzzleY * cosG;
  const totalAngleRad = groundAngleRad + relAngleRad;
  return {
    x: vehicle.x + rMuzzleX,
    y: vehicle.y + vehicle.height + rMuzzleY,
    vx: Math.sin(totalAngleRad),
    vy: -Math.cos(totalAngleRad),
  };
}

export function simulateImpactX(
  game: Game,
  shooter: Vehicle,
  angle: number,
  power: number,
  groundAngle: number,
  wind: number
): number {
  const muzzle = muzzleFor(shooter, angle, groundAngle);
  const speed = game.shootingPowerToSpeed(power);
  const missile = new ActiveMissile(muzzle.x, muzzle.y, muzzle.vx * speed, muzzle.vy * speed, 'default', shooter.id);
  const windAccel = wind * WIND_ACCEL;
  const dt = 1 / 60;

  for (let i = 0; i < 480; i++) {
    const alive = missile.update(dt, windAccel, physics.gravity, game.width, game.height);
    if (!alive) return missile.x;
    if (physics.checkCollision(missile, game.terrain, game.vehicles)) {
      return missile.x;
    }
  }

  return missile.x;
}

function searchShot(
  game: Game,
  shooter: Vehicle,
  target: Vehicle,
  level: AiLevel,
  groundAngle: number,
  wind: number
): PlannedShot {
  const step = LEVEL[level].searchStep;
  const preferRight = target.x >= shooter.x;
  let best: PlannedShot = { angle: preferRight ? 45 : -45, power: 55, weaponId: 'default' };
  let bestError = Infinity;

  for (let angle = preferRight ? 10 : -80; preferRight ? angle <= 80 : angle <= -10; angle += step) {
    for (let power = 20; power <= 100; power += step) {
      const impactX = simulateImpactX(game, shooter, angle, power, groundAngle, wind);
      const error = Math.abs(impactX - target.x);
      if (error < bestError) {
        bestError = error;
        best = { angle, power, weaponId: 'default' };
      }
    }
  }

  return best;
}

function chooseWeapon(game: Game, shooter: Vehicle, memory: AiMemory | null): string {
  const stock = game.playerWeaponsStock[shooter.playerIndex];
  if (!stock) return 'default';
  if (memory && memory.lastImpactX !== null && Math.abs(memory.lastImpactX - memory.lastTargetX) < 40) {
    if ((stock.heavy || 0) > 0) return 'heavy';
    if ((stock.cluster || 0) > 0) return 'cluster';
  }
  if ((stock.tracer || 0) > 0 && Math.random() < 0.35) return 'tracer';
  return 'default';
}

export function chooseTarget(
  game: Game,
  shooter: Vehicle,
  previousTargetId: string | null,
  level: AiLevel
): Vehicle | null {
  const enemies = game.vehicles.filter(v => v.playerIndex !== shooter.playerIndex && !v.destroyed);
  if (enemies.length === 0) return null;

  const previous = enemies.find(v => v.id === previousTargetId);
  if (previous) return previous;

  if (level === 'moron') {
    return enemies[Math.floor(Math.random() * enemies.length)];
  }

  if (level === 'cyborg') {
    return [...enemies].sort((a, b) => a.health - b.health || Math.abs(a.x - shooter.x) - Math.abs(b.x - shooter.x))[0];
  }

  return [...enemies].sort((a, b) => Math.abs(a.x - shooter.x) - Math.abs(b.x - shooter.x))[0];
}

export function planShot(
  game: Game,
  shooter: Vehicle,
  target: Vehicle,
  memory: AiMemory | null,
  level: AiLevel
): PlannedShot {
  const tilt = perceivedGroundAngle(shooter.groundAngle, memory?.lastGroundAngle ?? 0, level);
  const wind = perceivedWind(game, memory, level);
  const weaponId = chooseWeapon(game, shooter, memory);
  const error = LEVEL[level];

  let planned: PlannedShot;
  if (!memory || memory.targetId !== target.id || memory.lastImpactX === null) {
    planned = searchShot(game, shooter, target, level, tilt, wind);
  } else {
    const targetShift = (target.x - memory.lastTargetX) * error.moveKnowledge;
    const shooterShift = (shooter.x - memory.lastShooterX) * error.moveKnowledge;
    const observedMiss = target.x + targetShift - memory.lastImpactX - shooterShift;
    const direction = target.x >= shooter.x ? 1 : -1;
    const rangeMiss = observedMiss * direction;

    planned = {
      angle: memory.lastAngle,
      power: clamp(memory.lastPower + rangeMiss * (level === 'moron' ? 0.08 : level === 'shooter' ? 0.16 : 0.22), 10, 100),
      weaponId,
    };

    if (level !== 'moron') {
      const refined = searchShot(game, shooter, target, level, tilt, wind);
      const blend = level === 'cyborg' ? 0.75 : 0.45;
      planned.angle = planned.angle * (1 - blend) + refined.angle * blend;
      planned.power = planned.power * (1 - blend) + refined.power * blend;
    }
  }

  planned.angle = Math.round(clamp(planned.angle + randRange(error.aimError), -90, 90));
  planned.power = Math.round(clamp(planned.power + randRange(error.powerError), 10, 100));
  planned.weaponId = weaponId;
  return planned;
}

export function planMove(game: Game, shooter: Vehicle, target: Vehicle | null, level: AiLevel): number[] {
  if (shooter.type !== 'tank' || shooter.fuel <= 0) return [];

  if (level === 'moron') {
    const dir = Math.random() < 0.5 ? -1 : 1;
    const steps = 2 + Math.floor(Math.random() * 8);
    return Array.from({ length: steps }, () => dir);
  }

  const dirs: number[] = [];
  const slope = Math.abs(shooter.groundAngle);
  if (slope > 28) {
    const dir = shooter.groundAngle > 0 ? -1 : 1;
    const steps = level === 'cyborg' ? 10 : 5;
    for (let i = 0; i < steps; i++) dirs.push(dir);
    return dirs;
  }

  if (target && level === 'cyborg') {
    const dist = Math.abs(target.x - shooter.x);
    if (dist > 520) dirs.push(target.x > shooter.x ? 1 : -1);
    if (dist < 140) dirs.push(target.x > shooter.x ? -1 : 1);
  }

  if (shooter.x < 90) dirs.push(1);
  if (shooter.x > game.width - 90) dirs.push(-1);

  return dirs.slice(0, level === 'cyborg' ? 8 : 4);
}

export function autoBuyLoadout(game: Game, playerIndex: number): ShopPurchase[] {
  const player = game.players[playerIndex];
  const stock = game.playerWeaponsStock[playerIndex];
  if (!player || !stock) return [];

  const order = ['tracer', 'heavy', 'cluster', 'laser', 'gleba'] as const;
  const counts: Record<string, number> = {};
  let bought = true;
  while (bought) {
    bought = false;
    for (const weaponId of order) {
      const cost = WEAPONS[weaponId].cost;
      if (player.money >= cost && (stock[weaponId] || 0) < 3) {
        player.money -= cost;
        stock[weaponId] = (stock[weaponId] || 0) + 1;
        counts[weaponId] = (counts[weaponId] || 0) + 1;
        bought = true;
      }
    }
  }

  return order
    .filter(weaponId => (counts[weaponId] || 0) > 0)
    .map(weaponId => ({ weaponId, count: counts[weaponId] }));
}

export function choosePlacementX(game: Game): number {
  const margin = 100;
  const occupied = game.vehicles.map(v => v.x);
  for (let attempt = 0; attempt < 80; attempt++) {
    const x = Math.floor(Math.random() * (game.width - margin * 2)) + margin;
    if (game.isPlacementClear(x)) return x;
  }
  return game.findOpenPlacementColumn(occupied, margin, game.placementSpacing);
}
