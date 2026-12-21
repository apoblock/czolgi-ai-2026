// Camera System - Handles smooth panning, zooming, boundaries, and screen shake

export class Camera {
  // Target position and zoom
  targetX: number;
  targetY: number;
  targetZoom: number = 1.0;

  // Current interpolated values
  x: number;
  y: number;
  zoom: number = 1.0;

  // Viewport and world sizes
  viewportWidth: number;
  viewportHeight: number;
  worldWidth: number;
  worldHeight: number;

  // Shake parameters
  shakeIntensity: number = 0;
  shakeDecay: number = 0.95; // Multiply factor per frame

  // Speed of interpolation (higher = faster camera)
  lerpSpeed: number = 0.08;

  constructor(viewportWidth: number, viewportHeight: number, worldWidth: number, worldHeight: number) {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;

    // Start centered
    this.targetX = worldWidth / 2;
    this.targetY = worldHeight / 2;
    this.x = this.targetX;
    this.y = this.targetY;
  }

  // Set camera targets
  focusOn(x: number, y: number, zoom: number = 1.5) {
    this.targetX = x;
    this.targetY = y;
    this.targetZoom = zoom;
  }

  // Trigger camera shake on explosions. Passing 0 clears leftover shake.
  shake(intensity: number) {
    if (intensity <= 0) {
      this.shakeIntensity = 0;
      return;
    }
    this.shakeIntensity = Math.min(this.shakeIntensity + intensity, 25);
  }

  // Update interpolation and shake decay
  update(dt: number) {
    // Convert speed according to delta time to keep speed consistent on lag
    const t = Math.min(1.0, this.lerpSpeed * (dt * 60));

    // Linear interpolation (lerp)
    this.x += (this.targetX - this.x) * t;
    this.y += (this.targetY - this.y) * t;
    this.zoom += (this.targetZoom - this.zoom) * t;

    // Apply boundary clamps for current zoom
    const halfWidth = this.viewportWidth / (2 * this.zoom);
    const halfHeight = this.viewportHeight / (2 * this.zoom);

    if (this.worldWidth >= this.viewportWidth / this.zoom) {
      this.x = Math.max(halfWidth, Math.min(this.worldWidth - halfWidth, this.x));
    } else {
      this.x = this.worldWidth / 2;
    }

    if (this.worldHeight >= this.viewportHeight / this.zoom) {
      this.y = Math.max(halfHeight, Math.min(this.worldHeight - halfHeight, this.y));
    } else {
      this.y = this.worldHeight / 2;
    }

    // Decay screen shake
    if (this.shakeIntensity > 0.1) {
      this.shakeIntensity *= Math.pow(this.shakeDecay, dt * 60);
    } else {
      this.shakeIntensity = 0;
    }
  }

  // Apply camera transformations (scale, translate, shake) to the Canvas context
  apply(ctx: CanvasRenderingContext2D) {
    ctx.save();

    // Center of screen
    ctx.translate(this.viewportWidth / 2, this.viewportHeight / 2);
    
    // Zoom scale
    ctx.scale(this.zoom, this.zoom);

    // Apply shake offsets
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0) {
      shakeX = (Math.random() * 2 - 1) * this.shakeIntensity / this.zoom;
      shakeY = (Math.random() * 2 - 1) * this.shakeIntensity / this.zoom;
    }

    // Translate to camera position in the world
    ctx.translate(-this.x + shakeX, -this.y + shakeY);
  }

  // Restore canvas context transformation
  restore(ctx: CanvasRenderingContext2D) {
    ctx.restore();
  }

  // Transform screen to world coordinates
  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const halfW = this.viewportWidth / 2;
    const halfH = this.viewportHeight / 2;
    
    // Reverse translation, scale and camera positions
    const wx = (sx - halfW) / this.zoom + this.x;
    const wy = (sy - halfH) / this.zoom + this.y;
    
    return { x: wx, y: wy };
  }
}
