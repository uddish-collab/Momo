// Cozy Night biome for the expanded Overview .card — steady realistic moon,
// dense starfield + slow left-side shooting stars, sculpted Ghibli clouds,
// miniature Tangled sky lanterns behind transparent pills, lush swaying grass,
// tiny fireflies over the grass, and Aurora Mist pill hover shimmer.

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  sparkle: boolean;
  tint: string;
}

interface CloudLobe {
  dx: number;
  dy: number;
  r: number;
  rim: number;
}

interface SkyCloud {
  x: number;
  y: number;
  vx: number;
  alpha: number;
  lobes: CloudLobe[];
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  age: number;
  maxAge: number;
}

interface SkyLantern {
  x: number;
  y: number;
  depth: number;
  w: number;
  h: number;
  vy: number;
  vx: number;
  phase: number;
  alpha: number;
}

interface GrassBlade {
  layer: number;
  x: number;
  h: number;
  w: number;
  phase: number;
  curve: number;
  seedTip: boolean;
}

interface Firefly {
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  rx: number;
  ry: number;
  speed: number;
  phase: number;
  glowSpeed: number;
  glowPhase: number;
  r: number;
}

interface CloudWisp {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  age: number;
  maxAge: number;
}

interface PillAuroraState {
  hovered: boolean;
  alpha: number;
  phase: number;
}

const SIM_W = 620;
const SIM_H = 108;

const MOMO_CLOUD_BANK: CloudLobe[] = [
  { dx: -44, dy: 8, r: 19, rim: 0.75 },
  { dx: -24, dy: -2, r: 23, rim: 0.9 },
  { dx: 0, dy: -6, r: 26, rim: 1.0 },
  { dx: 24, dy: -1, r: 22, rim: 0.9 },
  { dx: 45, dy: 7, r: 18, rim: 0.75 },
  { dx: -52, dy: 18, r: 17, rim: 0.45 },
  { dx: -28, dy: 14, r: 21, rim: 0.55 },
  { dx: -2, dy: 12, r: 23, rim: 0.6 },
  { dx: 26, dy: 14, r: 20, rim: 0.55 },
  { dx: 52, dy: 18, r: 16, rim: 0.45 },
  { dx: -38, dy: 25, r: 20, rim: 0.15 },
  { dx: -10, dy: 26, r: 22, rim: 0.15 },
  { dx: 18, dy: 26, r: 21, rim: 0.15 },
  { dx: 42, dy: 25, r: 18, rim: 0.15 },
];

export class NightEffect {
  private canvas: HTMLCanvasElement;
  private cardEl: HTMLElement;
  private pillsEl: HTMLElement;
  private stars: Star[] = [];
  private skyClouds: SkyCloud[] = [];
  private shootingStars: ShootingStar[] = [];
  private skyLanterns: SkyLantern[] = [];
  private grassBlades: GrassBlade[] = [];
  private fireflies: Firefly[] = [];
  private cloudWisps: CloudWisp[] = [];
  private pillAuroras: PillAuroraState[] = [];
  private nextShootIn = 0.6;
  private watchFlyIdx = 0;
  private nextWatchSwitchIn = 4.0;
  private wispCooldown = 0;
  private lastMs = 0;
  private pointerX = -999;
  private pointerY = -999;
  private pointerVx = 0;
  private pointerVy = 0;
  private pointerActive = false;
  private lastPointerMs = 0;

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
          const rawVx = Math.max(-220, Math.min(220, (nx - this.pointerX) / dt));
          const rawVy = Math.max(-220, Math.min(220, (ny - this.pointerY) / dt));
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

    for (let i = 0; i < 165; i++) {
      const x = 6 + Math.random() * (SIM_W - 12);
      if (x > 290 && Math.random() < 0.55) continue;
      this.stars.push({
        x,
        y: 3 + Math.random() * (SIM_H - 22),
        r: 0.35 + Math.random() * 1.0,
        phase: Math.random() * Math.PI * 2,
        speed: 1.3 + Math.random() * 2.8,
        sparkle: this.stars.length < 14 && x < 320,
        tint: i % 5 === 0 ? "255, 244, 210" : "232, 244, 255",
      });
    }

