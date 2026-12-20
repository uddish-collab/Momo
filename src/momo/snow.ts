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

interface ShedFlake {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  age: number;
  maxAge: number;
}

interface BreathPuff {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  age: number;
  maxAge: number;
}

interface PillCushionState {
  hovered: boolean;
  wobble: number;
  wobblePhase: number;
  slideY: number;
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
  private shedFlakes: ShedFlake[] = [];
  private breathPuffs: BreathPuff[] = [];
  private pillStates: PillCushionState[] = [];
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
      const momoMound = Math.exp(-Math.pow((u - 0.10) * 9, 2)) * 9;
      const pillMound1 = Math.exp(-Math.pow((u - 0.60) * 8, 2)) * 7;
      const pillMound2 = Math.exp(-Math.pow((u - 0.86) * 7, 2)) * 10;
      const rolling = Math.sin(x * 0.022) * 3.5 + Math.cos(x * 0.048 + 1.2) * 2.2;
      this.baseHills[i] = Math.max(4, 7 + rolling + momoMound + pillMound1 + pillMound2);
      this.heightMap[i] = i < prevHeight.length ? prevHeight[i] : Math.random() * 1.5;
    }
    this.terrainReady = true;
  }

  private accumulate(col: number, amount: number) {
    if (col < 0 || col >= this.numCols) return;
    this.heightMap[col] = Math.min(14, this.heightMap[col] + amount);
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
  }

  private stepPhysics(dt: number, t: number, w: number, h: number, momoPresent: boolean) {
    // Decay cursor wake velocity smoothly
    const wakeDecay = Math.exp(-dt * 7.5);
    this.pointerVx *= wakeDecay;
    this.pointerVy *= wakeDecay;
    const wakeRadius = 62;
    const wakeActive = this.pointerActive && (Math.abs(this.pointerVx) > 2 || Math.abs(this.pointerVy) > 2 || true);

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
          const falloff = Math.pow(1 - dist / wakeRadius, 2);
          wakeVx = (dx / dist) * 52 * falloff + this.pointerVx * 0.42 * falloff;
          wakeVy = (dy / dist) * 40 * falloff + this.pointerVy * 0.42 * falloff;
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
          const falloff = Math.pow(1 - dist / wakeRadius, 2);
          wakeVx = (dx / dist) * 34 * falloff + this.pointerVx * 0.28 * falloff;
          wakeVy = (dy / dist) * 26 * falloff + this.pointerVy * 0.28 * falloff;
          wakeSpin = (this.pointerVx * 0.015 - (dx / dist) * 1.2) * falloff;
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

    // Shed powder flakes from hovered pills
    for (let i = this.shedFlakes.length - 1; i >= 0; i--) {
      const sf = this.shedFlakes[i];
      sf.age += dt;
      const air = airField(sf.x, sf.y, t);
      sf.vx += air.vx * 0.45 * dt;
      sf.x += sf.vx * dt;
      sf.y += (sf.vy + air.vy * 0.25) * dt;
      const col = Math.floor(sf.x / COL_W);
      const surfY = col >= 0 && col < this.numCols ? h - (this.baseHills[col] + this.heightMap[col]) : h;
      if (sf.y >= surfY) {
        this.accumulate(col, 0.18);
        this.shedFlakes.splice(i, 1);
      } else if (sf.age >= sf.maxAge) {
        this.shedFlakes.splice(i, 1);
      }
    }

    // Cold breath vapor from Momo (warm cozy mist every 4 seconds)
    if (momoPresent) {
      this.nextBreathIn -= dt;
      if (this.nextBreathIn <= 0) {
        this.nextBreathIn = 4.0;
        this.breathBurstLeft = 5;
        this.breathBurstTimer = 0;
      }
      if (this.breathBurstLeft > 0) {
        this.breathBurstTimer -= dt;
        if (this.breathBurstTimer <= 0) {
          this.breathBurstLeft--;
          this.breathBurstTimer = 0.06;
          this.breathPuffs.push({
            x: 78 + (Math.random() - 0.5) * 3,
            y: 58 + (Math.random() - 0.5) * 3,
            r: 3.2 + Math.random() * 1.8,
            vx: 16 + Math.random() * 10,
            vy: -11 - Math.random() * 8,
            alpha: 0.52 + Math.random() * 0.2,
            age: 0,
            maxAge: 1.45 + Math.random() * 0.45,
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
      const air = airField(bp.x, bp.y, t);
      bp.x += (bp.vx + air.vx * 0.22) * dt;
      bp.y += (bp.vy + air.vy * 0.12) * dt;
      bp.vx *= Math.exp(-dt * 0.9);
      bp.r += 8.5 * dt;
    }

    // Pill cushion wobble & smooth slide-off decay
    for (const ps of this.pillStates) {
      if (ps.wobble > 0.005) {
        ps.wobblePhase += dt * 26;
        ps.wobble *= Math.exp(-dt * 4.5);
      } else {
        ps.wobble = 0;
      }
      ps.slideY = Math.max(0, ps.slideY - dt * 1.2);
    }

    // Gentle settling/melting so drifts stay natural
    for (let i = 1; i < this.numCols - 1; i++) {
      this.heightMap[i] = this.heightMap[i] * 0.997 + (this.heightMap[i - 1] + this.heightMap[i + 1]) * 0.0015;
      if (this.heightMap[i] > 1.5) this.heightMap[i] = Math.max(1.5, this.heightMap[i] - 0.14 * dt);
    }
  }

  private spawnPillShed(px: number, py: number, pwPill: number) {
    const count = 14;
    for (let k = 0; k < count; k++) {
      const frac = 0.1 + Math.random() * 0.8;
      this.shedFlakes.push({
        x: px + pwPill * frac,
        y: py + 1.5 + Math.random() * 2.5,
        r: 1.4 + Math.random() * 1.3,
        vx: (Math.random() - 0.5) * 34,
        vy: 22 + Math.random() * 22,
        alpha: 0.85 + Math.random() * 0.15,
        age: 0,
        maxAge: 1.5 + Math.random() * 0.6,
      });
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
    if (this.lastMs === 0) {
      this.lastMs = nowMs;
      this.stepPhysics(0.016, nowMs / 1000, simW, simH, momoPresent);
    } else {
      const elapsed = Math.min(10, Math.max(0, (nowMs - this.lastMs) / 1000));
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

    // 2b. Warm cozy breath vapor puffs from Momo
    for (const bp of this.breathPuffs) {
      const lifeFrac = bp.age / bp.maxAge;
      const fade = lifeFrac < 0.2 ? lifeFrac / 0.2 : Math.pow(1 - (lifeFrac - 0.2) / 0.8, 1.3);
      const a = bp.alpha * Math.max(0, fade);
      if (a <= 0.005) continue;
      const g = ctx.createRadialGradient(bp.x, bp.y, 0, bp.x, bp.y, bp.r);
      g.addColorStop(0, `rgba(255, 246, 232, ${a})`);
      g.addColorStop(0.55, `rgba(255, 234, 214, ${a * 0.48})`);
      g.addColorStop(1, "rgba(255, 224, 200, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2c. Shed powder flakes from hovered pills
    for (const sf of this.shedFlakes) {
      const fade = Math.max(0, 1 - sf.age / sf.maxAge);
      const a = sf.alpha * fade;
      ctx.fillStyle = `rgba(220, 238, 255, ${a * 0.32})`;
      ctx.beginPath();
      ctx.arc(sf.x, sf.y, sf.r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
      ctx.beginPath();
      ctx.arc(sf.x, sf.y, sf.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Crisp powdery snow cushions settled gently on the bottom curve of each pill (Option B: Smooth Slide-Off)
    const pillEls = this.pillsEl.children;
    while (this.pillStates.length < pillEls.length) {
      this.pillStates.push({ hovered: false, wobble: 0, wobblePhase: 0, slideY: 0 });
    }
    for (let i = 0; i < pillEls.length; i++) {
      const pr = pillEls[i].getBoundingClientRect();
      if (pr.width <= 0) continue;
      const px = pr.left - rect.left;
      const py = pr.bottom - rect.top;
      const pt = pr.top - rect.top;
      const pwPill = pr.width;
      const isHovered =
        this.pointerActive &&
        this.pointerX >= px &&
        this.pointerX <= px + pwPill &&
        this.pointerY >= pt &&
        this.pointerY <= py;
      const ps = this.pillStates[i];
      if (isHovered && !ps.hovered) {
        ps.wobble = 1;
        ps.wobblePhase = 0;
        ps.slideY = 1;
        this.spawnPillShed(px, py, pwPill);
      }
      ps.hovered = isHovered;

      const dy = Math.sin(ps.wobblePhase) * ps.wobble * 1.8 + ps.slideY * 3.5;
      const alphaScale = Math.max(0.28, 1 - ps.slideY * 0.72);
      const ledgeGrad = ctx.createLinearGradient(px, py - 1.5 + dy, px, py + 4 + dy);
      ledgeGrad.addColorStop(0, `rgba(255, 255, 255, ${0.96 * alphaScale})`);
      ledgeGrad.addColorStop(0.65, `rgba(232, 241, 252, ${0.84 * alphaScale})`);
      ledgeGrad.addColorStop(1, "rgba(205, 220, 240, 0)");
      ctx.fillStyle = ledgeGrad;
      ctx.beginPath();
      ctx.moveTo(px + 14, py - 0.5 + dy * 0.4);
      ctx.quadraticCurveTo(px + pwPill * 0.30, py + 3.8 + dy, px + pwPill * 0.52, py + 2.2 - dy * 0.4);
      ctx.quadraticCurveTo(px + pwPill * 0.76, py + 4.0 + dy, px + pwPill - 14, py - 0.5 + dy * 0.4);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Two-layer crisp white powdery snowdrift hills along bottom of .card
    const traceDrift = (offsetY: number, scaleH: number) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      let prevX = 0;
      let prevY = h - (this.baseHills[0] + this.heightMap[0]) * scaleH - offsetY;
      ctx.lineTo(prevX, prevY);
      for (let i = 1; i < this.numCols; i++) {
        const x = i * COL_W;
        const y = h - (this.baseHills[i] + this.heightMap[i]) * scaleH - offsetY;
        ctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
        prevX = x;
        prevY = y;
      }
      ctx.lineTo(w, prevY);
      ctx.lineTo(w, h);
      ctx.closePath();
    };

    traceDrift(3, 0.88);
    const backGrad = ctx.createLinearGradient(0, h - 28, 0, h);
    backGrad.addColorStop(0, "rgba(216, 232, 252, 0.78)");
    backGrad.addColorStop(1, "rgba(176, 200, 232, 0.48)");
    ctx.fillStyle = backGrad;
    ctx.fill();

    traceDrift(0, 1.0);
    const hillGrad = ctx.createLinearGradient(0, h - 26, 0, h);
    hillGrad.addColorStop(0, "#ffffff");
    hillGrad.addColorStop(0.28, "#f3f7fe");
    hillGrad.addColorStop(0.7, "#dce8f7");
    hillGrad.addColorStop(1, "#c2d4ec");
    ctx.fillStyle = hillGrad;
    ctx.fill();

    // Crisp snow crest highlight (no blur)
    ctx.beginPath();
    let px0 = 0;
    let py0 = h - (this.baseHills[0] + this.heightMap[0]);
    ctx.moveTo(px0, py0);
    for (let i = 1; i < this.numCols; i++) {
      const x = i * COL_W;
      const y = h - (this.baseHills[i] + this.heightMap[i]);
      ctx.quadraticCurveTo(px0, py0, (px0 + x) / 2, (py0 + y) / 2);
      px0 = x;
      py0 = y;
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
    ctx.lineWidth = 1.25;
    ctx.stroke();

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
