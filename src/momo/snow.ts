// Snow effect for the expanded Overview .card — heightmap snowdrift hills with
// angle-of-repose slumping, powdery snow cushions under the pills, 6-pointed
// rotating crystals, and tiny snow particles moved by invisible air eddies.

interface Crystal {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  rot: number;
  vr: number;
  phase: number;
  alpha: number;
}

interface Speck {
  x: number;
  y: number;
  r: number;
  depth: number;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

interface BreathPuff {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  stretch: number;
  alpha: number;
  age: number;
  maxAge: number;
}

interface PillFrostState {
  hovered: boolean;
  alpha: number;
  surge: number;
  phase: number;
  flakes: { x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; phase: number }[];
}

const COL_W = 3;
const SIM_W = 620;
const SIM_H = 108;

const ICICLES = [
  { x: 118, w: 6, h: 11 },
  { x: 127, w: 4, h: 7 },
  { x: 184, w: 7, h: 13 },
  { x: 194, w: 5, h: 8 },
  { x: 248, w: 6, h: 10 },
  { x: 276, w: 5, h: 9 },
  { x: 432, w: 6, h: 10 },
  { x: 441, w: 4, h: 6 },
  { x: 565, w: 6, h: 11 },
];

function drawCrystal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  alpha: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.shadowColor = `rgba(210, 236, 255, ${alpha * 0.55})`;
  ctx.shadowBlur = 2.5;
  ctx.strokeStyle = `rgba(238, 248, 255, ${alpha})`;
  ctx.lineWidth = Math.max(0.75, r * 0.14);
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.48);
    ctx.lineTo(-r * 0.28, -r * 0.72);
    ctx.moveTo(0, -r * 0.48);
    ctx.lineTo(r * 0.28, -r * 0.72);
    ctx.stroke();
  }
  ctx.restore();
}

function airField(x: number, y: number, t: number): { vx: number; vy: number } {
  const gust = (0.6 + 0.6 * Math.sin(t * 0.65)) * 28;
  const vx = gust + Math.sin(y * 0.06 + t * 1.4) * 18 + Math.cos(x * 0.025 - t * 0.9) * 10;
  const vy = Math.sin(x * 0.035 + t * 1.7) * 9;
  return { vx, vy };
}

export class SnowEffect {
  private canvas: HTMLCanvasElement;
  private cardEl: HTMLElement;
  private pillsEl: HTMLElement;
  private crystals: Crystal[] = [];
  private specks: Speck[] = [];
  private breathPuffs: BreathPuff[] = [];
  private pillFrosts: PillFrostState[] = [];
  private pineTrees = [
    { x: 14, h: 17, wScale: 0.95, phase: 0.4 },   // left of Momo
    { x: 108, h: 13, wScale: 0.9, phase: 1.9 },   // close right of Momo
    { x: 136, h: 24, wScale: 1.05, phase: 0.8 },  // taller pine
    { x: 149, h: 15, wScale: 0.92, phase: 2.7 },  // small cluster partner
    { x: 204, h: 21, wScale: 1.0, phase: 4.1 },
    { x: 268, h: 16, wScale: 0.95, phase: 1.2 },
    { x: 372, h: 14, wScale: 0.9, phase: 3.4 },   // peeking right side
    { x: 482, h: 18, wScale: 1.0, phase: 5.0 },
    { x: 596, h: 21, wScale: 0.96, phase: 2.2 },  // far right snowbank
  ];
  private numCols = 0;
  private baseHills = new Float32Array(0);
  private heightMap = new Float32Array(0);
  private lastMs = 0;
  private terrainReady = false;
  private pointerX = -999;
  private pointerY = -999;
  private pointerVx = 0;
  private pointerVy = 0;
  private pointerActive = false;
  private lastPointerMs = 0;
  private nextBreathIn = 1.6;
  private breathBurstLeft = 0;
  private breathBurstTimer = 0;

