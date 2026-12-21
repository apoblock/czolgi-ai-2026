// Game Engine - State manager, lobby, campaign loop, turn machine, shop, and replay systems

import { Terrain } from './Terrain';
import { Vehicle } from '../entities/Vehicle';
import type { VehicleState, VehicleType } from '../entities/Vehicle';
import { physics } from './Physics';
import type { DamageReport } from './Physics';
import { WEAPONS, ActiveMissile } from './Weapons';
import type { WeaponDef } from './Weapons';
import { ParticleSystem } from './Particle';
import { Camera } from './Camera';
import { audio } from '../audio';
import {
  autoBuyLoadout,
  choosePlacementX,
  chooseTarget,
  planMove,
  planShot,
} from './AI';
import type { AiLevel, AiMemory, PlannedShot, PlayerKind, ShopPurchase } from './AI';
import {
  DEATH_EXPLOSION_DAMAGE,
  DEATH_EXPLOSION_RADIUS,
  DRAW_SURVIVAL_BONUS,
  ELIMINATION_BONUS,
  FALL_DAMAGE_PER_PIXEL,
  FALL_DAMAGE_THRESHOLD,
  HIT_MONEY_PER_HP,
  KILL_BONUS,
  LASER_BEAM_DURATION,
  LASER_MAX_DISTANCE,
  LIGHTNING_CHANCE,
  LIGHTNING_DURATION,
  MAX_SLOPE_DEG,
  MAX_WIND,
  REPLAY_DAMAGE_THRESHOLD,
  ROUND_WIN_BONUS,
  STARTING_MONEY,
  WIND_ACCEL,
} from './constants';

export interface Player {
  index: number;
  name: string;
  color: string;
  money: number;
  score: number;
  wins: number;
  kind: PlayerKind;
  aiLevel: AiLevel;
}

export type GameState = 
  | 'lobby'
  | 'placement'
  | 'play'
  | 'firing'
  | 'falling'
  | 'lightning'
  | 'replay'
  | 'round-over'
  | 'shop'
  | 'match-over';

export interface RoundResult {
  kind: 'win' | 'draw';
  winnerIndex: number | null;
  message: string;
}

export interface LightningReplayCache {
  pre: SavedGameState;
  post: SavedGameState | null;
  points: { x: number; y: number }[];
}

export interface SavedGameState {
  terrainGrid: Uint32Array;
  vehicles: { id: string; state: VehicleState }[];
  wind: number;
  playerWeaponsStock: Record<number, Record<string, number>>;
}

export interface ReplayFrame {
  missiles: { id: string; x: number; y: number; weaponId: string }[];
}

export interface ReplayEvent {
  type: 'explosion' | 'laser' | 'lightning';
  x: number;
  y: number;
  radius: number;
  weaponId?: string;
  points?: { x: number; y: number }[];
}

export class Game {
  // Dimensions
  width: number = 1200;
  height: number = 600;

  // Modules
  terrain: Terrain;
  particles: ParticleSystem;
  camera: Camera;

  // Match configurations
  numPlayersSetting: number = 2;
  vehiclesPerPlayerSetting: number = 2;
  totalRoundsSetting: number = 3;
  maxTurnsSetting: number = 0; // 0 is unlimited
  startingMoneySetting: number = STARTING_MONEY;
  placementTypeSetting: 'random' | 'manual' = 'random';

  // Game lists
  players: Player[] = [];
  vehicles: Vehicle[] = [];
  
  // Game states
  state: GameState = 'lobby';
  currentRound: number = 1;
  currentTurnCount: number = 0;
  wind: number = 0; // -MAX_WIND (left) to MAX_WIND (right)
  
  // Turn structure
  activeVehicleIndex: number = 0;
  activeVehicle: Vehicle | null = null;
  turnOrder: string[] = []; // Vehicle IDs

  // Placement phase variables
  placementList: { playerIndex: number; vehicleIndex: number; vehicleType: VehicleType }[] = [];
  currentPlacementIdx: number = 0;

  // Active projectiles
  missiles: ActiveMissile[] = [];

  // Tracer persistent paths
  persistentTracers: { color: string; points: { x: number; y: number }[] }[] = [];
  laserBeam: { x1: number; y1: number; x2: number; y2: number } | null = null;
  laserBeamTimer: number = 0;
  readonly laserBeamDuration: number = LASER_BEAM_DURATION;
  laserFocusVehicleId: string | null = null;
  pendingLaserSettle: boolean = false;
  laserSettleResume: 'resolve' | 'finish' | null = null;

  // Fall tracking
  isTerrainFalling: boolean = false;
  isVehiclesFalling: boolean = false;
  vehicleFallSpeeds: Record<string, number> = {};
  vehicleFallStarts: Record<string, number> = {};

  // Lightning tracking
  lightningPoints: { x: number; y: number }[] = [];
  lightningTimer: number = 0;
  lightningDuration: number = LIGHTNING_DURATION;

  // Replay System
  preShotState: SavedGameState | null = null;
  postShotState: SavedGameState | null = null;
  recordedFrames: ReplayFrame[] = [];
  recordedEvents: ReplayEvent[] = [];
  replayFrameIdx: number = 0;
  shouldTriggerAutoReplay: boolean = false;
  isReplaySkipRequested: boolean = false;
  isManualReplay: boolean = false;
  replayDelayTimer: number = 0;
  replayEventsTriggered: boolean = false;
  showTurnIndicator: boolean = true;
  replayLastShotCache: {
    pre: SavedGameState;
    post: SavedGameState;
    frames: ReplayFrame[];
    events: ReplayEvent[];
  } | null = null;

  // After lightning, settling should advance the turn without counting a second turn.
  resolvingWeather: boolean = false;
  lightningChance: number = LIGHTNING_CHANCE;
  lastRoundResult: RoundResult | null = null;
  lightningReplayCache: LightningReplayCache | null = null;
  isWeatherReplay: boolean = false;
  weatherReplayTimer: number = 0;
  lastReplayKind: 'shot' | 'lightning' | null = null;
  shotSettledThisTurn: boolean = false;
  lightningReplayWorthy: boolean = false;
  replayRestoreState: SavedGameState | null = null;
  aiActionDelay: number = 1;
  aiMemory: Record<string, AiMemory> = {};
  aiPhase: 'idle' | 'target' | 'move' | 'aim' | 'fire' = 'idle';
  aiPhaseTimer: number = 0;
  aiStatusText: string = '';
  aiPlannedShot: PlannedShot | null = null;
  aiMoveQueue: number[] = [];
  computerShopPurchases: { playerIndex: number; name: string; purchases: ShopPurchase[] }[] = [];
  computerShopRevealTimer: number = 0;
  readonly computerShopRevealDuration: number = 3.5;
  readonly placementSpacing: number = 80;
  readonly drawSurvivalBonus: number = DRAW_SURVIVAL_BONUS;

  // UI update callbacks
  onStateChange: (state: GameState) => void = () => {};
  onUIUpdate: () => void = () => {};
  onShowScoreboard: (reports: DamageReport[]) => void = () => {};

  constructor() {
    this.terrain = new Terrain(this.width, this.height);
    this.particles = new ParticleSystem();
    this.camera = new Camera(window.innerWidth, window.innerHeight, this.width, this.height);
  }

  // Pre-populate players in lobby
  initLobbyPlayers() {
    const colors = ['#66fcf1', '#ff00ff', '#ffd700', '#39ff14'];
    const defaultNames = ['VALKYRIE', 'APOLLO', 'SHADOW', 'TITAN'];
    this.players = [];
    for (let i = 0; i < this.numPlayersSetting; i++) {
      this.players.push({
        index: i,
        name: defaultNames[i],
        color: colors[i],
        money: this.startingMoneySetting,
        score: 0,
        wins: 0,
        kind: 'human',
        aiLevel: 'shooter'
      });
    }
  }

