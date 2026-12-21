// Terrain Engine - Handles pixel-level terrain representation and physics

export class Terrain {
  width: number;
  height: number;
  grid: Uint32Array; // 32-bit colors. 0 is empty sky.
  dirty: boolean = true;

  // Retro terrain color palette (neon values)
  static COLORS = {
    SKY: 0x00000000,
    GRASS: 0xFF39FF14, // Neon green (AARRGGBB in little endian: BB GG RR AA)
    DIRT: 0xFF8B4513,  // Brown
    ROCK: 0xFF4A4A4A,  // Dark gray
    SAND: 0xFFE0C068,  // Sandy yellow (for Gleba)
  };

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.grid = new Uint32Array(width * height);
  }

  // Generate random rolling hills with grass/dirt/rock layers
  generate(type: 'hills' | 'canyons' | 'valleys' = 'hills') {
    this.grid.fill(0);

    const baseHeight = this.height * 0.65;
    const amplitude1 = this.height * 0.15;
    const amplitude2 = this.height * 0.05;
    const freq1 = 0.003;
    const freq2 = 0.015;

    for (let x = 0; x < this.width; x++) {
      let heightOffset = 0;
      if (type === 'hills') {
        heightOffset = Math.sin(x * freq1) * amplitude1 + Math.sin(x * freq2) * amplitude2;
      } else if (type === 'canyons') {
        heightOffset = Math.cos(x * freq1) * amplitude1 + Math.abs(Math.sin(x * freq2)) * amplitude2 * 2;
      } else {
        heightOffset = -Math.abs(Math.sin(x * freq1)) * amplitude1 * 1.5;
      }

      const surfaceY = Math.round(baseHeight + heightOffset);

      for (let y = 0; y < this.height; y++) {
        if (y >= surfaceY) {
          const depth = y - surfaceY;
          let color = 0;

          if (depth === 0 || depth === 1) {
            // Grass layer
            color = 0xFF14FF39; // Green (AABBGGRR)
          } else if (depth < 45) {
            // Dirt layer
            color = 0xFF2A52BE; // Indigo/dark blue dirt
            // Add some noise texture
            if (Math.random() < 0.1) color = 0xFF1E3A8A;
          } else {
            // Rock layer
            color = 0xFF5F5F5F; // Gray rock
            if (Math.random() < 0.15) color = 0xFF3F3F3F;
          }

          this.grid[y * this.width + x] = color;
        }
      }
    }
    this.dirty = true;
  }

  // Get Y coordinate of the first solid pixel scanning from top
  getTerrainHeight(x: number): number {
    if (x < 0 || x >= this.width) return this.height;
    
    for (let y = 0; y < this.height; y++) {
      if (this.grid[y * this.width + x] !== 0) {
        return y;
      }
    }
    return this.height;
  }

  // First solid pixel at or below fromY. Used so vehicles stay on the ground
  // they are standing on even if dirt is later piled above them.
  getSupportHeight(x: number, fromY: number): number {
    if (x < 0 || x >= this.width) return this.height;

    const startY = Math.max(0, Math.floor(fromY));
    for (let y = startY; y < this.height; y++) {
      if (this.grid[y * this.width + x] !== 0) {
        return y;
      }
    }
    return this.height;
  }

  isSolid(x: number, y: number): boolean {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    return this.grid[Math.floor(y) * this.width + Math.floor(x)] !== 0;
  }

  getPixel(x: number, y: number): number {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return 0;
    return this.grid[Math.floor(y) * this.width + Math.floor(x)];
  }

  // Destroys terrain in a circle (sets to 0)
  destroyCircle(cx: number, cy: number, radius: number): { affectedColumns: number[] } {
    cx = Math.round(cx);
    cy = Math.round(cy);
    radius = Math.round(radius);

    const affectedColumns: Set<number> = new Set();
    const r2 = radius * radius;

    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || x >= this.width) continue;
      
      const dx = x - cx;
      const dyLimit = Math.sqrt(r2 - dx * dx);
      
      let columnDestroyed = false;
      for (let y = Math.round(cy - dyLimit); y <= Math.round(cy + dyLimit); y++) {
        if (y < 0 || y >= this.height) continue;
        
        const idx = y * this.width + x;
        if (this.grid[idx] !== 0) {
          this.grid[idx] = 0;
          columnDestroyed = true;
        }
      }
      
      if (columnDestroyed) {
        affectedColumns.add(x);
      }
    }

    this.dirty = true;
    return { affectedColumns: Array.from(affectedColumns) };
  }

  // Adds terrain in a circle (Gleba weapon)
  addCircle(cx: number, cy: number, radius: number, color: number = 0xFF50B3E8): { affectedColumns: number[] } {
    cx = Math.round(cx);
    cy = Math.round(cy);
    radius = Math.round(radius);

    const affectedColumns: Set<number> = new Set();
    const r2 = radius * radius;

    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || x >= this.width) continue;
      
      const dx = x - cx;
      const dyLimit = Math.sqrt(r2 - dx * dx);
      
      let columnAdded = false;
      for (let y = Math.round(cy - dyLimit); y <= Math.round(cy + dyLimit); y++) {
        if (y < 0 || y >= this.height) continue;
        
        const idx = y * this.width + x;
        // Don't overwrite rock/dirt, but can fill empty sky
        if (this.grid[idx] === 0) {
          this.grid[idx] = color;
          columnAdded = true;
        }
      }
      
      if (columnAdded) {
        affectedColumns.add(x);
      }
    }

    this.dirty = true;
    return { affectedColumns: Array.from(affectedColumns) };
  }

  // Drills a straight line through the map (Laser)
  drillLine(x1: number, y1: number, x2: number, y2: number, thickness: number): { affectedColumns: number[] } {
    const affectedColumns: Set<number> = new Set();
    
    // Simple thick line drawing algorithm
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const sx = x1 < x2 ? 1 : -1;
    const sy = y1 < y2 ? 1 : -1;
    
    let x = x1;
    let y = y1;
    let err = dx - dy;

    const tHalf = Math.floor(thickness / 2);

    while (true) {
      // Clear a small vertical swath at this point
      for (let tx = -tHalf; tx <= tHalf; tx++) {
        const cx = Math.round(x + tx);
        if (cx < 0 || cx >= this.width) continue;

        let colAffected = false;
        for (let ty = -tHalf; ty <= tHalf; ty++) {
          const cy = Math.round(y + ty);
          if (cy < 0 || cy >= this.height) continue;

          const idx = cy * this.width + cx;
          if (this.grid[idx] !== 0) {
            this.grid[idx] = 0;
            colAffected = true;
          }
        }
        if (colAffected) {
          affectedColumns.add(cx);
        }
      }

      if (Math.abs(x - x2) < 1.5 && Math.abs(y - y2) < 1.5) break;
      
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
    }

    this.dirty = true;
    return { affectedColumns: Array.from(affectedColumns) };
  }

  // Gravity: each unsupported solid pixel falls one step so collapse is visible.
  // Returns true if any pixels fell.
  applyGravity(): boolean {
    let changed = false;

    for (let x = 0; x < this.width; x++) {
      for (let y = this.height - 2; y >= 0; y--) {
        const idx = y * this.width + x;
        const below = (y + 1) * this.width + x;
        if (this.grid[idx] !== 0 && this.grid[below] === 0) {
          this.grid[below] = this.grid[idx];
          this.grid[idx] = 0;
          changed = true;
        }
      }
    }

    if (changed) this.dirty = true;
    return changed;
  }

  reshapeColumn(x: number, surfaceY: number) {
    if (x < 0 || x >= this.width) return;

    const clampedY = Math.max(0, Math.min(this.height - 1, Math.round(surfaceY)));

    for (let y = 0; y < clampedY; y++) {
      this.grid[y * this.width + x] = 0;
    }

    for (let y = clampedY; y < this.height; y++) {
      const idx = y * this.width + x;
      if (this.grid[idx] === 0) {
        this.grid[idx] = 0xFF2A52BE;
      }
    }

    this.grid[clampedY * this.width + x] = 0xFF14FF39;
    if (clampedY + 1 < this.height) {
      this.grid[(clampedY + 1) * this.width + x] = 0xFF14FF39;
    }

    // Filling a dip buries the old grass line; turn that leftover turf back into dirt.
    for (let y = clampedY + 2; y < this.height; y++) {
      const idx = y * this.width + x;
      if (this.grid[idx] === 0xFF14FF39) {
        this.grid[idx] = 0xFF2A52BE;
      }
    }
    this.dirty = true;
  }

  // Levels a grassy pad under a bunker and eases the shoulders into the hillside.
  flatten(cx: number, width: number): { affectedColumns: number[] } {
    cx = Math.round(cx);
    const padHalf = Math.floor(width / 2) + 6;
    const blend = 18;
    const flatY = this.getTerrainHeight(cx);
    const affectedColumns: number[] = [];
    const originalHeights: number[] = [];

    for (let x = 0; x < this.width; x++) {
      originalHeights[x] = this.getTerrainHeight(x);
    }

    for (let x = cx - padHalf - blend; x <= cx + padHalf + blend; x++) {
      if (x < 0 || x >= this.width) continue;

      const distFromPad = Math.max(0, Math.abs(x - cx) - padHalf);
      const t = distFromPad / blend;
      const s = t * t * (3 - 2 * t);
      const targetY = Math.round(flatY * (1 - s) + originalHeights[x] * s);
      this.reshapeColumn(x, targetY);
      affectedColumns.push(x);
    }

    return { affectedColumns };
  }

  // Deep clone grid data
  cloneGrid(): Uint32Array {
    return new Uint32Array(this.grid);
  }

  // Restore grid from clone
  restoreGrid(saved: Uint32Array) {
    this.grid.set(saved);
    this.dirty = true;
  }
}