  constructor(canvas: HTMLCanvasElement, cardEl: HTMLElement, pillsEl: HTMLElement) {
    this.canvas = canvas;
    this.cardEl = cardEl;
    this.pillsEl = pillsEl;

    this.cardEl.addEventListener(
      "mousemove",
      (e: MouseEvent) => {
        const rect = this.cardEl.getBoundingClientRect();
        const nx = e.clientX - rect.left;
        const ny = e.clientY - rect.top;
        const now = performance.now();
        if (this.pointerActive && this.lastPointerMs > 0) {
          const dt = Math.max(0.008, (now - this.lastPointerMs) / 1000);
          const rawVx = Math.max(-240, Math.min(240, (nx - this.pointerX) / dt));
          const rawVy = Math.max(-240, Math.min(240, (ny - this.pointerY) / dt));
          this.pointerVx = this.pointerVx * 0.45 + rawVx * 0.55;
          this.pointerVy = this.pointerVy * 0.45 + rawVy * 0.55;
        }
        this.pointerX = nx;
        this.pointerY = ny;
        this.pointerActive = true;
        this.lastPointerMs = now;
      },
      { passive: true },
    );

    this.cardEl.addEventListener(
      "mouseleave",
      () => {
        this.pointerActive = false;
        this.lastPointerMs = 0;
      },
      { passive: true },
    );

    for (let i = 0; i < 34; i++) {
      this.crystals.push({
        x: Math.random() * SIM_W,
        y: Math.random() * (SIM_H - 12),
        r: 3.6 + Math.random() * 3.8,
        vy: 16 + Math.random() * 14,
        vx: 4 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vr: -0.9 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.5 + Math.random() * 0.42,
      });
    }

    for (let i = 0; i < 105; i++) {
      const depth = Math.random(); // 0 = distant soft mote, 1 = closer crisp powder
      this.specks.push({
        x: Math.random() * SIM_W,
        y: Math.random() * (SIM_H - 10),
        r: 0.7 + depth * 1.35,
        depth,
        vx: 4 + depth * 7,
        vy: 12 + depth * 18,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.28 + depth * 0.58,
      });
    }
  }

  private ensureTerrain(w: number) {
    const neededCols = Math.ceil(w / COL_W) + 1;
    if (this.terrainReady && neededCols <= this.numCols) return;
    const prevHeight = this.heightMap;
    this.numCols = neededCols;
    this.baseHills = new Float32Array(this.numCols);
    this.heightMap = new Float32Array(this.numCols);
    for (let i = 0; i < this.numCols; i++) {
      const x = i * COL_W;
      const u = x / Math.max(1, w);
      const momoMound = Math.exp(-Math.pow((u - 0.09) * 8.5, 2)) * 12;
      const midMound = Math.exp(-Math.pow((u - 0.36) * 7.5, 2)) * 8;
      const pillMound1 = Math.exp(-Math.pow((u - 0.62) * 8, 2)) * 9;
      const pillMound2 = Math.exp(-Math.pow((u - 0.88) * 6.5, 2)) * 12;
      const rolling = Math.sin(x * 0.019) * 4.2 + Math.cos(x * 0.043 + 1.1) * 2.5;
      this.baseHills[i] = Math.max(7, 13 + rolling + momoMound + midMound + pillMound1 + pillMound2);
      this.heightMap[i] = i < prevHeight.length ? prevHeight[i] : 1.5 + Math.random() * 2.2;
    }
    this.terrainReady = true;
  }

  private accumulate(col: number, amount: number) {
    if (col < 0 || col >= this.numCols) return;
    this.heightMap[col] = Math.min(18, this.heightMap[col] + amount);
    if (col > 0 && this.heightMap[col] - this.heightMap[col - 1] > 1.8) {
      const d = (this.heightMap[col] - this.heightMap[col - 1]) * 0.22;
      this.heightMap[col] -= d;
      this.heightMap[col - 1] += d;
    }
    if (col < this.numCols - 1 && this.heightMap[col] - this.heightMap[col + 1] > 1.8) {
      const d = (this.heightMap[col] - this.heightMap[col + 1]) * 0.22;
      this.heightMap[col] -= d;
      this.heightMap[col + 1] += d;
    }
  }

  clear() {
    this.canvas.style.opacity = "0";
    const pillEls = this.pillsEl.children;
    for (let i = 0; i < pillEls.length; i++) {
      const c = pillEls[i].querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (c) c.style.opacity = "0";
    }
  }