  // Start campaign series
  startCampaign() {
    this.currentRound = 1;
    this.vehicles = [];
    this.aiMemory = {};
    this.prepareShop();
    this.state = 'shop';
    this.onStateChange(this.state);
    this.onUIUpdate();
    this.maybeAutoCloseShop();
  }

  // Setup round
  startRound() {
    this.terrain.generate('hills');
    this.vehicles = [];
    this.missiles = [];
    this.persistentTracers = [];
    this.clearLaserBeam();
    this.pendingLaserSettle = false;
    this.laserSettleResume = null;
    this.laserFocusVehicleId = null;
    this.particles.clear();
    this.currentTurnCount = 0;
    this.randomizeWind();

    // Special weapons persist across rounds and are shared by a player's vehicles.

    if (this.placementTypeSetting === 'manual') {
      this.generateManualPlacementList();
      this.currentPlacementIdx = 0;
      this.state = 'placement';
      this.camera.focusOn(this.width / 2, this.height / 2, 1.0);
      this.onStateChange(this.state);
      this.autoPlaceComputerVehicles();
    } else {
      this.placeVehiclesRandomly();
      this.initializeTurnOrder();
      this.state = 'play';
      this.showTurnIndicator = true;
      this.camera.focusOn(this.activeVehicle!.x, this.activeVehicle!.y, 1.6);
      this.onStateChange(this.state);
      this.beginComputerTurnIfNeeded();
    }
    
    this.onUIUpdate();
  }

  // Generate placement order (snake draft)
  // E.g. for players P0, P1 placing 2 vehicles: P0 -> P1 -> P1 -> P0
  generateManualPlacementList() {
    this.placementList = [];
    
    // We alternate placement classes (Tank first, then Bunker, etc. or user can choose - we alternate)
    for (let vIdx = 0; vIdx < this.vehiclesPerPlayerSetting; vIdx++) {
      const isReversed = vIdx % 2 !== 0;
      const playerOrder: number[] = [];
      for (let pIdx = 0; pIdx < this.players.length; pIdx++) {
        playerOrder.push(pIdx);
      }
      if (isReversed) {
        playerOrder.reverse();
      }

      for (const pIdx of playerOrder) {
        this.placementList.push({
          playerIndex: pIdx,
          vehicleIndex: vIdx,
          vehicleType: this.vehicleTypeForSlot(vIdx)
        });
      }
    }
  }

  // Handle clicking on map to place vehicle
  placeVehicleManual(clickX: number) {
    if (this.state !== 'placement') return;

    if (!this.isPlacementClear(clickX)) {
      this.particles.spawnText(clickX, this.terrain.getTerrainHeight(Math.round(clickX)) - 24, 'TOO CLOSE', '#ff0055');
      return;
    }

    const currentPlacement = this.placementList[this.currentPlacementIdx];
    const player = this.players[currentPlacement.playerIndex];

    const id = `p${player.index}v${currentPlacement.vehicleIndex}`;
    const vehicle = new Vehicle(
      id,
      player.index,
      player.name,
      player.color,
      currentPlacement.vehicleType,
      clickX
    );
    
    this.bindVehicleWeapons(vehicle);

    if (vehicle.type === 'bunker') {
      this.terrain.flatten(vehicle.x, vehicle.width);
    }
    vehicle.snapToTerrain(this.terrain);
    this.vehicles.push(vehicle);

    audio.playBuy();

    this.currentPlacementIdx++;
    if (this.currentPlacementIdx >= this.placementList.length) {
      // Done placement
      this.initializeTurnOrder();
      this.state = 'play';
      this.camera.focusOn(this.activeVehicle!.x, this.activeVehicle!.y, 1.6);
      this.onStateChange(this.state);
      this.beginComputerTurnIfNeeded();
    } else {
      // Focus on center to let next player place
      this.camera.focusOn(this.width / 2, this.height / 2, 1.0);
      this.autoPlaceComputerVehicles();
    }

    this.onUIUpdate();
  }

  // Distribute vehicles randomly
  placeVehiclesRandomly() {
    const minSpacing = this.placementSpacing;
    const margin = 100;
    const cols: number[] = [];

    // Precalculate spaced columns
    for (let p = 0; p < this.players.length; p++) {
      for (let v = 0; v < this.vehiclesPerPlayerSetting; v++) {
        let placed = false;
        let attempts = 0;
        let rx = 0;

        while (!placed && attempts < 100) {
          attempts++;
          rx = Math.floor(Math.random() * (this.width - margin * 2)) + margin;
          
          let tooClose = false;
          for (const cx of cols) {
            if (Math.abs(cx - rx) < minSpacing) {
              tooClose = true;
              break;
            }
          }

          if (!tooClose) {
            placed = true;
          }
        }

        if (!placed) {
          rx = this.findOpenPlacementColumn(cols, margin, minSpacing);
        }
        cols.push(rx);

        const type: VehicleType = this.vehicleTypeForSlot(v);
        const player = this.players[p];
        const id = `p${player.index}v${v}`;
        const vehicle = new Vehicle(id, player.index, player.name, player.color, type, rx);
        
        this.bindVehicleWeapons(vehicle);
        if (type === 'bunker') {
          this.terrain.flatten(vehicle.x, vehicle.width);
        }
        vehicle.snapToTerrain(this.terrain);
        this.vehicles.push(vehicle);
      }
    }
  }

  vehicleTypeForSlot(slot: number): VehicleType {
    return slot % 2 === 0 ? 'tank' : 'bunker';
  }

  isPlacementClear(x: number): boolean {
    return this.vehicles.every(vehicle => Math.abs(vehicle.x - x) >= this.placementSpacing);
  }

  findOpenPlacementColumn(occupied: number[], margin: number, minSpacing: number): number {
    for (let x = margin; x <= this.width - margin; x++) {
      if (occupied.every(cx => Math.abs(cx - x) >= minSpacing)) {
        return x;
      }
    }
    return margin;
  }

  bindVehicleWeapons(vehicle: Vehicle) {
    vehicle.weapons = this.playerWeaponsStock[vehicle.playerIndex];
  }

  clonePlayerWeaponsStock(): Record<number, Record<string, number>> {
    const clone: Record<number, Record<string, number>> = {};
    for (const [index, stock] of Object.entries(this.playerWeaponsStock)) {
      clone[Number(index)] = { ...stock };
    }
    return clone;
  }

  restorePlayerWeaponsStock(saved: Record<number, Record<string, number>>) {
    for (const [index, stock] of Object.entries(saved)) {
      this.playerWeaponsStock[Number(index)] = { ...stock };
    }
    for (const vehicle of this.vehicles) {
      this.bindVehicleWeapons(vehicle);
    }
  }

  // Stock tracking for players between rounds
  playerWeaponsStock: Record<number, Record<string, number>> = {
    0: { default: Infinity, heavy: 0, tracer: 0, gleba: 0, laser: 0, cluster: 0 },
    1: { default: Infinity, heavy: 0, tracer: 0, gleba: 0, laser: 0, cluster: 0 },
    2: { default: Infinity, heavy: 0, tracer: 0, gleba: 0, laser: 0, cluster: 0 },
    3: { default: Infinity, heavy: 0, tracer: 0, gleba: 0, laser: 0, cluster: 0 }
  };

