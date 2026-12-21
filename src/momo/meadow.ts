// Sunny Meadow (Ghibli Summer) biome for the expanded Overview .card —
// Softened Ghibli Azure sky, single grand sculpted nyudogumo cloud,
// right-side Japanese utility pole & power lines, dense soft-tipped #9+#10 grass
// with Shin-chan/Doraemon sweeping wind waves, 16 swaying flowers,
// 13-butterfly ecosystem (4 Orange Monarchs, 3 Blue Morphos, 3 Japanese Swallowtails,
// 3 Classic Whites/Yellows/Blues) with dancing pairs & flower feeding,
// and warm sunlit pill hover shimmer.

interface GrassBlade {
  x: number;
  y: number;
  h: number;
  w: number;
  lean: number;
  phase: number;
  freq: number;
  gustAmp: number;
  sunlit: boolean;
}

interface WildSpeck {
  x: number;
  y: number;
  col: string;
  phase: number;
}

interface MeadowFlower {
  x: number;
  y: number;
  h: number;
  phase: number;
  type: number;
  scale: number;
  headX: number;
  headY: number;
}

interface Butterfly {
  kind: "swallowtail" | "round";
  colA: string;
  colB: string;
  size: number;
  speed: number;
  dancer?: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  flapSpeed: number;
  tilt: number;
  state: "fly" | "seek" | "feed";
  targetFlower: MeadowFlower;
  feedUntil: number;
  nextSeekAt: number;
}

interface PillChaser {
  bx: number;
  by: number;
  ox: number;
  oy: number;
  lag: number;
  flapSpeed: number;
  phase: number;
  scale: number;
  colA: string;
  colB: string;
  kind: "swallowtail" | "round";
}

interface PillShimmerState {
  hovered: boolean;
  alpha: number;
  phase: number;
  chasers: PillChaser[];
}

const SIM_W = 620;
const SIM_H = 108;

