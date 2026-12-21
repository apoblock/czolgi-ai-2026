// Vehicle Entity - Base class for Tanks and Bunkers

import { Terrain } from '../engine/Terrain';
import { MAX_SLOPE_DEG } from '../engine/constants';

export type VehicleType = 'tank' | 'bunker';

export interface VehicleState {
  x: number;
  y: number;
  health: number;
  destroyed: boolean;
  fuel: number;
  cannonAngle: number;
  shootingPower: number;
  weapons: Record<string, number>;
  groundAngle: number; // Tilting state
  selectedWeaponId?: string;
}

export class Vehicle {
  id: string;
  playerIndex: number;
  playerName: string;
  color: string; // CSS color string (e.g., '#ff0055')
  type: VehicleType;
  x: number; // Column index (center of vehicle)
  y: number = 0; // Top of terrain height (bottom of vehicle rests here)
  width: number = 24;
  height: number = 12;
  
  health: number = 100;
  maxHealth: number = 100;
  armor: number = 1.0; // Damage multiplier (1.0 = standard, 0.67 = bunker +50% armor)
  
  fuel: number = 100;
  maxFuel: number = 100;
  
  cannonAngle: number = 0; // -90 (left) to 90 (right), 0 is straight up
  shootingPower: number = 50; // 10 to 100
  groundAngle: number = 0; // Slope tilt angle in degrees (0 is flat)
  selectedWeaponId: string = 'default';
  
  destroyed: boolean = false;
  weapons: Record<string, number> = {
    'default': Infinity,
    'heavy': 0,
    'tracer': 0,
    'gleba': 0,
    'laser': 0,
    'cluster': 0
  };

  constructor(
    id: string,
    playerIndex: number,
    playerName: string,
    color: string,
    type: VehicleType,
    startX: number
  ) {
    this.id = id;
    this.playerIndex = playerIndex;
    this.playerName = playerName;
    this.color = color;
    this.type = type;
    this.x = startX;
    
    if (type === 'bunker') {
      this.maxHealth = 100;
      this.health = 100;
      this.armor = 0.667; // Takes 33% less damage (equivalent to 1.5x effective HP)
      this.fuel = 0;
      this.maxFuel = 0;
      this.width = 24;
      this.height = 14;
    } else {
      this.maxHealth = 100;
      this.health = 100;
      this.armor = 1.0;
      this.fuel = 100;
      this.maxFuel = 100;
      this.width = 26;
      this.height = 12;
    }
  }

  isBuriedInDirt(terrain: Terrain): boolean {
    const surfaceY = terrain.getTerrainHeight(Math.round(this.x));
    return surfaceY < this.y;
  }

  isSurroundedByDirt(terrain: Terrain): boolean {
    if (!this.isBuriedInDirt(terrain)) return false;

    const midY = this.y + this.height / 2;
    const left = this.x - this.width / 2 - 1;
    const right = this.x + this.width / 2 + 1;
    return terrain.isSolid(left, midY) && terrain.isSolid(right, midY);
  }

  getSurfaceHeight(terrain: Terrain, atX: number = this.x): number {
    const halfW = Math.floor(this.width / 2);
    let totalY = 0;
    let count = 0;

    for (let dx = -halfW; dx <= halfW; dx++) {
      const tx = Math.round(atX + dx);
      if (tx >= 0 && tx < terrain.width) {
        totalY += terrain.getTerrainHeight(tx);
        count++;
      }
    }

    return count > 0 ? totalY / count : terrain.height;
  }

  getMaxGroundStep(terrain: Terrain): number {
    const halfW = Math.floor(this.width / 2);
    const left = Math.round(this.x - halfW);
    const right = Math.round(this.x + halfW);
    let maxStep = 0;

    for (let x = left; x < right; x++) {
      maxStep = Math.max(maxStep, Math.abs(terrain.getTerrainHeight(x + 1) - terrain.getTerrainHeight(x)));
    }

    return maxStep;
  }

  static readonly MAX_SLOPE_DEG = MAX_SLOPE_DEG;

  isGroundSteeperThan(terrain: Terrain, degree: number): boolean {
    this.updateGroundAngle(terrain);
    if (Math.abs(this.groundAngle) > degree) return true;
    if (this.getMaxGroundStep(terrain) <= 1) return false;

    // Pixel craters can leave 2px wall steps under the tracks. A tank is settled
    // once it is sitting in the bowl, even if those wall pixels are still steep.
    const halfW = Math.floor(this.width / 2);
    const midH = terrain.getTerrainHeight(Math.round(this.x));
    const leftH = terrain.getTerrainHeight(Math.round(this.x - halfW));
    const rightH = terrain.getTerrainHeight(Math.round(this.x + halfW));
    const sittingInBowl = midH >= leftH && midH >= rightH;
    return !sittingInBowl;
  }

