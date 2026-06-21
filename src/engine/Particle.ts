// Particle Effects System - Sparkles, smoke, debris, and explosions

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;     // remaining life in seconds
  maxLife: number;  // initial life in seconds
  gravity: number;
  fade: boolean;
  decayRate?: number;
  text?: string;    // floating combat text
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export class ParticleSystem {
  particles: Particle[] = [];
  shockwaves: Shockwave[] = [];

  update(dt: number) {
    // Update regular particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;

      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;

      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }

      const progress = 1 - s.life / s.maxLife;
      s.radius = s.maxRadius * progress;
    }
  }

  // Clear all particles (useful for round restarts or replays)
  clear() {
    this.particles = [];
    this.shockwaves = [];
  }

  // Create sparks expanding outward
  spawnExplosionSparks(x: number, y: number, color: string, count: number = 30) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 180 + 60; // speed range
      const life = Math.random() * 0.4 + 0.3; // duration

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        size: Math.random() * 3 + 1.5,
        life,
        maxLife: life,
        gravity: 120, // slightly affected by gravity
        fade: true
      });
    }
  }

  // Create smoke puffs rising slowly
  spawnSmoke(x: number, y: number, count: number = 5) {
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() * 0.5 - 0.25); // mostly up
      const speed = Math.random() * 30 + 10;
      const life = Math.random() * 0.6 + 0.4;

      this.particles.push({
        x: x + (Math.random() * 12 - 6),
        y: y + (Math.random() * 6 - 3),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: `rgba(80, 80, 90, ${Math.random() * 0.3 + 0.15})`,
        size: Math.random() * 6 + 4,
        life,
        maxLife: life,
        gravity: -20, // floats upwards!
        fade: true
      });
    }
  }

  // Create soil/debris particles falling down
  spawnDebris(x: number, y: number, color: string, count: number = 15) {
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() * Math.PI - Math.PI / 2); // random up/out
      const speed = Math.random() * 140 + 40;
      const life = Math.random() * 0.5 + 0.4;

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        size: Math.random() * 3.5 + 1.5,
        life,
        maxLife: life,
        gravity: 300, // heavy gravity
        fade: true
      });
    }
  }

  // Spawn expanding shockwave ring
  spawnShockwave(x: number, y: number, maxRadius: number, color: string = '#66fcf1') {
    this.shockwaves.push({
      x,
      y,
      radius: 0,
      maxRadius,
      color,
      life: 0.25,
      maxLife: 0.25
    });
  }

  // Spawn floating combat text (e.g. damage logs, "DESTROYED", etc.)
  spawnText(x: number, y: number, text: string, color: string = '#ffd700') {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: -35, // float up slightly faster
      color,
      size: 15, // Font size in px
      life: 1.2,
      maxLife: 1.2,
      gravity: 0,
      fade: true,
      text
    });
  }

  // Draw all active visual effects
  draw(ctx: CanvasRenderingContext2D) {
    // Draw particles
    for (const p of this.particles) {
      const alpha = p.fade ? p.life / p.maxLife : 1.0;
      ctx.save();
      
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      
      if (p.text) {
        ctx.font = `bold ${p.size}px 'Share Tech Mono', monospace`;
        ctx.textAlign = 'center';
        // Black outline for high contrast readability
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 3.5;
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillText(p.text, p.x, p.y);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Draw shockwaves
    for (const s of this.shockwaves) {
      const alpha = s.life / s.maxLife;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = alpha * 0.6;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}
