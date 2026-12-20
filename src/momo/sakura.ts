// Sakura biome for the expanded Overview .card — huge dark-brownish left-border tree,
// Loki-style twirling right vines, multi-colored sakura blossoms & spring leaves,
// 3D-tumbling petals, golden pollen, cursor twisters, interactive bottom petal pile,
// and click-to-drop flowers.

interface PetalColor {
  top: string;
  bot: string;
}

interface Petal {
  x: number;
  y: number;
  size: number;
  vx: number;
  vy: number;
  blowVx: number;
  blowVy: number;
  rot: number;
  vr: number;
  tilt: number;
  vtilt: number;
  phase: number;
  alpha: number;
  color: PetalColor;
  temp: boolean;
}

interface BlowPuff {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  age: number;
  maxAge: number;
}

interface Pollen {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

interface Swirl {
  x: number;
  y: number;
  spin: number;
  radius: number;
  age: number;
  maxAge: number;
}

interface PileItem {
  kind: "petal" | "leaf" | "flower";
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vr: number;
  alpha: number;
  color: PetalColor;
  inner: string;
  outer: string;
  leafColor: string;
  depth: number;
  airborne: boolean;
}

interface Vine {
  x: number;
  len: number;
  phase: number;
}

interface TreeFlower {
  x: number;
  y: number;
  r: number;
  rot: number;
  inner: string;
  outer: string;
  phase: number;
  regrow: number;
  bloomScale: number;
  vine?: Vine;
}

interface FallingFlower {
  x: number;
  y: number;
  r: number;
  rot: number;
  vr: number;
  vx: number;
  vy: number;
  inner: string;
  outer: string;
  phase: number;
  settled: boolean;
  fade: number;
}

interface BranchLeaf {
  x: number;
  y: number;
  len: number;
  rot: number;
  color: string;
}

interface PillVortexParticle {
  angle: number;
  radius: number;
  angVel: number;
  size: number;
  rot: number;
  isPollen: boolean;
  color: PetalColor;
}

interface PillVortexState {
  hovered: boolean;
  alpha: number;
  spinBoost: number;
  particles: PillVortexParticle[];
}

const SIM_W = 620;
const SIM_H = 108;

const PALETTE: PetalColor[] = [
  { top: "#fff3f7", bot: "#ffb3c6" }, // classic sakura pink
  { top: "#ffffff", bot: "#ffe3ec" }, // Yoshino blush-white
  { top: "#ffd6e4", bot: "#ff75a0" }, // deep Yaezakura rose
  { top: "#fff8eb", bot: "#ffd5b8" }, // Ukon cream-peach
  { top: "#ffe4ee", bot: "#ff9ebb" },
];

const FLOWER_COLORS: Array<{ inner: string; outer: string }> = [
  { inner: "#fff6f9", outer: "#ffc2d4" }, // classic pink
  { inner: "#ffffff", outer: "#ffe0eb" }, // blush white
  { inner: "#ffe5ef", outer: "#ff7aa8" }, // deep rose sakura
  { inner: "#fffaf0", outer: "#ffd6ba" }, // Ukon cream-peach
];

export class SakuraEffect {
  private canvas: HTMLCanvasElement;
  private cardEl: HTMLElement;
  private pillsEl: HTMLElement;
  private petals: Petal[] = [];
  private pollen: Pollen[] = [];
  private swirls: Swirl[] = [];
  private pileItems: PileItem[] = [];
  private treeFlowers: TreeFlower[] = [];
  private fallingFlowers: FallingFlower[] = [];
  private leaves: BranchLeaf[] = [];
  private vines: Vine[] = [];
  private pillVortices: PillVortexState[] = [];
  private blowPuffs: BlowPuff[] = [];
  private nextBlowIn = 1.0;
  private blowPulse = 0;
  private lastMs = 0;
  private pointerX = -999;
  private pointerY = -999;
  private pointerVx = 0;
  private pointerVy = 0;
  private pointerActive = false;
  private pointerOnPill = false;
  private lastPointerMs = 0;
  private swirlCooldown = 0;