  // Build list of vehicle turn sequence
  initializeTurnOrder() {
    // Sort vehicles linearly: by vehicleIndex first, then playerIndex
    const sortedVehicles = [...this.vehicles].sort((a, b) => {
      const matchA = a.id.match(/p\d+v(\d+)/);
      const matchB = b.id.match(/p\d+v(\d+)/);
      const vIdxA = matchA ? parseInt(matchA[1]) : 0;
      const vIdxB = matchB ? parseInt(matchB[1]) : 0;

      if (vIdxA !== vIdxB) {
        return vIdxA - vIdxB;
      }
      return a.playerIndex - b.playerIndex;
    });

    this.turnOrder = sortedVehicles
      .filter(v => !v.destroyed)
      .map(v => v.id);

    this.activeVehicleIndex = 0;
    this.activeVehicle = this.vehicles.find(v => v.id === this.turnOrder[0]) || null;
    if (this.activeVehicle) {
      this.activeVehicle.refuel();
    }
  }

  randomizeWind() {
    this.wind = Math.round((Math.random() * 2 - 1) * MAX_WIND);
  }

  // Save full game state for replay tracking
  saveState(): SavedGameState {
    return {
      terrainGrid: this.terrain.cloneGrid(),
      vehicles: this.vehicles.map(v => ({ id: v.id, state: v.getState() })),
      wind: this.wind,
      playerWeaponsStock: this.clonePlayerWeaponsStock()
    };
  }

  // Restore game state
  restoreState(saved: SavedGameState) {
    this.terrain.restoreGrid(saved.terrainGrid);
    this.wind = saved.wind;
    if (saved.playerWeaponsStock) {
      this.restorePlayerWeaponsStock(saved.playerWeaponsStock);
    }
    for (const vehicleData of saved.vehicles) {
      const v = this.vehicles.find(x => x.id === vehicleData.id);
      if (v) {
        v.restoreState(vehicleData.state);
        this.bindVehicleWeapons(v);
      }
    }
  }

  // Firing action
  fireWeapon(weaponId: string) {
    if (this.state !== 'play' || !this.activeVehicle) return;

    // Check weapon inventory
    const stock = this.playerWeaponsStock[this.activeVehicle.playerIndex];
    if (!stock || stock[weaponId] <= 0) return;

    // Save pre-shot state
    this.preShotState = this.saveState();
    
    // Clear recording logs
    this.recordedFrames = [];
    this.recordedEvents = [];
    this.shouldTriggerAutoReplay = false;
    this.isReplaySkipRequested = false;
    this.resolvingWeather = false;
    this.shotSettledThisTurn = false;
    this.lightningReplayWorthy = false;
    this.pendingLaserSettle = false;
    this.laserSettleResume = null;

    // Decrement the shared player stock once
    if (weaponId !== 'default') {
      stock[weaponId]--;
    }

    const weapon = WEAPONS[weaponId];
    const muzzle = this.activeVehicle.getCannonMuzzle();

    // Laser resolves instantly!
    if (weaponId === 'laser') {
      audio.playLaser();
      this.camera.shake(8);

      // Cast laser ray (infinite distance line in direction of vx, vy)
      const maxDistance = LASER_MAX_DISTANCE;
      const endX = muzzle.x + muzzle.vx * maxDistance;
      const endY = muzzle.y + muzzle.vy * maxDistance;

      // Drill terrain
      this.terrain.drillLine(
        Math.round(muzzle.x),
        Math.round(muzzle.y),
        Math.round(endX),
        Math.round(endY),
        weapon.radius
      );

      // Record event
      this.recordedEvents.push({
        type: 'laser',
        x: muzzle.x,
        y: muzzle.y,
        radius: weapon.radius,
        points: [{ x: muzzle.x, y: muzzle.y }, { x: endX, y: endY }]
      });
      this.showLaserBeam(muzzle.x, muzzle.y, endX, endY);

      // Spawn glowing beam particles
      for (let d = 0; d < 1200; d += 15) {
        const px = muzzle.x + muzzle.vx * d;
        const py = muzzle.y + muzzle.vy * d;
        if (px < 0 || px >= this.width || py < 0 || py >= this.height) break;
        
        // Spawn cyan spark along ray
        this.particles.spawnExplosionSparks(px, py, '#00ffff', 1);
      }

      // Check damage along ray
      const reports: DamageReport[] = [];
      for (const v of this.vehicles) {
        if (v.destroyed || v.id === this.activeVehicle.id) continue;
        
        // Calculate distance from v to line segment
        const dist = this.pointToLineDistance(v.x, v.y + v.height / 2, muzzle.x, muzzle.y, endX, endY);
        if (dist <= weapon.radius + v.width / 2) {
          const wasDestroyedBefore = v.destroyed;
          v.takeDamage(weapon.damage);
          reports.push({
            vehicleId: v.id,
            playerName: v.playerName,
            damageDealt: weapon.damage,
            killed: v.destroyed && !wasDestroyedBefore,
            fallDamage: false
          });
        }
      }

      // If killed, trigger replay!
      if (reports.some(r => r.killed)) {
        this.shouldTriggerAutoReplay = true;
      }

      // Show temporary scorecard
      if (reports.length > 0) {
        this.onShowScoreboard(reports);
        this.distributeMatchMoney(reports);
        this.spawnCombatTextForReports(reports);
        this.resolveKills(reports);
      }

      // Transition straight to gravity resolution
      this.state = 'falling';
      this.isTerrainFalling = true;
      this.focusLaserShooter();
    } else {
      // Normal projectile physics
      audio.playShoot();
      
      // Calculate initial velocity based on shooting power
      // power is 10 to 100, maps to velocity multiplier
      const initialSpeed = this.shootingPowerToSpeed(this.activeVehicle.shootingPower);
      const vx = muzzle.vx * initialSpeed;
      const vy = muzzle.vy * initialSpeed;

      const missile = new ActiveMissile(
        muzzle.x,
        muzzle.y,
        vx,
        vy,
        weaponId,
        this.activeVehicle.id
      );

      this.missiles.push(missile);
      this.state = 'firing';
      this.camera.focusOn(missile.x, missile.y, 2.2);
    }

    this.onStateChange(this.state);
    this.onUIUpdate();
  }

  shootingPowerToSpeed(power: number): number {
    // Map 10-100 power to velocity range 136-460 pixels/sec
    return 100 + (power / 100) * 360;
  }

  // Distance formula from point (px, py) to line (x1, y1) -> (x2, y2)
  pointToLineDistance(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const A = px - x1;
    const B = py - y1;
    const C = x2 - x1;
    const D = y2 - y1;

    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    let param = -1;
    if (lenSq !== 0) param = dot / lenSq;

    let xx, yy;
    if (param < 0) {
      xx = x1;
      yy = y1;
    } else if (param > 1) {
      xx = x2;
      yy = y2;
    } else {
      xx = x1 + param * C;
      yy = y1 + param * D;
    }

    const dx = px - xx;
    const dy = py - yy;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // Update loop for physics simulation
  update(dt: number) {
    // Frame capped dt to prevent teleporting on lag
    dt = Math.min(dt, 0.03);

    this.camera.update(dt);
    this.particles.update(dt);
    this.updateLaserBeam(dt);

    if (this.state === 'shop') {
      this.updateComputerShopReveal(dt);
    } else if (this.state === 'play') {
      this.updateComputerTurn(dt);
    } else if (this.state === 'firing') {
      this.simulateMissiles(dt);
    } else if (this.state === 'falling') {
      this.simulateGravityAndFalls(dt);
    } else if (this.state === 'lightning') {
      this.simulateLightning(dt);
    } else if (this.state === 'replay') {
      if (this.isWeatherReplay) {
        this.advanceWeatherReplay(dt);
      } else {
        this.updateReplay(dt);
      }
    }
  }

  // Missile physics resolution loop
  simulateMissiles(dt: number) {
    if (this.missiles.length === 0) {
      // All missiles cleared
      this.state = 'falling';
      this.isTerrainFalling = true;
      this.onStateChange(this.state);
      return;
    }

    const windAccel = this.wind * WIND_ACCEL;
    const gravityAccel = physics.gravity;

    // Record missile frame positions for Replay
    const currentFrameMissiles = this.missiles.map(m => ({
      id: m.id,
      x: m.x,
      y: m.y,
      weaponId: m.weaponId
    }));
    this.recordedFrames.push({ missiles: currentFrameMissiles });

    // Focus camera on the first active missile
    const leadMissile = this.missiles[0];
    this.camera.focusOn(leadMissile.x, leadMissile.y, 2.0);

    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const missile = this.missiles[i];

      // Leaves permanent tracers in air
      if (missile.weaponId === 'tracer' && !missile.isSubMunition) {
        if (Math.random() < 0.15) {
          const activePlayer = this.players[this.vehicles.find(v => v.id === missile.ownerVehicleId)!.playerIndex];
          this.persistentTracers.push({
            color: activePlayer.color,
            points: [{ x: missile.x, y: missile.y }]
          });
        }
      }

      // Physics update
      const active = missile.update(dt, windAccel, gravityAccel, this.width, this.height);
      if (!active) {
        this.recordComputerImpact(missile.ownerVehicleId, missile.x);
        this.missiles.splice(i, 1);
        continue;
      }

      // Collision Check
      const hitTarget = physics.checkCollision(missile, this.terrain, this.vehicles);
      if (hitTarget) {
        this.triggerExplosion(missile);
        this.missiles.splice(i, 1);
      }
    }
  }