function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class MeadowEffect {
  private canvas: HTMLCanvasElement;
  private cardEl: HTMLElement;
  private pillsEl: HTMLElement;
  private blades: GrassBlade[] = [];
  private specks: WildSpeck[] = [];
  private flowers: MeadowFlower[] = [];
  private butterflies: Butterfly[] = [];
  private pillShimmers: PillShimmerState[] = [];
  private simW = 0;
  private lastMs = 0;
  private pointerX = -999;
  private pointerY = -999;
  private pointerActive = false;
  private watchX = 180;
  private watchY = 48;

  constructor(canvas: HTMLCanvasElement, cardEl: HTMLElement, pillsEl: HTMLElement) {
    this.canvas = canvas;
    this.cardEl = cardEl;
    this.pillsEl = pillsEl;

    this.cardEl.addEventListener("mousemove", (e: MouseEvent) => {
      const rect = this.cardEl.getBoundingClientRect();
      this.pointerX = e.clientX - rect.left;
      this.pointerY = e.clientY - rect.top;
      this.pointerActive = true;
    });
    this.cardEl.addEventListener("mouseleave", () => {
      this.pointerActive = false;
    });

    this.initScene(SIM_W, SIM_H);
  }

  private initScene(w: number, h: number) {
    this.simW = w;
    const rand = prng(4049);

    const bladeCount = Math.round(w * 2.4);
    this.blades = Array.from({ length: bladeCount }, () => ({
      x: rand() * (w + 14) - 7,
      y: h - 35 + rand() * 38,
      h: 11 + rand() * 12,
      w: 1.2 + rand() * 0.9,
      lean: (rand() - 0.5) * 3.5,
      phase: rand() * Math.PI * 2,
      freq: 2.0 + rand() * 1.4,
      gustAmp: 0.8 + rand() * 0.6,
      sunlit: rand() > 0.45,
    })).sort((a, b) => a.y - b.y);

    const speckCount = Math.round(w * 0.14);
    this.specks = Array.from({ length: speckCount }, () => ({
      x: rand() * w,
      y: h - 32 + rand() * 29,
      col: rand() > 0.45 ? "#fffbe0" : "#ffe066",
      phase: rand() * Math.PI * 2,
    }));

    const flowerFracs = [
      0.045, 0.16, 0.21, 0.26, 0.31, 0.37, 0.43, 0.49,
      0.55, 0.61, 0.67, 0.73, 0.79, 0.85, 0.91, 0.96,
    ];
    this.flowers = flowerFracs
      .map((frac, idx) => {
        const fx = frac * w + (rand() - 0.5) * 8;
        return {
          x: fx,
          y: h - 24 + rand() * 19,
          h: 11 + rand() * 9,
          phase: rand() * Math.PI * 2,
          type: idx % 3,
          scale: 0.85 + rand() * 0.3,
          headX: fx,
          headY: h - 34,
        };
      })
      .sort((a, b) => a.y - b.y);

    const speciesSpecs: Array<Pick<Butterfly, "kind" | "colA" | "colB" | "size" | "speed" | "dancer">> = [
      { kind: "swallowtail", colA: "#ff963b", colB: "#2b1c17", size: 0.96, speed: 0.95, dancer: 1 },
      { kind: "swallowtail", colA: "#ffb04f", colB: "#332018", size: 0.92, speed: 0.95, dancer: 1 },
      { kind: "swallowtail", colA: "#ff882b", colB: "#261712", size: 0.90, speed: 1.02 },
      { kind: "swallowtail", colA: "#ffa640", colB: "#2b1c17", size: 0.86, speed: 0.98 },
      { kind: "swallowtail", colA: "#3dc8ff", colB: "#14284d", size: 0.95, speed: 1.00 },
      { kind: "swallowtail", colA: "#6ae0ff", colB: "#1a3566", size: 0.88, speed: 1.05 },
      { kind: "swallowtail", colA: "#4ad4ff", colB: "#162d57", size: 0.91, speed: 0.97 },
      { kind: "swallowtail", colA: "#fff7cc", colB: "#20283d", size: 0.96, speed: 0.92 },
      { kind: "swallowtail", colA: "#94f2d2", colB: "#1b3d3b", size: 0.92, speed: 0.96 },
      { kind: "swallowtail", colA: "#ffb5c5", colB: "#362133", size: 0.90, speed: 0.94 },
      { kind: "round", colA: "#fffdf5", colB: "#e8eef5", size: 0.88, speed: 1.00, dancer: 2 },
      { kind: "round", colA: "#fff6c4", colB: "#f2df8a", size: 0.85, speed: 1.00, dancer: 2 },
      { kind: "round", colA: "#d4f0ff", colB: "#a6d8f5", size: 0.86, speed: 1.02 },
    ];

    this.butterflies = speciesSpecs.map((sp, idx) => ({
      ...sp,
      x: 35 + rand() * (w - 70),
      y: 18 + rand() * 52,
      vx: (rand() - 0.5) * 0.5 * sp.speed,
      vy: (rand() - 0.5) * 0.3 * sp.speed,
      phase: rand() * Math.PI * 2,
      flapSpeed: (9 + rand() * 4) * sp.speed,
      tilt: (rand() - 0.5) * 0.4,
      state: idx % 2 === 0 ? "fly" : "seek",
      targetFlower: this.flowers[(idx * 2) % this.flowers.length],
      feedUntil: 0,
      nextSeekAt: 1.5 + rand() * 3.5,
    }));
  }

  clear() {
    this.canvas.style.opacity = "0";
    this.lastMs = 0;
    const pillWaves = this.pillsEl.querySelectorAll(".pill-wave-canvas");
    for (const wc of pillWaves) {
      (wc as HTMLElement).style.opacity = "0";
    }
  }

  getWatchTarget(): { x: number; y: number } {
    return { x: this.watchX, y: this.watchY };
  }

  private pickRandomFlower(exclude: MeadowFlower): MeadowFlower {
    let f = this.flowers[Math.floor(Math.random() * this.flowers.length)];
    if (this.flowers.length > 1 && f === exclude) {
      f = this.flowers[(this.flowers.indexOf(f) + 1) % this.flowers.length];
    }
    return f;
  }

  private airSwayAt(x: number, t: number, b: GrassBlade): number {
    const wave1 = Math.max(0, Math.sin(t * 1.65 - x * 0.022));
    const wave2 = Math.max(0, Math.sin(t * 1.05 - x * 0.012 + 2.1));
    const bend = Math.pow(wave1, 1.8) * 10.5 + Math.pow(wave2, 2.2) * 6.5;
    const flutter = Math.sin(t * b.freq + b.phase + x * 0.04) * 2.8;
    return (bend + flutter + 1.5) * b.gustAmp;
  }

  private drawNyudogumo(ctx: CanvasRenderingContext2D, cx: number, baseY: number, scale: number) {
    ctx.save();
    ctx.globalAlpha = 0.98;
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);

    const shadowPuffs: [number, number, number][] = [
      [-46, 8, 18], [-22, 4, 22], [6, 3, 24], [32, 6, 20], [54, 10, 15],
      [-12, -12, 20], [16, -10, 19],
    ];
    ctx.fillStyle = "#b3c7e3";
    for (const [px, py, r] of shadowPuffs) {
      ctx.beginPath();
      ctx.arc(px, py + 4, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const midPuffs: [number, number, number][] = [
      [-44, 5, 17], [-20, 0, 21], [8, -2, 23], [32, 3, 19], [52, 8, 14],
      [-14, -15, 19], [14, -14, 18], [0, -24, 15],
    ];
    ctx.fillStyle = "#e9f2fc";
    for (const [px, py, r] of midPuffs) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const litPuffs: [number, number, number][] = [
      [-42, 2, 13], [-21, -4, 17], [6, -6, 19], [30, -1, 15],
      [-15, -18, 16], [12, -17, 15], [-2, -26, 13],
    ];
    ctx.fillStyle = "#ffffff";
    for (const [px, py, r] of litPuffs) {
      ctx.beginPath();
      ctx.arc(px - 2, py - 2, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRightPoleAndLines(ctx: CanvasRenderingContext2D, w: number) {
    ctx.save();
    const px = w - 20;
    ctx.strokeStyle = "rgba(20, 28, 52, 0.62)";
    ctx.fillStyle = "rgba(20, 28, 52, 0.62)";

    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(px, 8);
    ctx.lineTo(px, 82);
    ctx.stroke();

    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(px - 9, 15);
    ctx.lineTo(px + 9, 15);
    ctx.moveTo(px - 7, 23);
    ctx.lineTo(px + 7, 23);
    ctx.stroke();

    for (const ix of [px - 8, px - 3, px + 3, px + 8]) {
      ctx.beginPath();
      ctx.arc(ix, 14.2, 0.95, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillRect(px - 3.4, 27, 3.0, 6.0);

    ctx.strokeStyle = "rgba(20, 28, 52, 0.42)";
    ctx.lineWidth = 0.78;
    const midX = px * 0.5;
    const cables: [number, number, number, number, number, number][] = [
      [px - 8, 15, midX, 34, 0, 5],
      [px + 8, 15, midX + 3, 38, 0, 9],
      [px - 6, 23, midX + 5, 43, 0, 15],
      [px + 6, 23, midX + 7, 47, 0, 19],
    ];
    for (const [x1, y1, cx, cy, x2, y2] of cables) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private fillTaperedBlade(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    h: number,
    w: number,
    lean: number,
    breeze: number,
  ) {
    const bend = lean + breeze;
    const archDip = Math.min(h * 0.32, bend * bend * 0.032);
    const tipX = x + bend;
    const tipY = y - h + archDip;
    const midX = x + bend * 0.32;
    const midY = y - h * 0.58 + archDip * 0.3;
    const hw = w * 0.5;
    ctx.beginPath();
    ctx.moveTo(x - hw, y);
    ctx.quadraticCurveTo(midX - hw * 0.45, midY, tipX, tipY);
    ctx.quadraticCurveTo(midX + hw * 0.45, midY, x + hw, y);
    ctx.closePath();
    ctx.fill();
  }

  private drawFlower(ctx: CanvasRenderingContext2D, f: MeadowFlower, t: number) {
    const push = this.pointerActive
      ? Math.max(0, 1 - Math.hypot(this.pointerX - f.x, this.pointerY - f.y) / 40) *
        Math.sign(f.x - this.pointerX) *
        6
      : 0;
    const wave = Math.pow(Math.max(0, Math.sin(t * 1.65 - f.x * 0.022)), 1.8) * 7.5;
    const sway = Math.sin(t * 2.1 + f.phase + f.x * 0.025) * 2.4 + wave + push;
    const archDip = Math.min(f.h * 0.25, sway * sway * 0.025);
    const hx = f.x + sway;
    const hy = f.y - f.h + archDip;
    f.headX = hx;
    f.headY = hy;

    ctx.strokeStyle = "#2d7335";
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.quadraticCurveTo(f.x + sway * 0.45, f.y - f.h * 0.5, hx, hy);
    ctx.stroke();

    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale(f.scale, f.scale);

    const petalCol = f.type === 0 ? "#fffef7" : f.type === 1 ? "#ffb8cf" : "#ffe05c";
    const centerCol = f.type === 0 ? "#ffd24c" : f.type === 1 ? "#ffe680" : "#f29d35";
    const r = f.type === 2 ? 1.9 : 2.2;
    ctx.fillStyle = petalCol;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + f.type * 0.2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r, Math.sin(a) * r, 1.9, 1.25, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = centerCol;
    ctx.beginPath();
    ctx.arc(0, 0, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawButterfly(ctx: CanvasRenderingContext2D, b: Butterfly, t: number) {
    const isFeeding = b.state === "feed";
    const flap = isFeeding ? 0.45 + 0.55 * Math.sin(t * 2.6 + b.phase) : Math.cos(t * b.flapSpeed + b.phase);
    const scaleX = 0.25 + 0.75 * Math.abs(flap);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(isFeeding ? b.tilt * 0.25 : b.tilt);
    ctx.scale(scaleX * b.size, b.size);

    if (b.kind === "swallowtail") {
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.scale(s, 1);
        ctx.fillStyle = b.colA;
        ctx.beginPath();
        ctx.moveTo(0, -1);
        ctx.quadraticCurveTo(5.5, -5.5, 7.2, -2.2);
        ctx.quadraticCurveTo(5.2, 1.2, 0, 1);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = b.colB;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(2.5, -3.3);
        ctx.quadraticCurveTo(6.2, -4.0, 6.8, -1.8);
        ctx.stroke();

        ctx.fillStyle = b.colA;
        ctx.beginPath();
        ctx.moveTo(0, 0.6);
        ctx.quadraticCurveTo(4.8, 1.2, 4.2, 4.5);
        ctx.lineTo(3.5, 6.4);
        ctx.lineTo(2.4, 4.3);
        ctx.quadraticCurveTo(0.8, 3.8, 0, 2.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else {
      ctx.fillStyle = b.colA;
      ctx.beginPath();
      ctx.ellipse(-3.5, -2, 4.2, 3.0, -0.45, 0, Math.PI * 2);
      ctx.ellipse(3.5, -2, 4.2, 3.0, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = b.colB;
      ctx.beginPath();
      ctx.ellipse(-2.6, 2.1, 2.8, 2.2, 0.35, 0, Math.PI * 2);
      ctx.ellipse(2.6, 2.1, 2.8, 2.2, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "rgba(25,25,30,0.75)";
    ctx.fillRect(-0.5, -3.5, 1, 7);
    ctx.restore();
  }

  tick(nowMs: number, momoPresent = true) {
    const rect = this.cardEl.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || h <= 0) return;

    if (Math.abs(w - this.simW) > 40) {
      this.initScene(w, h);
    }

    this.canvas.style.opacity = "1";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }

    const dt =
      this.lastMs === 0 ? 0.016 : Math.min(0.05, Math.max(0.004, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;
    const t = nowMs / 1000;

    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 1. Softened Ghibli Azure sky + gentle summer radiance
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#104382");
    sky.addColorStop(0.54, "#3478bd");
    sky.addColorStop(1, "#96cde8");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const summerLight = ctx.createRadialGradient(w * 0.22, 10, 4, w * 0.22, 10, 220);
    summerLight.addColorStop(0, "rgba(255, 250, 224, 0.24)");
    summerLight.addColorStop(1, "rgba(255, 252, 224, 0)");
    ctx.fillStyle = summerLight;
    ctx.fillRect(0, 0, w, h);

    // 2. Single grand sculpted nyudogumo cloud peak
    this.drawNyudogumo(ctx, w * 0.56, h * 0.55, 1.48);

    // 3. Right-side Japanese utility pole & power lines stretching across the sky
    this.drawRightPoleAndLines(ctx, w);

    // 4. Meadow ground + optimized #9/#10 soft-tipped feathered grass + wildflower specks + flowers
    const gr = ctx.createLinearGradient(0, h - 34, 0, h);
    gr.addColorStop(0, "#3f9147");
    gr.addColorStop(1, "#1a4c25");
    ctx.fillStyle = gr;
    ctx.fillRect(0, h - 34, w, 34);

    const gSun = ctx.createLinearGradient(0, h - 34, 0, h);
    gSun.addColorStop(0, "rgba(118, 198, 84, 0.85)");
    gSun.addColorStop(0.55, "rgba(74, 152, 62, 0.90)");
    gSun.addColorStop(1, "rgba(28, 82, 38, 0.95)");

    const gShade = ctx.createLinearGradient(0, h - 34, 0, h);
    gShade.addColorStop(0, "rgba(78, 158, 72, 0.82)");
    gShade.addColorStop(0.55, "rgba(48, 118, 54, 0.90)");
    gShade.addColorStop(1, "rgba(24, 72, 34, 0.95)");

    for (const b of this.blades) {
      const push = this.pointerActive
        ? Math.max(0, 1 - Math.hypot(this.pointerX - b.x, this.pointerY - b.y) / 40) *
          Math.sign(b.x - this.pointerX) *
          7
        : 0;
      const sw = this.airSwayAt(b.x, t, b) + push;
      ctx.fillStyle = b.sunlit ? gSun : gShade;
      this.fillTaperedBlade(ctx, b.x, b.y, b.h, b.w, b.lean, sw);
    }

    for (const s of this.specks) {
      const sx = s.x + Math.sin(t * 1.8 + s.phase) * 0.8;
      ctx.fillStyle = s.col;
      ctx.beginPath();
      ctx.arc(sx, s.y, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const f of this.flowers) {
      this.drawFlower(ctx, f, t);
    }

    // 5. Update & draw butterflies + pick watch target for Momo
    const momoX = 56;
    const momoY = 66;
    let nearestB: Butterfly | null = null;
    let minD = 9999;

    for (const b of this.butterflies) {
      const cursorDist = this.pointerActive ? Math.hypot(this.pointerX - b.x, this.pointerY - b.y) : 999;

      if (b.state === "feed") {
        b.x = b.targetFlower.headX;
        b.y = b.targetFlower.headY - 2.2;
        if (t >= b.feedUntil || cursorDist < 26) {
          b.state = "fly";
          b.vy = -0.65;
          b.vx = (Math.random() - 0.5) * 0.9;
          b.nextSeekAt = t + 2.0 + Math.random() * 3.0;
          b.targetFlower = this.pickRandomFlower(b.targetFlower);
        }
      } else if (b.state === "seek") {
        const tx = b.targetFlower.headX;
        const ty = b.targetFlower.headY - 2.2;
        const dx = tx - b.x;
        const dy = ty - b.y;
        const dist = Math.hypot(dx, dy);
        if (cursorDist < 26) {
          b.state = "fly";
          b.vy = -0.6;
          b.nextSeekAt = t + 2.5;
        } else if (dist < 4.0) {
          b.state = "feed";
          b.feedUntil = t + 2.5 + Math.random() * 2.5;
        } else {
          b.x += (dx / dist) * 0.65 + Math.sin(t * 2.2 + b.phase) * 0.18;
          b.y += (dy / dist) * 0.65 + Math.cos(t * 2.6 + b.phase) * 0.12;
        }
      } else {
        b.x += b.vx + Math.sin(t * 1.5 + b.phase) * 0.35;
        b.y += b.vy + Math.cos(t * 1.9 + b.phase) * 0.25;
        if (b.dancer) {
          const partner = this.butterflies.find(
            (o) => o !== b && o.dancer === b.dancer && o.state === "fly",
          );
          if (partner) {
            const pdx = partner.x - b.x;
            const pdy = partner.y - b.y;
            const pdist = Math.hypot(pdx, pdy);
            if (pdist > 14 && pdist < 140) {
              b.x += (pdx / pdist) * 0.35 - (pdy / pdist) * 0.28;
              b.y += (pdy / pdist) * 0.35 + (pdx / pdist) * 0.28;
            }
          }
        }
        if (this.pointerActive && cursorDist < 34) {
          b.x -= ((this.pointerX - b.x) / Math.max(1, cursorDist)) * 0.85;
          b.y -= ((this.pointerY - b.y) / Math.max(1, cursorDist)) * 0.65;
        }
        if (t >= b.nextSeekAt) {
          b.state = "seek";
        }
      }

      if (b.x < 16) b.x = w - 18;
      if (b.x > w - 16) b.x = 18;
      if (b.y < 14) {
        b.y = 14;
        b.vy = Math.abs(b.vy);
      }
      if (b.y > h - 30 && b.state === "fly") {
        b.y = h - 30;
        b.vy = -Math.abs(b.vy);
      }

      const d = Math.hypot(b.x - momoX, b.y - momoY);
      if (d < minD) {
        minD = d;
        nearestB = b;
      }
      this.drawButterfly(ctx, b, t);
    }

    if (nearestB && momoPresent) {
      this.watchX = nearestB.x;
      this.watchY = nearestB.y;
    }

    // 6. Softened Warm Cursor Sun-Halo + 4 cursor-chasing butterflies on pill hover
    const pillEls = this.pillsEl.querySelectorAll(".pill");
    while (this.pillShimmers.length < pillEls.length) {
      this.pillShimmers.push({
        hovered: false,
        alpha: 0,
        phase: Math.random() * Math.PI * 2,
        chasers: [
          { bx: 18, by: 14, ox: -14, oy: -4, lag: 5.5, flapSpeed: 10.5, phase: 0.2, scale: 0.72, colA: "#ff963b", colB: "#2b1c17", kind: "swallowtail" },
          { bx: 30, by: 16, ox: 14,  oy: -3, lag: 4.2, flapSpeed: 11.2, phase: 1.9, scale: 0.68, colA: "#3dc8ff", colB: "#14284d", kind: "swallowtail" },
          { bx: 24, by: 12, ox: -6,  oy: 6,  lag: 3.4, flapSpeed: 9.6,  phase: 3.4, scale: 0.70, colA: "#fff7cc", colB: "#20283d", kind: "swallowtail" },
          { bx: 40, by: 18, ox: 10,  oy: 5,  lag: 6.2, flapSpeed: 12.0, phase: 4.8, scale: 0.62, colA: "#fffdf5", colB: "#e8eef5", kind: "round" },
        ],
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
      const ps = this.pillShimmers[i];
      ps.hovered = hov;
      ps.alpha += ((hov ? 1 : 0) - ps.alpha) * Math.min(1, dt * (hov ? 6.5 : 4.2));
      ps.phase += dt * 2.4;

      const localX = Math.max(4, Math.min(pwPill - 4, this.pointerX - px));
      const localY = Math.max(4, Math.min(phPill - 4, this.pointerY - pt));

      let wc = pillEl.querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (ps.alpha > 0.01) {
        if (!wc) {
          wc = document.createElement("canvas");
          wc.className = "pill-wave-canvas";
          pillEl.prepend(wc);
        }
        wc.style.opacity = "1";
        wc.width = Math.max(1, Math.round(pwPill * dpr));
        wc.height = Math.max(1, Math.round(phPill * dpr));
        const actx = wc.getContext("2d");
        if (actx) {
          actx.setTransform(dpr, 0, 0, dpr, 0, 0);
          actx.clearRect(0, 0, pwPill, phPill);
          actx.save();
          actx.globalAlpha = ps.alpha;

          // Softer Warm Cursor Sun-Halo
          const halo = actx.createRadialGradient(localX, localY, 2, localX, localY, 52);
          halo.addColorStop(0, "rgba(255, 232, 150, 0.27)");
          halo.addColorStop(0.55, "rgba(255, 224, 130, 0.10)");
          halo.addColorStop(1, "rgba(255, 232, 150, 0)");
          actx.fillStyle = halo;
          actx.fillRect(0, 0, pwPill, phPill);

          // 4 cursor-chasing butterflies fluttering gracefully around the cursor
          for (const ch of ps.chasers) {
            const tx = Math.max(8, Math.min(pwPill - 8, localX + ch.ox + Math.sin(t * 2.2 + ch.phase) * 4));
            const ty = Math.max(5, Math.min(phPill - 5, localY + ch.oy + Math.cos(t * 2.7 + ch.phase) * 2.5));
            ch.bx += (tx - ch.bx) * Math.min(1, dt * ch.lag);
            ch.by += (ty - ch.by) * Math.min(1, dt * ch.lag);
            const tilt = Math.max(-0.45, Math.min(0.45, (tx - ch.bx) * 0.03));

            this.drawButterfly(
              actx,
              {
                kind: ch.kind,
                colA: ch.colA,
                colB: ch.colB,
                size: ch.scale,
                speed: 1,
                x: ch.bx,
                y: ch.by,
                vx: 0,
                vy: 0,
                phase: ch.phase,
                flapSpeed: ch.flapSpeed,
                tilt,
                state: "fly",
                targetFlower: this.flowers[0],
                feedUntil: 0,
                nextSeekAt: 0,
              },
              t,
            );
          }
          actx.restore();
        }
      } else if (wc) {
        wc.style.opacity = "0";
      }
    }
  }
}
