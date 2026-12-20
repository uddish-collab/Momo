// Rain effect for the expanded Overview .card — shifting wind/intensity raindrops,
// distinct cursor umbrella shield, mini tsunami water waves inside hovered pills,
// and an interactive 1D spring-wave water surface along the bottom of .card.

interface Drop {
  x: number;
  y: number;
  depth: number;
  len: number;
  vy: number;
  alpha: number;
}

interface Splash {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  age: number;
  maxAge: number;
}

interface UmbrellaRunoff {
  side: -1 | 1;
  theta: number; // angle from top center along canopy
  speed: number;
  alpha: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  age: number;
  maxAge: number;
}

interface Bubble {
  x: number;
  y: number;
  size: number;
  vy: number;
  phase: number;
  alpha: number;
}

interface Pellet {
  x: number;
  y: number;
  vy: number;
  inWater: boolean;
  age: number;
  maxAge: number;
}

interface Seagrass {
  x: number;
  segs: number;
  pSize: number;
  phase: number;
  shade: string;
  tipShade: string;
  leftBlade: number;
  rightBlade: number;
  leafSeed: number;
}

interface PillWaveState {
  hovered: boolean;
  level: number;
  surge: number;
  phase: number;
}

type AquaticKind = "axolotl" | "puffer" | "clown" | "blue" | "pink";

interface AquaticCreature {
  x: number;
  y: number;
  baseY: number;
  dir: -1 | 1;
  speed: number;
  boost: number;
  kind: AquaticKind;
  scale: number;
  phase: number;
  puff: number;
  jumpState: "swim" | "dive" | "leap";
  jumpT: number;
  vy: number;
  tilt: number;
}

const SIM_W = 620;
const SIM_H = 108;
const WATER_BASE_Y = SIM_H - 34;
const COL_W = 4;
const UMB_R = 36;

export class RainEffect {
  private canvas: HTMLCanvasElement;
  private cardEl: HTMLElement;
  private pillsEl: HTMLElement;
  private drops: Drop[] = [];
  private splashes: Splash[] = [];
  private runoffs: UmbrellaRunoff[] = [];
  private ripples: Ripple[] = [];
  private bubbles: Bubble[] = [];
  private momoBubbles: Bubble[] = [];
  private pellets: Pellet[] = [];
  private seagrass: Seagrass[] = [];
  private nextBubbleIn = 0.7;
  private nextMomoBubbleIn = 2.0;
  private momoBurstLeft = 0;
  private momoBurstTimer = 0;
  private watchFishIdx = Math.floor(Math.random() * 5);
  private nextWatchSwitchIn = 4.2;
  private pillWaves: PillWaveState[] = [];
  private fishes: AquaticCreature[] = [
    { x: 115, y: SIM_H - 16, baseY: SIM_H - 16, dir: 1, speed: 18, boost: 0, kind: "axolotl", scale: 1.75, phase: 0.3, puff: 0, jumpState: "swim", jumpT: 0, vy: 0, tilt: 0 },
    { x: 230, y: SIM_H - 10, baseY: SIM_H - 10, dir: 1, speed: 22, boost: 0, kind: "clown",   scale: 1.65, phase: 1.2, puff: 0, jumpState: "swim", jumpT: 0, vy: 0, tilt: 0 },
    { x: 345, y: SIM_H - 22, baseY: SIM_H - 22, dir: -1, speed: 14, boost: 0, kind: "puffer", scale: 1.65, phase: 2.4, puff: 0, jumpState: "swim", jumpT: 0, vy: 0, tilt: 0 },
    { x: 455, y: SIM_H - 13, baseY: SIM_H - 13, dir: -1, speed: 25, boost: 0, kind: "blue",   scale: 1.55, phase: 3.7, puff: 0, jumpState: "swim", jumpT: 0, vy: 0, tilt: 0 },
    { x: 545, y: SIM_H - 24, baseY: SIM_H - 24, dir: 1, speed: 20, boost: 0, kind: "pink",    scale: 1.55, phase: 5.0, puff: 0, jumpState: "swim", jumpT: 0, vy: 0, tilt: 0 },
  ];
  private numCols = Math.ceil(SIM_W / COL_W) + 1;
  private waterH = new Float32Array(this.numCols);
  private waterV = new Float32Array(this.numCols);
  private lastMs = 0;
  private nextGlowIn = 14;
  private skyGlow = 0;
  private fbmCloudSprite: HTMLCanvasElement | null = null;
  private cloudScroll = 0;
  private cloudFlash = 0;
  private cloudFlashX = 200;
  private cloudFlashGold = false;
  private cloudBolts: {
    kind: "crawler" | "downward" | "distant" | "twin" | "sheet";
    pts: { x: number; y: number }[];
    pts2?: { x: number; y: number }[];
    forks: { x: number; y: number }[][];
    coreColor: string;
    glowColor: string;
    intensity: number;
    coreWidth: number;
    glowWidth: number;
    age: number;
    maxAge: number;
  }[] = [];
  private nextThunderIn = 0.6;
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

    for (let i = 0; i < 76; i++) {
      const depth = Math.random();
      this.drops.push({
        x: Math.random() * SIM_W,
        y: Math.random() * WATER_BASE_Y,
        depth,
        len: 7 + depth * 11,
        vy: 145 + depth * 130,
        alpha: 0.24 + depth * 0.52,
      });
    }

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
          this.pointerVx = this.pointerVx * 0.5 + rawVx * 0.5;
          this.pointerVy = this.pointerVy * 0.5 + rawVy * 0.5;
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

