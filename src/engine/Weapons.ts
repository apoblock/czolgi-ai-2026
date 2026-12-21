// Weapons Definition and Missile Entity

export interface WeaponDef {
  id: string;
  name: string;
  cost: number;
  description: string;
  radius: number;
  damage: number;
}

export const WEAPONS: Record<string, WeaponDef> = {
  default: {
    id: 'default',
    name: 'DEFAULT MISSILE',
    cost: 0,
    description: 'Standard explosive shell. Unlimited stock.',
    radius: 18,
    damage: 40
  },
  heavy: {
    id: 'heavy',
    name: 'HEAVY WARHEAD',
    cost: 1200,
    description: 'Massive payload with an expanded explosion radius.',
    radius: 40,
    damage: 90
  },
  tracer: {
    id: 'tracer',
    name: 'TRACER SHELL',
    cost: 400,
    description: 'Leaves a permanent neon green dot trail of its flight path.',
    radius: 20,
    damage: 45
  },
  gleba: {
    id: 'gleba',
    name: 'GLEBA (SOIL)',
    cost: 800,
    description: 'Generates a mound of dirt upon impact. Bury your enemies!',
    radius: 28,
    damage: 0
  },
  laser: {
    id: 'laser',
    name: 'NEON LASER',
    cost: 1600,
    description: 'Instant linear ray. Ignores gravity and wind, cuts terrain.',
    radius: 6, // Thickness
    damage: 50
  },
  cluster: {
    id: 'cluster',
    name: 'CLUSTER BOMB',
    cost: 2000,
    description: 'Launches a shell that splits into 5 sub-munitions on impact.',
    radius: 16,
    damage: 35
  }
};

export class ActiveMissile {
  id: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number; // velocity x
  vy: number; // velocity y
  weaponId: string;
  ownerVehicleId: string;
  isSubMunition: boolean;
  
  // Track flight history for visual trails
  trail: { x: number; y: number }[] = [];
  
  constructor(
    x: number,
    y: number,
    vx: number,
    vy: number,
    weaponId: string,
    ownerVehicleId: string,
    isSubMunition: boolean = false
  ) {
    this.id = Math.random().toString(36).substring(2, 9);
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = vx;
    this.vy = vy;
    this.weaponId = weaponId;
    this.ownerVehicleId = ownerVehicleId;
    this.isSubMunition = isSubMunition;
    this.trail.push({ x, y });
  }

  // Update projectile physics
  // returns true if it should continue, false if out of bounds (should be removed)
  update(
    dt: number,
    wind: number,
    gravity: number,
    terrainWidth: number,
    terrainHeight: number
  ): boolean {
    // Save previous position
    this.prevX = this.x;
    this.prevY = this.y;
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 200) {
      this.trail.shift();
    }

    // Apply wind acceleration (only on horizontal)
    // Laser does not use this, but laser is solved instantly anyway
    this.vx += wind * dt;
    
    // Apply gravity acceleration
    this.vy += gravity * dt;

    // Apply velocity
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Boundary check
    // If it goes too far off the sides or below the bottom of the screen, destroy it
    if (this.x < -100 || this.x > terrainWidth + 100 || this.y > terrainHeight + 50) {
      return false;
    }

    return true;
  }
}