  constructor(canvas: HTMLCanvasElement, cardEl: HTMLElement, pillsEl: HTMLElement) {
    this.canvas = canvas;
    this.cardEl = cardEl;
    this.pillsEl = pillsEl;

    const addCluster = (cx: number, cy: number, count: number, spread: number) => {
      for (let i = 0; i < count; i++) {
        const fc = FLOWER_COLORS[Math.floor(Math.random() * FLOWER_COLORS.length)];
        this.treeFlowers.push({
          x: cx + (Math.random() - 0.5) * spread,
          y: cy + (Math.random() - 0.5) * (spread * 0.75),
          r: 2.7 + Math.random() * 3.3,
          rot: Math.random() * Math.PI * 2,
          inner: fc.inner,
          outer: fc.outer,
          phase: Math.random() * Math.PI * 2,
          regrow: 0,
          bloomScale: 1,
        });
      }
    };

    const clusterSites: Array<[number, number, number, number]> = [
      [34, 14, 3, 14], [68, 9, 4, 16], [108, 17, 4, 15], [148, 8, 3, 15], [186, 22, 3, 13],
      [256, 12, 4, 16], [298, 22, 3, 14], [346, 14, 4, 16], [388, 24, 4, 15],
      [442, 10, 4, 16], [486, 20, 4, 15], [528, 12, 4, 16], [568, 22, 4, 16],
      [602, 14, 4, 14], [604, 42, 3, 14], [598, 68, 3, 14], [608, 88, 2, 10],
      // Extra random clusters across top & right
      [218, 11, 2, 12], [322, 9, 2, 12], [412, 15, 2, 12], [508, 26, 2, 12], [588, 32, 3, 12],
    ];
    for (const [cx, cy, cnt, sp] of clusterSites) addCluster(cx, cy, cnt, sp);

    this.vines = [
      { x: 96, len: 24, phase: 1.0 },
      { x: 164, len: 28, phase: 1.9 },
      { x: 228, len: 30, phase: 2.7 },
      { x: 284, len: 24, phase: 3.4 },
      { x: 382, len: 16, phase: 4.1 },
      { x: 486, len: 18, phase: 5.0 },
      { x: 586, len: 26, phase: 0.8 },
    ];
    for (const v of this.vines) {
      const fc = FLOWER_COLORS[Math.floor(Math.random() * FLOWER_COLORS.length)];
      this.treeFlowers.push({
        x: v.x,
        y: 8 + v.len,
        r: 3.6 + Math.random() * 1.4,
        rot: v.phase,
        inner: fc.inner,
        outer: fc.outer,
        phase: v.phase,
        regrow: 0,
        bloomScale: 1,
        vine: v,
      });
    }

    // Spring sakura leaves tucked along branches and clusters
    const leafColors = ["#4e8c45", "#62a352", "#78bc64", "#3f7838"];
    const leafSpots: Array<[number, number]> = [
      [44, 15], [78, 12], [116, 18], [156, 12], [192, 23],
      [264, 13], [302, 20], [352, 15], [394, 22], [448, 12],
      [492, 19], [534, 14], [574, 23], [600, 26], [602, 54], [596, 76],
    ];
    for (let i = 0; i < leafSpots.length; i++) {
      const [lx, ly] = leafSpots[i];
      for (let k = 0; k < 2; k++) {
        this.leaves.push({
          x: lx + (Math.random() - 0.5) * 12,
          y: ly + (Math.random() - 0.5) * 8,
          len: 3.8 + Math.random() * 2.2,
          rot: -1.2 + Math.random() * 2.4,
          color: leafColors[(i + k) % leafColors.length],
        });
      }
    }

    for (let i = 0; i < 145; i++) {
      this.petals.push(this.makePetal(false));
    }

    for (let i = 0; i < 185; i++) {
      this.pollen.push({
        x: Math.random() * SIM_W,
        y: Math.random() * (SIM_H - 4),
        r: 0.65 + Math.random() * 1.1,
        vx: -3 + Math.random() * 6,
        vy: 1.5 + Math.random() * 4.5,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.34 + Math.random() * 0.52,
      });
    }

    // Lush mixed floor carpet: petals, spring leaves, and little fallen flowers
    const floorLeafColors = ["#4e8c45", "#62a352", "#78bc64", "#3f7838"];
    for (let i = 0; i < 155; i++) {
      const x = 6 + Math.random() * (SIM_W - 12);
      const depth = Math.random();
      const y = SIM_H - 2 - depth * (7 + Math.sin(x * 0.03) * 2.5);
      const roll = Math.random();
      const kind: "petal" | "leaf" | "flower" = roll < 0.68 ? "petal" : roll < 0.86 ? "leaf" : "flower";
      const fc = FLOWER_COLORS[Math.floor(Math.random() * FLOWER_COLORS.length)];
      this.pileItems.push({
        kind,
        x,
        y,
        homeX: x,
        homeY: y,
        vx: 0,
        vy: 0,
        size: kind === "flower" ? 2.6 + Math.random() * 1.4 : 3.0 + Math.random() * 2.0,
        rot: -0.6 + Math.random() * 1.2,
        vr: 0,
        alpha: 0.62 + depth * 0.36,
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
        inner: fc.inner,
        outer: fc.outer,
        leafColor: floorLeafColors[Math.floor(Math.random() * floorLeafColors.length)],
        depth,
        airborne: false,
      });
    }
    this.pileItems.sort((a, b) => a.depth - b.depth);

    this.cardEl.addEventListener(
      "mousemove",
      (e: MouseEvent) => {
        const target = e.target as HTMLElement | null;
        this.pointerOnPill = Boolean(target?.closest(".pill"));
        const rect = this.cardEl.getBoundingClientRect();
        const nx = e.clientX - rect.left;
        const ny = e.clientY - rect.top;
        const now = performance.now();
        if (this.pointerActive && this.lastPointerMs > 0) {
          const dt = Math.max(0.008, (now - this.lastPointerMs) / 1000);
          const rawVx = Math.max(-240, Math.min(240, (nx - this.pointerX) / dt));
          const rawVy = Math.max(-240, Math.min(240, (ny - this.pointerY) / dt));
          this.pointerVx = this.pointerVx * 0.5 + rawVx * 0.5;
          this.pointerVy = this.pointerVy * 0.5 + rawVy * 0.5;
          if (!this.pointerOnPill && this.swirlCooldown <= 0 && Math.hypot(this.pointerVx, this.pointerVy) > 16 && this.swirls.length < 8) {
            this.swirlCooldown = 0.18;
            this.swirls.push({
              x: nx + (Math.random() - 0.5) * 16,
              y: ny + (Math.random() - 0.5) * 10,
              spin: (Math.random() > 0.5 ? 1 : -1) * (36 + Math.random() * 24),
              radius: 56 + Math.random() * 24,
              age: 0,
              maxAge: 2.2,
            });
          }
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
        this.pointerOnPill = false;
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
        for (const fl of this.treeFlowers) {
          if (fl.regrow > 0) continue;
          if (Math.hypot(fl.x - cx, fl.y - cy) < 15) {
            fl.regrow = 4.5;
            fl.bloomScale = 0;
            this.fallingFlowers.push({
              x: fl.x,
              y: fl.y,
              r: fl.r,
              rot: fl.rot,
              vr: (Math.random() > 0.5 ? 1 : -1) * 1.4,
              vx: (Math.random() - 0.5) * 14,
              vy: 12,
              inner: fl.inner,
              outer: fl.outer,
              phase: Math.random() * 6,
              settled: false,
              fade: 1,
            });
            for (let k = 0; k < 3; k++) {
              const np = this.makePetal(false, fl.x + (Math.random() - 0.5) * 6, fl.y);
              np.vx = (Math.random() - 0.5) * 22;
              np.vy = 8 + Math.random() * 8;
              np.temp = true;
              this.petals.push(np);
            }
            break;
          }
        }
      },
      { passive: true },
    );
  }

  private makePetal(fromTree: boolean, xO: number | null = null, yO: number | null = null): Petal {
    const src = this.treeFlowers[Math.floor(Math.random() * this.treeFlowers.length)];
    return {
      x: xO ?? (fromTree ? src.x + (Math.random() - 0.5) * 14 : Math.random() * SIM_W),
      y: yO ?? (fromTree ? src.y + Math.random() * 6 : Math.random() * (SIM_H - 12)),
      size: 3.0 + Math.random() * 2.5,
      vx: -4 + Math.random() * 14,
      vy: 7 + Math.random() * 9,
      blowVx: 0,
      blowVy: 0,
      rot: Math.random() * Math.PI * 2,
      vr: -1.1 + Math.random() * 2.2,
      tilt: Math.random() * Math.PI * 2,
      vtilt: 1.4 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.74 + Math.random() * 0.24,
      color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      temp: false,
    };
  }

  clear() {
    this.canvas.style.opacity = "0";
    const pillEls = this.pillsEl.children;
    for (let i = 0; i < pillEls.length; i++) {
      const c = pillEls[i].querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (c) c.style.opacity = "0";
    }
  }

  private stepPhysics(dt: number, t: number, momoPresent: boolean) {
    this.swirlCooldown = Math.max(0, this.swirlCooldown - dt);
    this.pointerVx *= Math.exp(-dt * 5.5);
    this.pointerVy *= Math.exp(-dt * 5.5);
    const cursorSpeed = Math.hypot(this.pointerVx, this.pointerVy);
    const swirling = this.pointerActive && !this.pointerOnPill && cursorSpeed > 10;

    for (let i = this.swirls.length - 1; i >= 0; i--) {
      this.swirls[i].age += dt;
      if (this.swirls[i].age >= this.swirls[i].maxAge) this.swirls.splice(i, 1);
    }

    for (const fl of this.treeFlowers) {
      if (fl.regrow > 0) {
        fl.regrow = Math.max(0, fl.regrow - dt);
      } else if (fl.bloomScale < 1) {
        fl.bloomScale = Math.min(1, fl.bloomScale + dt * 2.6);
      }
    }

    // Every 4 seconds, Momo blows a visible puff of air pushing nearby petals all the way to the pills
    if (momoPresent) {
      this.nextBlowIn -= dt;
      if (this.nextBlowIn <= 0) {
        this.nextBlowIn = 4.0;
        this.blowPulse = 1.0;
        for (let k = 0; k < 7; k++) {
          this.blowPuffs.push({
            x: 78 + k * 2.5,
            y: 53 + (Math.random() - 0.5) * 6,
            r: 5.0 + Math.random() * 3.0,
            vx: 72 + Math.random() * 36,
            vy: (Math.random() - 0.5) * 18,
            alpha: 0.86 + Math.random() * 0.14,
            age: 0,
            maxAge: 0.85 + Math.random() * 0.22,
          });
        }
        // Give nearby petals a smooth carried velocity burst so they reach the pills (~x = 290)
        for (const p of this.petals) {
          const dx = p.x - 56;
          const dy = p.y - 54;
          const dist = Math.hypot(dx, dy);
          if (dist < 140) {
            const f = Math.pow(1 - dist / 140, 0.7);
            p.blowVx = Math.max(p.blowVx, 165 * f + 60);
            p.blowVy += (dy / Math.max(12, dist)) * 45 * f - 14 * f;
          }
        }
      }
    }
    this.blowPulse *= Math.exp(-dt * 3.5);
    for (let i = this.blowPuffs.length - 1; i >= 0; i--) {
      const bp = this.blowPuffs[i];
      bp.age += dt;
      if (bp.age >= bp.maxAge) {
        this.blowPuffs.splice(i, 1);
        continue;
      }
      bp.x += bp.vx * dt;
      bp.y += bp.vy * dt;
      bp.vx *= Math.exp(-dt * 2.0);
      bp.r += 18 * dt;
    }

    for (const pv of this.pillVortices) {
      pv.alpha += ((pv.hovered ? 1 : 0) - pv.alpha) * Math.min(1, dt * (pv.hovered ? 6 : 4));
      pv.spinBoost *= Math.exp(-dt * 2.2);
      if (pv.alpha > 0.01) {
        const speedMul = 1 + pv.spinBoost * 1.4;
        for (const pt of pv.particles) {
          pt.angle += pt.angVel * speedMul * dt;
          pt.rot += pt.angVel * 1.4 * dt;
        }
      }
    }

    for (const m of this.pollen) {
      let wvx = 0;
      let wvy = 0;
      for (const sw of this.swirls) {
        const dx = m.x - sw.x;
        const dy = m.y - sw.y;
        const dist = Math.hypot(dx, dy);
        if (dist < sw.radius && dist > 1) {
          const life = Math.sin((sw.age / sw.maxAge) * Math.PI);
          const f = (1 - dist / sw.radius) * life;
          wvx += (-dy / dist) * sw.spin * f;
          wvy += (dx / dist) * sw.spin * f;
        }
      }
      if (swirling) {
        const dx = m.x - this.pointerX;
        const dy = m.y - this.pointerY;
        const dist = Math.hypot(dx, dy);
        if (dist < 64 && dist > 1) {
          const f = Math.pow(1 - dist / 64, 1.6);
          wvx += ((-dy / dist) * 32 + this.pointerVx * 0.32) * f;
          wvy += ((dx / dist) * 32 + this.pointerVy * 0.32) * f;
        }
      }
      m.x += (m.vx + Math.sin(t * 0.8 + m.phase) * 7 + wvx) * dt;
      m.y += (m.vy + Math.cos(t * 1.0 + m.phase) * 5 + wvy) * dt;
      if (m.x > SIM_W + 4) m.x = -4;
      if (m.x < -4) m.x = SIM_W + 4;
      if (m.y > SIM_H - 2) m.y = 4;
      if (m.y < -4) m.y = SIM_H - 4;
    }

    // Interactive floor carpet: moving cursor pulls petals, leaves & little flowers up into a little tornado, then settles them down
    for (const pi of this.pileItems) {
      if (!pi.airborne) {
        if (swirling && Math.abs(pi.x - this.pointerX) < 42 && this.pointerY >= SIM_H - 58) {
          pi.airborne = true;
          pi.vy = -48 - Math.random() * 38;
          pi.vx = this.pointerVx * 0.25 + (Math.random() - 0.5) * 26;
          pi.vr = (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 5);
        }
        continue;
      }

      // Funnel tornado pull while cursor is actively moving nearby
      if (swirling) {
        const dx = this.pointerX - pi.x;
        const dy = Math.max(-28, (this.pointerY - 12) - pi.y);
        const dist = Math.hypot(dx, dy);
        if (dist < 64 && dist > 1) {
          const pull = Math.pow(1 - dist / 64, 1.3);
          // Tangential spin + gentle inward/upward funnel lift
          pi.vx += ((dx * 1.8 - dy * 2.4) * pull + this.pointerVx * 0.12 * pull) * dt * 2.4;
          pi.vy += (-68 * pull + dy * 0.8 * pull) * dt * 1.8;
        }
      }

      // Gravity + air drag so lifted items gracefully settle back onto the floor
      pi.vy += 42 * dt;
      pi.vx *= Math.exp(-dt * 1.6);
      pi.vy = Math.min(34, pi.vy);
      pi.x += (pi.vx + Math.sin(t * 2.4 + pi.homeX) * 8) * dt;
      pi.y += pi.vy * dt;
      pi.rot += pi.vr * dt;
      pi.vr *= Math.exp(-dt * 0.9);

      if (pi.x < 6) pi.x = SIM_W - 8;
      if (pi.x > SIM_W - 6) pi.x = 8;

      if (pi.y >= pi.homeY && pi.vy > 0) {
        pi.y = pi.homeY;
        pi.vx = 0;
        pi.vy = 0;
        pi.vr = 0;
        pi.airborne = false;
      }
    }

    for (let i = this.petals.length - 1; i >= 0; i--) {
      const p = this.petals[i];
      let wvx = 0;
      let wvy = 0;
      let wspin = 0;
      for (const sw of this.swirls) {
        const dx = p.x - sw.x;
        const dy = p.y - sw.y;
        const dist = Math.hypot(dx, dy);
        if (dist < sw.radius && dist > 1) {
          const life = Math.sin((sw.age / sw.maxAge) * Math.PI);
          const f = (1 - dist / sw.radius) * life;
          wvx += (-dy / dist) * sw.spin * f;
          wvy += (dx / dist) * sw.spin * f;
          wspin += 2.2 * f;
        }
      }
      if (swirling) {
        const dx = p.x - this.pointerX;
        const dy = p.y - this.pointerY;
        const dist = Math.hypot(dx, dy);
        if (dist < 66 && dist > 1) {
          const f = Math.pow(1 - dist / 66, 1.6);
          wvx += ((-dy / dist) * 34 + this.pointerVx * 0.34) * f;
          wvy += ((dx / dist) * 34 + this.pointerVy * 0.34) * f;
          wspin += 2.4 * f;
        }
      }
      if (p.temp) p.vy += 26 * dt;
      p.blowVx *= Math.exp(-dt * 1.35);
      p.blowVy *= Math.exp(-dt * 1.8);
      p.x += (p.vx + p.blowVx + Math.sin(t * 0.85 + p.phase) * 10 + wvx) * dt;
      p.y += (p.vy + p.blowVy + Math.cos(t * 1.05 + p.phase) * 3 + wvy) * dt;
      p.rot += (p.vr + wspin + p.blowVx * 0.025) * dt;
      p.tilt += p.vtilt * dt;

      if (p.y >= SIM_H - 4) {
        if (p.temp) {
          this.petals.splice(i, 1);
          continue;
        }
        const fresh = this.makePetal(true);
        p.x = fresh.x;
        p.y = fresh.y;
        p.vx = fresh.vx;
        p.vy = fresh.vy;
      }
      if (p.x > SIM_W + 12) p.x = -8;
      if (p.x < -12) p.x = SIM_W + 8;
    }

    for (let i = this.fallingFlowers.length - 1; i >= 0; i--) {
      const ff = this.fallingFlowers[i];
      if (!ff.settled) {
        ff.x += (ff.vx + Math.sin(t * 1.6 + ff.phase) * 10) * dt;
        ff.y += ff.vy * dt;
        ff.rot += ff.vr * dt;
        if (ff.y >= SIM_H - 5) {
          ff.y = SIM_H - 5;
          ff.settled = true;
        }
      } else {
        ff.fade -= 0.18 * dt;
        if (ff.fade <= 0) this.fallingFlowers.splice(i, 1);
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

    // 1. Soft sakura twilight wash + subtle blossom breeze shimmer shafts
    const tw = ctx.createLinearGradient(0, 0, 0, h);
    tw.addColorStop(0, "rgba(195, 110, 150, 0.14)");
    tw.addColorStop(0.55, "rgba(120, 72, 110, 0.05)");
    tw.addColorStop(1, "rgba(255, 150, 185, 0.09)");
    ctx.fillStyle = tw;
    ctx.fillRect(0, 0, w, h);

    for (let s = 0; s < 3; s++) {
      const sx = 120 + s * 165 + Math.sin(t * 0.4 + s * 1.8) * 14;
      const beam = ctx.createLinearGradient(sx, 0, sx + 48, h);
      beam.addColorStop(0, "rgba(255, 210, 225, 0.07)");
      beam.addColorStop(0.6, "rgba(255, 232, 200, 0.03)");
      beam.addColorStop(1, "rgba(255, 210, 225, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(sx - 18, 0);
      ctx.lineTo(sx + 24, 0);
      ctx.lineTo(sx + 76, h);
      ctx.lineTo(sx + 18, h);
      ctx.closePath();
      ctx.fill();
    }

    // 2. Huge dark-brownish left-border tree, overarching branches, Loki right vines, leaves & blossoms
    this.drawTree(ctx, t, h);

    // 3. Golden pollen
    for (const m of this.pollen) {
      const glow = 0.65 + 0.35 * Math.sin(t * 2.2 + m.phase);
      ctx.fillStyle = `rgba(255, 226, 155, ${m.alpha * glow})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Interactive floor carpet (petals, leaves & little flowers — settled & swirling in cursor tornado)
    for (const pi of this.pileItems) {
      const tilt = pi.airborne ? Math.sin(t * 5 + pi.homeX) : 0.44;
      if (pi.kind === "petal") {
        this.drawPetal(ctx, pi.x, pi.y, pi.size, pi.rot, tilt, pi.alpha, pi.color);
      } else if (pi.kind === "leaf") {
        ctx.save();
        ctx.translate(pi.x, pi.y);
        ctx.rotate(pi.rot);
        ctx.globalAlpha = pi.alpha;
        ctx.fillStyle = pi.leafColor;
        ctx.beginPath();
        ctx.ellipse(0, 0, pi.size * 1.1, pi.size * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        this.drawBlossom(ctx, pi.x, pi.y, pi.size, pi.rot, pi.inner, pi.outer, pi.alpha);
      }
    }

    // 5. Falling 3D-tumbling petals & Momo's visible air-blow puffs
    for (const bp of this.blowPuffs) {
      const lf = bp.age / bp.maxAge;
      const fade = lf < 0.16 ? lf / 0.16 : Math.pow(1 - (lf - 0.16) / 0.84, 1.15);
      const a = bp.alpha * Math.max(0, fade);
      if (a <= 0.01) continue;
      const g = ctx.createRadialGradient(bp.x, bp.y, bp.r * 0.1, bp.x, bp.y, bp.r);
      g.addColorStop(0, `rgba(255, 255, 255, ${Math.min(1, a * 1.05)})`);
      g.addColorStop(0.48, `rgba(255, 232, 242, ${a * 0.72})`);
      g.addColorStop(0.82, `rgba(255, 210, 228, ${a * 0.28})`);
      g.addColorStop(1, "rgba(255, 200, 220, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle crisp outer air-ring on fresh puffs so the blow is unmistakably readable
      if (lf < 0.55) {
        ctx.strokeStyle = `rgba(255, 250, 253, ${a * 0.35 * (1 - lf / 0.55)})`;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, bp.r * 0.86, -0.75, 0.75);
        ctx.stroke();
      }
    }
    if (this.blowPulse > 0.08) {
      const wa = Math.min(0.75, this.blowPulse * 0.78);
      const reach = (1 - this.blowPulse) * 48;
      ctx.strokeStyle = `rgba(255, 252, 255, ${wa})`;
      ctx.lineWidth = 1.4;
      for (let s = -1; s <= 1; s++) {
        ctx.beginPath();
        ctx.moveTo(76 + reach * 0.35, 53 + s * 4);
        ctx.quadraticCurveTo(92 + reach * 0.65, 51 + s * 7, 108 + reach, 53 + s * 9);
        ctx.stroke();
      }
    }
    for (const p of this.petals) {
      this.drawPetal(ctx, p.x, p.y, p.size, p.rot, Math.sin(p.tilt), p.alpha, p.color);
    }

    // 6. Clicked falling flowers
    for (const ff of this.fallingFlowers) {
      this.drawBlossom(ctx, ff.x, ff.y, ff.r, ff.rot, ff.inner, ff.outer, Math.max(0, ff.fade));
    }

    // 7. Blossom Vortex (Option 1: Petal Swirl) inside hovered transparent pills
    const pillEls = this.pillsEl.children;
    while (this.pillVortices.length < pillEls.length) {
      const particles: PillVortexParticle[] = [];
      for (let k = 0; k < 24; k++) {
        const isPollen = k >= 14;
        particles.push({
          angle: Math.random() * Math.PI * 2,
          radius: 0.25 + Math.random() * 0.72,
          angVel: (1.8 + Math.random() * 2.2) * (k % 2 === 0 ? 1 : 1),
          size: isPollen ? 0.9 + Math.random() * 0.7 : 2.0 + Math.random() * 1.4,
          rot: Math.random() * Math.PI * 2,
          isPollen,
          color: PALETTE[k % PALETTE.length],
        });
      }
      this.pillVortices.push({ hovered: false, alpha: 0, spinBoost: 0, particles });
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
      const pv = this.pillVortices[i];
      if (hov && !pv.hovered) pv.spinBoost = 1.0;
      pv.hovered = hov;

      let waveCanvas = pillEl.querySelector(".pill-wave-canvas") as HTMLCanvasElement | null;
      if (pv.alpha > 0.01) {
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

          const cx = pwPill * 0.54;
          const cy = phPill * 0.5;
          const rx = pwPill * 0.42;
          const ry = phPill * 0.36;
          for (const item of pv.particles) {
            const x = cx + Math.cos(item.angle) * rx * item.radius;
            const y = cy + Math.sin(item.angle) * ry * item.radius;
            if (item.isPollen) {
              wctx.fillStyle = `rgba(255, 226, 155, ${0.75 * pv.alpha})`;
              wctx.beginPath();
              wctx.arc(x, y, item.size, 0, Math.PI * 2);
              wctx.fill();
            } else {
              this.drawPetal(wctx, x, y, item.size, item.rot, Math.sin(item.angle * 2), 0.85 * pv.alpha, item.color);
            }
          }
        }
      } else if (waveCanvas) {
        waveCanvas.style.opacity = "0";
      }
    }
  }

  private drawPetal(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    rot: number,
    tiltScale: number,
    alpha: number,
    color: PetalColor,
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1, Math.max(0.32, Math.abs(tiltScale)));
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(0, -size, 0, size);
    g.addColorStop(0, "#fff8fa");
    g.addColorStop(0.45, color.top);
    g.addColorStop(1, color.bot);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.bezierCurveTo(-size * 0.95, size * 0.35, -size * 0.9, -size * 0.72, -size * 0.28, -size * 0.96);
    ctx.lineTo(0, -size * 0.66);
    ctx.lineTo(size * 0.28, -size * 0.96);
    ctx.bezierCurveTo(size * 0.9, -size * 0.72, size * 0.95, size * 0.35, 0, size);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 0.45;
    ctx.stroke();
    ctx.restore();
  }

  private drawBlossom(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    rot: number,
    inner: string,
    outer: string,
    alpha: number,
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5);
      const g = ctx.createRadialGradient(0, -r * 0.4, 0.3, 0, -r * 0.5, r * 0.85);
      g.addColorStop(0, inner);
      g.addColorStop(1, outer);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.52, r * 0.38, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ffe082";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawDarkBough(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>, widthStart: number, widthEnd: number) {
    ctx.strokeStyle = "#2b1915";
    ctx.lineCap = "round";
    for (let i = 0; i < pts.length - 1; i++) {
      const u = i / Math.max(1, pts.length - 2);
      ctx.lineWidth = widthStart * (1 - u) + widthEnd * u;
      ctx.beginPath();
      ctx.moveTo(pts[i][0], pts[i][1]);
      ctx.lineTo(pts[i + 1][0], pts[i + 1][1]);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(18, 9, 8, 0.55)";
    ctx.lineWidth = Math.max(1, widthStart * 0.14);
    ctx.beginPath();
    ctx.moveTo(pts[0][0] - widthStart * 0.12, pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] - widthStart * 0.08, pts[i][1]);
    ctx.stroke();

    ctx.strokeStyle = "rgba(98, 60, 48, 0.38)";
    ctx.lineWidth = Math.max(1, widthStart * 0.12);
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + widthStart * 0.18, pts[0][1] - 0.8);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + widthStart * 0.1, pts[i][1] - 0.8);
    ctx.stroke();
  }

  private drawTree(ctx: CanvasRenderingContext2D, t: number, h: number) {
    const sway = Math.sin(t * 0.8) * 1.2;

    this.drawDarkBough(ctx, [
      [10, h + 6], [12, 82], [13, 54], [13, 24], [15, -2],
    ], 42, 24);
    this.drawDarkBough(ctx, [[0, h + 2], [20, 92], [42, h]], 18, 6);

    this.drawDarkBough(ctx, [[18, 18], [62, 8 + sway * 0.3], [118, 14 + sway * 0.5], [178, 6 + sway * 0.7]], 8.5, 1.4);
    this.drawDarkBough(ctx, [[62, 10 + sway * 0.3], [104, 22 + sway * 0.5], [152, 26 + sway * 0.7]], 4.2, 1.0);
    this.drawDarkBough(ctx, [[148, 10 + sway * 0.4], [186, 24 + sway * 0.6], [218, 30 + sway * 0.8]], 3.2, 0.9);

    this.drawDarkBough(ctx, [[248, -2], [270, 14 + sway * 0.3], [304, 24 + sway * 0.6]], 4.8, 1.1);
    this.drawDarkBough(ctx, [[270, 14 + sway * 0.3], [296, 8 + sway * 0.5], [336, 15 + sway * 0.7]], 2.8, 0.9);
    this.drawDarkBough(ctx, [[368, -2], [350, 13 + sway * 0.4], [320, 22 + sway * 0.7]], 4.4, 1.0);
    this.drawDarkBough(ctx, [[350, 13 + sway * 0.4], [392, 24 + sway * 0.6], [424, 18 + sway * 0.8]], 2.8, 0.9);
    this.drawDarkBough(ctx, [[442, -2], [468, 12 + sway * 0.5], [498, 22 + sway * 0.8]], 4.0, 1.0);

    const braidA: Array<[number, number]> = [];
    const braidB: Array<[number, number]> = [];
    for (let s = 0; s <= 12; s++) {
      const u = s / 12;
      const bx = SIM_W + 4 - u * 115;
      const by = 4 + u * 26 + sway * u * 0.8;
      const twist = Math.sin(u * Math.PI * 3.5 + t * 0.4) * (5.5 * (1 - u * 0.4));
      braidA.push([bx, by + twist]);
      braidB.push([bx, by - twist]);
    }
    this.drawDarkBough(ctx, braidA, 5.2, 1.1);
    this.drawDarkBough(ctx, braidB, 4.4, 1.0);

    this.drawDarkBough(ctx, [
      [SIM_W + 2, 18], [SIM_W - 14, 34 + sway * 0.3], [SIM_W - 6, 54 + sway * 0.5],
      [SIM_W - 18, 74 + sway * 0.7], [SIM_W - 8, 90 + sway],
    ], 3.8, 0.9);
    this.drawDarkBough(ctx, [
      [SIM_W - 4, 24], [SIM_W - 22, 42 + sway * 0.4], [SIM_W - 12, 62 + sway * 0.7],
    ], 2.6, 0.8);

    for (const v of this.vines) {
      const vx = v.x + Math.sin(t * 1.1 + v.phase) * 2.2;
      ctx.strokeStyle = "rgba(48, 28, 33, 0.85)";
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(v.x, 7);
      ctx.quadraticCurveTo((v.x + vx) / 2, 7 + v.len * 0.55, vx, 7 + v.len);
      ctx.stroke();
    }

    // Spring leaves along branches
    for (const lf of this.leaves) {
      ctx.save();
      ctx.translate(lf.x + sway * 0.3, lf.y + sway * 0.2);
      ctx.rotate(lf.rot + Math.sin(t * 1.2 + lf.x) * 0.08);
      ctx.fillStyle = lf.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, lf.len, lf.len * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Multi-colored clickable blossoms with gentle bud-pop regrowth
    for (const fl of this.treeFlowers) {
      if (fl.regrow > 0) continue;
      const pop = fl.bloomScale < 1 ? 0.25 + 0.75 * Math.sin(fl.bloomScale * Math.PI * 0.5) : 1;
      const fx = fl.vine ? fl.x + Math.sin(t * 1.1 + fl.vine.phase) * 2.2 : fl.x + sway * 0.35;
      const fy = fl.y + (fl.vine ? 0 : sway * 0.25);
      this.drawBlossom(ctx, fx, fy, fl.r * pop, fl.rot + Math.sin(t + fl.phase) * 0.05, fl.inner, fl.outer, pop);
    }
  }
}