  getSlideDirection(terrain: Terrain): -1 | 1 {
    if (this.groundAngle > 0) return 1;
    if (this.groundAngle < 0) return -1;

    const halfW = Math.floor(this.width / 2);
    const leftH = terrain.getTerrainHeight(Math.round(this.x - halfW));
    const rightH = terrain.getTerrainHeight(Math.round(this.x + halfW));
    return leftH > rightH ? -1 : 1;
  }

  // Calculate and update the hull tilt angle based on the terrain heights below its edges
  updateGroundAngle(terrain: Terrain) {
    if (this.destroyed) {
      this.groundAngle = 0;
      return;
    }

    const halfW = Math.floor(this.width / 2);
    const x1 = this.x - halfW;
    const x2 = this.x + halfW;
    const y1 = terrain.getTerrainHeight(Math.round(x1));
    const y2 = terrain.getTerrainHeight(Math.round(x2));

    const dy = y2 - y1;
    const dx = this.width;

    // Angle of slope in radians, then converted to degrees
    const angleRad = Math.atan2(dy, dx);
    this.groundAngle = (angleRad * 180) / Math.PI;
  }

  // Position the vehicle on the terrain surface, unless dirt has buried it.
  snapToTerrain(terrain: Terrain) {
    if (!this.isBuriedInDirt(terrain)) {
      this.y = this.getSurfaceHeight(terrain) - this.height;
    }

    // Snapping also updates tilt angle
    this.updateGroundAngle(terrain);

    // Check if fallen below screen
    if (!this.destroyed && this.y >= terrain.height - 2) {
      this.destroyByFalling();
    }
  }

  // Moves the vehicle. Returns true if successfully moved.
  move(dir: -1 | 1, terrain: Terrain): boolean {
    if (this.destroyed || this.type === 'bunker' || this.fuel <= 0) return false;
    if (this.isSurroundedByDirt(terrain)) return false;

    this.updateGroundAngle(terrain);

    const targetX = this.x + dir * 2; // move 2 pixels at a time
    if (targetX < this.width / 2 || targetX > terrain.width - this.width / 2) return false;

    // Check slope against the visible surface so tanks climb hills instead of entering them.
    const currentH = terrain.getTerrainHeight(Math.round(this.x));
    const targetH = terrain.getTerrainHeight(Math.round(targetX));
    const dy = targetH - currentH;
    const maxStepDy = 2 * Math.tan((Vehicle.MAX_SLOPE_DEG * Math.PI) / 180);

    // Verify target ground angle is not over 60 degrees
    const halfW = Math.floor(this.width / 2);
    const tx1 = targetX - halfW;
    const tx2 = targetX + halfW;
    const ty1 = terrain.getTerrainHeight(Math.round(tx1));
    const ty2 = terrain.getTerrainHeight(Math.round(tx2));
    const tAngleRad = Math.atan2(ty2 - ty1, this.width);
    const tAngleDeg = (tAngleRad * 180) / Math.PI;

    // Tanks can drive up or down slopes of 60 degrees or less.
    if (Math.abs(dy) > maxStepDy) {
      return false; // Slope too steep!
    }
    if (Math.abs(tAngleDeg) > Vehicle.MAX_SLOPE_DEG) {
      return false; // Slope too steep!
    }

    this.x = targetX;
    this.snapToTerrain(terrain);
    this.fuel -= Math.abs(dir) * 2;
    if (this.fuel < 0) this.fuel = 0;

    return true;
  }

  // Refuel at start of turn
  refuel() {
    if (this.type === 'tank') {
      this.fuel = this.maxFuel;
    }
  }

  takeDamage(amount: number) {
    if (this.destroyed) return;
    
    const actualDamage = amount * this.armor;
    this.health -= Math.round(actualDamage);
    
    if (this.health <= 0) {
      this.health = 0;
      this.destroyed = true;
    }
  }

  destroyByFalling() {
    this.health = 0;
    this.destroyed = true;
  }

