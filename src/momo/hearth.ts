// Dark Goth Medieval Castle Hearth biome for the expanded Overview .card —
// Irregular hand-hewn dark Gothic plum-slate stone walls (cached offscreen for 60fps),
// realistic stone pillars & raised shelves with books,
// recessed stone arch fireplace flush with the wall + raised stone hearth step,
// realistic multi-tongue fire + wispy smoke rising out of the firebox,
// single curved tufted wingback armchair on a small oval crimson-gold rug,
// and warm ember-halo pill hover.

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

const SIM_W = 620;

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

    // Deep dark plum-charcoal mortar base
    const wg = ctx.createLinearGradient(0, 0, 0, h - 20);
    wg.addColorStop(0, "#0a070c");
    wg.addColorStop(1, "#161019");
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, w, h - 20);

    // Irregular hand-hewn dark Gothic plum-slate stone blocks
    let y = 0;
    while (y < h - 22) {
      const rh = 11 + Math.floor(r() * 7);
      let x = -10;
      while (x < w) {
        const rw = 24 + Math.floor(r() * 26);
        const dist = Math.hypot(x + rw * 0.5 - hx, y + rh * 0.5 - 66);
        const warm = Math.max(0, 1 - dist / 245);
        const s = 0.78 + r() * 0.34;
        const cr = Math.round((27 + 46 * warm) * s);
        const cg = Math.round((19 + 20 * warm) * s);
        const cb = Math.round((31 + 14 * warm) * s);
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, 0.90)`;
        ctx.beginPath();
        ctx.roundRect(x + 1, y + 1, rw - 2, rh - 2, 2.5);
        ctx.fill();
        x += rw;
      }
      y += rh;
    }

    // Realistic little Gothic stone pillars around the hall (with carved capitals & bases)
    for (const px of [108, 344, 512]) {
      const colG = ctx.createLinearGradient(px - 8, 0, px + 8, 0);
      colG.addColorStop(0, "#100c14");
      colG.addColorStop(0.42, "#2a2232");
      colG.addColorStop(0.82, "#1c1622");
      colG.addColorStop(1, "#0b080e");
      ctx.fillStyle = colG;
      ctx.fillRect(px - 8, 0, 16, h - 22);

      // Carved capital & stepped plinth base
      ctx.fillStyle = "#32283c";
      ctx.fillRect(px - 11, 0, 22, 7);
      ctx.fillStyle = "#221b29";
      ctx.fillRect(px - 9.5, 7, 19, 3);
      ctx.fillStyle = "#2b2234";
      ctx.fillRect(px - 11, h - 28, 22, 6);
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

    // Dark stone/timber floor
    const fg = ctx.createLinearGradient(0, h - 22, 0, h);
    fg.addColorStop(0, "#120f12");
    fg.addColorStop(1, "#070608");
    ctx.fillStyle = fg;
    ctx.fillRect(0, h - 22, w, 22);

    // Small oval crimson-gold rug tucked cleanly beneath the hearth & armchairs
    const rg = ctx.createRadialGradient(hx, h - 10, 10, hx, h - 10, 118);
    rg.addColorStop(0, "#59181e");
    rg.addColorStop(0.75, "#3b0e13");
    rg.addColorStop(1, "#26080b");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(hx, h - 10, 118, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(198, 152, 74, 0.42)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(hx, h - 10, 112, 7.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle dark gothic vignette framing outer edges
    const vig = ctx.createRadialGradient(hx, h * 0.54, 155, hx, h * 0.5, w * 0.56);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(4, 4, 7, 0.72)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    this.wallCache = off;
    this.cacheW = w;
    this.cacheH = h;
  }

  private drawFireplace(ctx: CanvasRenderingContext2D, cx: number, h: number, t: number) {
    // Recessed stone surround matching the hand-hewn wall
    ctx.fillStyle = "rgba(26, 28, 38, 0.55)";
    ctx.beginPath();
    ctx.moveTo(cx - 50, h - 22);
    ctx.lineTo(cx - 46, 20);
    ctx.lineTo(cx + 46, 20);
    ctx.lineTo(cx + 50, h - 22);
    ctx.closePath();
    ctx.fill();

    // Raised stone hearth step/plinth at base
    ctx.fillStyle = "#222533";
    ctx.beginPath();
    ctx.roundRect(cx - 58, h - 26, 116, 8, 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 175, 105, 0.18)";
    ctx.fillRect(cx - 57, h - 26, 114, 1.2);

    // Carved stone mantel ledge
    ctx.fillStyle = "#2b2f40";
    ctx.beginPath();
    ctx.roundRect(cx - 54, 42, 108, 5, 1.5);
    ctx.fill();

    // Recessed Gothic pointed-arch firebox
    ctx.fillStyle = "#060303";
    ctx.beginPath();
    ctx.moveTo(cx - 34, h - 25);
    ctx.lineTo(cx - 34, 60);
    ctx.quadraticCurveTo(cx - 32, 50, cx, 48);
    ctx.quadraticCurveTo(cx + 32, 50, cx + 34, 60);
    ctx.lineTo(cx + 34, h - 25);
    ctx.closePath();
    ctx.fill();

    // Warm bounce glow inside the firebox
    const ig = ctx.createRadialGradient(cx, h - 32, 3, cx, h - 36, 36);
    ig.addColorStop(0, "rgba(255, 165, 58, 0.85)");
    ig.addColorStop(0.55, "rgba(205, 68, 18, 0.40)");
    ig.addColorStop(1, "rgba(30, 8, 4, 0)");
    ctx.fillStyle = ig;
    ctx.fillRect(cx - 34, 48, 68, h - 73);

    // Iron grate & glowing coal bed
    ctx.fillStyle = "#0f0908";
    ctx.fillRect(cx - 22, h - 29, 44, 3);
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

    if (momoPresent) {
      // Offset into island coordinates (overviewCard sits at left: 12, top: 42)
      // and aim at the flames in the fireplace without clamping lookY straight down.
      this.watchX = hx + 12;
      this.watchY = 42 + (h - 44);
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