    this.skyClouds = [
      {
        x: 115, y: 26, vx: 2.0, alpha: 0.62,
        lobes: [
          { dx: -28, dy: 4, r: 11, rim: 0.65 }, { dx: -12, dy: -2, r: 14, rim: 0.9 },
          { dx: 6, dy: -4, r: 16, rim: 1.0 }, { dx: 24, dy: 1, r: 12, rim: 0.75 },
          { dx: -16, dy: 7, r: 12, rim: 0.2 }, { dx: 8, dy: 7, r: 13, rim: 0.2 },
        ],
      },
      {
        x: 355, y: 22, vx: 1.5, alpha: 0.5,
        lobes: [
          { dx: -34, dy: 4, r: 12, rim: 0.6 }, { dx: -14, dy: -3, r: 16, rim: 0.85 },
          { dx: 10, dy: -2, r: 15, rim: 0.85 }, { dx: 30, dy: 3, r: 11, rim: 0.6 },
          { dx: -10, dy: 8, r: 14, rim: 0.15 }, { dx: 16, dy: 8, r: 13, rim: 0.15 },
        ],
      },
      {
        x: 525, y: 31, vx: 2.3, alpha: 0.54,
        lobes: [
          { dx: -24, dy: 3, r: 10, rim: 0.6 }, { dx: -6, dy: -2, r: 14, rim: 0.85 },
          { dx: 14, dy: 0, r: 13, rim: 0.75 }, { dx: 28, dy: 4, r: 9, rim: 0.5 },
          { dx: 2, dy: 7, r: 12, rim: 0.15 },
        ],
      },
      {
        x: 205, y: 54, vx: 2.6, alpha: 0.56,
        lobes: [
          { dx: -30, dy: 4, r: 11, rim: 0.6 }, { dx: -10, dy: -2, r: 15, rim: 0.9 },
          { dx: 12, dy: -1, r: 14, rim: 0.85 }, { dx: 30, dy: 4, r: 10, rim: 0.55 },
          { dx: -6, dy: 8, r: 13, rim: 0.15 }, { dx: 16, dy: 8, r: 12, rim: 0.15 },
        ],
      },
      {
        x: 435, y: 48, vx: 1.9, alpha: 0.46,
        lobes: [
          { dx: -26, dy: 3, r: 10, rim: 0.55 }, { dx: -6, dy: -3, r: 14, rim: 0.85 },
          { dx: 15, dy: 0, r: 13, rim: 0.75 }, { dx: 32, dy: 4, r: 9, rim: 0.5 },
          { dx: 4, dy: 7, r: 12, rim: 0.15 },
        ],
      },
      {
        x: 28, y: 20, vx: 1.7, alpha: 0.46,
        lobes: [
          { dx: -20, dy: 3, r: 9, rim: 0.55 }, { dx: -2, dy: -2, r: 13, rim: 0.85 },
          { dx: 15, dy: 1, r: 11, rim: 0.7 }, { dx: 3, dy: 6, r: 11, rim: 0.15 },
        ],
      },
    ];

    for (let i = 0; i < 18; i++) {
      const depth = Math.random();
      this.skyLanterns.push({
        x: 298 + Math.random() * 302,
        y: Math.random() * SIM_H,
        depth,
        w: 3.4 + depth * 2.8,
        h: 4.8 + depth * 3.8,
        vy: -(5.5 + depth * 6.5),
        vx: -1.2 + Math.random() * 2.4,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.55 + depth * 0.42,
      });
    }

    for (let layer = 0; layer < 3; layer++) {
      const count = layer === 0 ? 190 : layer === 1 ? 230 : 270;
      for (let i = 0; i < count; i++) {
        this.grassBlades.push({
          layer,
          x: (i / (count - 1)) * SIM_W + (Math.random() - 0.5) * 4,
          h: (layer === 0 ? 15 : layer === 1 ? 11 : 7) + Math.random() * 12,
          w: layer === 0 ? 2.8 : layer === 1 ? 2.2 : 1.7,
          phase: Math.random() * Math.PI * 2,
          curve: (Math.random() - 0.5) * 3.5,
          seedTip: layer < 2 && Math.random() < 0.06,
        });
      }
    }