  // Get start coordinates of missile shot (muzzle of the cannon in global coordinates)
  getCannonMuzzle(
    cannonAngle: number = this.cannonAngle,
    groundAngle: number = this.groundAngle
  ): { x: number; y: number; vx: number; vy: number } {
    const relAngleRad = (cannonAngle * Math.PI) / 180;
    const groundAngleRad = (groundAngle * Math.PI) / 180;

    // Cannon base in local coordinates relative to pivot: (0, -this.height / 2)
    const lx = 0;
    const ly = -this.height / 2;

    // Cannon muzzle tip in local coordinates
    const barrelLength = 16;
    const lMuzzleX = lx + Math.sin(relAngleRad) * barrelLength;
    const lMuzzleY = ly - Math.cos(relAngleRad) * barrelLength;

    // Rotate local coordinate tip vector by the groundAngle
    const cosG = Math.cos(groundAngleRad);
    const sinG = Math.sin(groundAngleRad);
    const rMuzzleX = lMuzzleX * cosG - lMuzzleY * sinG;
    const rMuzzleY = lMuzzleX * sinG + lMuzzleY * cosG;

    // Translate by pivot (this.x, this.y + this.height) to map to world coordinates
    const muzzleX = this.x + rMuzzleX;
    const muzzleY = this.y + this.height + rMuzzleY;

    // Global velocity direction vector (sum of tilt angle and barrel offset angle)
    const totalAngleRad = groundAngleRad + relAngleRad;
    const vx = Math.sin(totalAngleRad);
    const vy = -Math.cos(totalAngleRad);

    return { x: muzzleX, y: muzzleY, vx, vy };
  }

  // Save state for replays
  getState(): VehicleState {
    return {
      x: this.x,
      y: this.y,
      health: this.health,
      destroyed: this.destroyed,
      fuel: this.fuel,
      cannonAngle: this.cannonAngle,
      shootingPower: this.shootingPower,
      weapons: { ...this.weapons },
      groundAngle: this.groundAngle,
      selectedWeaponId: this.selectedWeaponId
    };
  }

  // Restore state from replays
  restoreState(state: VehicleState) {
    this.x = state.x;
    this.y = state.y;
    this.health = state.health;
    this.destroyed = state.destroyed;
    this.fuel = state.fuel;
    this.cannonAngle = state.cannonAngle;
    this.shootingPower = state.shootingPower;
    this.weapons = { ...state.weapons };
    this.groundAngle = state.groundAngle || 0;
    this.selectedWeaponId = state.selectedWeaponId || 'default';
  }

