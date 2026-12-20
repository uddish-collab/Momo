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

const COL_W = 3;
const SIM_W = 620;
const SIM_H = 108;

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
  private numCols = 0;
  private baseHills = new Float32Array(0);
  private heightMap = new Float32Array(0);
  private lastMs = 0;
  private terrainReady = false;

  constructor(canvas: HTMLCanvasElement, cardEl: HTMLElement, pillsEl: HTMLElement) {
    this.canvas = canvas;
    this.cardEl = cardEl;
    this.pillsEl = pillsEl;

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

  private stepPhysics(dt: number, t: number, w: number, h: number) {
    for (const s of this.specks) {
      const air = airField(s.x, s.y, t + s.phase * 0.15);
      const windScale = 1.15 - s.depth * 0.35; // lighter distant specks drift more with eddies
      s.x += (s.vx + air.vx * windScale) * dt;
      s.y += (s.vy + air.vy * windScale) * dt;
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
      f.x += (f.vx + air.vx * 0.5 + Math.sin(t * 1.2 + f.phase) * 7) * dt;
      f.y += (f.vy + air.vy * 0.25) * dt;
      f.rot += (f.vr + air.vx * 0.012) * dt;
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

    // Gentle settling/melting so drifts stay natural
    for (let i = 1; i < this.numCols - 1; i++) {
      this.heightMap[i] = this.heightMap[i] * 0.997 + (this.heightMap[i - 1] + this.heightMap[i + 1]) * 0.0015;
      if (this.heightMap[i] > 1.5) this.heightMap[i] = Math.max(1.5, this.heightMap[i] - 0.14 * dt);
    }
  }

  tick(nowMs: number) {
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
      this.stepPhysics(0.016, nowMs / 1000, simW, simH);
    } else {
      const elapsed = Math.min(10, Math.max(0, (nowMs - this.lastMs) / 1000));
      let simT = nowMs / 1000 - elapsed;
      let rem = elapsed;
      while (rem > 0) {
        const step = Math.min(0.05, rem);
        simT += step;
        this.stepPhysics(step, simT, simW, simH);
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

    // 3. Crisp powdery snow cushions settled gently on the bottom curve of each pill
    const pillEls = this.pillsEl.children;
    for (let i = 0; i < pillEls.length; i++) {
      const pr = pillEls[i].getBoundingClientRect();
      if (pr.width <= 0) continue;
      const px = pr.left - rect.left;
      const py = pr.bottom - rect.top;
      const pwPill = pr.width;
      const ledgeGrad = ctx.createLinearGradient(px, py - 1.5, px, py + 4);
      ledgeGrad.addColorStop(0, "rgba(255, 255, 255, 0.96)");
      ledgeGrad.addColorStop(0.65, "rgba(232, 241, 252, 0.84)");
      ledgeGrad.addColorStop(1, "rgba(205, 220, 240, 0)");
      ctx.fillStyle = ledgeGrad;
      ctx.beginPath();
      ctx.moveTo(px + 14, py - 0.5);
      ctx.quadraticCurveTo(px + pwPill * 0.30, py + 3.8, px + pwPill * 0.52, py + 2.2);
      ctx.quadraticCurveTo(px + pwPill * 0.76, py + 4.0, px + pwPill - 14, py - 0.5);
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
  }
}