    for (let i = 0; i < 16; i++) {
      const underMoon = i < 11;
      const baseX = underMoon ? 115 + Math.random() * 175 : 95 + Math.random() * 490;
      const baseY = underMoon ? 48 + Math.random() * 44 : 74 + Math.random() * 22;
      this.fireflies.push({
        baseX,
        baseY,
        x: baseX,
        y: baseY,
        offsetX: 0,
        offsetY: 0,
        rx: 8 + Math.random() * 14,
        ry: 4 + Math.random() * 8,
        speed: 0.45 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        glowSpeed: 1.1 + Math.random() * 1.4,
        glowPhase: Math.random() * Math.PI * 2,
        r: 0.65 + Math.random() * 0.55,
      });
    }
  }

  /** Target look point (in .card coordinates) for Momo to watch shooting stars or fireflies. */
  getWatchTarget(): { x: number; y: number } {
    if (this.shootingStars.length > 0) {
      const ss = this.shootingStars[0];
      return { x: ss.x, y: ss.y };
    }
    const ff = this.fireflies[this.watchFlyIdx] ?? this.fireflies[0];
    return ff ? { x: ff.x, y: ff.y } : { x: 180, y: 64 };
  }

  clear() {
    this.canvas.style.opacity = "0";
    const pillEls = this.pillsEl.children;
    for (let i = 0; i < pillEls.length; i++) {
      const c = pillEls[i].querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (c) c.style.opacity = "0";
    }
  }

  private drawGhibliCloudBank(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    lobes: CloudLobe[],
    alpha: number,
    moonX: number,
    moonY: number,
  ) {
    ctx.save();
    ctx.globalAlpha = alpha;

    let minY = Infinity;
    let maxY = -Infinity;
    for (const l of lobes) {
      if (l.dy - l.r < minY) minY = l.dy - l.r;
      if (l.dy + l.r > maxY) maxY = l.dy + l.r;
    }

    ctx.shadowColor = "rgba(110, 140, 215, 0.25)";
    ctx.shadowBlur = 10;

    const bodyGrad = ctx.createLinearGradient(0, cy + minY, 0, cy + maxY);
    bodyGrad.addColorStop(0, "rgba(136, 158, 214, 0.96)");
    bodyGrad.addColorStop(0.45, "rgba(74, 88, 146, 0.96)");
    bodyGrad.addColorStop(1, "rgba(32, 38, 76, 0.98)");
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    for (const l of lobes) {
      ctx.moveTo(cx + l.dx + l.r, cy + l.dy);
      ctx.arc(cx + l.dx, cy + l.dy, l.r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.shadowBlur = 0;

    const toMoonX = moonX - cx;
    const toMoonY = moonY - cy;
    const mLen = Math.hypot(toMoonX, toMoonY) || 1;
    const ux = (toMoonX / mLen) * 0.28;
    const uy = Math.min(-0.18, (toMoonY / mLen) * 0.34);

    for (const l of lobes) {
      const lx = cx + l.dx;
      const ly = cy + l.dy;

      const inner = ctx.createRadialGradient(
        lx + l.r * ux,
        ly + l.r * uy,
        l.r * 0.1,
        lx,
        ly + l.r * 0.15,
        l.r,
      );
      inner.addColorStop(0, `rgba(196, 216, 252, ${0.42 * l.rim})`);
      inner.addColorStop(0.55, `rgba(98, 114, 174, ${0.24 * l.rim})`);
      inner.addColorStop(1, "rgba(34, 40, 80, 0)");
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(lx, ly, l.r * 0.96, 0, Math.PI * 2);
      ctx.fill();

      if (l.rim > 0.55) {
        const rimGrad = ctx.createRadialGradient(
          lx + l.r * ux * 1.15,
          ly + l.r * (uy - 0.15),
          l.r * 0.2,
          lx,
          ly,
          l.r,
        );
        rimGrad.addColorStop(0, `rgba(235, 244, 255, ${0.48 * l.rim})`);
        rimGrad.addColorStop(0.65, `rgba(176, 202, 248, ${0.22 * l.rim})`);
        rimGrad.addColorStop(1, "rgba(130, 155, 220, 0)");
        ctx.fillStyle = rimGrad;
        ctx.beginPath();
        ctx.arc(lx, ly, l.r * 0.98, Math.PI * 1.05, Math.PI * 1.95);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawMiniTangledLantern(ctx: CanvasRenderingContext2D, sl: SkyLantern, t: number) {
    const flk = 0.86 + 0.14 * Math.sin(t * 4.5 + sl.phase);
    const tilt = Math.sin(t * 1.4 + sl.phase) * 0.08;
    ctx.save();
    ctx.translate(sl.x, sl.y);
    ctx.rotate(tilt);

    const haloR = sl.h * 2.4;
    const hg = ctx.createRadialGradient(0, 0, 0.5, 0, 0, haloR);
    hg.addColorStop(0, `rgba(255, 195, 95, ${0.38 * sl.alpha * flk})`);
    hg.addColorStop(1, "rgba(255, 120, 40, 0)");
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();

    const hw = sl.w * 0.5;
    const hh = sl.h * 0.5;
    const lg = ctx.createLinearGradient(0, -hh, 0, hh);
    lg.addColorStop(0, `rgba(215, 78, 34, ${sl.alpha})`);
    lg.addColorStop(0.55, `rgba(255, 155, 55, ${sl.alpha * flk})`);
    lg.addColorStop(1, `rgba(255, 240, 175, ${sl.alpha * flk})`);
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.72, -hh);
    ctx.quadraticCurveTo(0, -hh - 1.2, hw * 0.72, -hh);
    ctx.lineTo(hw * 0.92, -hh * 0.2);
    ctx.lineTo(hw * 0.52, hh);
    ctx.lineTo(-hw * 0.52, hh);
    ctx.lineTo(-hw * 0.92, -hh * 0.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `rgba(255, 252, 225, ${sl.alpha * flk})`;
    ctx.beginPath();
    ctx.arc(0, hh * 0.75, sl.w * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private stepPhysics(dt: number, t: number, w: number, h: number, momoPresent = true) {
    this.pointerVx *= Math.exp(-dt * 6);
    this.pointerVy *= Math.exp(-dt * 6);
    this.wispCooldown = Math.max(0, this.wispCooldown - dt);

    // #5 Soft cloud-wisp puff when cursor sweeps past Momo's cloud bed
    if (momoPresent && this.pointerActive && this.wispCooldown <= 0) {
      const ptrSpeed = Math.hypot(this.pointerVx, this.pointerVy);
      if (ptrSpeed > 42 && this.pointerX < 118 && this.pointerY > 56) {
        this.wispCooldown = 0.45;
        for (let k = 0; k < 3; k++) {
          if (this.cloudWisps.length >= 16) break;
          this.cloudWisps.push({
            x: Math.max(12, Math.min(108, this.pointerX + (Math.random() - 0.5) * 16)),
            y: 72 + Math.random() * 12,
            vx: this.pointerVx * 0.2 + (Math.random() - 0.5) * 16,
            vy: -8 - Math.random() * 8,
            r: 5 + Math.random() * 4,
            alpha: 0.35 + Math.random() * 0.15,
            age: 0,
            maxAge: 0.9 + Math.random() * 0.4,
          });
        }
      }
    }
    for (let i = this.cloudWisps.length - 1; i >= 0; i--) {
      const cw = this.cloudWisps[i];
      cw.age += dt;
      if (cw.age >= cw.maxAge) {
        this.cloudWisps.splice(i, 1);
        continue;
      }
      cw.x += cw.vx * dt;
      cw.y += cw.vy * dt;
      cw.vx *= Math.exp(-dt * 2.2);
      cw.r += 5 * dt;
    }

    this.nextShootIn -= dt;
    if (this.nextShootIn <= 0) {
      this.nextShootIn = 0.28 + Math.random() * 0.52;
      const goLeft = Math.random() < 0.45;
      this.shootingStars.push({
        x: goLeft ? 105 + Math.random() * 145 : 18 + Math.random() * 125,
        y: 4 + Math.random() * 26,
        vx: (goLeft ? -1 : 1) * (68 + Math.random() * 44),
        vy: 20 + Math.random() * 22,
        len: 26 + Math.random() * 22,
        age: 0,
        maxAge: 0.68 + Math.random() * 0.3,
      });
    }
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const ss = this.shootingStars[i];
      ss.age += dt;
      ss.x += ss.vx * dt;
      ss.y += ss.vy * dt;
      if (ss.age >= ss.maxAge || ss.x > 272 || ss.x < 2) {
        this.shootingStars.splice(i, 1);
      }
    }

    for (const sc of this.skyClouds) {
      sc.x += sc.vx * dt;
      if (sc.x - 50 > w) sc.x = -50;
    }

    for (const sl of this.skyLanterns) {
      sl.y += sl.vy * dt;
      sl.x += (sl.vx + Math.sin(t * 0.8 + sl.phase) * 2.2) * dt;
      if (sl.y < -10) {
        sl.y = h + 8;
        sl.x = 298 + Math.random() * Math.max(100, w - 318);
      }
    }

    // #1 Firefly cursor play & #3 random firefly watch switching
    this.nextWatchSwitchIn -= dt;
    if (this.nextWatchSwitchIn <= 0 && this.fireflies.length > 1) {
      this.nextWatchSwitchIn = 3.5 + Math.random() * 2.5;
      this.watchFlyIdx = Math.floor(Math.random() * this.fireflies.length);
    }
    for (const ff of this.fireflies) {
      const natX = ff.baseX + Math.sin(t * ff.speed + ff.phase) * ff.rx;
      const natY = ff.baseY + Math.cos(t * ff.speed * 1.3 + ff.phase * 1.4) * ff.ry;
      if (this.pointerActive) {
        const dx = this.pointerX - (natX + ff.offsetX);
        const dy = this.pointerY - (natY + ff.offsetY);
        const dist = Math.hypot(dx, dy);
        if (dist < 68 && dist > 6) {
          const pull = (1 - dist / 68) * 32 * dt;
          ff.offsetX += ((dx / dist) * 0.65 - (dy / dist) * 0.75) * pull;
          ff.offsetY += ((dy / dist) * 0.65 + (dx / dist) * 0.75) * pull;
        }
      }
      ff.offsetX *= Math.exp(-dt * 1.8);
      ff.offsetY *= Math.exp(-dt * 1.8);
      ff.x = natX + ff.offsetX;
      ff.y = natY + ff.offsetY;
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

    const simW = Math.max(w, SIM_W);
    const simH = Math.max(h, SIM_H);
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

    // 1. Deep Ghibli night sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "rgba(20, 26, 64, 0.72)");
    sky.addColorStop(0.6, "rgba(18, 22, 48, 0.45)");
    sky.addColorStop(1, "rgba(14, 18, 36, 0.55)");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 2. Steady Realistic Moon casting calm light everywhere
    const moonX = 228;
    const moonY = 20;
    const moonR = 11.5;

    const wideMoon = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, 340);
    wideMoon.addColorStop(0, "rgba(240, 248, 255, 0.34)");
    wideMoon.addColorStop(0.2, "rgba(182, 214, 255, 0.16)");
    wideMoon.addColorStop(0.58, "rgba(116, 154, 228, 0.07)");
    wideMoon.addColorStop(1, "rgba(80, 115, 195, 0)");
    ctx.fillStyle = wideMoon;
    ctx.fillRect(0, 0, w, h);

    const corona = ctx.createRadialGradient(moonX, moonY, moonR * 0.7, moonX, moonY, moonR * 3.1);
    corona.addColorStop(0, "rgba(255, 252, 238, 0.65)");
    corona.addColorStop(0.45, "rgba(210, 230, 255, 0.22)");
    corona.addColorStop(1, "rgba(160, 195, 255, 0)");
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.clip();

    const sphereGrad = ctx.createRadialGradient(
      moonX - moonR * 0.32,
      moonY - moonR * 0.32,
      moonR * 0.12,
      moonX + moonR * 0.15,
      moonY + moonR * 0.15,
      moonR * 1.28,
    );
    sphereGrad.addColorStop(0, "#fffef8");
    sphereGrad.addColorStop(0.45, "#edf2fc");
    sphereGrad.addColorStop(0.82, "#c6d4ea");
    sphereGrad.addColorStop(1, "#8fa5c9");
    ctx.fillStyle = sphereGrad;
    ctx.fillRect(moonX - moonR, moonY - moonR, moonR * 2, moonR * 2);

    const maria = [
      { dx: -3.2, dy: -2.4, rx: 3.6, ry: 2.5, rot: -0.4, a: 0.22 },
      { dx: 1.8, dy: -3.0, rx: 2.8, ry: 2.0, rot: 0.3, a: 0.19 },
      { dx: 3.6, dy: 1.2, rx: 3.0, ry: 2.2, rot: -0.2, a: 0.24 },
      { dx: -1.4, dy: 3.8, rx: 2.4, ry: 1.6, rot: 0.5, a: 0.17 },
      { dx: 0.4, dy: 0.6, rx: 2.1, ry: 1.7, rot: 0.1, a: 0.15 },
    ];
    for (const m of maria) {
      ctx.fillStyle = `rgba(112, 130, 165, ${m.a})`;
      ctx.beginPath();
      ctx.ellipse(moonX + m.dx, moonY + m.dy, m.rx, m.ry, m.rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(moonX - 3.5, moonY + 4.2, 1.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(moonX + 4.1, moonY - 2.6, 1.1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = "rgba(255, 252, 240, 0.55)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.stroke();

    // 3. Dense twinkling starfield with occasional 4-point sparkles
    for (const s of this.stars) {
      const twk = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      ctx.fillStyle = `rgba(${s.tint}, ${twk * 0.9})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      if (s.sparkle && twk > 0.65) {
        const spLen = s.r * 2.8 * twk;
        ctx.strokeStyle = `rgba(${s.tint}, ${twk * 0.55})`;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(s.x - spLen, s.y);
        ctx.lineTo(s.x + spLen, s.y);
        ctx.moveTo(s.x, s.y - spLen);
        ctx.lineTo(s.x, s.y + spLen);
        ctx.stroke();
      }
    }

    // 4. Graceful random shooting stars strictly on the LEFT side
    for (const ss of this.shootingStars) {
      const a = Math.sin((ss.age / ss.maxAge) * Math.PI);
      const spd = Math.hypot(ss.vx, ss.vy) || 1;
      const tx = ss.x - (ss.vx / spd) * ss.len;
      const ty = ss.y - (ss.vy / spd) * ss.len;
      const sg = ctx.createLinearGradient(tx, ty, ss.x, ss.y);
      sg.addColorStop(0, "rgba(195, 228, 255, 0)");
      sg.addColorStop(1, `rgba(255, 252, 238, ${a})`);
      ctx.strokeStyle = sg;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(ss.x, ss.y);
      ctx.stroke();

      ctx.fillStyle = `rgba(255, 254, 244, ${a})`;
      ctx.beginPath();
      ctx.arc(ss.x, ss.y, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Drifting painterly Ghibli sky clouds & sculpted cloud bed under Momo
    for (const sc of this.skyClouds) {
      this.drawGhibliCloudBank(ctx, sc.x, sc.y, sc.lobes, sc.alpha, moonX, moonY);
    }
    if (momoPresent) {
      const momoCloudBob = Math.sin(t * 1.1) * 0.65;
      const bounceScaleY = 1 + Math.sin(t * 1.1) * 0.012;
      const bounceScaleX = 1 - Math.sin(t * 1.1) * 0.006;
      ctx.save();
      ctx.translate(58, 82 + momoCloudBob);
      ctx.scale(bounceScaleX, bounceScaleY);
      this.drawGhibliCloudBank(ctx, 0, 0, MOMO_CLOUD_BANK, 0.92, moonX - 58, moonY - (82 + momoCloudBob));
      ctx.restore();
    }
    for (const cw of this.cloudWisps) {
      const lf = cw.age / cw.maxAge;
      const a = cw.alpha * Math.sin(lf * Math.PI);
      const wg = ctx.createRadialGradient(cw.x, cw.y, 0.5, cw.x, cw.y, cw.r);
      wg.addColorStop(0, `rgba(205, 224, 255, ${a})`);
      wg.addColorStop(1, "rgba(130, 155, 220, 0)");
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(cw.x, cw.y, cw.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Miniature Tangled sky lanterns rising ONLY behind the pills
    for (const sl of this.skyLanterns) {
      this.drawMiniTangledLantern(ctx, sl, t);
    }

    // 7. Dense realistic tapered multi-layered anime grass swaying with rolling gusts & cursor meadow breeze
    const grassBreezeActive = this.pointerActive && this.pointerY > h - 42;
    for (const gb of this.grassBlades) {
      const rollingGust = 0.5 + 0.5 * Math.sin(gb.x * 0.014 - t * 2.1);
      const gustWave = Math.sin(gb.x * 0.025 - t * 2.6 + gb.phase * 0.3) * (0.75 + 0.55 * rollingGust) + rollingGust * 1.8;
      const depthScale = 0.85 + 0.15 * Math.sin(t * 2.0 + gb.phase);
      let cursorBend = 0;
      if (grassBreezeActive) {
        const dx = gb.x - this.pointerX;
        const adx = Math.abs(dx);
        if (adx < 46) {
          const f = 1 - adx / 46;
          cursorBend = (dx >= 0 ? 1 : -1) * 7.5 * f + this.pointerVx * 0.035 * f;
        }
      }
      const tipX = gb.x + gustWave * (4.8 + gb.layer * 1.4) + gb.curve + cursorBend;
      const tipY = h - gb.h * depthScale;
      ctx.fillStyle =
        gb.layer === 0
          ? "rgba(14, 28, 40, 0.94)"
          : gb.layer === 1
            ? "rgba(24, 48, 58, 0.90)"
            : "rgba(44, 82, 92, 0.86)";
      ctx.beginPath();
      ctx.moveTo(gb.x - gb.w * 0.5, h);
      ctx.quadraticCurveTo(gb.x + (tipX - gb.x) * 0.35 - gb.w * 0.25, h - gb.h * 0.55, tipX, tipY);
      ctx.quadraticCurveTo(gb.x + (tipX - gb.x) * 0.35 + gb.w * 0.25, h - gb.h * 0.55, gb.x + gb.w * 0.5, h);
      ctx.closePath();
      ctx.fill();
      if (gb.seedTip) {
        ctx.fillStyle = "rgba(214, 236, 255, 0.48)";
        ctx.beginPath();
        ctx.arc(tipX, tipY, 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7b. Very tiny fireflies drifting gently over the grass & below the moon
    for (const ff of this.fireflies) {
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(t * ff.glowSpeed + ff.glowPhase), 1.6);
      if (pulse < 0.08) continue;

      const haloR = ff.r * 5.2;
      const fg = ctx.createRadialGradient(ff.x, ff.y, 0.2, ff.x, ff.y, haloR);
      fg.addColorStop(0, `rgba(225, 255, 145, ${0.52 * pulse})`);
      fg.addColorStop(0.45, `rgba(190, 235, 95, ${0.18 * pulse})`);
      fg.addColorStop(1, "rgba(160, 220, 70, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(ff.x, ff.y, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(248, 255, 200, ${0.92 * pulse})`;
      ctx.beginPath();
      ctx.arc(ff.x, ff.y, ff.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 8. Transparent pills: Aurora Mist shimmer on hover
    const pillEls = this.pillsEl.children;
    while (this.pillAuroras.length < pillEls.length) {
      this.pillAuroras.push({ hovered: false, alpha: 0, phase: Math.random() * Math.PI * 2 });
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
      const pa = this.pillAuroras[i];
      pa.hovered = hov;
      pa.alpha += ((hov ? 1 : 0) - pa.alpha) * Math.min(1, dt * (hov ? 6.5 : 4.2));
      pa.phase += dt * 2.4;

      let wc = pillEl.querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (pa.alpha > 0.01) {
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
          actx.beginPath();
          for (let wx = 0; wx <= pwPill; wx += 4) {
            const u = wx / pwPill;
            const y = phPill * 0.54 + Math.sin(u * Math.PI * 2.0 - pa.phase) * 4.0;
            if (wx === 0) actx.moveTo(wx, y);
            else actx.lineTo(wx, y);
          }
          const ag = actx.createLinearGradient(0, 0, pwPill, 0);
          ag.addColorStop(0, `rgba(105, 238, 195, ${0.34 * pa.alpha})`);
          ag.addColorStop(0.5, `rgba(130, 208, 255, ${0.38 * pa.alpha})`);
          ag.addColorStop(1, `rgba(175, 130, 255, ${0.34 * pa.alpha})`);
          actx.strokeStyle = ag;
          actx.lineWidth = 10;
          actx.lineCap = "round";
          actx.filter = "blur(4px)";
          actx.stroke();
          actx.filter = "none";
          actx.restore();
        }
      } else if (wc) {
        wc.style.opacity = "0";
      }
    }
  }
}