  private stepPhysics(dt: number, t: number, w: number, h: number, momoPresent: boolean) {
    // Decay cursor wake velocity smoothly
    const wakeDecay = Math.exp(-dt * 5.5);
    this.pointerVx *= wakeDecay;
    this.pointerVy *= wakeDecay;
    const wakeRadius = 98;
    const ptrSpeed = Math.hypot(this.pointerVx, this.pointerVy);
    const wakeActive = this.pointerActive && (ptrSpeed > 2 || true);

    for (const s of this.specks) {
      const air = airField(s.x, s.y, t + s.phase * 0.15);
      const windScale = 1.15 - s.depth * 0.35; // lighter distant specks drift more with eddies
      let wakeVx = 0;
      let wakeVy = 0;
      if (wakeActive) {
        const dx = s.x - this.pointerX;
        const dy = s.y - this.pointerY;
        const dist = Math.hypot(dx, dy);
        if (dist < wakeRadius && dist > 0.5) {
          const falloff = Math.pow(1 - dist / wakeRadius, 1.75);
          const swirlSign = this.pointerVx >= 0 ? 1 : -1;
          wakeVx = (dx / dist) * 115 * falloff + this.pointerVx * 0.85 * falloff + (-dy / dist) * ptrSpeed * 0.22 * swirlSign * falloff;
          wakeVy = (dy / dist) * 85 * falloff + this.pointerVy * 0.85 * falloff + (dx / dist) * ptrSpeed * 0.22 * swirlSign * falloff;
        }
      }
      s.x += (s.vx + air.vx * windScale + wakeVx) * dt;
      s.y += (s.vy + air.vy * windScale + wakeVy) * dt;
      const col = Math.floor(s.x / COL_W);
      const surfY = col >= 0 && col < this.numCols ? h - (this.baseHills[col] + this.heightMap[col]) : h;
      if (s.y >= surfY) {
        this.accumulate(col, 0.16);
        s.y = -4;
        s.x = Math.random() * w;
      }
      if (s.x > w + 6) s.x = -6;
      if (s.x < -6) s.x = w + 6;
    }

    for (const f of this.crystals) {
      const air = airField(f.x, f.y, t);
      let wakeVx = 0;
      let wakeVy = 0;
      let wakeSpin = 0;
      if (wakeActive) {
        const dx = f.x - this.pointerX;
        const dy = f.y - this.pointerY;
        const dist = Math.hypot(dx, dy);
        if (dist < wakeRadius && dist > 0.5) {
          const falloff = Math.pow(1 - dist / wakeRadius, 1.75);
          const swirlSign = this.pointerVx >= 0 ? 1 : -1;
          wakeVx = (dx / dist) * 82 * falloff + this.pointerVx * 0.65 * falloff + (-dy / dist) * ptrSpeed * 0.18 * swirlSign * falloff;
          wakeVy = (dy / dist) * 62 * falloff + this.pointerVy * 0.65 * falloff + (dx / dist) * ptrSpeed * 0.18 * swirlSign * falloff;
          wakeSpin = (this.pointerVx * 0.024 - (dx / dist) * 2.0) * falloff;
        }
      }
      f.x += (f.vx + air.vx * 0.5 + Math.sin(t * 1.2 + f.phase) * 7 + wakeVx) * dt;
      f.y += (f.vy + air.vy * 0.25 + wakeVy) * dt;
      f.rot += (f.vr + air.vx * 0.012 + wakeSpin) * dt;
      const col = Math.floor(f.x / COL_W);
      const surfY = col >= 0 && col < this.numCols ? h - (this.baseHills[col] + this.heightMap[col]) : h;
      if (f.y >= surfY) {
        this.accumulate(col, 0.35);
        f.y = -8;
        f.x = Math.random() * w;
      }
      if (f.x > w + 8) f.x = -8;
      if (f.x < -8) f.x = w + 8;
    }

    // Realistic warm cozy breath vapor plume every 4 seconds
    if (momoPresent) {
      this.nextBreathIn -= dt;
      if (this.nextBreathIn <= 0) {
        this.nextBreathIn = 4.0;
        this.breathBurstLeft = 11;
        this.breathBurstTimer = 0;
      }
      if (this.breathBurstLeft > 0) {
        this.breathBurstTimer -= dt;
        if (this.breathBurstTimer <= 0) {
          this.breathBurstLeft--;
          this.breathBurstTimer = 0.036;
          const progress = 1 - this.breathBurstLeft / 11;
          this.breathPuffs.push({
            x: 75 + Math.random() * 3,
            y: 55 + (Math.random() - 0.5) * 2.5,
            r: 2.2 + Math.random() * 1.4,
            vx: 26 + (1 - progress) * 14 + Math.random() * 8,
            vy: -9 - Math.random() * 10 - progress * 4,
            rot: (Math.random() - 0.5) * 0.8,
            vr: (Math.random() - 0.5) * 1.8,
            stretch: 1.45 + Math.random() * 0.45,
            alpha: 0.48 + Math.random() * 0.18,
            age: 0,
            maxAge: 1.55 + Math.random() * 0.55,
          });
        }
      }
    }
    for (let i = this.breathPuffs.length - 1; i >= 0; i--) {
      const bp = this.breathPuffs[i];
      bp.age += dt;
      if (bp.age >= bp.maxAge) {
        this.breathPuffs.splice(i, 1);
        continue;
      }
      const air = airField(bp.x, bp.y, t + bp.rot);
      let wakeVx = 0;
      let wakeVy = 0;
      if (wakeActive) {
        const dx = bp.x - this.pointerX;
        const dy = bp.y - this.pointerY;
        const dist = Math.hypot(dx, dy);
        if (dist < wakeRadius && dist > 0.5) {
          const falloff = Math.pow(1 - dist / wakeRadius, 1.75);
          wakeVx = ((dx / dist) * 55 + this.pointerVx * 0.45) * falloff;
          wakeVy = ((dy / dist) * 45 + this.pointerVy * 0.45) * falloff;
        }
      }
      bp.x += (bp.vx + air.vx * 0.32 + wakeVx) * dt;
      bp.y += (bp.vy + air.vy * 0.18 + wakeVy) * dt;
      bp.vx *= Math.exp(-dt * 1.45);
      bp.vy -= 4.5 * dt; // warm buoyancy lifts gently as it slows
      bp.rot += bp.vr * dt;
      bp.stretch = Math.max(1.08, bp.stretch - dt * 0.28);
      bp.r += 7.5 * dt;
    }

    // Gentle settling/melting so drifts stay natural
    for (let i = 1; i < this.numCols - 1; i++) {
      this.heightMap[i] = this.heightMap[i] * 0.997 + (this.heightMap[i - 1] + this.heightMap[i + 1]) * 0.0015;
      if (this.heightMap[i] > 1.5) this.heightMap[i] = Math.max(1.5, this.heightMap[i] - 0.14 * dt);
    }
  }

