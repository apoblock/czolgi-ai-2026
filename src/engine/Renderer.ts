// Renderer Module - Handles canvas drawing, grid, particles, lightning, camera transforms, and HUD updates

import { Game } from './Game';

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  game: Game;

  // Offscreen terrain canvas for optimized scaling
  offscreenCanvas: HTMLCanvasElement;
  offscreenCtx: CanvasRenderingContext2D;
  terrainImgData: ImageData;

  constructor(canvas: HTMLCanvasElement, game: Game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.game = game;

    // Create offscreen canvas for fast terrain blitting
    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCanvas.width = game.width;
    this.offscreenCanvas.height = game.height;
    this.offscreenCtx = this.offscreenCanvas.getContext('2d')!;
    this.terrainImgData = this.offscreenCtx.createImageData(game.width, game.height);
  }

  // Sync offscreen canvas with current terrain grid
  updateTerrainCanvas() {
    const data = new Uint32Array(this.terrainImgData.data.buffer);
    data.set(this.game.terrain.grid);
    this.offscreenCtx.putImageData(this.terrainImgData, 0, 0);
  }

  // Draw background vector grid
  drawGrid() {
    this.ctx.save();
    this.ctx.strokeStyle = 'rgba(69, 162, 158, 0.07)';
    this.ctx.lineWidth = 1;

    const gridSize = 40;
    
    // Vertical grid lines
    for (let x = 0; x < this.game.width; x += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, this.game.height);
      this.ctx.stroke();
    }

    // Horizontal grid lines
    for (let y = 0; y < this.game.height; y += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(this.game.width, y);
      this.ctx.stroke();
    }

    // Draw subtle border around world
    this.ctx.strokeStyle = 'rgba(66, 252, 239, 0.15)';
    this.ctx.lineWidth = 2;
    this.ctx.strokeRect(0, 0, this.game.width, this.game.height);

    this.ctx.restore();
  }

  // Draw permanent weapon tracer trails left in sky
  drawTracers() {
    this.ctx.save();
    for (const tracer of this.game.persistentTracers) {
      this.ctx.fillStyle = tracer.color;
      this.ctx.globalAlpha = 0.55;
      
      for (const pt of tracer.points) {
        this.ctx.fillRect(Math.floor(pt.x) - 1, Math.floor(pt.y) - 1, 2, 2);
      }
    }
    this.ctx.restore();
  }

  // Draw active missiles
  drawMissiles() {
    this.ctx.save();

    if (this.game.state === 'replay' && this.game.recordedFrames.length > 0) {
      const frameIdx = Math.min(this.game.recordedFrames.length - 1, Math.max(0, Math.floor(this.game.replayFrameIdx)));
      const currentFrame = this.game.recordedFrames[frameIdx];
      if (currentFrame && currentFrame.missiles) {
        for (let mIdx = 0; mIdx < currentFrame.missiles.length; mIdx++) {
          const m = currentFrame.missiles[mIdx];
          
          // Draw trail from previous recorded frames (up to 30 frames back)
          const trailPoints: { x: number; y: number }[] = [];
          const startIdx = Math.max(0, frameIdx - 30);
          for (let f = startIdx; f <= frameIdx; f++) {
            const prevFrame = this.game.recordedFrames[f];
            if (prevFrame && prevFrame.missiles) {
              const pm = prevFrame.missiles.find(x => x.id === m.id);
              if (pm) {
                trailPoints.push({ x: pm.x, y: pm.y });
              }
            }
          }

          if (trailPoints.length > 1) {
            this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
            this.ctx.lineWidth = 1.5;
            this.ctx.beginPath();
            this.ctx.moveTo(trailPoints[0].x, trailPoints[0].y);
            for (let ptIdx = 1; ptIdx < trailPoints.length; ptIdx++) {
              this.ctx.lineTo(trailPoints[ptIdx].x, trailPoints[ptIdx].y);
            }
            this.ctx.stroke();
          }

          // Draw glowing tip
          this.ctx.fillStyle = m.weaponId === 'gleba' ? '#e0c068' : '#ffffff';
          this.ctx.shadowBlur = 10;
          this.ctx.shadowColor = '#66fcf1';
          this.ctx.beginPath();
          this.ctx.arc(m.x, m.y, 3, 0, Math.PI * 2);
          this.ctx.fill();
        }
      }
    } else {
      // Draw normal active missiles
      for (const m of this.game.missiles) {
        // 1. Draw trail
        if (m.trail.length > 1) {
          this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          this.ctx.lineWidth = 1.5;
          this.ctx.beginPath();
          this.ctx.moveTo(m.trail[0].x, m.trail[0].y);
          for (let idx = 1; idx < m.trail.length; idx++) {
            this.ctx.lineTo(m.trail[idx].x, m.trail[idx].y);
          }
          this.ctx.stroke();
        }

        // 2. Draw glowing tip
        this.ctx.fillStyle = m.weaponId === 'gleba' ? '#e0c068' : '#ffffff';
        this.ctx.shadowBlur = 10;
        this.ctx.shadowColor = '#66fcf1';
        this.ctx.beginPath();
        this.ctx.arc(m.x, m.y, 3, 0, Math.PI * 2);
        this.ctx.fill();
      }
    }
    this.ctx.restore();
  }

  // Draw active lightning strike
  drawLightning() {
    const showingStorm = this.game.state === 'lightning' || (this.game.state === 'replay' && this.game.isWeatherReplay);
    if (!showingStorm || this.game.lightningPoints.length < 2) return;

    this.ctx.save();
    
    // Draw outer glow
    this.ctx.strokeStyle = 'rgba(102, 252, 241, 0.4)';
    this.ctx.lineWidth = 8;
    this.ctx.shadowBlur = 20;
    this.ctx.shadowColor = '#66fcf1';
    this.ctx.beginPath();
    this.ctx.moveTo(this.game.lightningPoints[0].x, this.game.lightningPoints[0].y);
    for (let i = 1; i < this.game.lightningPoints.length; i++) {
      this.ctx.lineTo(this.game.lightningPoints[i].x, this.game.lightningPoints[i].y);
    }
    this.ctx.stroke();

    // Draw inner white core
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.lineWidth = 2.5;
    this.ctx.shadowBlur = 0;
    this.ctx.beginPath();
    this.ctx.moveTo(this.game.lightningPoints[0].x, this.game.lightningPoints[0].y);
    for (let i = 1; i < this.game.lightningPoints.length; i++) {
      this.ctx.lineTo(this.game.lightningPoints[i].x, this.game.lightningPoints[i].y);
    }
    this.ctx.stroke();

    this.ctx.restore();
  }

  // Draw visual helper overlay when placing vehicles manually
  drawPlacementHelper(mouseX: number) {
    if (this.game.state !== 'placement') return;

    const currentPl = this.game.placementList[this.game.currentPlacementIdx];
    if (!currentPl) return;

    const player = this.game.players[currentPl.playerIndex];
    const terrainY = this.game.terrain.getTerrainHeight(mouseX);

    this.ctx.save();
    
    // Draw vertical guidelines
    this.ctx.strokeStyle = player.color;
    this.ctx.setLineDash([5, 5]);
    this.ctx.globalAlpha = 0.4;
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.moveTo(mouseX, 0);
    this.ctx.lineTo(mouseX, terrainY);
    this.ctx.stroke();

    // Draw landing zone marker
    this.ctx.globalAlpha = 0.75;
    this.ctx.setLineDash([]);
    this.ctx.fillStyle = player.color;
    this.ctx.beginPath();
    this.ctx.arc(mouseX, terrainY, 4, 0, Math.PI * 2);
    this.ctx.fill();

    // Draw ghost vehicle outline
    this.ctx.strokeStyle = player.color;
    this.ctx.lineWidth = 1.5;
    this.ctx.shadowBlur = 8;
    this.ctx.shadowColor = player.color;
    
    if (currentPl.vehicleType === 'bunker') {
      const radius = 9;
      this.ctx.beginPath();
      this.ctx.arc(mouseX, terrainY, radius, Math.PI, 0);
      this.ctx.stroke();
    } else {
      const w = 22;
      const h = 8;
      this.ctx.beginPath();
      this.ctx.moveTo(mouseX - w / 2, terrainY);
      this.ctx.lineTo(mouseX - w / 3, terrainY - h);
      this.ctx.lineTo(mouseX + w / 3, terrainY - h);
      this.ctx.lineTo(mouseX + w / 2, terrainY);
      this.ctx.closePath();
      this.ctx.stroke();
    }
    
    this.ctx.restore();
  }

  // Render everything to main canvas
  render(mouseX: number = 0) {
    // Clear screen
    this.ctx.fillStyle = '#050508';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Apply Camera zoom/translate transforms
    this.game.camera.apply(this.ctx);

    // 1. Draw Grid lines
    this.drawGrid();

    // 2. Draw Tracer Trails
    this.drawTracers();

    // 3. Draw Terrain
    // Always keep offscreen canvas synchronized on updates
    this.ctx.drawImage(this.offscreenCanvas, 0, 0);

    // 4. Draw Vehicles
    for (const vehicle of this.game.vehicles) {
      const isCurrentActive = 
        ['play', 'firing', 'falling', 'lightning', 'replay'].includes(this.game.state) && 
        this.game.activeVehicle?.id === vehicle.id;
      vehicle.draw(this.ctx, isCurrentActive);
    }

    // Draw active vehicle turn indicator arrow if enabled
    if (this.game.state === 'play' && this.game.activeVehicle && this.game.showTurnIndicator) {
      const activeV = this.game.activeVehicle;
      const time = performance.now() * 0.008; // bobbing speed
      const bobY = Math.sin(time) * 4; // bob amplitude +/-4px
      const arrowX = activeV.x;
      const arrowY = activeV.y - 28 + bobY; // Higher position

      this.ctx.save();
      this.ctx.fillStyle = activeV.color;
      this.ctx.strokeStyle = '#ffffff';
      this.ctx.lineWidth = 1.2;
      this.ctx.shadowBlur = 8;
      this.ctx.shadowColor = activeV.color;

      // Draw down-pointing arrow shape (30% smaller)
      this.ctx.beginPath();
      this.ctx.moveTo(arrowX, arrowY); // tip pointing down
      this.ctx.lineTo(arrowX - 5, arrowY - 7); // top-left flange
      this.ctx.lineTo(arrowX - 2, arrowY - 7); // stem start left
      this.ctx.lineTo(arrowX - 2, arrowY - 14); // stem top left
      this.ctx.lineTo(arrowX + 2, arrowY - 14); // stem top right
      this.ctx.lineTo(arrowX + 2, arrowY - 7); // stem start right
      this.ctx.lineTo(arrowX + 5, arrowY - 7); // top-right flange
      this.ctx.closePath();
      this.ctx.fill();
      this.ctx.stroke();
      this.ctx.restore();
    }

    // 5. Draw Active Projectiles
    this.drawMissiles();

    // 6. Draw Particle effects
    this.game.particles.draw(this.ctx);

    // 7. Draw Lightning bolt
    this.drawLightning();

    // 8. Draw placement guide
    this.drawPlacementHelper(mouseX);

    // Restore Camera transforms
    this.game.camera.restore(this.ctx);
  }
}