  // Handle impact explosions
  triggerExplosion(missile: ActiveMissile) {
    const weapon = WEAPONS[missile.weaponId];
    
    audio.playExplosion();
    this.camera.shake(weapon.radius * 0.4);

    this.recordComputerImpact(missile.ownerVehicleId, missile.x);

    // Record explosion event for Replay
    this.recordedEvents.push({
      type: 'explosion',
      x: missile.x,
      y: missile.y,
      radius: weapon.radius,
      weaponId: missile.weaponId
    });

    if (missile.weaponId === 'gleba') {
      // Gleba weapon adds terrain!
      this.terrain.addCircle(missile.x, missile.y, weapon.radius);
      // Spawn sandy particles
      this.particles.spawnDebris(missile.x, missile.y, '#e0c068', 25);
    } else {
      // Destroys terrain
      this.terrain.destroyCircle(missile.x, missile.y, weapon.radius);
      
      // Spawn dust and fire sparks
      this.particles.spawnExplosionSparks(missile.x, missile.y, '#ff4500', 30);
      this.particles.spawnExplosionSparks(missile.x, missile.y, '#ffd700', 20);
      this.particles.spawnDebris(missile.x, missile.y, '#3b5284', 15);
      this.particles.spawnShockwave(missile.x, missile.y, weapon.radius * 1.5, '#ff5500');

      // Apply Damage to vehicles
      const reports = physics.applyExplosionDamage(
        missile.x,
        missile.y,
        weapon.radius,
        weapon.damage,
        this.vehicles
      );

      if (reports.some(r => r.killed || r.damageDealt > REPLAY_DAMAGE_THRESHOLD)) {
        this.shouldTriggerAutoReplay = true;
      }

      if (reports.length > 0) {
        this.onShowScoreboard(reports);
        this.distributeMatchMoney(reports);
        this.spawnCombatTextForReports(reports);
        this.resolveKills(reports);
      }
    }

    // Split Cluster bomb on initial impact
    if (missile.weaponId === 'cluster' && !missile.isSubMunition) {
      const numSplits = 5;
      for (let j = 0; j < numSplits; j++) {
        // Fly upwards in a random direction
        const angle = -Math.PI / 2 + (Math.random() * Math.PI * 0.8 - Math.PI * 0.4);
        const subSpeed = (100 + Math.random() * 80) * 0.7 * 1.25; // +25% cluster scatter range
        const subVx = Math.cos(angle) * subSpeed;
        const subVy = Math.sin(angle) * subSpeed;

        const subMissile = new ActiveMissile(
          missile.x,
          missile.y - 5, // slightly offset upwards
          subVx,
          subVy,
          'default', // splits explode as standard default warheads
          missile.ownerVehicleId,
          true
        );
        this.missiles.push(subMissile);
      }
    }
  }

  // Distribute reward cash to players based on activities
  distributeMatchMoney(reports: DamageReport[]) {
    for (const report of reports) {
      if (report.damageDealt <= 0) continue;

      // Find vehicle attacker (the currently active vehicle)
      if (!this.activeVehicle) continue;
      const attackerIdx = this.activeVehicle.playerIndex;
      const attacker = this.players[attackerIdx];

      // Avoid rewarding self-harm
      const victim = this.vehicles.find(v => v.id === report.vehicleId);
      if (victim && victim.playerIndex === attackerIdx) {
        // Subtract or skip money for friendly fire
        continue;
      }

      let reward = report.damageDealt * HIT_MONEY_PER_HP;

      if (report.killed) {
        reward += KILL_BONUS;
        
        // Check if player is completely eliminated (all their tanks dead)
        if (victim) {
          const victimPlayerIdx = victim.playerIndex;
          const playerTanksLeft = this.vehicles.filter(v => v.playerIndex === victimPlayerIdx && !v.destroyed);
          if (playerTanksLeft.length === 0) {
            // Eliminated player: Extra $2000
            reward += ELIMINATION_BONUS;
          }
        }
      }

      attacker.money += reward;
      attacker.score += reward;
    }
  }

  // Spawns arcade combat text floating on the canvas above vehicles
  spawnCombatTextForReports(reports: DamageReport[]) {
    for (const report of reports) {
      const v = this.vehicles.find(x => x.id === report.vehicleId);
      if (v) {
        if (report.killed) {
          this.particles.spawnText(v.x, v.y - 20, 'DESTROYED!', '#ff0055');
        } else if (report.damageDealt > 0) {
          const color = report.fallDamage ? '#ffd700' : '#ff0055';
          const prefix = report.fallDamage ? 'FALL -' : '-';
          this.particles.spawnText(
            v.x,
            v.y - 12,
            `${prefix}${report.damageDealt} HP`,
            color
          );
        }
      }
    }
  }

  // Processes destroyed vehicles, triggering secondary explosions and chain reactions
  resolveKills(reports: DamageReport[]) {
    const killedReports = reports.filter(r => r.killed);
    if (killedReports.length === 0) return;

    // Trigger auto-replay if anyone is killed
    this.shouldTriggerAutoReplay = true;

    for (const report of killedReports) {
      const v = this.vehicles.find(x => x.id === report.vehicleId);
      if (v) {
        this.triggerVehicleDeathExplosion(v);
      }
    }
  }

  triggerVehicleDeathExplosion(v: Vehicle) {
    audio.playExplosion();
    this.camera.shake(16);

    const exRadius = DEATH_EXPLOSION_RADIUS;
    const cy = v.y + v.height / 2;

    // Destroy terrain
    this.terrain.destroyCircle(v.x, cy, exRadius);

    // Record explosion event for Replays. Lightning kills must not rewrite the shot.
    if (!this.resolvingWeather) {
      this.recordedEvents.push({
        type: 'explosion',
        x: v.x,
        y: cy,
        radius: exRadius,
        weaponId: 'heavy' // visually renders as a heavy explosion
      });
    }

    // Spawn massive fiery particles
    this.particles.spawnExplosionSparks(v.x, cy, '#ff3300', 30);
    this.particles.spawnExplosionSparks(v.x, cy, '#ffcc00', 20);
    this.particles.spawnDebris(v.x, cy, '#333333', 15);
    this.particles.spawnShockwave(v.x, cy, exRadius * 1.5, v.color);
    
    // Spawn floating boom indicator
    this.particles.spawnText(v.x, v.y - 12, 'BOOM!', '#ff0055');

    // Inflict splash damage to surrounding active vehicles
    const chainReports = physics.applyExplosionDamage(
      v.x,
      cy,
      exRadius,
      DEATH_EXPLOSION_DAMAGE,
      this.vehicles
    );

    // If anyone was hit, record/reward/log
    if (chainReports.length > 0) {
      this.onShowScoreboard(chainReports);
      this.distributeMatchMoney(chainReports);
      this.spawnCombatTextForReports(chainReports);
      
      // Recurse: resolve kills inside this chain reaction
      this.resolveKills(chainReports);
    }
  }