  tick(nowMs: number, momoPresent = true) {
    const rect = this.cardEl.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || h <= 0) return;

    this.canvas.style.opacity = "1";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.ensureTerrain(Math.max(w, SIM_W));
    const simW = Math.max(w, SIM_W);
    const simH = Math.max(h, SIM_H);

    // Advance continuously across any time the island was closed (capped at 10s catch-up)
    let dt = 0.016;
    if (this.lastMs === 0) {
      this.lastMs = nowMs;
      this.stepPhysics(0.016, nowMs / 1000, simW, simH, momoPresent);
    } else {
      const elapsed = Math.min(10, Math.max(0, (nowMs - this.lastMs) / 1000));
      dt = Math.min(0.05, Math.max(0.004, elapsed));
      let simT = nowMs / 1000 - elapsed;
      let rem = elapsed;
      while (rem > 0) {
        const step = Math.min(0.05, rem);
        simT += step;
        this.stepPhysics(step, simT, simW, simH, momoPresent);
        rem -= step;
      }
      this.lastMs = nowMs;
    }
    const t = nowMs / 1000;

    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 1. Soft feathered air-swirled snow particles (depth-coordinated halo + core)
    for (const s of this.specks) {
      const shimmer = 0.78 + 0.22 * Math.sin(t * 2.1 + s.phase);
      const a = s.alpha * shimmer;
      // Soft outer powder halo
      ctx.fillStyle = `rgba(220, 238, 255, ${a * 0.26})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 2.1, 0, Math.PI * 2);
      ctx.fill();
      // Crisp bright snow core
      ctx.fillStyle = `rgba(248, 252, 255, ${a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Crystalline 6-pointed snowflakes
    for (const f of this.crystals) {
      drawCrystal(ctx, f.x, f.y, f.r, f.rot, f.alpha);
    }

    // 2b. Realistic billowing warm breath vapor plume from Momo (with subtle warm orangish glow around the vapor)
    for (const bp of this.breathPuffs) {
      const lifeFrac = bp.age / bp.maxAge;
      const fade = lifeFrac < 0.14 ? lifeFrac / 0.14 : Math.pow(1 - (lifeFrac - 0.14) / 0.86, 1.45);
      const a = bp.alpha * Math.max(0, fade);
      if (a <= 0.005) continue;
      ctx.save();
      ctx.translate(bp.x, bp.y);
      ctx.rotate(bp.rot);
      ctx.scale(bp.stretch, 1);

      // Very subtle warm orangish glow around the vapor
      const warmHalo = ctx.createRadialGradient(0, 0, bp.r * 0.2, 0, 0, bp.r * 1.5);
      warmHalo.addColorStop(0, `rgba(255, 172, 92, ${a * 0.13})`);
      warmHalo.addColorStop(0.55, `rgba(255, 140, 58, ${a * 0.05})`);
      warmHalo.addColorStop(1, "rgba(255, 120, 40, 0)");
      ctx.fillStyle = warmHalo;
      ctx.beginPath();
      ctx.arc(0, 0, bp.r * 1.5, 0, Math.PI * 2);
      ctx.fill();

      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, bp.r);
      g.addColorStop(0, `rgba(255, 248, 236, ${a})`);
      g.addColorStop(0.45, `rgba(255, 224, 196, ${a * 0.56})`);
      g.addColorStop(0.78, `rgba(246, 214, 192, ${a * 0.2})`);
      g.addColorStop(1, "rgba(235, 218, 220, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, bp.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Three sculpted powdery snowdrift layers with distinct rolling curves & crisp crests
    const driftY = (i: number, offsetY: number, scaleH: number, waveAmp: number, waveFreq: number, wavePhase: number) => {
      const x = i * COL_W;
      const base = this.baseHills[i] + this.heightMap[i];
      const undulate = waveAmp ? Math.sin(x * waveFreq + wavePhase) * waveAmp : 0;
      return h - Math.max(4, base * scaleH + offsetY + undulate);
    };

    const traceDrift = (offsetY: number, scaleH: number, waveAmp: number, waveFreq: number, wavePhase: number) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      let prevX = 0;
      let prevY = driftY(0, offsetY, scaleH, waveAmp, waveFreq, wavePhase);
      ctx.lineTo(prevX, prevY);
      for (let i = 1; i < this.numCols; i++) {
        const x = i * COL_W;
        const y = driftY(i, offsetY, scaleH, waveAmp, waveFreq, wavePhase);
        ctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
        prevX = x;
        prevY = y;
      }
      ctx.lineTo(w, prevY);
      ctx.lineTo(w, h);
      ctx.closePath();
    };

    const strokeCrest = (offsetY: number, scaleH: number, waveAmp: number, waveFreq: number, wavePhase: number, color: string, width: number) => {
      ctx.beginPath();
      let px0 = 0;
      let py0 = driftY(0, offsetY, scaleH, waveAmp, waveFreq, wavePhase);
      ctx.moveTo(px0, py0);
      for (let i = 1; i < this.numCols; i++) {
        const x = i * COL_W;
        const y = driftY(i, offsetY, scaleH, waveAmp, waveFreq, wavePhase);
        ctx.quadraticCurveTo(px0, py0, (px0 + x) / 2, (py0 + y) / 2);
        px0 = x;
        py0 = y;
      }
      ctx.lineTo(w, py0);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };

    // Layer A: Distant soft icy-blue snow ridge
    traceDrift(7, 0.92, 3.8, 0.015, 1.8);
    const backGrad = ctx.createLinearGradient(0, h - 38, 0, h);
    backGrad.addColorStop(0, "rgba(202, 224, 250, 0.78)");
    backGrad.addColorStop(1, "rgba(154, 186, 226, 0.48)");
    ctx.fillStyle = backGrad;
    ctx.fill();
    strokeCrest(7, 0.92, 3.8, 0.015, 1.8, "rgba(230, 244, 255, 0.65)", 1.0);

    // Layer B: Midground sculpted snowbank
    traceDrift(3, 0.96, 2.8, 0.021, 3.4);
    const midGrad = ctx.createLinearGradient(0, h - 34, 0, h);
    midGrad.addColorStop(0, "rgba(238, 246, 255, 0.92)");
    midGrad.addColorStop(0.6, "rgba(210, 228, 248, 0.85)");
    midGrad.addColorStop(1, "rgba(182, 206, 236, 0.72)");
    ctx.fillStyle = midGrad;
    ctx.fill();
    strokeCrest(3, 0.96, 2.8, 0.021, 3.4, "rgba(255, 255, 255, 0.82)", 1.15);

    // 3b. Little snow-dusted pine trees scattered organically (left of Momo & across the snowdrifts)
    const groundY = (px: number) => {
      const col = Math.max(0, Math.min(this.numCols - 1, Math.floor(px / COL_W)));
      return h - (this.baseHills[col] + this.heightMap[col]);
    };
    for (const pt of this.pineTrees) {
      const ty = groundY(pt.x) + 2;
      const sway = Math.sin(t * 1.25 + pt.phase) * 0.03;
      ctx.save();
      ctx.translate(pt.x, ty);
      ctx.rotate(sway);
      ctx.fillStyle = "#4d382a";
      ctx.fillRect(-1.2, -3.5, 2.4, 4.5);
      const tiers = [
        { yBot: -2.5, hTier: pt.h * 0.42, wHalf: pt.h * 0.35 * pt.wScale },
        { yBot: -pt.h * 0.31, hTier: pt.h * 0.38, wHalf: pt.h * 0.28 * pt.wScale },
        { yBot: -pt.h * 0.57, hTier: pt.h * 0.36, wHalf: pt.h * 0.20 * pt.wScale },
      ];
      for (const tr of tiers) {
        ctx.fillStyle = "#224638";
        ctx.beginPath();
        ctx.moveTo(0, tr.yBot - tr.hTier);
        ctx.lineTo(-tr.wHalf, tr.yBot);
        ctx.lineTo(tr.wHalf, tr.yBot);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#f4f8ff";
        ctx.beginPath();
        ctx.moveTo(0, tr.yBot - tr.hTier);
        ctx.lineTo(-tr.wHalf * 0.56, tr.yBot - tr.hTier * 0.36);
        ctx.quadraticCurveTo(0, tr.yBot - tr.hTier * 0.22, tr.wHalf * 0.56, tr.yBot - tr.hTier * 0.36);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Layer C: Foreground crisp powdery snowdrift
    traceDrift(0, 1.0, 0, 0, 0);
    const hillGrad = ctx.createLinearGradient(0, h - 32, 0, h);
    hillGrad.addColorStop(0, "#ffffff");
    hillGrad.addColorStop(0.28, "#f3f7fe");
    hillGrad.addColorStop(0.68, "#dbe8f7");
    hillGrad.addColorStop(1, "#bfd3ec");
    ctx.fillStyle = hillGrad;
    ctx.fill();
    strokeCrest(0, 1.0, 0, 0, 0, "rgba(255, 255, 255, 0.98)", 1.4);

    // 4. Hover Snowflakes Frost Shimmer inside black pills
    const pillEls = this.pillsEl.children;
    while (this.pillFrosts.length < pillEls.length) {
      this.pillFrosts.push({
        hovered: false,
        alpha: 0,
        surge: 0,
        phase: Math.random() * Math.PI * 2,
        flakes: Array.from({ length: 8 }, () => ({
          x: 0.08 + Math.random() * 0.84,
          y: 0.16 + Math.random() * 0.68,
          vx: 0.03 + Math.random() * 0.05,
          vy: 0.14 + Math.random() * 0.16,
          r: 2.2 + Math.random() * 1.8,
          rot: Math.random() * Math.PI * 2,
          vr: -1.4 + Math.random() * 2.8,
          phase: Math.random() * Math.PI * 2,
        })),
      });
    }
    for (let i = 0; i < pillEls.length; i++) {
      const pillEl = pillEls[i] as HTMLElement;
      const pr = pillEl.getBoundingClientRect();
      if (pr.width <= 0) continue;
      const px = pr.left - rect.left;
      const pt = pr.top - rect.top;
      const pwPill = pillEl.clientWidth || pr.width;
      const phPill = pillEl.clientHeight || pr.height;
      const hov =
        this.pointerActive &&
        this.pointerX >= px &&
        this.pointerX <= px + pr.width &&
        this.pointerY >= pt &&
        this.pointerY <= pt + pr.height;
      const pf = this.pillFrosts[i];
      if (hov && !pf.hovered) pf.surge = 1.0;
      pf.hovered = hov;
      pf.alpha += ((hov ? 1 : 0) - pf.alpha) * Math.min(1, dt * (hov ? 6.5 : 4.2));
      pf.surge *= Math.exp(-dt * 2.5);
      pf.phase += dt * 2.8;

      let wc = pillEl.querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (pf.alpha > 0.01) {
        if (!wc) {
          wc = document.createElement("canvas");
          wc.className = "pill-wave-canvas";
          pillEl.prepend(wc);
        }
        wc.style.opacity = "1";
        wc.width = Math.max(1, Math.round(pwPill * dpr));
        wc.height = Math.max(1, Math.round(phPill * dpr));
        const fctx = wc.getContext("2d");
        if (fctx) {
          fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          fctx.clearRect(0, 0, pwPill, phPill);

          // Moving icy-cyan frost sheen sweep across the black pill
          const sweepX = ((Math.sin(pf.phase * 0.7) * 0.5 + 0.5) * 1.2 - 0.1) * pwPill;
          const sheen = fctx.createLinearGradient(sweepX - 36, 0, sweepX + 36, phPill);
          sheen.addColorStop(0, "rgba(165, 225, 255, 0)");
          sheen.addColorStop(0.5, `rgba(185, 236, 255, ${(0.18 + pf.surge * 0.14) * pf.alpha})`);
          sheen.addColorStop(1, "rgba(165, 225, 255, 0)");
          fctx.fillStyle = sheen;
          fctx.fillRect(0, 0, pwPill, phPill);

          // Drifting crystalline 6-pointed snowflakes shimmering inside the pill
          for (const fl of pf.flakes) {
            fl.x += (fl.vx + Math.sin(t * 2.2 + fl.phase) * 0.03) * dt;
            fl.y += fl.vy * dt;
            fl.rot += fl.vr * dt;
            if (fl.x > 0.96) fl.x = 0.04;
            if (fl.y > 0.94) {
              fl.y = 0.06;
              fl.x = 0.06 + Math.random() * 0.88;
            }
            const twk = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 4.2 + fl.phase));
            drawCrystal(fctx, fl.x * pwPill, fl.y * phPill, fl.r, fl.rot, 0.9 * pf.alpha * twk);
          }
        }
      } else if (wc) {
        wc.style.opacity = "0";
      }
    }

    // 5. Subtle translucent icicles along the top inner edge of .card
    for (let i = 0; i < ICICLES.length; i++) {
      const ic = ICICLES[i];
      const glint = 0.35 + 0.25 * Math.sin(t * 1.6 + i * 1.3);
      const g = ctx.createLinearGradient(ic.x, 0, ic.x, ic.h);
      g.addColorStop(0, `rgba(225, 243, 255, ${glint + 0.25})`);
      g.addColorStop(0.6, `rgba(185, 225, 255, ${glint})`);
      g.addColorStop(1, "rgba(255, 255, 255, 0.05)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ic.x - ic.w / 2, 0);
      ctx.lineTo(ic.x + ic.w / 2, 0);
      ctx.quadraticCurveTo(ic.x + 1, ic.h * 0.6, ic.x, ic.h);
      ctx.quadraticCurveTo(ic.x - 1, ic.h * 0.6, ic.x - ic.w / 2, 0);
      ctx.fill();
    }
  }
}
