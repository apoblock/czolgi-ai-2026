// Terrain Engine - Handles pixel-level terrain representation and physics

export class Terrain {
  width: number;
  height: number;
  grid: Uint32Array; // 32-bit colors. 0 is empty sky.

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

    return { affectedColumns: Array.from(affectedColumns) };
  }

  // Gravity consolidation: shifts solid pixels downwards to close any empty gaps.
  // Returns true if any pixels fell.
  applyGravity(): boolean {
    let changed = false;

    // Temporary array to hold the non-zero colors of a column during processing
    const colColors = new Uint32Array(this.height);

    for (let x = 0; x < this.width; x++) {
      let count = 0;
      
      // 1. Scan column bottom-up, gather all solid colors
      for (let y = this.height - 1; y >= 0; y--) {
        const color = this.grid[y * this.width + x];
        if (color !== 0) {
          colColors[count++] = color;
        }
      }

      // If we found any sky gaps below solid pixels, we must rebuild the column
      // To check if it changed, we can inspect if the solid pixels are already at the bottom
      let isConsolidated = true;
      for (let y = this.height - 1; y >= this.height - count; y--) {
        if (this.grid[y * this.width + x] === 0) {
          isConsolidated = false;
          break;
        }
      }

      if (!isConsolidated) {
        changed = true;
        
        // Fill top with sky
        for (let y = 0; y < this.height - count; y++) {
          this.grid[y * this.width + x] = 0;
        }
        // Fill bottom with solid pixels in order (bottom-up)
        let cIdx = 0;
        for (let y = this.height - 1; y >= this.height - count; y--) {
          this.grid[y * this.width + x] = colColors[cIdx++];
        }
      }
    }

    return changed;
  }

  // Flattens the terrain under a bunker
  flatten(cx: number, width: number): { affectedColumns: number[] } {
    cx = Math.round(cx);
    const halfW = Math.floor(width / 2);
    const flatY = this.getTerrainHeight(cx);

    const affectedColumns: number[] = [];

    for (let x = cx - halfW; x <= cx + halfW; x++) {
      if (x < 0 || x >= this.width) continue;

      affectedColumns.push(x);

      // Clear sky
      for (let y = 0; y < flatY; y++) {
        this.grid[y * this.width + x] = 0;
      }

      // Fill ground if empty below flatY
      for (let y = flatY; y < this.height; y++) {
        const idx = y * this.width + x;
        if (this.grid[idx] === 0) {
          // Fill with dirt color
          this.grid[idx] = 0xFF2A52BE;
        }
      }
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
  }
}