  // Handle terrain columns collapsing down and vehicles sliding/falling
  simulateGravityAndFalls(dt: number) {
    if (this.isTerrainFalling) {
      // Apply column consolidation
      const collapsed = this.terrain.applyGravity();
      if (!collapsed) {
        // Terrain is stable! Now let's calculate vehicle falls.
        this.isTerrainFalling = false;
        this.isVehiclesFalling = true;
        this.initVehicleFallSpeeds();
      } else {
        // Create debris during terrain collapse
        if (Math.random() < 0.15) {
          const rx = Math.floor(Math.random() * this.width);
          const ry = this.terrain.getTerrainHeight(rx);
          if (ry < this.height) {
            this.particles.spawnSmoke(rx, ry, 1);
          }
        }
      }
      return;
    }

    if (this.isVehiclesFalling) {
      let anyVehicleMoving = false;
      const reports: DamageReport[] = [];

      for (const vehicle of this.vehicles) {
        // Force updating ground angle to make sure we detect steep slopes after terrain collapses/explosions
        vehicle.updateGroundAngle(this.terrain);

        // Buried vehicles stay on the ground under the hull. Everyone else sits on the surface.
        let targetY: number;
        if (vehicle.isBuriedInDirt(this.terrain)) {
          const halfW = Math.floor(vehicle.width / 2);
          const fromY = vehicle.y + vehicle.height;
          let supportTotal = 0;
          let supportCount = 0;
          for (let dx = -halfW; dx <= halfW; dx++) {
            const tx = Math.round(vehicle.x + dx);
            if (tx >= 0 && tx < this.terrain.width) {
              supportTotal += this.terrain.getSupportHeight(tx, fromY);
              supportCount++;
            }
          }
          const supportY = supportCount > 0 ? supportTotal / supportCount : this.terrain.height;
          targetY = supportY - vehicle.height;
        } else {
          targetY = vehicle.getSurfaceHeight(this.terrain) - vehicle.height;
        }
        const currentY = vehicle.y;
        const dy = targetY - currentY;

        if (dy > 0.5) {
          anyVehicleMoving = true;
          // Fall acceleration
          if (this.vehicleFallStarts[vehicle.id] === undefined) {
            this.vehicleFallStarts[vehicle.id] = currentY;
          }

          const speed = this.vehicleFallSpeeds[vehicle.id] || 0;
          const newSpeed = speed + physics.gravity * dt;
          this.vehicleFallSpeeds[vehicle.id] = newSpeed;

          const stepY = newSpeed * dt;
          vehicle.y = Math.min(targetY, vehicle.y + stepY);

          // Spawn fall smoke
          if (Math.random() < 0.2) {
            this.particles.spawnSmoke(vehicle.x, vehicle.y + vehicle.height, 1);
          }

          // Landed check
          if (vehicle.y >= targetY) {
            const fallStartY = this.vehicleFallStarts[vehicle.id] ?? currentY;
            const fallDist = targetY - fallStartY;
            delete this.vehicleFallStarts[vehicle.id];

            if (!vehicle.destroyed) {
              audio.playFall();
              this.camera.shake(newSpeed * 0.04);

              if (fallDist > FALL_DAMAGE_THRESHOLD) {
                const damage = Math.round((fallDist - FALL_DAMAGE_THRESHOLD) * FALL_DAMAGE_PER_PIXEL);
                if (damage > 0) {
                  const wasDestroyedBefore = vehicle.destroyed;
                  vehicle.takeDamage(damage);
                  
                  reports.push({
                    vehicleId: vehicle.id,
                    playerName: vehicle.playerName,
                    damageDealt: damage,
                    killed: vehicle.destroyed && !wasDestroyedBefore,
                    fallDamage: true
                  });
                }
              }
            }
            this.vehicleFallSpeeds[vehicle.id] = 0;
          }
        } else {
          if (dy < -0.5) {
            // If terrain was created under it (Gleba), push it up instantly
            vehicle.y = targetY;
          }

          // On ground. Slide until the dirt under the hull is no steeper than 60 degrees.
          if (!vehicle.destroyed && vehicle.type === 'tank' && vehicle.isGroundSteeperThan(this.terrain, MAX_SLOPE_DEG)) {
            anyVehicleMoving = true;

            // Slide down: groundAngle > 0 means slope goes down from left to right (so slide right: +1),
            // groundAngle < 0 means slope goes down from right to left (so slide left: -1)
            const slideDir = vehicle.getSlideDirection(this.terrain);
            const slideSpeed = 60; // pixels per second
            vehicle.x += slideDir * slideSpeed * dt;

            // Boundary constraints
            const halfW = vehicle.width / 2;
            if (vehicle.x < halfW) {
              vehicle.x = halfW;
            } else if (vehicle.x > this.width - halfW) {
              vehicle.x = this.width - halfW;
            }

            vehicle.snapToTerrain(this.terrain);

            // Spawn smoke/dust trail
            if (Math.random() < 0.3) {
              this.particles.spawnSmoke(vehicle.x, vehicle.y + vehicle.height, 1);
            }

            // Slide friction damage (10% chance per frame of 1 HP damage)
            if (Math.random() < 0.1) {
              const wasDestroyedBefore = vehicle.destroyed;
              vehicle.takeDamage(1);
              if (vehicle.destroyed && !wasDestroyedBefore) {
                reports.push({
                  vehicleId: vehicle.id,
                  playerName: vehicle.playerName,
                  damageDealt: 1,
                  killed: true,
                  fallDamage: true
                });
              }
            }
          }
        }

        // Offscreen check
        if (vehicle.y >= this.height - 5) {
          const wasDestroyedBefore = vehicle.destroyed;
          vehicle.destroyByFalling();
          
          if (!wasDestroyedBefore) {
            reports.push({
              vehicleId: vehicle.id,
              playerName: vehicle.playerName,
              damageDealt: 100,
              killed: true,
              fallDamage: true
            });
          }
        }
      }

      if (reports.length > 0) {
        this.onShowScoreboard(reports);
        this.distributeMatchMoney(reports);
        this.spawnCombatTextForReports(reports);
        this.resolveKills(reports);
      }

      if (!anyVehicleMoving) {
        this.isVehiclesFalling = false;

        if (this.pendingLaserSettle) {
          this.focusLaserShooter();
          return;
        }
        
        // Both terrain and vehicles are completely settled!
        // Resolve Replay or Next Turn
        this.postShotState = this.saveState();

        // Cache the shot before weather so lightning cannot rewrite it.
        if (!this.resolvingWeather && this.preShotState && this.postShotState) {
          this.replayLastShotCache = {
            pre: this.preShotState,
            post: this.postShotState,
            frames: [...this.recordedFrames],
            events: [...this.recordedEvents]
          };
          this.lastReplayKind = 'shot';
          this.shotSettledThisTurn = true;
        }

        if (this.resolvingWeather && this.lightningReplayCache) {
          this.lightningReplayCache.post = this.saveState();
          if (!this.shotSettledThisTurn) {
            this.lastReplayKind = 'lightning';
          }
        }

        if (this.laserBeam) {
          this.pendingLaserSettle = true;
          this.laserSettleResume = 'resolve';
          this.focusLaserShooter();
          return;
        }

        this.resolveSettledShot();
      }
    }
  }

  initVehicleFallSpeeds() {
    this.vehicleFallSpeeds = {};
    this.vehicleFallStarts = {};
    for (const vehicle of this.vehicles) {
      this.vehicleFallSpeeds[vehicle.id] = 0;
    }
  }

