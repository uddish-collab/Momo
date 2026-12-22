// Dark Goth Medieval Castle Hearth biome for the expanded Overview .card —
// Irregular hand-hewn dark Gothic plum-slate stone walls (cached offscreen for 60fps),
// realistic stone pillars & raised shelves with books,
// recessed stone arch fireplace flush with the wall + raised stone hearth step,
// realistic multi-tongue fire + wispy smoke rising out of the firebox,
// single curved tufted wingback armchair on a small oval crimson-gold rug,
// and warm ember-halo pill hover.

import { BotEngine, hexToRGB } from "./engine";

interface SmokeWisp {
  x: number;
  y: number;
  vy: number;
  r: number;
  phase: number;
}

interface PillEmberState {
  hovered: boolean;
  alpha: number;
}

interface BabyMomo {
  engine: BotEngine;
  bodySize: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  sleepy: boolean;
  hopY: number;
  hopV: number;
  timer: number;
  happyTimer: number;
  lookTimer: number;
  lookYaw: number;
  lookPitch: number;
  greetCooldown: number;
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

export class HearthEffect {
  private canvas: HTMLCanvasElement;
  private cardEl: HTMLElement;
  private pillsEl: HTMLElement;
  private wallCache: HTMLCanvasElement | null = null;
  private cacheW = 0;
  private cacheH = 0;
  private smoke: SmokeWisp[] = [];
  private pillStates: PillEmberState[] = [];
  private babyMomos: BabyMomo[] = [];
  private lastMs = 0;
  private pointerX = -999;
  private pointerY = -999;
  private pointerActive = false;
  private watchX = 286;
  private watchY = 66;