    this.cardEl.addEventListener(
      "click",
      (e: MouseEvent) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest(".pill")) return;
        const rect = this.cardEl.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        if (cx < 8 || cx > SIM_W - 8) return;
        for (let i = 0; i < 3; i++) {
          this.pellets.push({
            x: cx + (Math.random() - 0.5) * 14,
            y: Math.min(cy, WATER_BASE_Y - 2) + (Math.random() - 0.5) * 4,
            vy: 30 + Math.random() * 20,
            inWater: cy >= WATER_BASE_Y,
            age: 0,
            maxAge: 10,
          });
        }
      },
      { passive: true },
    );

    const shades = ["#2d7a31", "#3ea63e", "#24692b", "#359242"];
    const tips = ["#80e86b", "#5fd455", "#6ee060"];
    const count = 16;
    for (let i = 0; i < count; i++) {
      const isKelp = Math.random() < 0.35;
      this.seagrass.push({
        x: 16 + Math.random() * (SIM_W - 32),
        segs: isKelp ? 5 + Math.floor(Math.random() * 4) : 2 + Math.floor(Math.random() * 3),
        pSize: Math.random() < 0.4 ? 1.5 : 2,
        phase: Math.random() * Math.PI * 2,
        shade: shades[Math.floor(Math.random() * shades.length)],
        tipShade: tips[Math.floor(Math.random() * tips.length)],
        leftBlade: Math.random() < 0.7 ? 1 + Math.floor(Math.random() * 2) : 0,
        rightBlade: Math.random() < 0.7 ? 1 + Math.floor(Math.random() * 2) : 0,
        leafSeed: Math.floor(Math.random() * 10),
      });
    }
  }

  /** Target look point (in .card coordinates) for Momo to randomly watch aquatic creatures. */
  getWatchTarget(): { x: number; y: number } {
    const f = this.fishes[this.watchFishIdx] ?? this.fishes[0];
    return { x: f.x, y: f.y };
  }

  clear() {
    this.canvas.style.opacity = "0";
    const fg = typeof document.getElementById === "function"
      ? (document.getElementById("rain-fg-canvas") as HTMLCanvasElement | null)
      : null;
    if (fg) fg.style.opacity = "0";
    const pillEls = this.pillsEl.children;
    for (let i = 0; i < pillEls.length; i++) {
      const c = pillEls[i].querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (c) c.style.opacity = "0";
    }
  }

  private disturbWater(x: number, impulse: number) {
    const col = Math.floor(x / COL_W);
    if (col >= 1 && col < this.numCols - 1) {
      this.waterV[col] += impulse;
      this.waterV[col - 1] += impulse * 0.45;
      this.waterV[col + 1] += impulse * 0.45;
    }
  }

  private spawnSplash(x: number, y: number, strength: number, vxBias = 0) {
    if (this.ripples.length < 28 && y >= WATER_BASE_Y - 6) {
      this.ripples.push({
        x,
        y: y + 1 + Math.random() * 9,
        r: 1.5,
        maxR: 6 + strength * 7.5,
        alpha: 0.34 + strength * 0.34,
        age: 0,
        maxAge: 0.55 + strength * 0.25,
      });
    }
    if (this.splashes.length > 55) return;
    const count = strength > 0.5 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      this.splashes.push({
        x,
        y,
        vx: vxBias + (Math.random() - 0.5) * 38,
        vy: -20 - Math.random() * 24,
        r: 0.8 + Math.random() * 0.7,
        alpha: 0.7,
        age: 0,
        maxAge: 0.34,
      });
    }
  }

  private stormState(t: number) {
    const windVx = Math.sin(t * 0.28) * 58 + Math.sin(t * 0.13 + 1.1) * 34;
    const stormIntensity = 0.72 + 0.38 * Math.sin(t * 0.22 + 0.6) + 0.15 * Math.cos(t * 0.41);
    const speedScale = 0.75 + stormIntensity * 0.45;
    const activeCount = Math.max(28, Math.min(this.drops.length, Math.round(32 + stormIntensity * 36)));
    return { windVx, speedScale, activeCount };
  }

  private stepPhysics(dt: number, t: number, momoPresent: boolean) {
    const decay = Math.exp(-dt * 8);
    this.pointerVx *= decay;
    this.pointerVy *= decay;

    if (
      this.pointerActive &&
      this.pointerY >= WATER_BASE_Y - 10 &&
      Math.abs(this.pointerVx) + Math.abs(this.pointerVy) > 12
    ) {
      const imp = Math.max(-28, Math.min(28, this.pointerVy * 0.15 + (this.pointerVx > 0 ? 10 : -10)));
      this.disturbWater(this.pointerX, imp);
    }

    const { windVx, speedScale, activeCount } = this.stormState(t);

    // Rare, peaceful soft sky glow during heavier rain
    this.nextGlowIn -= dt;
    if (this.nextGlowIn <= 0) {
      this.nextGlowIn = 18 + Math.random() * 10;
      if (speedScale > 1.05) this.skyGlow = 1;
    }
    this.skyGlow *= Math.exp(-dt * 4.5);

    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i];
      const vx = windVx * (0.65 + d.depth * 0.55);
      const vy = d.vy * speedScale;
      d.x += vx * dt;
      d.y += vy * dt;

      if (this.pointerActive) {
        const dx = d.x - this.pointerX;
        const dy = d.y - (this.pointerY + 6);
        const dist = Math.hypot(dx, dy);
        if (dist < UMB_R && dy < 4) {
          this.spawnSplash(d.x, d.y, d.depth, dx >= 0 ? 28 : -28);
          if (this.runoffs.length < 18) {
            this.runoffs.push({
              side: dx >= 0 ? 1 : -1,
              theta: Math.min(0.95, Math.abs(Math.atan2(dx, -dy))),
              speed: 2.2 + Math.random() * 1.4,
              alpha: 0.75,
            });
          }
          d.y = -12 - Math.random() * 14;
          d.x = Math.random() * SIM_W;
          continue;
        } else if (Math.abs(dx) < UMB_R * 0.88 && d.y > this.pointerY + 4 && d.y < this.pointerY + 44) {
          d.y = -12 - Math.random() * 14;
          d.x = Math.random() * SIM_W;
          continue;
        }
      }

      const col = Math.floor(d.x / COL_W);
      const surfY = col >= 0 && col < this.numCols ? WATER_BASE_Y + this.waterH[col] : WATER_BASE_Y;
      if (d.y >= surfY) {
        this.disturbWater(d.x, 8 + d.depth * 14);
        this.spawnSplash(d.x, surfY, d.depth, vx * 0.15);
        d.y = -12 - Math.random() * 14;
        d.x = Math.random() * SIM_W;
      }
      if (d.x > SIM_W + 18) d.x -= SIM_W + 30;
      if (d.x < -18) d.x += SIM_W + 30;
    }

    for (let i = this.runoffs.length - 1; i >= 0; i--) {
      const ro = this.runoffs[i];
      ro.theta += ro.speed * dt;
      if (ro.theta >= 1.25) {
        if (this.pointerActive) {
          const tipX = this.pointerX + ro.side * Math.sin(1.25) * UMB_R;
          const tipY = this.pointerY + 6 - Math.cos(1.25) * UMB_R;
          this.splashes.push({
            x: tipX,
            y: tipY,
            vx: ro.side * 12,
            vy: 35,
            r: 1.35,
            alpha: 0.8,
            age: 0,
            maxAge: 0.45,
          });
        }
        this.runoffs.splice(i, 1);
      }
    }

    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const sp = this.splashes[i];
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        this.splashes.splice(i, 1);
        continue;
      }
      sp.vy += 170 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.maxAge) {
        this.ripples.splice(i, 1);
      }
    }

    // Drifting Volumetric FBM storm clouds & varied lightning types inside the clouds
    this.cloudScroll = (this.cloudScroll + 4.2 * dt) % SIM_W;
    this.cloudFlash *= Math.exp(-dt * 8.5);
    this.nextThunderIn -= dt;
    if (this.nextThunderIn <= 0) {
      this.nextThunderIn = 0.6 + Math.random() * 0.95;

      const paletteRoll = Math.random();
      const palette =
        paletteRoll < 0.32
          ? { core: "244, 250, 255", glow: "120, 198, 255", goldFlash: false } // electric cyan-blue
          : paletteRoll < 0.60
            ? { core: "255, 246, 205", glow: "255, 192, 58", goldFlash: true } // golden-yellow
            : paletteRoll < 0.82
              ? { core: "242, 236, 255", glow: "178, 145, 255", goldFlash: false } // storm violet-indigo
              : { core: "255, 234, 195", glow: "255, 152, 68", goldFlash: true }; // warm copper-amber

      const kindRoll = Math.random();
      const kind: "crawler" | "downward" | "distant" | "twin" | "sheet" =
        kindRoll < 0.24
          ? "crawler"
          : kindRoll < 0.46
            ? "downward"
            : kindRoll < 0.66
              ? "distant"
              : kindRoll < 0.84
                ? "twin"
                : "sheet";

      const intensity =
        kind === "distant"
          ? 0.28 + Math.random() * 0.24
          : kind === "sheet"
            ? 0.35 + Math.random() * 0.3
            : 0.65 + Math.random() * 0.35;

      const dir = Math.random() < 0.5 ? 1 : -1;
      const bx = 40 + Math.random() * (SIM_W - 80);
      const by = 3 + Math.random() * 9;

      this.cloudFlash = Math.min(1.25, this.cloudFlash + (0.45 + intensity * 0.7));
      this.cloudFlashX = Math.max(30, Math.min(SIM_W - 30, bx + dir * 28));
      this.cloudFlashGold = palette.goldFlash;

      const subdivideBolt = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        disp: number,
        iters: number,
        maxY = 28,
      ): { x: number; y: number }[] => {
        let arr = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
        let d = disp;
        for (let it = 0; it < iters; it++) {
          const next: { x: number; y: number }[] = [arr[0]];
          for (let i = 0; i < arr.length - 1; i++) {
            const p0 = arr[i];
            const p1 = arr[i + 1];
            const mx = (p0.x + p1.x) * 0.5 + (Math.random() - 0.5) * d * 0.65;
            const my = Math.max(1.5, Math.min(maxY, (p0.y + p1.y) * 0.5 + (Math.random() - 0.5) * d));
            next.push({ x: mx, y: my }, p1);
          }
          arr = next;
          d *= 0.56;
        }
        return arr;
      };

      let pts: { x: number; y: number }[] = [];
      let pts2: { x: number; y: number }[] | undefined;
      const forks: { x: number; y: number }[][] = [];
      let coreWidth = 0.75;
      let glowWidth = 2.3;
      let maxAge = 0.32 + Math.random() * 0.14;

      if (kind === "crawler") {
        const spanX = 95 + Math.random() * 75;
        const ex = Math.max(12, Math.min(SIM_W - 12, bx + dir * spanX));
        const ey = Math.max(3, Math.min(22, by + (Math.random() - 0.4) * 10));
        pts = subdivideBolt(bx, by, ex, ey, 9.5, 4);
        const fCount = 3 + (Math.random() < 0.5 ? 1 : 0);
        for (let f = 0; f < fCount; f++) {
          const fp = pts[Math.floor((0.15 + f * 0.22) * (pts.length - 1))];
          const fx = fp.x + dir * (14 + Math.random() * 22);
          const fy = Math.max(2, Math.min(27, fp.y + (Math.random() - 0.25) * 11));
          forks.push(subdivideBolt(fp.x, fp.y, fx, fy, 4.8, 3));
        }
        coreWidth = 0.82;
        glowWidth = 2.5;
      } else if (kind === "downward") {
        const ex = bx + dir * (14 + Math.random() * 28);
        const ey = 36 + Math.random() * 22;
        pts = subdivideBolt(bx, by, ex, ey, 11, 4, 62);
        for (let f = 0; f < 2; f++) {
          const fp = pts[Math.floor((0.28 + f * 0.3) * (pts.length - 1))];
          const fx = fp.x + (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 18);
          const fy = Math.min(64, fp.y + 10 + Math.random() * 12);
          forks.push(subdivideBolt(fp.x, fp.y, fx, fy, 5.5, 3, 64));
        }
        coreWidth = 0.9;
        glowWidth = 2.8;
        maxAge = 0.26 + Math.random() * 0.1;
      } else if (kind === "distant") {
        const ex = Math.max(12, Math.min(SIM_W - 12, bx + dir * (45 + Math.random() * 55)));
        const ey = Math.max(3, Math.min(19, by + (Math.random() - 0.5) * 8));
        pts = subdivideBolt(bx, by, ex, ey, 6.5, 3);
        const fp = pts[Math.floor(pts.length * 0.5)];
        forks.push(subdivideBolt(fp.x, fp.y, fp.x + dir * 14, Math.min(24, fp.y + 6), 3.5, 2));
        coreWidth = 0.45;
        glowWidth = 1.6;
        maxAge = 0.22 + Math.random() * 0.12;
      } else if (kind === "twin") {
        const ex = Math.max(12, Math.min(SIM_W - 12, bx + dir * (55 + Math.random() * 45)));
        const ey = Math.max(4, Math.min(21, by + (Math.random() - 0.5) * 8));
        pts = subdivideBolt(bx, by, ex, ey, 8.5, 4);
        pts2 = subdivideBolt(bx + dir * 6, by + 4, ex - dir * 5, Math.min(24, ey + 5), 7.5, 3);
        const fp = pts[Math.floor(pts.length * 0.45)];
        forks.push(subdivideBolt(fp.x, fp.y, fp.x + dir * 16, Math.min(26, fp.y + 7), 4.2, 3));
        coreWidth = 0.68;
        glowWidth = 2.1;
      } else {
        // "sheet": faint embedded ember wisp inside a wider sheet flash
        const ex = Math.max(12, Math.min(SIM_W - 12, bx + dir * (28 + Math.random() * 32)));
        pts = subdivideBolt(bx, by + 2, ex, by + 5, 5.0, 3);
        coreWidth = 0.35;
        glowWidth = 3.2;
        maxAge = 0.38 + Math.random() * 0.12;
      }

      if (this.cloudBolts.length < 5) {
        this.cloudBolts.push({
          kind,
          pts,
          pts2,
          forks,
          coreColor: palette.core,
          glowColor: palette.glow,
          intensity,
          coreWidth,
          glowWidth,
          age: 0,
          maxAge,
        });
      }
    }
    for (let i = this.cloudBolts.length - 1; i >= 0; i--) {
      const cb = this.cloudBolts[i];
      cb.age += dt;
      if (cb.age >= cb.maxAge) {
        this.cloudBolts.splice(i, 1);
      }
    }

    // Momo periodic Minecraft bubble bursts every 5 seconds streaming out from Momo's right-side mouth
    if (momoPresent) {
      this.nextMomoBubbleIn -= dt;
      if (this.nextMomoBubbleIn <= 0) {
        this.nextMomoBubbleIn = 5.0;
        this.momoBurstLeft = 6;
        this.momoBurstTimer = 0;
      }
      if (this.momoBurstLeft > 0) {
        this.momoBurstTimer -= dt;
        if (this.momoBurstTimer <= 0) {
          this.momoBurstLeft--;
          this.momoBurstTimer = 0.13;
          if (this.momoBubbles.length < 24) {
            this.momoBubbles.push({
              x: 72 + Math.random() * 6,
              y: 52 + Math.random() * 5,
              size: 6 + Math.floor(Math.random() * 5),
              vy: -22 - Math.random() * 10,
              phase: Math.random() * Math.PI * 2,
              alpha: 0.98,
            });
          }
        }
      }
    }
    for (let i = this.momoBubbles.length - 1; i >= 0; i--) {
      const mb = this.momoBubbles[i];
      mb.y += mb.vy * dt;
      mb.x += (9 + Math.sin(t * 4.5 + mb.phase) * 10) * dt;
      if (mb.y <= 18) {
        mb.alpha -= 2.2 * dt;
      }
      if (mb.y <= 8 || mb.alpha <= 0.02) {
        this.momoBubbles.splice(i, 1);
      }
    }

    // Rising air bubbles from aquatic creatures
    this.nextBubbleIn -= dt;
    if (this.nextBubbleIn <= 0) {
      this.nextBubbleIn = 0.55 + Math.random() * 0.85;
      const src = this.fishes[Math.floor(Math.random() * this.fishes.length)];
      if (src.y > WATER_BASE_Y + 2 && this.bubbles.length < 24) {
        this.bubbles.push({
          x: src.x + src.dir * 4,
          y: src.y - 2,
          size: Math.random() > 0.5 ? 2 : 1.5,
          vy: -16 - Math.random() * 10,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.65 + Math.random() * 0.25,
        });
      }
    }
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.y += b.vy * dt;
      b.x += Math.sin(t * 5 + b.phase) * 8 * dt;
      const col = Math.min(this.numCols - 1, Math.max(0, Math.floor(b.x / COL_W)));
      const surfY = WATER_BASE_Y + this.waterH[col];
      if (b.y <= surfY) {
        if (this.ripples.length < 32) {
          this.ripples.push({ x: b.x, y: surfY + 1, r: 1, maxR: 5, alpha: 0.45, age: 0, maxAge: 0.45 });
        }
        this.bubbles.splice(i, 1);
      }
    }

    // Click-to-feed floating pellets
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const p = this.pellets[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.pellets.splice(i, 1);
        continue;
      }
      if (!p.inWater) {
        p.vy += 220 * dt;
        p.y += p.vy * dt;
        if (p.y >= WATER_BASE_Y + 2) {
          p.inWater = true;
          p.y = WATER_BASE_Y + 3;
          this.disturbWater(p.x, 12);
          this.spawnSplash(p.x, WATER_BASE_Y, 0.5, 0);
        }
      } else {
        p.y = WATER_BASE_Y + 4 + Math.sin(t * 3 + p.x * 0.1) * 1.2;
      }
    }

    for (const pw of this.pillWaves) {
      pw.level += ((pw.hovered ? 0.46 : 0) - pw.level) * Math.min(1, dt * (pw.hovered ? 6.5 : 4.0));
      pw.surge *= Math.exp(-dt * 2.4);
      pw.phase += dt * (pw.hovered ? 7.5 : 4.0);
    }

    this.nextWatchSwitchIn -= dt;
    if (this.nextWatchSwitchIn <= 0 && this.fishes.length > 1) {
      this.nextWatchSwitchIn = 3.5 + Math.random() * 3.0;
      let nextIdx = Math.floor(Math.random() * this.fishes.length);
      if (nextIdx === this.watchFishIdx) {
        nextIdx = (nextIdx + 1) % this.fishes.length;
      }
      this.watchFishIdx = nextIdx;
    }

    // Update Minecraft aquatic creatures in the ~34px water
    for (const f of this.fishes) {
      if (f.kind === "axolotl") {
        const distToCursor = this.pointerActive ? Math.hypot(f.x - this.pointerX, f.y - this.pointerY) : 999;
        if (f.jumpState === "swim") {
          f.tilt *= Math.exp(-dt * 8);
          if (distToCursor < 52) {
            f.jumpState = "dive";
            f.jumpT = 0;
            f.boost = 28;
          }
          f.boost *= Math.exp(-dt * 2.5);
          f.x += f.dir * (f.speed + f.boost) * dt;
          f.y = f.baseY + Math.sin(t * 1.9 + f.phase) * 2.6;
        } else if (f.jumpState === "dive") {
          f.jumpT += dt;
          f.x += f.dir * (f.speed + 26) * dt;
          f.y += 28 * dt;
          f.tilt = 0.25;
          if (f.jumpT >= 0.16) {
            f.jumpState = "leap";
            f.vy = -125;
            this.disturbWater(f.x, -18);
            this.spawnSplash(f.x, WATER_BASE_Y, 0.85, f.dir * 12);
          }
        } else if (f.jumpState === "leap") {
          f.vy += 265 * dt;
          f.x += f.dir * (f.speed + 36) * dt;
          f.y += f.vy * dt;
          f.tilt = Math.max(-0.55, Math.min(0.55, f.vy * 0.0045));
          if (f.y >= f.baseY && f.vy > 0) {
            f.y = f.baseY;
            f.jumpState = "swim";
            f.tilt = 0;
            this.disturbWater(f.x, 22);
            this.spawnSplash(f.x, WATER_BASE_Y, 0.95, f.dir * 16);
          }
        }
        if (f.x > SIM_W - 24) f.dir = -1;
        if (f.x < 24) f.dir = 1;
        continue;
      }

      const nearCursor = this.pointerActive && this.pointerY >= WATER_BASE_Y - 12 && Math.abs(f.x - this.pointerX) < 46;
      if (nearCursor) {
        f.dir = f.x >= this.pointerX ? 1 : -1;
        f.boost = Math.max(f.boost, 30);
        if (f.kind === "puffer") f.puff = Math.min(1, f.puff + dt * 5);
      } else if (f.kind === "puffer") {
        f.puff = Math.max(0, f.puff - dt * 1.4);
      }
      // Steer toward nearest food pellet if one is in the water
      let nearestPelletIdx = -1;
      let nearestDist = 140;
      for (let pi = 0; pi < this.pellets.length; pi++) {
        const pel = this.pellets[pi];
        if (!pel.inWater) continue;
        const d = Math.hypot(pel.x - f.x, pel.y - f.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestPelletIdx = pi;
        }
      }

      if (nearestPelletIdx >= 0) {
        const pel = this.pellets[nearestPelletIdx];
        f.dir = pel.x >= f.x ? 1 : -1;
        f.boost = Math.max(f.boost, 20);
        f.y += (pel.y + 2 - f.y) * Math.min(1, dt * 3.2);
        if (nearestDist < 10) {
          this.pellets.splice(nearestPelletIdx, 1);
          this.disturbWater(f.x, -10);
          this.bubbles.push({ x: f.x, y: f.y - 2, size: 2, vy: -18, phase: 0, alpha: 0.85 });
        }
      } else {
        const targetY = f.baseY + Math.sin(t * 1.9 + f.phase) * 2.6;
        f.y += (targetY - f.y) * Math.min(1, dt * 2.2);
      }

      f.boost *= Math.exp(-dt * 2.5);
      f.x += f.dir * (f.speed + f.boost) * dt;
      if (f.x > SIM_W - 24) f.dir = -1;
      if (f.x < 24) f.dir = 1;
    }

    const tension = 160;
    const damp = 5.5;
    const spread = 0.24;
    for (let i = 0; i < this.numCols; i++) {
      const accel = -tension * this.waterH[i] - damp * this.waterV[i];
      this.waterV[i] += accel * dt;
      this.waterH[i] += this.waterV[i] * dt;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < this.numCols - 1; i++) {
        const dL = spread * (this.waterH[i] - this.waterH[i - 1]);
        const dR = spread * (this.waterH[i] - this.waterH[i + 1]);
        this.waterV[i - 1] += dL * 18;
        this.waterV[i + 1] += dR * 18;
      }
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

    if (this.lastMs === 0) {
      this.lastMs = nowMs;
      this.stepPhysics(0.016, nowMs / 1000, momoPresent);
    } else {
      const elapsed = Math.min(10, Math.max(0, (nowMs - this.lastMs) / 1000));
      let simT = nowMs / 1000 - elapsed;
      let rem = elapsed;
      while (rem > 0) {
        const step = Math.min(0.05, rem);
        simT += step;
        this.stepPhysics(step, simT, momoPresent);
        rem -= step;
      }
      this.lastMs = nowMs;
    }

    const t = nowMs / 1000;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 1. Subtle rainy twilight wash + rare soft sky glow
    const tw = ctx.createLinearGradient(0, 0, 0, h);
    tw.addColorStop(0, `rgba(42, 64, 102, ${0.24 + this.skyGlow * 0.14})`);
    tw.addColorStop(0.55, `rgba(34, 54, 88, ${0.07 + this.skyGlow * 0.08})`);
    tw.addColorStop(1, "rgba(18, 30, 48, 0.18)");
    ctx.fillStyle = tw;
    ctx.fillRect(0, 0, w, h);

    // 1b. Volumetric FBM Storm Clouds (Option A) along the top edge
    if (!this.fbmCloudSprite) {
      const cw = SIM_W;
      const ch = 38;
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      const g = c.getContext("2d");
      if (g) {
        const hash2 = (ix: number, iy: number, periodX: number) => {
          const x = ((ix % periodX) + periodX) % periodX;
          const n = Math.sin(x * 127.1 + iy * 311.7) * 43758.5453123;
          return n - Math.floor(n);
        };
        const smoothNoise = (x: number, y: number, periodX: number) => {
          const ix = Math.floor(x);
          const iy = Math.floor(y);
          const fx = x - ix;
          const fy = y - iy;
          const ux = fx * fx * (3 - 2 * fx);
          const uy = fy * fy * (3 - 2 * fy);
          const a = hash2(ix, iy, periodX);
          const b = hash2(ix + 1, iy, periodX);
          const c0 = hash2(ix, iy + 1, periodX);
          const d0 = hash2(ix + 1, iy + 1, periodX);
          return a + (b - a) * ux + (c0 - a) * uy + (a - b - c0 + d0) * ux * uy;
        };
        const fbm = (x: number, y: number, periodX: number, octaves: number) => {
          let val = 0;
          let amp = 0.5;
          let freq = 1;
          let p = periodX;
          for (let o = 0; o < octaves; o++) {
            val += amp * smoothNoise(x * freq, y * freq, p);
            freq *= 2;
            p *= 2;
            amp *= 0.5;
          }
          return val;
        };
        const img = g.createImageData(cw, ch);
        const data = img.data;
        const period = 10;
        for (let y = 0; y < ch; y++) {
          const v = y / ch;
          const falloff = 1 - Math.pow(v, 1.35);
          const alphaFade = 1 - Math.pow(v, 2.2);
          for (let x = 0; x < cw; x++) {
            const u = x / cw;
            const n = fbm(u * period, v * 2.6 + 1.2, period, 5);
            const n2 = fbm(u * period * 1.5 + 3, v * 3.2 + 7.1, 15, 4);
            const density = Math.max(0, Math.min(1, (n * 0.72 + n2 * 0.28 + falloff * 0.62 - 0.56) * 2.4));
            const light = Math.max(0, Math.min(1, (n2 * 0.8 + (1 - v) * 0.25 - 0.35) * 1.6));
            const idx = (y * cw + x) * 4;
            data[idx] = Math.round(18 + light * 48);
            data[idx + 1] = Math.round(25 + light * 62);
            data[idx + 2] = Math.round(42 + light * 86);
            data[idx + 3] = Math.round(density * 232 * alphaFade);
          }
        }
        g.putImageData(img, 0, 0);
      }
      this.fbmCloudSprite = c;
    }

    if (this.fbmCloudSprite) {
      ctx.drawImage(this.fbmCloudSprite, this.cloudScroll, 0);
      ctx.drawImage(this.fbmCloudSprite, this.cloudScroll - SIM_W, 0);
    }

    if (this.cloudFlash > 0.02) {
      const fg = ctx.createRadialGradient(this.cloudFlashX, 11, 2, this.cloudFlashX, 12, 75);
      fg.addColorStop(
        0,
        this.cloudFlashGold
          ? `rgba(255, 224, 115, ${0.42 * this.cloudFlash})`
          : `rgba(175, 220, 255, ${0.42 * this.cloudFlash})`,
      );
      fg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, w, 38);
    }

    // Varied lightning structures (crawler, downward, distant, twin, sheet) with differing opacities & lighting
    for (const cb of this.cloudBolts) {
      const lf = cb.age / cb.maxAge;
      const flicker =
        cb.kind === "sheet" || cb.kind === "distant"
          ? Math.sin(lf * Math.PI)
          : lf < 0.16
            ? 1.0
            : lf < 0.28
              ? 0.22
              : lf < 0.48
                ? 0.94
                : lf < 0.60
                  ? 0.32
                  : lf < 0.72
                    ? 0.76
                    : Math.max(0, 1 - (lf - 0.72) / 0.28);
      const eff = flicker * cb.intensity;
      if (eff <= 0.02 || cb.pts.length < 2) continue;

      const tracePoly = (arr: { x: number; y: number }[]) => {
        ctx.beginPath();
        ctx.moveTo(arr[0].x, arr[0].y);
        for (let i = 1; i < arr.length; i++) {
          ctx.lineTo(arr[i].x, arr[i].y);
        }
      };

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // 1. Colored electric plasma halo
      ctx.strokeStyle = `rgba(${cb.glowColor}, ${0.58 * eff})`;
      ctx.shadowColor = `rgba(${cb.glowColor}, ${0.95 * eff})`;
      ctx.shadowBlur = cb.kind === "distant" ? 6 : cb.kind === "sheet" ? 16 : 11;
      ctx.lineWidth = cb.glowWidth;
      tracePoly(cb.pts);
      ctx.stroke();
      if (cb.pts2) {
        tracePoly(cb.pts2);
        ctx.stroke();
      }

      // 2. Crisp bright inner core
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(${cb.coreColor}, ${0.95 * eff})`;
      ctx.lineWidth = cb.coreWidth;
      tracePoly(cb.pts);
      ctx.stroke();
      if (cb.pts2) {
        tracePoly(cb.pts2);
        ctx.stroke();
      }

      // 3. Branching secondary forks
      for (const fk of cb.forks) {
        ctx.strokeStyle = `rgba(${cb.glowColor}, ${0.46 * eff})`;
        ctx.lineWidth = cb.glowWidth * 0.52;
        tracePoly(fk);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${cb.coreColor}, ${0.72 * eff})`;
        ctx.lineWidth = cb.coreWidth * 0.62;
        tracePoly(fk);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Mini tsunami water waves inside hovered pills (drawn on each pill's own .pill-wave-canvas above var(--card-flat))
    const pillEls = this.pillsEl.children;
    while (this.pillWaves.length < pillEls.length) {
      this.pillWaves.push({ hovered: false, level: 0, surge: 0, phase: Math.random() * Math.PI * 2 });
    }
    for (let i = 0; i < pillEls.length; i++) {
      const pillEl = pillEls[i] as HTMLElement;
      const pr = pillEl.getBoundingClientRect();
      if (pr.width <= 0) continue;
      const px = pr.left - rect.left;
      const py = pr.bottom - rect.top;
      const pt = pr.top - rect.top;
      const pwPill = pillEl.clientWidth || pr.width;
      const phPill = pillEl.clientHeight || pr.height;
      const hov =
        this.pointerActive &&
        this.pointerX >= px &&
        this.pointerX <= px + pr.width &&
        this.pointerY >= pt &&
        this.pointerY <= py;
      const pwState = this.pillWaves[i];
      if (hov && !pwState.hovered) pwState.surge = 1.0;
      pwState.hovered = hov;

      let waveCanvas = pillEl.querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (pwState.level > 0.01 || pwState.surge > 0.01) {
        if (!waveCanvas) {
          waveCanvas = document.createElement("canvas");
          waveCanvas.className = "pill-wave-canvas";
          pillEl.prepend(waveCanvas);
        }
        waveCanvas.style.opacity = "1";
        const wpw = Math.round(pwPill * dpr);
        const wph = Math.round(phPill * dpr);
        if (waveCanvas.width !== wpw || waveCanvas.height !== wph) {
          waveCanvas.width = wpw;
          waveCanvas.height = wph;
        }
        const wctx = waveCanvas.getContext("2d");
        if (wctx) {
          wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          wctx.clearRect(0, 0, pwPill, phPill);

          const baseLevel = phPill - phPill * (pwState.level + pwState.surge * 0.22);
          const waveAmp = 2.2 + pwState.surge * 4.5;
          wctx.beginPath();
          wctx.moveTo(0, phPill);
          for (let wx = 0; wx <= pwPill; wx += 4) {
            const u = wx / pwPill;
            const crest =
              Math.sin(u * Math.PI * 2.6 - pwState.phase) * waveAmp +
              Math.cos(u * Math.PI * 4.5 + pwState.phase * 1.3) * (waveAmp * 0.35);
            wctx.lineTo(wx, baseLevel + crest);
          }
          wctx.lineTo(pwPill, phPill);
          wctx.closePath();

          const wg = wctx.createLinearGradient(0, baseLevel - 4, 0, phPill);
          wg.addColorStop(0, "rgba(115, 205, 255, 0.45)");
          wg.addColorStop(0.5, "rgba(62, 155, 235, 0.34)");
          wg.addColorStop(1, "rgba(32, 100, 185, 0.48)");
          wctx.fillStyle = wg;
          wctx.fill();

          wctx.beginPath();
          for (let wx = 0; wx <= pwPill; wx += 4) {
            const u = wx / pwPill;
            const crest =
              Math.sin(u * Math.PI * 2.6 - pwState.phase) * waveAmp +
              Math.cos(u * Math.PI * 4.5 + pwState.phase * 1.3) * (waveAmp * 0.35);
            if (wx === 0) wctx.moveTo(wx, baseLevel + crest);
            else wctx.lineTo(wx, baseLevel + crest);
          }
          wctx.strokeStyle = "rgba(215, 245, 255, 0.85)";
          wctx.lineWidth = 1.25;
          wctx.stroke();
        }
      } else if (waveCanvas) {
        waveCanvas.style.opacity = "0";
      }
    }

    // 3. Subtle cursor umbrella dome
    if (this.pointerActive && this.pointerX >= 0 && this.pointerX <= w && this.pointerY >= 0 && this.pointerY <= h) {
      const ug = ctx.createRadialGradient(this.pointerX, this.pointerY + 6, 4, this.pointerX, this.pointerY + 6, UMB_R);
      ug.addColorStop(0, "rgba(195, 232, 255, 0)");
      ug.addColorStop(0.85, "rgba(195, 232, 255, 0.06)");
      ug.addColorStop(1, "rgba(220, 244, 255, 0)");
      ctx.fillStyle = ug;
      ctx.beginPath();
      ctx.arc(this.pointerX, this.pointerY + 6, UMB_R, Math.PI * 1.05, Math.PI * 1.95);
      ctx.fill();

      ctx.strokeStyle = "rgba(210, 238, 255, 0.24)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(this.pointerX, this.pointerY + 6, UMB_R, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();

      // Umbrella edge runoff beads rolling down the dome
      for (const ro of this.runoffs) {
        const rx = this.pointerX + ro.side * Math.sin(ro.theta) * UMB_R;
        const ry = this.pointerY + 6 - Math.cos(ro.theta) * UMB_R;
        ctx.fillStyle = `rgba(225, 246, 255, ${ro.alpha})`;
        ctx.beginPath();
        ctx.arc(rx, ry, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Tapered raindrops
    const { windVx, speedScale, activeCount } = this.stormState(t);
    for (let i = 0; i < activeCount; i++) {
      const d = this.drops[i];
      const vx = windVx * (0.65 + d.depth * 0.55);
      const vy = d.vy * speedScale;
      const speed = Math.hypot(vx, vy) || 1;
      const tx = d.x - (vx / speed) * d.len;
      const ty = d.y - (vy / speed) * d.len;
      const grad = ctx.createLinearGradient(tx, ty, d.x, d.y);
      grad.addColorStop(0, "rgba(170, 212, 255, 0)");
      grad.addColorStop(0.7, `rgba(195, 228, 255, ${d.alpha * 0.75})`);
      grad.addColorStop(1, `rgba(235, 248, 255, ${d.alpha})`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 0.75 + d.depth * 0.7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    // 5. Splash droplets
    for (const sp of this.splashes) {
      const a = sp.alpha * (1 - sp.age / sp.maxAge);
      ctx.fillStyle = `rgba(225, 245, 255, ${a})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw water, aquatic friends, seagrass, bubbles, pellets, and ripples on the foreground canvas
    // so main Momo sits cleanly behind the translucent water without making Momo transparent.
    const fgCanvas = typeof document.getElementById === "function"
      ? (document.getElementById("rain-fg-canvas") as HTMLCanvasElement | null)
      : null;
    const fctx = fgCanvas ? fgCanvas.getContext("2d") : null;
    const wctx = fctx ?? ctx;
    if (fgCanvas && fctx) {
      fgCanvas.style.opacity = "1";
      if (fgCanvas.width !== pw || fgCanvas.height !== ph) {
        fgCanvas.width = pw;
        fgCanvas.height = ph;
      }
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.clearRect(0, 0, w, h);
    }

    // 5b. Random Minecraft-style pixelated seagrass & kelp along bottom edge
    wctx.save();
    wctx.imageSmoothingEnabled = false;
    for (const sg of this.seagrass) {
      const pSize = sg.pSize;
      const baseX = Math.round(sg.x);
      const baseY = Math.round(h);
      for (let s = 0; s < sg.segs; s++) {
        const sway = Math.round(Math.sin(t * 1.9 + sg.phase + s * 0.5) * (s * 0.45)) * pSize;
        const sx = baseX + sway;
        const sy = baseY - (s + 1) * pSize * 1.5;
        wctx.fillStyle = s === sg.segs - 1 ? sg.tipShade : sg.shade;
        wctx.fillRect(sx, sy, pSize, pSize * 1.5);
        if (s > 0 && s < sg.segs - 1 && (s + sg.leafSeed) % 2 === 0) {
          const leafSide = (s + sg.leafSeed) % 4 === 0 ? -pSize : pSize;
          wctx.fillStyle = sg.tipShade;
          wctx.fillRect(sx + leafSide, sy, pSize, pSize);
        }
      }
      if (sg.leftBlade > 0) {
        wctx.fillStyle = "#24692b";
        wctx.fillRect(baseX - pSize * 1.4, baseY - pSize * sg.leftBlade * 1.4, pSize, pSize * sg.leftBlade * 1.4);
      }
      if (sg.rightBlade > 0) {
        wctx.fillStyle = "#2d7a31";
        wctx.fillRect(baseX + pSize * 1.4, baseY - pSize * sg.rightBlade * 1.4, pSize, pSize * sg.rightBlade * 1.4);
      }
    }
    wctx.restore();

    // 5c. Minecraft-style aquatic creatures swimming in the ~34px water
    for (const f of this.fishes) {
      this.drawFish(wctx, f, t);
    }

    // 5d. Tiny rising air bubbles, Momo's 5s bubble bursts & floating food pellets
    for (const b of this.bubbles) {
      wctx.fillStyle = `rgba(225, 246, 255, ${b.alpha})`;
      wctx.fillRect(Math.round(b.x), Math.round(b.y), b.size, b.size);
    }
    for (const mb of this.momoBubbles) {
      const a = Math.max(0, mb.alpha);
      const bx = Math.round(mb.x);
      const by = Math.round(mb.y);
      const s = Math.round(mb.size);
      // Iconic Minecraft pixel bubble: vivid cyan fill + crisp rim + 2x2 white corner glint
      wctx.fillStyle = `rgba(95, 200, 255, ${a * 0.45})`;
      wctx.fillRect(bx, by, s, s);
      wctx.strokeStyle = `rgba(205, 245, 255, ${a * 0.96})`;
      wctx.lineWidth = 1.25;
      wctx.strokeRect(bx + 0.5, by + 0.5, s - 1, s - 1);
      wctx.fillStyle = `rgba(255, 255, 255, ${a})`;
      wctx.fillRect(bx + 2, by + 2, s >= 8 ? 2 : 1, s >= 8 ? 2 : 1);
    }
    for (const pel of this.pellets) {
      wctx.fillStyle = "#e09f3e";
      wctx.fillRect(Math.round(pel.x - 1), Math.round(pel.y - 1), 3, 2);
      wctx.fillStyle = "#fff3b0";
      wctx.fillRect(Math.round(pel.x - 1), Math.round(pel.y - 1), 1, 1);
    }

    // 6. Interactive moving bottom water (~34px deep)
    wctx.beginPath();
    wctx.moveTo(0, h);
    for (let i = 0; i < this.numCols; i++) {
      const x = i * COL_W;
      const ambientWave = Math.sin(x * 0.04 + t * 2.4) * 1.0 + Math.cos(x * 0.07 - t * 1.7) * 0.55;
      const y = WATER_BASE_Y + this.waterH[i] + ambientWave;
      wctx.lineTo(x, y);
    }
    wctx.lineTo(w, h);
    wctx.closePath();

    const wg = wctx.createLinearGradient(0, WATER_BASE_Y - 3, 0, h);
    wg.addColorStop(0, "rgba(95, 175, 240, 0.22)");
    wg.addColorStop(0.45, "rgba(55, 125, 200, 0.20)");
    wg.addColorStop(1, "rgba(28, 72, 138, 0.34)");
    wctx.fillStyle = wg;
    wctx.fill();

    wctx.beginPath();
    for (let i = 0; i < this.numCols; i++) {
      const x = i * COL_W;
      const ambientWave = Math.sin(x * 0.04 + t * 2.4) * 1.0 + Math.cos(x * 0.07 - t * 1.7) * 0.55;
      const y = WATER_BASE_Y + this.waterH[i] + ambientWave;
      if (i === 0) wctx.moveTo(x, y);
      else wctx.lineTo(x, y);
    }
    wctx.strokeStyle = "rgba(195, 232, 255, 0.55)";
    wctx.lineWidth = 1.1;
    wctx.stroke();

    // Expanding little ripple rings on the bottom water
    for (const rp of this.ripples) {
      const p = rp.age / rp.maxAge;
      const r = rp.r + (rp.maxR - rp.r) * p;
      const a = rp.alpha * (1 - p);
      wctx.strokeStyle = `rgba(210, 238, 255, ${a})`;
      wctx.lineWidth = 0.85;
      wctx.beginPath();
      wctx.ellipse(rp.x, rp.y, r, r * 0.28, 0, 0, Math.PI * 2);
      wctx.stroke();
    }

    // Water surface glints shimmering on the wave peaks
    for (let g = 0; g < 6; g++) {
      const gx = ((g * 108 + t * 14) % (w - 40)) + 20;
      const gCol = Math.min(this.numCols - 1, Math.max(0, Math.floor(gx / COL_W)));
      const gy = WATER_BASE_Y + this.waterH[gCol] + 4 + (g % 3) * 3.5;
      const ga = 0.14 + 0.14 * Math.sin(t * 2.5 + g * 1.7);
      wctx.strokeStyle = `rgba(210, 240, 255, ${ga})`;
      wctx.lineWidth = 1;
      wctx.beginPath();
      wctx.moveTo(gx - 8, gy);
      wctx.lineTo(gx + 8, gy);
      wctx.stroke();
    }
  }

  private drawFish(ctx: CanvasRenderingContext2D, f: AquaticCreature, t: number) {
    const puffScale = f.kind === "puffer" ? 1 + f.puff * 0.35 : 1;
    const p = f.scale * puffScale;
    const tailShift = Math.round(Math.sin(t * (7 + f.boost * 0.2) + f.phase) * 0.9);
    ctx.save();
    ctx.translate(Math.round(f.x), Math.round(f.y));
    ctx.scale(f.dir * p, p);
    if (f.tilt) ctx.rotate(f.tilt);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.96;

    const px = (x: number, y: number, w: number, h: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    if (f.kind === "clown") {
      px(-3, -2, 6, 4, "#ff7b1c");
      px(-1, -2, 1, 4, "#ffffff");
      px(2, -2, 1, 4, "#ffffff");
      px(0, -3, 2, 1, "#ff7b1c");
      px(2, -1, 1, 1, "#14161a");
      px(-5, -2 + tailShift * 0.5, 2, 4, "#ff7b1c");
      px(-5, -1 + tailShift * 0.5, 1, 2, "#ffffff");
    } else if (f.kind === "blue") {
      px(-3, -2, 6, 4, "#38a9ff");
      px(-1, -3, 2, 1, "#ffd43b");
      px(0, 0, 2, 1, "#ffd43b");
      px(2, -1, 1, 1, "#14161a");
      px(-5, -2 + tailShift * 0.5, 2, 4, "#ffd43b");
    } else if (f.kind === "pink") {
      px(-3, -2, 6, 4, "#f06595");
      px(-1, -2, 1, 4, "#72efdd");
      px(0, -3, 2, 1, "#fcc2d7");
      px(2, -1, 1, 1, "#14161a");
      px(-5, -2 + tailShift * 0.5, 2, 4, "#fcc2d7");
    } else if (f.kind === "puffer") {
      px(-3, -3, 6, 5, "#f2c14e");
      px(-2, 0, 4, 2, "#fff3d1");
      px(-4, -2, 1, 3, "#e0a938");
      px(3, -2, 1, 3, "#e0a938");
      px(2, -1, 1, 1, "#14161a");
      px(-5, -1 + tailShift * 0.4, 1, 2, "#e0a938");
      px(-2, -4, 1, 1, "#f7dc88");
      px(1, -4, 1, 1, "#f7dc88");
      if (f.puff > 0.25) {
        px(-4, -3, 1, 1, "#f7dc88");
        px(3, -3, 1, 1, "#f7dc88");
        px(-1, 2, 1, 1, "#f7dc88");
        px(2, 2, 1, 1, "#f7dc88");
      }
    } else if (f.kind === "axolotl") {
      px(-4, -1, 6, 3, "#f7a8c8");
      px(1, -2, 4, 4, "#f9bad3");
      px(-2, 2, 1, 1, "#f48fb1");
      px(1, 2, 1, 1, "#f48fb1");
      px(0, -3, 1, 2, "#e64980");
      px(1, -4, 1, 2, "#e64980");
      px(0, 1, 1, 2, "#e64980");
      px(3, -1, 1, 1, "#181a20");
      px(-8, -1 + tailShift * 0.5, 4, 2, "#f48fb1");
      px(-9, 0 + tailShift * 0.5, 2, 1, "#fbcfe8");
    }
    ctx.restore();
  }
}