  showLaserBeam(x1: number, y1: number, x2: number, y2: number) {
    this.laserBeam = { x1, y1, x2, y2 };
    this.laserBeamTimer = this.laserBeamDuration;
    if (this.activeVehicle) {
      this.laserFocusVehicleId = this.activeVehicle.id;
    }
  }

  clearLaserBeam() {
    this.laserBeam = null;
    this.laserBeamTimer = 0;
  }

  focusLaserShooter() {
    if (!this.laserFocusVehicleId) return;
    const shooter = this.vehicles.find(vehicle => vehicle.id === this.laserFocusVehicleId);
    if (shooter) {
      this.camera.focusOn(shooter.x, shooter.y, 1.6);
    }
  }

  updateLaserBeam(dt: number) {
    if (this.laserBeam) {
      this.focusLaserShooter();
      this.laserBeamTimer -= dt;
      if (this.laserBeamTimer <= 0) {
        this.clearLaserBeam();
      }
    }

    if (!this.laserBeam && this.pendingLaserSettle) {
      const resume = this.laserSettleResume;
      this.pendingLaserSettle = false;
      this.laserSettleResume = null;
      if (resume === 'finish') {
        this.finishSettling();
      } else {
        this.resolveSettledShot();
      }
    }
  }

  resolveSettledShot() {
    if (this.resolvingWeather) {
      if (this.shotSettledThisTurn && this.shouldTriggerAutoReplay) {
        this.startReplayPlayback();
      } else if (this.shouldReplayLightning()) {
        this.startWeatherReplay();
      } else {
        this.finishSettling();
      }
    } else if (this.shouldTriggerAutoReplay) {
      this.startReplayPlayback();
    } else {
      this.finishSettling();
    }
  }

  getReplayMissilesToDraw() {
    if (this.state !== 'replay' || this.isWeatherReplay) return [];
    const frameIdx = Math.floor(this.replayFrameIdx);
    if (frameIdx < 0 || frameIdx >= this.recordedFrames.length) return [];
    return this.recordedFrames[frameIdx]?.missiles ?? [];
  }

  // Playback dynamic recorded frames
  startReplayPlayback() {
    if (this.replayLastShotCache) {
      this.preShotState = this.replayLastShotCache.pre;
      this.postShotState = this.replayLastShotCache.post;
      this.recordedFrames = this.replayLastShotCache.frames;
      this.recordedEvents = this.replayLastShotCache.events;
    }

    if (!this.preShotState) {
      this.finishSettling();
      return;
    }

    this.replayRestoreState = this.saveState();
    this.shouldTriggerAutoReplay = false;
    this.pendingLaserSettle = false;
    this.laserSettleResume = null;

    // Set state to replay
    this.state = 'replay';
    this.replayFrameIdx = 0;
    this.isReplaySkipRequested = false;
    this.replayDelayTimer = 0;
    this.replayEventsTriggered = false;

    // Load pre-shot state
    this.restoreState(this.preShotState);
    this.particles.clear();
    this.clearLaserBeam();
    this.onStateChange(this.state);
  }

  // Trigger manual replay of last shot
  triggerManualReplay() {
    if (this.state !== 'play') return;

    if (this.lastReplayKind === 'lightning' && this.lightningReplayCache?.post) {
      this.isManualReplay = true;
      this.startWeatherReplay();
      this.isManualReplay = true;
      return;
    }

    if (!this.replayLastShotCache) return;

    this.isManualReplay = true;
    this.preShotState = this.replayLastShotCache.pre;
    this.postShotState = this.replayLastShotCache.post;
    this.recordedFrames = this.replayLastShotCache.frames;
    this.recordedEvents = this.replayLastShotCache.events;
    
    this.startReplayPlayback();
  }

  updateReplay(dt: number) {
    if (this.pendingLaserSettle) {
      this.focusLaserShooter();
      return;
    }

    if (this.isReplaySkipRequested) {
      this.stopReplayPlayback();
      return;
    }

    // Step through recorded frames at 0.5x speed (approx 30 frames per second)
    const currentFrameIdx = Math.floor(this.replayFrameIdx);

    if (currentFrameIdx < this.recordedFrames.length) {
      const frame = this.recordedFrames[currentFrameIdx];
      
      // Update camera focus based on replay missiles
      if (frame && frame.missiles && frame.missiles.length > 0) {
        this.camera.focusOn(frame.missiles[0].x, frame.missiles[0].y, 2.2);
        
        // Spawn visual tracer sparks for show
        for (const m of frame.missiles) {
          if (m.weaponId === 'tracer' && Math.random() < 0.1) {
            const vehicle = this.vehicles.find(v => v.weapons[m.weaponId] !== undefined);
            const playerColor = vehicle ? vehicle.color : '#00ffff';
            this.persistentTracers.push({
              color: playerColor,
              points: [{ x: m.x, y: m.y }]
            });
          }
          if (Math.random() < 0.3) {
            this.particles.spawnSmoke(m.x, m.y, 1);
          }
        }
      }

      this.replayFrameIdx += 30 * dt;
    } else {
      // We reached the end of the flight frames.
      // 1. Trigger the recorded events if we haven't already
      if (!this.replayEventsTriggered) {
        this.replayEventsTriggered = true;
        this.replayDelayTimer = 0;

        for (const event of this.recordedEvents) {
          if (event.type === 'explosion') {
            audio.playExplosion();
            this.camera.shake(event.radius * 0.4);
            
            if (event.weaponId === 'gleba') {
              this.terrain.addCircle(event.x, event.y, event.radius);
              this.particles.spawnDebris(event.x, event.y, '#e0c068', 12);
            } else {
              this.terrain.destroyCircle(event.x, event.y, event.radius);
              this.particles.spawnExplosionSparks(event.x, event.y, '#ff4500', 15);
              this.particles.spawnExplosionSparks(event.x, event.y, '#ffd700', 10);
              this.particles.spawnShockwave(event.x, event.y, event.radius * 1.5, '#ff5500');
            }
          } else if (event.type === 'laser') {
            audio.playLaser();
            this.camera.shake(6);
            const pts = event.points || [];
            if (pts.length >= 2) {
              this.terrain.drillLine(pts[0].x, pts[0].y, pts[1].x, pts[1].y, event.radius);
              this.showLaserBeam(pts[0].x, pts[0].y, pts[1].x, pts[1].y);
              for (let d = 0; d < 1200; d += 30) {
                const dx = pts[1].x - pts[0].x;
                const dy = pts[1].y - pts[0].y;
                const len = Math.sqrt(dx*dx + dy*dy);
                const px = pts[0].x + (dx/len) * d;
                const py = pts[0].y + (dy/len) * d;
                if (px < 0 || px >= this.width || py < 0 || py >= this.height) break;
                this.particles.spawnExplosionSparks(px, py, '#00ffff', 1);
              }
            }
          }
        }

        // Replay physical settling
        while (this.terrain.applyGravity()) {
          // Collapse fully so the replay delay shows the settled crater.
        }

        // Restore final vehicle states so health bars update and wrecks appear during the 1.2s post-explosion delay
        if (this.postShotState) {
          for (const vehicleData of this.postShotState.vehicles) {
            const v = this.vehicles.find(x => x.id === vehicleData.id);
            if (v) {
              v.restoreState(vehicleData.state);
            }
          }
        } else {
          for (const vehicle of this.vehicles) {
            vehicle.snapToTerrain(this.terrain);
          }
        }
      }

      // 2. Wait for a post-explosion delay so particles can be seen
      this.replayDelayTimer += dt;
      if (this.replayDelayTimer >= 1.2 && !this.laserBeam) {
        this.stopReplayPlayback();
      }
    }
  }