  // Render vehicle to canvas
  draw(ctx: CanvasRenderingContext2D, isCurrentActive: boolean) {
    if (this.destroyed) {
      // Draw wreck (a small gray pile with smoke trail)
      ctx.fillStyle = '#2e2e2e';
      ctx.beginPath();
      ctx.ellipse(this.x, this.y + this.height - 2, this.width / 2, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#4a4a4a';
      ctx.beginPath();
      ctx.arc(this.x - 3, this.y + this.height - 5, 3, 0, Math.PI * 2);
      ctx.arc(this.x + 4, this.y + this.height - 4, 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    ctx.save();
    // Translate context origin to pivot point: bottom center of vehicle
    ctx.translate(this.x, this.y + this.height);
    // Rotate canvas by ground tilt angle
    ctx.rotate((this.groundAngle * Math.PI) / 180);

    // Glowing border styling
    ctx.shadowBlur = isCurrentActive ? 12 : 3;
    ctx.shadowColor = this.color;

    // 1. Draw Cannon Barrel relative to local space
    const cannonAngleRad = (this.cannonAngle * Math.PI) / 180;
    const barrelLength = 16;
    const localBaseY = -this.height / 2;
    const localMuzzleX = Math.sin(cannonAngleRad) * barrelLength;
    const localMuzzleY = localBaseY - Math.cos(cannonAngleRad) * barrelLength;

    ctx.strokeStyle = this.color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, localBaseY);
    ctx.lineTo(localMuzzleX, localMuzzleY);
    ctx.stroke();

    // Draw Muzzle Brake relative to barrel tip
    ctx.fillStyle = '#ffffff';
    ctx.shadowBlur = 0;
    ctx.save();
    ctx.translate(localMuzzleX, localMuzzleY);
    ctx.rotate(cannonAngleRad);
    ctx.fillRect(-2.5, -2, 5, 3);
    ctx.restore();

    // Setup shadow for vehicle body
    ctx.shadowBlur = isCurrentActive ? 12 : 3;
    ctx.shadowColor = this.color;

    if (this.type === 'bunker') {
      // --- DETAILED BUNKER SPRITE (local coordinates) ---
      // Foundation (Concrete slab)
      ctx.fillStyle = '#3a3d40'; 
      ctx.fillRect(-this.width / 2, -4, this.width, 4);
      // Concrete slots
      ctx.fillStyle = '#1d2022';
      ctx.fillRect(-this.width / 2 + 3, -3, 4, 2);
      ctx.fillRect(this.width / 2 - 7, -3, 4, 2);

      // Main Armored Dome
      ctx.fillStyle = '#5c636a'; 
      ctx.beginPath();
      ctx.arc(0, -2, this.width / 2 - 1, Math.PI, 0);
      ctx.fill();

      // Top Dome Cap
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(0, -2, this.width / 3, Math.PI, 0);
      ctx.fill();

      // Gun port cover
      ctx.fillStyle = '#1a1c1e';
      ctx.beginPath();
      ctx.arc(0, localBaseY + 3, 4, 0, Math.PI * 2);
      ctx.fill();

      // Rivets
      ctx.fillStyle = '#ffffff';
      ctx.shadowBlur = 0;
      for (let rx = -this.width / 2 + 4; rx <= this.width / 2 - 4; rx += 5) {
        ctx.beginPath();
        ctx.arc(rx, -6, 1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Warning stripe
      ctx.fillStyle = '#ffd700'; 
      ctx.fillRect(-6, -8, 12, 2);
      ctx.fillStyle = '#000000'; 
      ctx.fillRect(-4, -8, 2, 2);
      ctx.fillRect(2, -8, 2, 2);

    } else {
      // --- DETAILED TANK SPRITE (local coordinates) ---
      // Caterpillar Treads Outline
      ctx.fillStyle = '#1c1d21'; 
      ctx.beginPath();
      ctx.rect(-this.width / 2, -5, this.width, 5);
      ctx.fill();

      // Internal gear wheels
      ctx.fillStyle = '#6c757d'; 
      ctx.shadowBlur = 0;
      const wheelRadius = 1.8;
      const wheelSpacing = (this.width - 6) / 3;
      for (let i = 0; i < 4; i++) {
        const wx = -this.width / 2 + 3 + i * wheelSpacing;
        ctx.beginPath();
        ctx.arc(wx, -2.5, wheelRadius, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(wx, -2.5, 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6c757d'; 
      }

      // Tread notches
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1;
      for (let tx = -this.width / 2; tx <= this.width / 2; tx += 4) {
        ctx.beginPath();
        ctx.moveTo(tx, -5);
        ctx.lineTo(tx, -4);
        ctx.stroke();
      }

      // Main Armored Hull
      ctx.fillStyle = '#495057'; 
      ctx.beginPath();
      ctx.moveTo(-this.width / 2 + 2, -5);
      ctx.lineTo(-this.width / 2 + 4, -this.height + 4);
      ctx.lineTo(this.width / 2 - 4, -this.height + 4);
      ctx.lineTo(this.width / 2 - 2, -5);
      ctx.closePath();
      ctx.fill();

      // Player colored armor shield plating
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.moveTo(-this.width / 3, -5);
      ctx.lineTo(-this.width / 4, -this.height + 5);
      ctx.lineTo(this.width / 4, -this.height + 5);
      ctx.lineTo(this.width / 3, -5);
      ctx.closePath();
      ctx.fill();

      // Turret Cabin
      ctx.fillStyle = '#212529'; 
      ctx.beginPath();
      ctx.rect(-5, -this.height, 10, 5);
      ctx.fill();

      ctx.fillStyle = this.color; 
      ctx.beginPath();
      ctx.arc(0, -this.height + 2.5, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Cabin Window
      ctx.fillStyle = '#00ffff';
      ctx.fillRect(1, -this.height + 1, 2, 1.5);

      // Rivets
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-this.width / 3 + 1, -this.height + 5, 0.7, 0, Math.PI * 2);
      ctx.arc(this.width / 3 - 1, -this.height + 5, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore(); // Restore local transform matrix

    // Health bar above vehicle if damaged or active (remains horizontal in world space!)
    if (isCurrentActive || this.health < this.maxHealth) {
      const barW = this.width + 4;
      const barH = 3;
      const bx = this.x - barW / 2;
      const by = this.y - 12;

      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(bx, by, barW, barH);

      const healthPct = this.health / this.maxHealth;
      ctx.fillStyle = healthPct > 0.5 ? '#14FF39' : healthPct > 0.25 ? '#FFAA00' : '#FF0055';
      ctx.fillRect(bx, by, barW * healthPct, barH);
    }
  }
}