  constructor(canvas: HTMLCanvasElement, cardEl: HTMLElement, pillsEl: HTMLElement) {
    this.canvas = canvas;
    this.cardEl = cardEl;
    this.pillsEl = pillsEl;

    const r = prng(8421);
    const hx = SIM_W * 0.36;

    this.smoke = Array.from({ length: 12 }, (_, i) => ({
      x: hx + (r() - 0.5) * 20,
      y: 48 - i * 4.5,
      vy: 7 + r() * 6,
      r: 5.5 + r() * 6.5,
      phase: r() * Math.PI * 2,
    }));

    // 7 Baby Momos warming up & roaming around the Hearth room
    const specs: Array<{ hex: string; bodySize: number; x: number; y: number; sleepy: boolean }> = [
      { hex: "#e08438", bodySize: 18, x: 278, y: 97, sleepy: false },   // orange
      { hex: "#ebd4b0", bodySize: 17, x: 314, y: 99, sleepy: false },   // creamy
      { hex: "#6ba3d6", bodySize: 17.5, x: 146, y: 98, sleepy: true },  // bluish
      { hex: "#a78bd6", bodySize: 18, x: 174, y: 97, sleepy: false },   // lavender
      { hex: "#e07b8a", bodySize: 17, x: 248, y: 99, sleepy: false },   // coral-rose
      { hex: "#7ec49e", bodySize: 17.5, x: 372, y: 98, sleepy: true },  // sage-mint
      { hex: "#ebb47a", bodySize: 16.5, x: 422, y: 99, sleepy: false }, // warm-peach
    ];
    this.babyMomos = specs.map((sp, idx) => {
      const engine = new BotEngine();
      engine.isMini = true;
      engine.bodyColor = hexToRGB(sp.hex);
      engine.setState(sp.sleepy ? "sleeping" : "idle", true);
      return {
        engine,
        bodySize: sp.bodySize,
        x: sp.x,
        y: sp.y,
        targetX: sp.x,
        targetY: sp.y,
        sleepy: sp.sleepy,
        hopY: 0,
        hopV: 0,
        timer: 2.0 + idx * 1.3,
        happyTimer: 0,
        lookTimer: 0.8 + idx * 0.6,
        lookYaw: sp.x < hx ? 0.6 : -0.6,
        lookPitch: -0.2,
        greetCooldown: 0,
      };
    });

    this.cardEl.addEventListener("mousemove", (e: MouseEvent) => {
      const rect = this.cardEl.getBoundingClientRect();
      this.pointerX = e.clientX - rect.left;
      this.pointerY = e.clientY - rect.top;
      this.pointerActive = true;
    });
    this.cardEl.addEventListener("mouseleave", () => {
      this.pointerActive = false;
    });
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

  private buildWallCache(w: number, h: number, dpr: number) {
    if (typeof document === "undefined") return;
    const off = document.createElement("canvas");
    off.width = Math.round(w * dpr);
    off.height = Math.round(h * dpr);
    const ctx = off.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const r = prng(2029);
    const hx = w * 0.36;

    // Weathered charcoal-basalt mortar base (naturally lit across the whole room)
    const wg = ctx.createLinearGradient(0, 0, 0, h - 20);
    wg.addColorStop(0, "#0c0e14");
    wg.addColorStop(1, "#151822");
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, w, h - 20);

    // Irregular hand-hewn Makoto Shinkai-style charcoal-basalt bricks
    let y = 0;
    let row = 0;
    while (y < h - 22) {
      const rh = 11 + Math.floor(r() * 6);
      let x = row % 2 === 0 ? -10 : -24;
      while (x < w) {
        const rw = 24 + Math.floor(r() * 24);
        const dist = Math.hypot(x + rw * 0.5 - hx, y + rh * 0.5 - 66);
        const warm = Math.max(0, 1 - dist / 280);
        const s = 0.80 + r() * 0.34;
        const coolShift = r() * 6;
        const cr = Math.round((28 + 44 * warm) * s);
        const cg = Math.round((30 + 21 * warm + coolShift * 0.3) * s);
        const cb = Math.round((38 + 8 * warm + coolShift) * s);
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, 0.94)`;
        ctx.beginPath();
        ctx.roundRect(x + 1, y + 1, rw - 2, rh - 2, 2);
        ctx.fill();

        // Crisp Shinkai-style stone rim bevel (top-left catchlight, bottom shadow)
        ctx.fillStyle = `rgba(175, 195, 225, ${0.045 + warm * 0.025})`;
        ctx.fillRect(x + 2, y + 1.2, rw - 4, 1);
        ctx.fillStyle = "rgba(2, 3, 6, 0.48)";
        ctx.fillRect(x + 2, y + rh - 2.2, rw - 4, 1);
        x += rw;
      }
      y += rh;
      row++;
    }

    // Branching stone cracks across the masonry
    for (let i = 0; i < 16; i++) {
      let cx0 = 14 + r() * (w - 28);
      let cy0 = 4 + r() * (h - 32);
      // Keep main cracks outside the firebox interior
      if (Math.abs(cx0 - hx) < 38 && cy0 > 46) continue;
      const segs = 3 + Math.floor(r() * 4);
      const pts: Array<[number, number]> = [[cx0, cy0]];
      for (let s = 0; s < segs; s++) {
        cx0 += (r() - 0.45) * 18;
        cy0 += 3 + r() * 9;
        pts.push([cx0, cy0]);
      }
      ctx.strokeStyle = "rgba(4, 5, 8, 0.78)";
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p][0], pts[p][1]);
      ctx.stroke();

      // Faint pale edge highlight next to the crack
      ctx.strokeStyle = "rgba(165, 185, 215, 0.09)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(pts[0][0] + 0.8, pts[0][1] + 0.6);
      for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p][0] + 0.8, pts[p][1] + 0.6);
      ctx.stroke();
    }

    // Naturally generated creeping vines along upper stone seams (Shinkai-lit leaves)
    const vineAnchors = [18, 64, 134, 298, 412, 476];
    for (const vxStart of vineAnchors) {
      let vx = vxStart + (r() - 0.5) * 14;
      let vy = 0;
      const steps = 6 + Math.floor(r() * 6);
      ctx.strokeStyle = "rgba(22, 38, 25, 0.88)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      const leafPts: Array<[number, number, number]> = [];
      for (let s = 0; s < steps; s++) {
        vx += (r() - 0.5) * 16;
        vy += 5 + r() * 7;
        ctx.lineTo(vx, vy);
        if (r() > 0.28) {
          leafPts.push([vx + (r() - 0.5) * 5, vy + (r() - 0.5) * 3, r() * Math.PI]);
        }
      }
      ctx.stroke();

      for (const [lx, ly, ang] of leafPts) {
        const distFire = Math.hypot(lx - hx, ly - 66);
        const fireTint = Math.max(0, 1 - distFire / 220);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang);
        ctx.fillStyle = fireTint > 0.35 ? "#2e462c" : "#1d3324";
        ctx.beginPath();
        ctx.ellipse(0, 0, 2.8, 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = fireTint > 0.35 ? "rgba(130, 155, 85, 0.42)" : "rgba(95, 145, 110, 0.32)";
        ctx.beginPath();
        ctx.ellipse(-0.5, -0.35, 1.6, 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Clustered & fluted Gothic basalt columns with stepped capitals & forged collars
    for (const px of [108, 344]) {
      const colG = ctx.createLinearGradient(px - 10, 0, px + 10, 0);
      colG.addColorStop(0, "#08090d");
      colG.addColorStop(0.28, "#222733");
      colG.addColorStop(0.48, "#303646");
      colG.addColorStop(0.8, "#161922");
      colG.addColorStop(1, "#06070a");
      ctx.fillStyle = colG;
      ctx.fillRect(px - 10, 0, 20, h - 22);

      // Vertical Gothic fluting grooves
      for (const fx of [-5.5, 0, 5.5]) {
        ctx.fillStyle = "rgba(4, 5, 8, 0.62)";
        ctx.fillRect(px + fx - 0.9, 12, 1.8, h - 42);
        ctx.fillStyle = "rgba(165, 185, 220, 0.08)";
        ctx.fillRect(px + fx + 0.9, 12, 0.8, h - 42);
      }

      // Stepped carved Gothic capital & forged-iron necking band
      ctx.fillStyle = "#2b303e";
      ctx.fillRect(px - 13, 0, 26, 6);
      ctx.fillStyle = "#1d212b";
      ctx.fillRect(px - 11.5, 6, 23, 3.5);
      ctx.fillStyle = "#151922";
      ctx.fillRect(px - 10.5, 10, 21, 2.2);
      ctx.fillStyle = "rgba(180, 200, 230, 0.14)";
      ctx.fillRect(px - 12.5, 0.5, 25, 1);

      // Chamfered stepped plinth base
      ctx.fillStyle = "#252a36";
      ctx.fillRect(px - 12, h - 29, 24, 4);
      ctx.fillStyle = "#181c25";
      ctx.fillRect(px - 13.5, h - 25, 27, 4);
    }

    // Center-right small raised shelf with stacked books (left shelf removed)
    for (const [sx, sy, sw] of [[290, 32, 36]]) {
      ctx.fillStyle = "#251c24";
      ctx.fillRect(sx, sy, sw, 3);
      ctx.fillStyle = "#120d12";
      ctx.fillRect(sx + 3, sy + 3, 4, 4);
      ctx.fillRect(sx + sw - 7, sy + 3, 4, 4);
      ctx.fillStyle = "#381c22";
      ctx.fillRect(sx + 4, sy - 6, 12, 6);
      ctx.fillStyle = "#26283a";
      ctx.fillRect(sx + 6, sy - 10, 9, 4);
      ctx.fillStyle = "#3b2c20";
      ctx.fillRect(sx + 20, sy - 7, 4, 7);
      ctx.fillRect(sx + 25, sy - 8, 4, 8);
    }

    // Compact right-side wooden shelf positioned behind/between the first & second top-row pills:
    // queue of 6 books + terracotta pot & leafy plant right beside them (no gap)
    const rsx = w - 246;
    const rsy = 44;
    const rsw = 76;

    // Warm oak/walnut wooden shelf plank + grain + corbels
    const woodG = ctx.createLinearGradient(rsx, rsy, rsx, rsy + 4);
    woodG.addColorStop(0, "#6b3e26");
    woodG.addColorStop(0.55, "#4d2a18");
    woodG.addColorStop(1, "#331a0e");
    ctx.fillStyle = woodG;
    ctx.beginPath();
    ctx.roundRect(rsx, rsy, rsw, 4, 1);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 205, 145, 0.28)";
    ctx.fillRect(rsx + 1, rsy, rsw - 2, 1);
    ctx.fillStyle = "#3b2012";
    ctx.beginPath();
    ctx.moveTo(rsx + 6, rsy + 4);
    ctx.lineTo(rsx + 12, rsy + 4);
    ctx.lineTo(rsx + 6, rsy + 9);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(rsx + rsw - 6, rsy + 4);
    ctx.lineTo(rsx + rsw - 12, rsy + 4);
    ctx.lineTo(rsx + rsw - 6, rsy + 9);
    ctx.closePath();
    ctx.fill();

    // Queue of 6 compact vertical books with 3D spine shading & gold bands
    const queueBooks: [number, number, string, string][] = [
      [6, 15, "#6e232c", "#91333e"],
      [5.5, 17, "#273352", "#3a4b75"],
      [6.5, 13.5, "#5e3d26", "#7d5437"],
      [5.5, 16, "#244735", "#35664d"],
      [6, 15.5, "#4f2a48", "#6e3c65"],
      [5.5, 14.5, "#7a2c36", "#9e3d49"],
    ];
    let bx = rsx + 7;
    for (const [bw, bh, baseCol, hiCol] of queueBooks) {
      const spG = ctx.createLinearGradient(bx, rsy - bh, bx + bw, rsy - bh);
      spG.addColorStop(0, baseCol);
      spG.addColorStop(0.45, hiCol);
      spG.addColorStop(1, baseCol);
      ctx.fillStyle = spG;
      ctx.beginPath();
      ctx.roundRect(bx, rsy - bh, bw, bh, [1, 1, 0, 0]);
      ctx.fill();
      ctx.fillStyle = "rgba(235, 220, 192, 0.35)";
      ctx.fillRect(bx + 0.8, rsy - bh, bw - 1.6, 0.9);
      ctx.fillStyle = "rgba(228, 184, 96, 0.60)";
      ctx.fillRect(bx + 0.8, rsy - bh + 2.8, bw - 1.6, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.fillRect(bx + bw - 0.8, rsy - bh, 0.8, bh);
      bx += bw + 0.8;
    }

    // Compact terracotta pot & leafy plant sitting right beside the books (no gap)
    const px = bx + 8;
    const potG = ctx.createLinearGradient(px - 4.5, rsy - 7.5, px + 4.5, rsy);
    potG.addColorStop(0, "#9e5138");
    potG.addColorStop(0.55, "#7d3d29");
    potG.addColorStop(1, "#542719");
    ctx.fillStyle = potG;
    ctx.beginPath();
    ctx.moveTo(px - 4.4, rsy - 7.5);
    ctx.lineTo(px + 4.4, rsy - 7.5);
    ctx.lineTo(px + 3.1, rsy);
    ctx.lineTo(px - 3.1, rsy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ab5b40";
    ctx.beginPath();
    ctx.roundRect(px - 4.9, rsy - 9.2, 9.8, 2, 0.8);
    ctx.fill();
    ctx.fillStyle = "#241610";
    ctx.fillRect(px - 3.5, rsy - 9.6, 7, 0.8);

    const leafSpecs: [number, number, number, number, number, string][] = [
      [-4.5, -12.5, 3.4, 1.4, -0.75, "#264f2c"],
      [4.5, -12.5, 3.4, 1.4, 0.75, "#264f2c"],
      [-2, -15.5, 3.7, 1.5, -0.35, "#2d5e34"],
      [2, -15.5, 3.7, 1.5, 0.35, "#2d5e34"],
      [-3.8, -10.5, 3.0, 1.25, -0.25, "#3f7d44"],
      [3.8, -10.5, 3.0, 1.25, 0.25, "#3f7d44"],
      [0, -16.8, 1.7, 3.7, 0, "#4a8f4e"],
      [-2.6, -13.2, 2.8, 1.2, -0.55, "#61a658"],
      [2.6, -13.2, 2.8, 1.2, 0.55, "#599c52"],
      [4.8, -7.2, 2.0, 1.0, 0.85, "#4a8a4b"],
    ];
    ctx.strokeStyle = "#234728";
    ctx.lineWidth = 0.8;
    for (const [dx, dy] of leafSpecs) {
      ctx.beginPath();
      ctx.moveTo(px, rsy - 9.2);
      ctx.quadraticCurveTo(px + dx * 0.4, rsy - 9.2 + dy * 0.6, px + dx, rsy + dy);
      ctx.stroke();
    }
    for (const [dx, dy, rx, ry, rot, col] of leafSpecs) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(px + dx, rsy + dy, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }

    // Weathered dark-oak timber plank floor
    const floorY = h - 22;
    const fg = ctx.createLinearGradient(0, floorY, 0, h);
    fg.addColorStop(0, "#120d0c");
    fg.addColorStop(1, "#070506");
    ctx.fillStyle = fg;
    ctx.fillRect(0, floorY, w, 22);

    const plankRows = [floorY, floorY + 5.5, floorY + 11, floorY + 16.5, h];
    for (let ri = 0; ri < 4; ri++) {
      const ry = plankRows[ri];
      const rh = plankRows[ri + 1] - ry;
      let px = ri % 2 === 0 ? -18 : -44;
      while (px < w + 20) {
        const pw = 60 + Math.floor(r() * 30);
        const warm = Math.max(0, 1 - Math.abs(px + pw * 0.5 - hx) / 200);
        const shade = 0.86 + r() * 0.24;
        const cr = Math.round((33 + 32 * warm) * shade);
        const cg = Math.round((23 + 15 * warm) * shade);
        const cb = Math.round((19 + 6 * warm) * shade);
        ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
        ctx.fillRect(px + 0.8, ry + 0.5, pw - 1.6, rh - 1);

        // Subtle plank top-edge catchlight & wood grain streak
        ctx.fillStyle = `rgba(255, 190, 125, ${0.04 + warm * 0.06})`;
        ctx.fillRect(px + 2, ry + 0.7, pw - 4, 0.7);
        ctx.fillStyle = "rgba(8, 5, 4, 0.28)";
        ctx.fillRect(px + 6, ry + rh * 0.55, pw - 14, 0.6);

        // Tiny forged-iron floorboard nails
        ctx.fillStyle = "rgba(8, 10, 14, 0.82)";
        ctx.fillRect(px + 3, ry + rh * 0.42, 1.1, 1.1);
        ctx.fillRect(px + pw - 4.5, ry + rh * 0.42, 1.1, 1.1);
        px += pw;
      }
    }

    // Wide sweeping worn half-moon hearth rug tucked against the forged-steel plinth
    const rugTop = h - 18;
    ctx.fillStyle = "rgba(4, 3, 5, 0.55)";
    ctx.beginPath();
    ctx.ellipse(hx, rugTop + 0.5, 124, 16, 0, 0, Math.PI);
    ctx.fill();

    const rg = ctx.createRadialGradient(hx, rugTop, 12, hx, rugTop, 122);
    rg.addColorStop(0, "#631c22");
    rg.addColorStop(0.58, "#381116");
    rg.addColorStop(1, "#181115");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(hx, rugTop, 120, 15.2, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(180, 142, 78, 0.34)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(hx, rugTop, 113, 13.2, 0, 0.06, Math.PI - 0.06);
    ctx.stroke();

    // Halved Oxblood & Charcoal Heraldry banners on the right-side wall only
    const banners: Array<[number, number, number]> = [
      [w - 106, 22, 62],
      [w - 64, 20, 58],
    ];
    for (const [bx0, bw, bh] of banners) {
      const top = 11;
      // Wall shadow & forged-iron rod
      ctx.fillStyle = "rgba(4, 5, 8, 0.48)";
      ctx.fillRect(bx0 - bw / 2 + 2, top + 2, bw, bh - 4);
      ctx.fillStyle = "#2b3240";
      ctx.fillRect(bx0 - bw / 2 - 3.5, top - 1.5, bw + 7, 2.2);

      // Halved two-tone medieval banner cloth with pointed hem
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(bx0 - bw / 2, top + 1);
      ctx.lineTo(bx0 + bw / 2, top + 1);
      ctx.lineTo(bx0 + bw / 2, top + bh - 8);
      ctx.lineTo(bx0, top + bh);
      ctx.lineTo(bx0 - bw / 2, top + bh - 8);
      ctx.closePath();

      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#47121a";
      ctx.fillRect(bx0 - bw / 2, top, bw / 2, bh + 4);
      ctx.fillStyle = "#1b202b";
      ctx.fillRect(bx0, top, bw / 2, bh + 4);
      ctx.restore();

      // Muted antique-bronze outline trim
      ctx.strokeStyle = "rgba(180, 142, 78, 0.35)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }

    this.wallCache = off;
    this.cacheW = w;
    this.cacheH = h;
  }

  private drawFireplace(ctx: CanvasRenderingContext2D, cx: number, h: number, t: number) {
    // Softly blended chimney-breast shadow & coursed basalt masonry integrated into the wall
    const breastGrad = ctx.createLinearGradient(cx - 64, 0, cx + 64, 0);
    breastGrad.addColorStop(0, "rgba(6, 7, 10, 0)");
    breastGrad.addColorStop(0.12, "rgba(10, 12, 17, 0.85)");
    breastGrad.addColorStop(0.5, "rgba(22, 25, 34, 0.94)");
    breastGrad.addColorStop(0.88, "rgba(10, 12, 17, 0.85)");
    breastGrad.addColorStop(1, "rgba(6, 7, 10, 0)");
    ctx.fillStyle = breastGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 62, h - 22);
    ctx.lineTo(cx - 52, 0);
    ctx.lineTo(cx + 52, 0);
    ctx.lineTo(cx + 62, h - 22);
    ctx.closePath();
    ctx.fill();

    // Strong coursed basalt bricks along the chimney breast & jambs (blending with wall)
    const brickRows = [
      { y: 2, h: 10, w: 50, n: 4 },
      { y: 13, h: 10, w: 52, n: 5 },
      { y: 24, h: 11, w: 54, n: 4 },
      { y: 46, h: 11, w: 57, n: 5 },
      { y: 58, h: 11, w: 59, n: 5 },
      { y: 70, h: 11, w: 60, n: 5 },
    ];
    for (let rIdx = 0; rIdx < brickRows.length; rIdx++) {
      const br = brickRows[rIdx];
      const bw = (br.w * 2) / br.n;
      for (let i = 0; i < br.n; i++) {
        const bx = cx - br.w + i * bw + (rIdx % 2 === 0 ? 1 : -1);
        const warm = br.y > 40 ? 0.55 : 0.22;
        ctx.fillStyle = `rgba(${Math.round(24 + 28 * warm)}, ${Math.round(26 + 15 * warm)}, ${Math.round(33 + 8 * warm)}, 0.86)`;
        ctx.beginPath();
        ctx.roundRect(bx + 1, br.y, bw - 2.5, br.h - 1.5, 1.5);
        ctx.fill();
        ctx.fillStyle = "rgba(175, 195, 225, 0.06)";
        ctx.fillRect(bx + 2, br.y + 0.5, bw - 4.5, 0.8);
      }
    }

    // Thick forged-steel vertical straps & rivets along the chimney hood
    for (const sx of [-36, 36]) {
      const strapG = ctx.createLinearGradient(cx + sx - 3, 0, cx + sx + 3, 0);
      strapG.addColorStop(0, "#0b0d12");
      strapG.addColorStop(0.45, "#2b323f");
      strapG.addColorStop(1, "#0a0c10");
      ctx.fillStyle = strapG;
      ctx.fillRect(cx + sx - 2.5, 0, 5, 38);
      ctx.fillStyle = "rgba(170, 190, 220, 0.22)";
      for (const ry of [6, 16, 26, 34]) {
        ctx.beginPath();
        ctx.arc(cx + sx, ry, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Eccentric carved basalt + forged-steel mantel with corbel brackets & central crest
    ctx.fillStyle = "#161922";
    ctx.fillRect(cx - 56, 43, 8, 7);
    ctx.fillRect(cx + 48, 43, 8, 7);
    const mantelG = ctx.createLinearGradient(0, 36, 0, 44);
    mantelG.addColorStop(0, "#313746");
    mantelG.addColorStop(0.35, "#1f242f");
    mantelG.addColorStop(1, "#0c0e13");
    ctx.fillStyle = mantelG;
    ctx.beginPath();
    ctx.roundRect(cx - 62, 37, 124, 6.5, 1.5);
    ctx.fill();
    // Forged steel trim along the mantel lip
    ctx.fillStyle = "#3b4354";
    ctx.fillRect(cx - 61, 37, 122, 1.3);
    ctx.fillStyle = "rgba(255, 165, 90, 0.22)";
    ctx.fillRect(cx - 60, 42.5, 120, 0.9);

    // Thick stepped basalt & steel-bound hearth plinth at base
    const plinthG = ctx.createLinearGradient(0, h - 27, 0, h - 18);
    plinthG.addColorStop(0, "#2c313f");
    plinthG.addColorStop(1, "#11131a");
    ctx.fillStyle = plinthG;
    ctx.beginPath();
    ctx.roundRect(cx - 66, h - 27, 132, 9, 2);
    ctx.fill();
    ctx.fillStyle = "#171b24";
    ctx.fillRect(cx - 65, h - 27, 7, 8);
    ctx.fillRect(cx + 58, h - 27, 7, 8);
    ctx.fillStyle = "rgba(255, 168, 88, 0.26)";
    ctx.fillRect(cx - 64, h - 27, 128, 1.2);

    // Thick forged-steel Gothic pointed-arch collar around the firebox
    ctx.fillStyle = "#131720";
    ctx.beginPath();
    ctx.moveTo(cx - 41, h - 25);
    ctx.lineTo(cx - 41, 58);
    ctx.quadraticCurveTo(cx - 38, 45, cx, 43.5);
    ctx.quadraticCurveTo(cx + 38, 45, cx + 41, 58);
    ctx.lineTo(cx + 41, h - 25);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#3f4859";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Recessed Gothic pointed-arch firebox
    ctx.fillStyle = "#050303";
    ctx.beginPath();
    ctx.moveTo(cx - 35, h - 25);
    ctx.lineTo(cx - 35, 60);
    ctx.quadraticCurveTo(cx - 32, 49, cx, 47.5);
    ctx.quadraticCurveTo(cx + 32, 49, cx + 35, 60);
    ctx.lineTo(cx + 35, h - 25);
    ctx.closePath();
    ctx.fill();

    // Steel rivets along the arch collar
    ctx.fillStyle = "rgba(185, 202, 230, 0.32)";
    for (const [rx, ry] of [
      [-38, 76], [-38, 63], [-28, 50], [-14, 46], [0, 45.2],
      [14, 46], [28, 50], [38, 63], [38, 76],
    ]) {
      ctx.beginPath();
      ctx.arc(cx + rx, ry, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm bounce glow inside the firebox
    const ig = ctx.createRadialGradient(cx, h - 32, 3, cx, h - 36, 38);
    ig.addColorStop(0, "rgba(255, 165, 58, 0.85)");
    ig.addColorStop(0.55, "rgba(205, 68, 18, 0.42)");
    ig.addColorStop(1, "rgba(30, 8, 4, 0)");
    ctx.fillStyle = ig;
    ctx.fillRect(cx - 35, 48, 70, h - 73);

    // Heavy spiked forged-iron grate & glowing coal bed
    ctx.fillStyle = "#0c0a0d";
    ctx.fillRect(cx - 24, h - 29, 48, 3.2);
    for (let gx = -20; gx <= 20; gx += 8) {
      ctx.fillStyle = "#1a1d26";
      ctx.fillRect(cx + gx - 1, h - 34, 2, 6);
    }
    const bed = ctx.createRadialGradient(cx, h - 30, 2, cx, h - 30, 22);
    bed.addColorStop(0, "rgba(255, 240, 165, 0.96)");
    bed.addColorStop(0.55, "rgba(255, 105, 24, 0.85)");
    bed.addColorStop(1, "rgba(180, 35, 8, 0)");
    ctx.fillStyle = bed;
    ctx.beginPath();
    ctx.ellipse(cx, h - 30, 22, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Realistic multi-tongue fire
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const s1 = Math.sin(t * 2.6) * 3.2;
    const s2 = Math.cos(t * 2.1 + 1.1) * 2.6;
    const s3 = Math.sin(t * 3.3 + 2.4) * 2.0;

    const tongues = [
      { dx: -9, h: 24, w: 10, sw: s1, a: "rgba(255, 118, 30, 0.82)", b: "rgba(255, 210, 92, 0.90)" },
      { dx: 8, h: 22, w: 9.5, sw: s2, a: "rgba(255, 130, 36, 0.80)", b: "rgba(255, 215, 100, 0.90)" },
      { dx: 0, h: 29, w: 13, sw: s3, a: "rgba(255, 178, 62, 0.88)", b: "rgba(255, 250, 200, 0.95)" },
    ];
    const baseY = h - 30;
    for (const fl of tongues) {
      const fg = ctx.createLinearGradient(cx + fl.dx, baseY, cx + fl.dx + fl.sw, baseY - fl.h);
      fg.addColorStop(0, fl.b);
      fg.addColorStop(0.55, fl.a);
      fg.addColorStop(1, "rgba(255, 110, 28, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(cx + fl.dx - fl.w, baseY);
      ctx.bezierCurveTo(
        cx + fl.dx - fl.w * 1.1,
        baseY - fl.h * 0.45,
        cx + fl.dx - fl.w * 0.3 + fl.sw,
        baseY - fl.h * 0.8,
        cx + fl.dx + fl.sw,
        baseY - fl.h,
      );
      ctx.bezierCurveTo(
        cx + fl.dx + fl.w * 0.3 + fl.sw,
        baseY - fl.h * 0.8,
        cx + fl.dx + fl.w * 1.1,
        baseY - fl.h * 0.45,
        cx + fl.dx + fl.w,
        baseY,
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  tick(nowMs: number, momoPresent = true) {
    const rect = this.cardEl.getBoundingClientRect();
    if (this.cardEl.clientWidth <= 0 || this.cardEl.clientHeight <= 0) return;
    // Lock logical render size to SIM_W x SIM_H so #island's open/close width+height
    // transition never resizes the canvas or rebuilds wallCache mid-animation.
    const w = SIM_W;
    const h = SIM_H;

    this.canvas.style.opacity = "1";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }

    if (!this.wallCache || Math.abs(this.cacheW - w) > 2 || Math.abs(this.cacheH - h) > 2) {
      this.buildWallCache(w, h, dpr);
    }

    const dt =
      this.lastMs === 0 ? 0.016 : Math.min(0.05, Math.max(0.004, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;
    const t = nowMs / 1000;

    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const hx = w * 0.36;

    // 1. Cached hand-hewn stone walls, dark floor, oval crimson-gold rug & vignette
    if (this.wallCache) {
      ctx.drawImage(this.wallCache, 0, 0, w, h);
    }

    // 2. Recessed stone hearth + raised plinth + realistic multi-tongue fire
    this.drawFireplace(ctx, hx, h, t);

    // 3. Wispy smoke curls rising gently out of the fireplace (swirling on cursor pass)
    for (const sm of this.smoke) {
      sm.y -= sm.vy * dt;
      sm.x += Math.sin(t * 1.4 + sm.phase) * 6 * dt;
      if (this.pointerActive) {
        const dx = sm.x - this.pointerX;
        const dy = sm.y - this.pointerY;
        const d = Math.hypot(dx, dy);
        if (d < 46 && d > 2) {
          const push = (1 - d / 46) * 38 * dt;
          sm.x += ((dx / d) * 0.7 - (dy / d) * 0.7) * push;
          sm.y += ((dy / d) * 0.5 + (dx / d) * 0.5) * push;
        }
      }
      if (sm.y < -6) {
        sm.y = 50;
        sm.x = hx + (Math.random() - 0.5) * 18;
      }
      const prog = 1 - Math.max(0, sm.y / 50);
      const alpha = Math.sin(prog * Math.PI) * 0.16;
      const rad = sm.r + prog * 9;
      const sg = ctx.createRadialGradient(sm.x, sm.y, 1, sm.x, sm.y, rad);
      sg.addColorStop(0, `rgba(175, 168, 178, ${alpha})`);
      sg.addColorStop(1, "rgba(120, 115, 125, 0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Baby Momos warming up around the fireplace (using authentic BotEngine)
    for (const bm of this.babyMomos) {
      bm.greetCooldown = Math.max(0, bm.greetCooldown - dt);
      if (bm.happyTimer > 0) {
        bm.happyTimer = Math.max(0, bm.happyTimer - dt);
        if (bm.happyTimer === 0) {
          bm.engine.eyeOverride = null;
          bm.engine.eyeOverrideUntil = 0;
          bm.engine.setState(bm.sleepy ? "sleeping" : "idle");
        }
      }

      const distPtr = this.pointerActive
        ? Math.hypot(this.pointerX - bm.x, this.pointerY - (bm.y - bm.bodySize * 0.5))
        : 999;

      if (distPtr < 26 && bm.hopY === 0 && bm.happyTimer <= 0) {
        // Wake & jump happily when cursor hovers on them (happy eyes only, no green tint/particles)
        bm.sleepy = false;
        bm.hopV = 44;
        bm.happyTimer = 1.1;
        bm.timer = 3.5 + Math.random() * 2.5;
        bm.engine.setState("idle");
        bm.engine.eyeOverride = "happy";
        bm.engine.eyeOverrideUntil = Number.POSITIVE_INFINITY;
      }

      if (distPtr < 58 && !bm.sleepy) {
        bm.engine.tgYaw = Math.max(-1, Math.min(1, (this.pointerX - bm.x) / 28));
        bm.engine.tgPitch = Math.max(-1, Math.min(1, (this.pointerY - (bm.y - bm.bodySize * 0.5)) / 24));
      } else if (!bm.sleepy) {
        // Randomly look here and there (flames, left/right, or up)
        bm.lookTimer -= dt;
        if (bm.lookTimer <= 0) {
          bm.lookTimer = 1.3 + Math.random() * 1.6;
          if (Math.random() < 0.45) {
            bm.lookYaw = bm.x < hx ? 0.65 : -0.65;
            bm.lookPitch = -0.25;
          } else {
            bm.lookYaw = (Math.random() - 0.5) * 1.7;
            bm.lookPitch = (Math.random() - 0.5) * 0.7;
          }
        }
        bm.engine.tgYaw = bm.lookYaw;
        bm.engine.tgPitch = bm.lookPitch;
      }

      bm.timer -= dt;
      if (bm.timer <= 0) {
        if (bm.sleepy) {
          // Wake up and wander to a random spot on the floor
          bm.sleepy = false;
          bm.engine.setState("idle");
          bm.targetX = 142 + Math.random() * (w - 74 - 142);
          bm.targetY = 92 + Math.random() * 10;
          bm.timer = 2.8 + Math.random() * 3.2;
          if (bm.hopY === 0) bm.hopV = 30;
        } else if (Math.random() < 0.38) {
          // Randomly curl up to sleep for a while
          bm.sleepy = true;
          bm.engine.setState("sleeping");
          bm.timer = 4.0 + Math.random() * 5.0;
        } else {
          // Pick a new random direction across the whole floor
          bm.targetX = 142 + Math.random() * (w - 74 - 142);
          bm.targetY = 92 + Math.random() * 10;
          bm.timer = 2.4 + Math.random() * 3.0;
          if (bm.hopY === 0 && Math.random() < 0.6) {
            bm.hopV = 30;
          }
        }
      }

      if (!bm.sleepy) {
        const dx = bm.targetX - bm.x;
        const dy = bm.targetY - bm.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1.5) {
          const step = Math.min(dist, 22 * dt);
          bm.x += (dx / dist) * step;
          bm.y += (dy / dist) * step;
        }
        if (bm.hopY > 0 || bm.hopV !== 0) {
          bm.hopY += bm.hopV * dt;
          bm.hopV -= 180 * dt;
          if (bm.hopY <= 0) {
            bm.hopY = 0;
            bm.hopV = 0;
          }
        }
      }

      bm.engine.update(dt);
    }

    // 4b. Sibling reactions: when two awake Baby Momos pass near each other, they pause, look, and hop
    for (let i = 0; i < this.babyMomos.length; i++) {
      const a = this.babyMomos[i];
      if (a.sleepy || a.greetCooldown > 0) continue;
      for (let j = i + 1; j < this.babyMomos.length; j++) {
        const b = this.babyMomos[j];
        if (b.sleepy || b.greetCooldown > 0) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) < 22) {
          a.lookYaw = b.x >= a.x ? 0.7 : -0.7;
          b.lookYaw = a.x >= b.x ? 0.7 : -0.7;
          a.lookPitch = 0;
          b.lookPitch = 0;
          a.lookTimer = 1.2;
          b.lookTimer = 1.2;
          a.timer = Math.max(a.timer, 1.2);
          b.timer = Math.max(b.timer, 1.2);
          if (a.hopY === 0) a.hopV = 34;
          if (b.hopY === 0) b.hopV = 34;
          a.happyTimer = 0.8;
          b.happyTimer = 0.8;
          a.engine.eyeOverride = "happy";
          a.engine.eyeOverrideUntil = Number.POSITIVE_INFINITY;
          b.engine.eyeOverride = "happy";
          b.engine.eyeOverrideUntil = Number.POSITIVE_INFINITY;
          a.greetCooldown = 5.5;
          b.greetCooldown = 5.5;
        }
      }
    }

    // Depth-sort by y so Momos in front naturally overlap ones behind
    const orderedMomos = [...this.babyMomos].sort((a, b) => a.y - b.y);
    for (const bm of orderedMomos) {
      const shScale = Math.max(0.55, 1 - bm.hopY * 0.05);
      ctx.fillStyle = "rgba(3, 3, 5, 0.48)";
      ctx.beginPath();
      ctx.ellipse(bm.x, bm.y + 0.5, bm.bodySize * 0.44 * shScale, bm.bodySize * 0.13 * shScale, 0, 0, Math.PI * 2);
      ctx.fill();

      const boxSize = bm.bodySize / 0.6;
      ctx.save();
      ctx.translate(bm.x - boxSize / 2, bm.y - boxSize * 0.8 - bm.hopY);
      bm.engine.draw(ctx, boxSize, boxSize);
      ctx.restore();
    }

    if (momoPresent) {
      // Watch the flames by default, but glance over at any Baby Momo that hops or greets
      const activeBaby = this.babyMomos.find((bm) => bm.hopY > 1.5 || bm.happyTimer > 0.25);
      const targetX = activeBaby ? activeBaby.x + 12 : hx + 12;
      const targetY = activeBaby ? 42 + (activeBaby.y - activeBaby.bodySize * 0.5) : 42 + (h - 44);
      const k = Math.min(1, dt * 6);
      this.watchX += (targetX - this.watchX) * k;
      this.watchY += (targetY - this.watchY) * k;
    }

    // 6. Warm ember-halo following cursor inside hovered pills
    const pillEls = this.pillsEl.querySelectorAll(".pill");
    while (this.pillStates.length < pillEls.length) {
      this.pillStates.push({ hovered: false, alpha: 0 });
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
      const ps = this.pillStates[i];
      ps.hovered = hov;
      ps.alpha += ((hov ? 1 : 0) - ps.alpha) * Math.min(1, dt * (hov ? 6.5 : 4.2));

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
          const halo = actx.createRadialGradient(localX, localY, 2, localX, localY, 54);
          halo.addColorStop(0, "rgba(255, 168, 72, 0.34)");
          halo.addColorStop(0.55, "rgba(235, 102, 38, 0.14)");
          halo.addColorStop(1, "rgba(235, 102, 38, 0)");
          actx.fillStyle = halo;
          actx.fillRect(0, 0, pwPill, phPill);
          actx.restore();
        }
      } else if (wc) {
        wc.style.opacity = "0";
      }
    }
  }
}