  stopReplayPlayback() {
    if (this.replayRestoreState) {
      this.restoreState(this.replayRestoreState);
      this.replayRestoreState = null;
    } else if (this.postShotState) {
      this.restoreState(this.postShotState);
    }
    this.particles.clear();
    
    if (this.isManualReplay) {
      this.isManualReplay = false;
      this.state = 'play';
      this.showTurnIndicator = true;
      if (this.activeVehicle) {
        this.camera.focusOn(this.activeVehicle.x, this.activeVehicle.y, 1.6);
      }
      this.onStateChange(this.state);
      this.onUIUpdate();
    } else {
      this.finishSettling();
    }
  }

  finishSettling() {
    if (this.laserBeam) {
      this.pendingLaserSettle = true;
      this.laserSettleResume = 'finish';
      this.focusLaserShooter();
      return;
    }
    this.pendingLaserSettle = false;
    this.laserSettleResume = null;
    this.laserFocusVehicleId = null;
    if (this.resolvingWeather) {
      this.resolveWeatherAndAdvance();
      return;
    }
    this.finalizeTurn();
  }

  shouldReplayLightning(): boolean {
    return this.lightningReplayWorthy;
  }

  startWeatherReplay() {
    if (!this.lightningReplayCache) {
      this.finishSettling();
      return;
    }

    this.isWeatherReplay = true;
    this.isManualReplay = false;
    this.state = 'replay';
    this.weatherReplayTimer = 0;
    this.isReplaySkipRequested = false;
    this.restoreState(this.lightningReplayCache.pre);
    this.lightningPoints = this.lightningReplayCache.points;
    this.particles.clear();
    audio.playLightning();
    this.onStateChange(this.state);
  }

  advanceWeatherReplay(dt: number) {
    if (this.isReplaySkipRequested) {
      this.stopWeatherReplay();
      return;
    }

    this.weatherReplayTimer += dt;
    this.camera.shake(10 * (1 - this.weatherReplayTimer / this.lightningDuration));

    if (this.weatherReplayTimer >= this.lightningDuration) {
      this.stopWeatherReplay();
    }
  }

  stopWeatherReplay() {
    if (this.lightningReplayCache?.post) {
      this.restoreState(this.lightningReplayCache.post);
    }
    this.particles.clear();
    this.isWeatherReplay = false;
    this.camera.shake(0);

    if (this.isManualReplay) {
      this.isManualReplay = false;
      this.state = 'play';
      this.showTurnIndicator = true;
      if (this.activeVehicle) {
        this.camera.focusOn(this.activeVehicle.x, this.activeVehicle.y, 1.6);
      }
      this.onStateChange(this.state);
      this.onUIUpdate();
      return;
    }

    this.finishSettling();
  }

  applyLightningDamage(reports: DamageReport[]) {
    if (reports.length === 0) return;

    if (reports.some(r => r.killed || r.damageDealt > REPLAY_DAMAGE_THRESHOLD)) {
      this.lightningReplayWorthy = true;
    }

    this.onShowScoreboard(reports);
    this.spawnCombatTextForReports(reports);
    this.resolveKills(reports);
  }

  resolveWeatherAndAdvance() {
    this.resolvingWeather = false;

    const survivingPlayers = new Set(
      this.vehicles
        .filter(v => !v.destroyed)
        .map(v => v.playerIndex)
    );

    if (survivingPlayers.size <= 1) {
      this.finalizeRound(survivingPlayers);
      return;
    }

    if (this.maxTurnsSetting > 0 && this.currentTurnCount >= this.maxTurnsSetting) {
      this.finalizeRound(new Set());
      return;
    }

    this.advanceToNextTurn();
  }

  // Move to next player / evaluate round complete
  finalizeTurn() {
    this.currentTurnCount++;
    this.camera.shake(0);

    // 1. Check for Round Winner
    const survivingPlayers = new Set(
      this.vehicles
        .filter(v => !v.destroyed)
        .map(v => v.playerIndex)
    );

    if (survivingPlayers.size <= 1) {
      // Round is over!
      this.finalizeRound(survivingPlayers);
      return;
    }

    // 2. Check Turn Limit
    if (this.maxTurnsSetting > 0 && this.currentTurnCount >= this.maxTurnsSetting) {
      // Round ends in a Draw (limit reached)
      this.finalizeRound(new Set()); // Draw
      return;
    }

    // 3. Occasional lightning. It is weather, not another player turn.
    const rollLightning = Math.random() < this.lightningChance;
    if (rollLightning) {
      this.beginLightningStrike();
    } else {
      // Advance normally
      this.advanceToNextTurn();
    }
  }

  beginLightningStrike() {
    this.state = 'lightning';
    this.lightningTimer = 0;
    this.resolvingWeather = true;
    this.isWeatherReplay = false;
    audio.playLightning();

    const pre = this.saveState();
    const { points, reports } = physics.triggerLightning(this.terrain, this.vehicles);
    this.lightningPoints = points;
    this.lightningReplayCache = { pre, post: null, points: points.map(p => ({ ...p })) };
    this.lightningReplayWorthy = false;
    if (!this.shotSettledThisTurn) {
      this.lastReplayKind = 'lightning';
    }
    this.applyLightningDamage(reports);
    this.onStateChange(this.state);
  }

  simulateLightning(dt: number) {
    this.lightningTimer += dt;
    this.camera.shake(12 * (1 - this.lightningTimer / this.lightningDuration));

    if (this.lightningTimer >= this.lightningDuration) {
      // Lightning finished, consolidate terrain gravity again
      this.state = 'falling';
      this.isTerrainFalling = true;
      this.onStateChange(this.state);
    }
  }

  advanceToNextTurn() {
    this.shotSettledThisTurn = false;
    if (this.turnOrder.length === 0) {
      this.finalizeRound(new Set());
      return;
    }

    // Find next surviving vehicle in turn list
    let attempts = 0;
    while (attempts < this.turnOrder.length) {
      this.activeVehicleIndex = (this.activeVehicleIndex + 1) % this.turnOrder.length;
      const nextId = this.turnOrder[this.activeVehicleIndex];
      const v = this.vehicles.find(x => x.id === nextId);
      
      if (v && !v.destroyed) {
        this.activeVehicle = v;
        this.activeVehicle.refuel();

        this.state = 'play';
        this.showTurnIndicator = true;
        this.camera.focusOn(v.x, v.y, 1.6);
        this.onStateChange(this.state);
        this.onUIUpdate();
        this.beginComputerTurnIfNeeded();
        return;
      }
      attempts++;
    }

    // Fallback in case everyone is dead
    this.finalizeRound(new Set());
  }

  // End of a Round: distribute round points, then show the result banner
  finalizeRound(survivingPlayerIndices: Set<number>) {
    if (survivingPlayerIndices.size === 1) {
      const winnerIdx = Array.from(survivingPlayerIndices)[0];
      const winner = this.players[winnerIdx];
      winner.money += ROUND_WIN_BONUS;
      winner.score += ROUND_WIN_BONUS;
      winner.wins++;
      this.lastRoundResult = {
        kind: 'win',
        winnerIndex: winnerIdx,
        message: `${winner.name} wins the round!`
      };
    } else {
      for (const player of this.players) {
        const survivors = this.vehicles.filter(v => v.playerIndex === player.index && !v.destroyed).length;
        if (survivors > 0) {
          const bonus = survivors * this.drawSurvivalBonus;
          player.money += bonus;
          player.score += bonus;
        }
      }
      this.lastRoundResult = {
        kind: 'draw',
        winnerIndex: null,
        message: 'Round draw. Surviving vehicles earn a bonus.'
      };
    }

    this.shotSettledThisTurn = false;
    this.camera.focusOn(this.width / 2, this.height / 2, 1.0);
    this.state = 'round-over';
    this.onStateChange(this.state);
    this.onUIUpdate();
  }

  continueAfterRoundResult() {
    if (this.state !== 'round-over') return;

    if (this.currentRound >= this.totalRoundsSetting) {
      this.state = 'match-over';
    } else {
      this.prepareShop();
      this.state = 'shop';
    }

    this.onStateChange(this.state);
    this.onUIUpdate();
    this.maybeAutoCloseShop();
  }

  // Complete intermission and proceed
  closeShopAndStart() {
    // Opening shop happens before round 1, so the first close starts that round.
    if (this.vehicles.length === 0) {
      this.startRound();
      return;
    }

    this.currentRound++;
    
    // Clear weapons bought in this shop into playerStock.
    // They are already written to playerWeaponsStock on purchase.
    
    if (this.currentRound > this.totalRoundsSetting) {
      // End of Campaign!
      this.state = 'match-over';
      this.onStateChange(this.state);
    } else {
      this.startRound();
    }
  }

  resetCampaign() {
    this.state = 'lobby';
    this.initLobbyPlayers();
    this.onStateChange(this.state);
  }

  isComputerPlayer(playerIndex: number): boolean {
    return this.players[playerIndex]?.kind === 'computer';
  }

  isComputerTurn(): boolean {
    return !!this.activeVehicle && this.isComputerPlayer(this.activeVehicle.playerIndex);
  }

  prepareShop() {
    this.computerShopPurchases = [];
    this.computerShopRevealTimer = 0;
    for (const player of this.players) {
      if (player.kind === 'computer') {
        this.computerShopPurchases.push({
          playerIndex: player.index,
          name: player.name,
          purchases: autoBuyLoadout(this, player.index),
        });
      }
    }
  }

  maybeAutoCloseShop() {
    this.computerShopRevealTimer = 0;
  }

  isComputerOnlyShop(): boolean {
    return this.players.length > 0 && this.players.every(player => player.kind === 'computer');
  }

  updateComputerShopReveal(dt: number) {
    if (!this.isComputerOnlyShop()) return;
    this.computerShopRevealTimer += dt;
    if (this.computerShopRevealTimer >= this.computerShopRevealDuration) {
      this.closeShopAndStart();
    }
  }

  autoPlaceComputerVehicles() {
    while (this.state === 'placement' && this.currentPlacementIdx < this.placementList.length) {
      const current = this.placementList[this.currentPlacementIdx];
      if (!this.isComputerPlayer(current.playerIndex)) break;
      this.placeVehicleManual(choosePlacementX(this));
    }
  }

  beginComputerTurnIfNeeded() {
    if (this.state === 'play' && this.isComputerTurn()) {
      this.beginComputerTurn();
    } else {
      this.aiPhase = 'idle';
      this.aiStatusText = '';
      this.onUIUpdate();
    }
  }

  beginComputerTurn() {
    if (!this.activeVehicle || !this.isComputerTurn()) return;
    this.aiPhase = 'target';
    this.aiPhaseTimer = 0;
    this.aiPlannedShot = null;
    this.aiMoveQueue = [];
    this.aiStatusText = `${this.players[this.activeVehicle.playerIndex].name} is choosing a target`;
    this.onUIUpdate();
    if (this.aiActionDelay <= 0) {
      this.advanceComputerPhase();
    }
  }

  updateComputerTurn(dt: number) {
    if (!this.isComputerTurn() || this.aiPhase === 'idle') return;

    if (this.aiPhase === 'move' && this.aiMoveQueue.length > 0 && this.activeVehicle) {
      const dir = this.aiMoveQueue.shift() as -1 | 1;
      this.activeVehicle.move(dir, this.terrain);
      this.camera.focusOn(this.activeVehicle.x, this.activeVehicle.y, 1.6);
      this.onUIUpdate();
    }

    this.aiPhaseTimer += dt;
    if (this.aiPhaseTimer < this.aiActionDelay) return;
    this.advanceComputerPhase();
  }

  advanceComputerPhase() {
    if (!this.activeVehicle || !this.isComputerTurn()) return;
    const shooter = this.activeVehicle;
    const player = this.players[shooter.playerIndex];
    const memory = this.aiMemory[shooter.id] || null;

    if (this.aiPhase === 'target') {
      const target = chooseTarget(this, shooter, memory?.targetId ?? null, player.aiLevel);
      if (!target) {
        this.finalizeTurn();
        return;
      }
      this.aiMemory[shooter.id] = {
        targetId: target.id,
        lastAngle: memory?.lastAngle ?? shooter.cannonAngle,
        lastPower: memory?.lastPower ?? shooter.shootingPower,
        lastImpactX: memory?.targetId === target.id ? memory.lastImpactX : null,
        lastWind: memory?.lastWind ?? this.wind,
        lastShooterX: memory?.lastShooterX ?? shooter.x,
        lastTargetX: memory?.lastTargetX ?? target.x,
        lastGroundAngle: memory?.lastGroundAngle ?? shooter.groundAngle,
        shotsFired: memory?.targetId === target.id ? memory.shotsFired : 0,
      };
      this.aiStatusText = `${player.name} is targeting ${target.playerName}`;
      this.aiPhase = 'move';
      this.aiPhaseTimer = 0;
      this.aiMoveQueue = planMove(this, shooter, target, player.aiLevel);
      this.onUIUpdate();
      if (this.aiActionDelay <= 0) this.advanceComputerPhase();
      return;
    }

    if (this.aiPhase === 'move') {
      while (this.aiMoveQueue.length > 0) {
        const dir = this.aiMoveQueue.shift() as -1 | 1;
        shooter.move(dir, this.terrain);
      }
      this.aiStatusText = `${player.name} is aiming`;
      this.aiPhase = 'aim';
      this.aiPhaseTimer = 0;
      const target = this.vehicles.find(v => v.id === this.aiMemory[shooter.id]?.targetId) || null;
      if (target) {
        this.aiPlannedShot = planShot(this, shooter, target, this.aiMemory[shooter.id], player.aiLevel);
        shooter.cannonAngle = Math.round(this.aiPlannedShot.angle);
        shooter.shootingPower = Math.round(this.aiPlannedShot.power);
        shooter.selectedWeaponId = this.aiPlannedShot.weaponId;
      }
      this.onUIUpdate();
      if (this.aiActionDelay <= 0) this.advanceComputerPhase();
      return;
    }

    if (this.aiPhase === 'aim') {
      this.aiStatusText = `${player.name} is firing`;
      this.aiPhase = 'fire';
      this.aiPhaseTimer = 0;
      this.onUIUpdate();
      if (this.aiActionDelay <= 0) this.advanceComputerPhase();
      return;
    }

    if (this.aiPhase === 'fire') {
      const shot = this.aiPlannedShot;
      const memoryNow = this.aiMemory[shooter.id];
      if (shot && memoryNow) {
        memoryNow.lastAngle = shot.angle;
        memoryNow.lastPower = shot.power;
        memoryNow.lastWind = this.wind;
        memoryNow.lastShooterX = shooter.x;
        memoryNow.lastGroundAngle = shooter.groundAngle;
        memoryNow.shotsFired += 1;
        const target = this.vehicles.find(v => v.id === memoryNow.targetId);
        if (target) memoryNow.lastTargetX = target.x;
        shooter.cannonAngle = Math.round(shot.angle);
        shooter.shootingPower = Math.round(shot.power);
        this.fireWeapon(shot.weaponId);
      } else {
        this.finalizeTurn();
      }
      this.aiPhase = 'idle';
    }
  }

  recordComputerImpact(ownerVehicleId: string, impactX: number) {
    const memory = this.aiMemory[ownerVehicleId];
    if (memory) {
      memory.lastImpactX = impactX;
    }
  }
}
export const gameInstance = new Game();
export type { WeaponDef };
export { WEAPONS };
export { ActiveMissile };
