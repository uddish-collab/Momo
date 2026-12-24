// Games view — Games picker + Star Catcher (Moonlit Mirror Lake & real BotEngine Momos).

import { clear, h } from "./dom";
import type { ViewActions, ViewHost } from "./views";
import { State } from "../core/state";
import { BotEngine, hexToRGB } from "../momo/engine";

const BEST_KEY = "momo.games.starcatch.best.v1";
const STAGE_W = 596;
const STAGE_H = 168;
const WATER_Y = STAGE_H - 32;
const BOT_BOX = 52;

function loadBest(): number {
  try {
    const n = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function saveBest(v: number) {
  try {
    localStorage.setItem(BEST_KEY, String(v));
  } catch {
    // ignore storage errors
  }
}

interface FallingItem {
  kind: "star" | "shoot" | "heart" | "fiery";
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  r: number;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface WaterRipple {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  color: string;
}

interface CloudLobe {
  dx: number;
  dy: number;
  r: number;
  rim: number;
}

const FAR_PEAKS: ReadonlyArray<readonly [number, number]> = [
  [0, 14], [45, 26], [88, 18], [135, 34], [182, 21], [230, 31],
  [280, 16], [335, 29], [388, 19], [442, 36], [492, 22], [545, 28], [596, 15],
];
const MID_PEAKS: ReadonlyArray<readonly [number, number]> = [
  [0, 9], [52, 19], [102, 12], [156, 24], [208, 14], [262, 22],
  [318, 11], [370, 21], [424, 13], [478, 25], [534, 14], [596, 10],
];
const NEAR_PEAKS: ReadonlyArray<readonly [number, number]> = [
  [0, 5], [65, 10], [125, 6], [195, 12], [265, 5], [340, 11],
  [415, 6], [490, 12], [550, 7], [596, 5],
];

export function buildGames(actions: ViewActions): ViewHost {
  let bestScore = loadBest();
  let lastTickMs = 0;
  let inGame = false;

  // Real BotEngine instances: player Momo + angry fiery Momo hazard
  const playerBot = new BotEngine();
  playerBot.isMini = true;
  playerBot.bodyColor = hexToRGB("#F5F6F8");
  playerBot.setState("idle", true);

  const fieryBot = new BotEngine();
  fieryBot.isMini = true;
  fieryBot.bodyColor = hexToRGB("#EF4444");
  fieryBot.setState("idle", true);
  fieryBot.permanentEye = "angry";
  fieryBot.eyeOverride = "angry";
  fieryBot.eyeOverrideUntil = Number.POSITIVE_INFINITY;

  // Picker DOM
  const pickerEl = h("div", { class: "games-picker" });
  function renderPicker() {
    clear(pickerEl);
    const bestText = bestScore > 0 ? `Best: ${bestScore}` : "Ready";
    const starCard = h(
      "button",
      {
        class: "games-pick-card",
        onclick: () => {
          actions.blip();
          enterGame();
        },
      },
      h("div", {
        class: "games-pick-icon",
        style: "color:#F5A524;background:rgba(245,165,36,0.14);border-color:rgba(245,165,36,0.35)",
        text: "★",
      }),
      h(
        "div",
        { class: "games-pick-info" },
        h(
          "div",
          { class: "games-pick-head" },
          h("span", { class: "games-pick-title", text: "Star Catcher" }),
          h("span", { class: "games-card-best", text: bestText }),
        ),
        h("div", { class: "games-pick-desc", text: "Catch stars (+5) & shooting stars (+15), dodge fiery Momos" }),
      ),
    );
    pickerEl.append(starCard);
  }
  renderPicker();

  // Topbar + stage DOM
  const backBtn = h("button", { class: "games-btn", text: "← Games" });
  const titleEl = h("span", { class: "games-stage-title", text: "★ Star Catcher" });
  const streakBadge = h("span", {
    class: "games-pill",
    style: "display:none;color:#7DD3FC;background:rgba(56,189,248,0.16)",
  });
  const scoreBadge = h("span", { class: "games-pill", text: "Score: 0" });
  const bestBadge = h("span", { class: "games-pill dim", text: bestScore > 0 ? `Best: ${bestScore}` : "Best: —" });
  const livesBadge = h("span", { class: "games-pill", style: "color:#F472B6", text: "♥♥♥" });
  const restartBtn = h("button", { class: "games-btn", text: "Restart" });

  const topBar = h(
    "div",
    { class: "games-topbar" },
    backBtn,
    titleEl,
    streakBadge,
    h("div", { class: "grow" }),
    scoreBadge,
    bestBadge,
    livesBadge,
    restartBtn,
  );

  const canvas = h("canvas", { class: "games-canvas" }) as HTMLCanvasElement;
  const overlayEl = h("div", { class: "games-overlay", style: "display:none" });
  const overlayTitle = h("div", { class: "games-overlay-title", text: "Game Over" });
  const overlaySub = h("div", { class: "games-overlay-sub" });
  const playAgainBtn = h("button", { class: "games-primary-btn", text: "Play Again" });
  const exitBtn = h("button", { class: "games-btn", text: "All Games" });
  overlayEl.append(overlayTitle, overlaySub, h("div", { class: "row", style: "gap:8px;margin-top:6px" }, playAgainBtn, exitBtn));

  const stageWrap = h("div", { class: "games-stage-wrap" }, canvas, overlayEl);
  const stageEl = h("div", { class: "games-stage", style: "display:none" }, topBar, stageWrap);
  const root = h("div", { class: "view games" }, h("div", { class: "card games-card" }, pickerEl, stageEl));

  // Scenic sky data
  const bgStars = Array.from({ length: 85 }, (_, i) => ({
    x: Math.random() * STAGE_W,
    y: Math.random() * (WATER_Y - 14),
    r: i % 11 === 0 ? 1.3 : 0.4 + Math.random() * 0.85,
    p: Math.random() * 6.28,
    s: 1.2 + Math.random() * 2.2,
    sparkle: i % 15 === 0,
    tint: i % 5 === 0 ? "#FDE68A" : i % 4 === 0 ? "#C4B5FD" : "#E0F2FE",
  }));

  const clouds: Array<{ x: number; y: number; vx: number; alpha: number; lobes: CloudLobe[] }> = [
    { x: 110, y: 62, vx: 2.8, alpha: 0.78, lobes: [{ dx: -26, dy: 4, r: 14, rim: 0.8 }, { dx: -8, dy: -2, r: 18, rim: 1 }, { dx: 14, dy: 0, r: 16, rim: 0.9 }, { dx: 30, dy: 5, r: 12, rim: 0.7 }] },
    { x: 330, y: 48, vx: 2.1, alpha: 0.72, lobes: [{ dx: -28, dy: 5, r: 13, rim: 0.7 }, { dx: -6, dy: -3, r: 19, rim: 1 }, { dx: 16, dy: -1, r: 15, rim: 0.9 }, { dx: 32, dy: 5, r: 11, rim: 0.6 }] },
    { x: 525, y: 70, vx: 2.5, alpha: 0.68, lobes: [{ dx: -20, dy: 4, r: 12, rim: 0.8 }, { dx: 0, dy: -2, r: 16, rim: 1 }, { dx: 18, dy: 4, r: 12, rim: 0.8 }] },
  ];

  // Game state
  let momoX = STAGE_W / 2;
  let targetX = STAGE_W / 2;
  let prevX = STAGE_W / 2;
  let score = 0;
  let hasScored = false;
  let lives = 3;
  let streak = 0;
  let gameOver = false;
  let countdown = 3.0;
  let spawnT = 0.25;
  let shootT = 3.0;
  let items: FallingItem[] = [];
  let parts: Particle[] = [];
  let pops: Popup[] = [];
  let ripples: WaterRipple[] = [];
  const keys = new Set<string>();

  function updateHud() {
    scoreBadge.textContent = `Score: ${score}`;
    bestBadge.textContent = bestScore > 0 ? `Best: ${bestScore}` : "Best: —";
    livesBadge.textContent = "♥".repeat(lives) + "♡".repeat(Math.max(0, 3 - lives));
    if (streak >= 3) {
      streakBadge.style.display = "inline-block";
      streakBadge.textContent = `★ ${streak}x`;
    } else {
      streakBadge.style.display = "none";
    }
  }

  function resetGame() {
    score = 0;
    hasScored = false;
    lives = 3;
    streak = 0;
    gameOver = false;
    countdown = 3.0;
    spawnT = 0.25;
    shootT = 3.0;
    items = [];
    parts = [];
    pops = [];
    ripples = [];
    momoX = STAGE_W / 2;
    targetX = STAGE_W / 2;
    prevX = STAGE_W / 2;
    playerBot.setState("idle", true);
    overlayEl.style.display = "none";
    State.lastActivity = performance.now();
    updateHud();
    State.notify();
  }

  function enterGame() {
    inGame = true;
    pickerEl.style.display = "none";
    stageEl.style.display = "flex";
    resetGame();
  }

  function exitToPicker() {
    inGame = false;
    gameOver = false;
    overlayEl.style.display = "none";
    stageEl.style.display = "none";
    pickerEl.style.display = "grid";
    renderPicker();
    State.notify();
  }

  function endGame(reason: string) {
    if (gameOver) return;
    gameOver = true;
    playerBot.setState("dizzy", true);
    const isNewBest = score > bestScore;
    if (isNewBest) {
      bestScore = score;
      saveBest(bestScore);
    }
    updateHud();
    overlayTitle.textContent = isNewBest && score > 0 ? "New Best!" : "Game Over";
    overlaySub.textContent = `${reason} · Score: ${score}`;
    overlayEl.style.display = "flex";
  }

  function pop(x: number, y: number, text: string, color: string) {
    pops.push({ x, y, text, color, life: 0 });
  }

  function burst(x: number, y: number, color: string, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const sp = 35 + Math.random() * 85;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.45, color, r: 1.5 + Math.random() * 2 });
    }
  }

  function spawnRipple(x: number, color: string) {
    ripples.push({
      x: Math.max(16, Math.min(STAGE_W - 16, x)),
      y: WATER_Y + 6 + Math.random() * 6,
      age: 0,
      maxAge: 0.9,
      color,
    });
  }

  function traceRidge(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<readonly [number, number]>, baseY: number, scaleY = 1) {
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (const [px, py] of pts) ctx.lineTo(px, baseY - py * scaleY);
    ctx.lineTo(STAGE_W, baseY);
    ctx.closePath();
  }

  function drawGhibliCloudBank(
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
    bodyGrad.addColorStop(0, "rgba(136, 158, 214, 0.92)");
    bodyGrad.addColorStop(0.48, "rgba(74, 88, 146, 0.92)");
    bodyGrad.addColorStop(1, "rgba(28, 34, 68, 0.95)");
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
      const inner = ctx.createRadialGradient(lx + l.r * ux, ly + l.r * uy, l.r * 0.1, lx, ly + l.r * 0.15, l.r);
      inner.addColorStop(0, `rgba(196, 216, 252, ${0.42 * l.rim})`);
      inner.addColorStop(0.55, `rgba(98, 114, 174, ${0.22 * l.rim})`);
      inner.addColorStop(1, "rgba(28, 34, 68, 0)");
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.arc(lx, ly, l.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, color: string, glow: string) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.shadowColor = glow;
    ctx.shadowBlur = 11;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a1 = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const a2 = a1 + Math.PI / 5;
      ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
      ctx.lineTo(Math.cos(a2) * r * 0.44, Math.sin(a2) * r * 0.44);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFieryAura(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
    ctx.save();
    ctx.translate(x, y);
    const aura = ctx.createRadialGradient(0, -2, 4, 0, -2, 26);
    aura.addColorStop(0, "rgba(251, 146, 60, 0.55)");
    aura.addColorStop(0.55, "rgba(239, 68, 68, 0.25)");
    aura.addColorStop(1, "rgba(239, 68, 68, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -2, 26, 0, Math.PI * 2);
    ctx.fill();

    for (let i = -2; i <= 2; i++) {
      const fx = i * 4.2;
      const fh = 9 + Math.sin(t * 14 + i * 1.7) * 3 + (2 - Math.abs(i)) * 2.5;
      ctx.fillStyle = i % 2 === 0 ? "#F97316" : "#EF4444";
      ctx.beginPath();
      ctx.moveTo(fx - 4.5, -6);
      ctx.quadraticCurveTo(fx + Math.sin(t * 12 + i) * 2.5, -6 - fh, fx + 4.5, -6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Controls: Mouse hover + Left/Right Arrow keys only
  canvas.addEventListener("mousemove", (e) => {
    if (!inGame || State.view !== "games" || gameOver) return;
    State.lastActivity = performance.now();
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0) return;
    targetX = Math.max(24, Math.min(STAGE_W - 24, ((e.clientX - r.left) / r.width) * STAGE_W));
  });

  window.addEventListener("keydown", (e) => {
    if (State.mode !== "expanded" || State.view !== "games") return;
    if (inGame && (e.code === "ArrowLeft" || e.code === "ArrowRight")) {
      e.preventDefault();
      keys.add(e.code);
      State.lastActivity = performance.now();
    } else if (e.code === "Escape") {
      if (inGame) exitToPicker();
      else actions.setView("overview");
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  backBtn.addEventListener("click", () => { actions.blip(); exitToPicker(); });
  exitBtn.addEventListener("click", () => { actions.blip(); exitToPicker(); });
  restartBtn.addEventListener("click", () => { actions.blip(); resetGame(); });
  playAgainBtn.addEventListener("click", () => { actions.blip(); resetGame(); });

  return {
    el: root,
    sync() {
      if (State.view !== "games" && inGame) {
        exitToPicker();
      }
      updateHud();
    },
    tick(nowMs: number) {
      if (State.mode !== "expanded" || State.view !== "games" || !inGame) {
        lastTickMs = nowMs;
        return false;
      }
      const dt = lastTickMs ? Math.min(0.05, (nowMs - lastTickMs) / 1000) : 0.016;
      lastTickMs = nowMs;
      if (!gameOver) State.lastActivity = nowMs;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.round(STAGE_W * dpr);
      const ch = Math.round(STAGE_H * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const speedScale = 1 + Math.min(0.6, score * 0.0025);
      const my = WATER_Y - 12;

      if (!gameOver) {
        if (keys.has("ArrowLeft")) targetX = Math.max(24, targetX - 370 * dt);
        if (keys.has("ArrowRight")) targetX = Math.min(STAGE_W - 24, targetX + 370 * dt);
        prevX = momoX;
        momoX += (targetX - momoX) * Math.min(1, dt * 16);

        if (countdown > 0) {
          countdown = Math.max(0, countdown - dt);
        } else {
          spawnT -= dt;
          if (spawnT <= 0) {
            spawnT = Math.max(0.36, 0.62 - score * 0.0006) + Math.random() * 0.25;
            const roll = Math.random();
            const kind = roll < 0.21 ? "fiery" : roll < 0.26 ? "heart" : "star";
            items.push({
              kind,
              x: 26 + Math.random() * (STAGE_W - 52),
              y: -14,
              vx: 0,
              vy: (kind === "fiery" ? 112 : 88 + Math.random() * 35) * speedScale,
              r: kind === "fiery" ? 13 : 9,
              rot: Math.random() * 6,
            });
          }

          shootT -= dt;
          if (shootT <= 0) {
            shootT = 4.0 + Math.random() * 3.0;
            const fromLeft = Math.random() < 0.5;
            items.push({
              kind: "shoot",
              x: fromLeft ? 40 : STAGE_W - 40,
              y: -10,
              vx: (fromLeft ? 1 : -1) * (95 + Math.random() * 45),
              vy: 140 * speedScale,
              r: 9.5,
              rot: 0,
            });
          }

          for (let i = items.length - 1; i >= 0; i--) {
            const it = items[i];
            it.x += it.vx * dt;
            it.y += it.vy * dt;
            it.rot += dt * 2.5;

            if (Math.hypot(it.x - momoX, it.y - my) < 22 + it.r * 0.45) {
              items.splice(i, 1);
              if (it.kind === "fiery") {
                lives--;
                streak = 0;
                playerBot.triggerEmote("annoyed", 0.55);
                pop(it.x, it.y - 8, "-1 ♥", "#F4505E");
                burst(it.x, it.y, "#F97316", 12);
                if (lives <= 0) endGame("Lost all 3 lives");
              } else if (it.kind === "heart") {
                lives = Math.min(3, lives + 1);
                actions.blip();
                playerBot.triggerEmote("love", 0.6);
                pop(it.x, it.y - 8, "+1 ♥", "#F472B6");
                burst(it.x, it.y, "#F472B6", 12);
              } else if (it.kind === "shoot") {
                score += 15;
                hasScored = true;
                streak++;
                actions.blip();
                playerBot.triggerEmote("happy", 0.55);
                pop(it.x, it.y - 8, "+15", "#38BDF8");
                burst(it.x, it.y, "#38BDF8", 14);
              } else {
                score += 5;
                hasScored = true;
                streak++;
                actions.blip();
                playerBot.triggerEmote("happy", 0.4);
                pop(it.x, it.y - 8, "+5", "#FDE047");
                burst(it.x, it.y, "#FDE047", 9);
              }
              updateHud();
              continue;
            }

            if (it.y >= WATER_Y + 4) {
              items.splice(i, 1);
              // Water ripple whenever Momo misses catching an item!
              const rCol =
                it.kind === "star" ? "rgba(253, 224, 71, 0.75)"
                  : it.kind === "shoot" ? "rgba(125, 211, 252, 0.75)"
                  : it.kind === "heart" ? "rgba(244, 114, 182, 0.75)"
                  : "rgba(251, 146, 60, 0.75)";
              spawnRipple(it.x, rCol);

              if (it.kind === "star") {
                streak = 0;
                score = Math.max(0, score - 3);
                pop(Math.max(20, Math.min(STAGE_W - 20, it.x)), WATER_Y - 6, "-3", "#FCA5A5");
                if (hasScored && score <= 0) endGame("Score dropped to 0");
                updateHud();
              }
            }
          }
        }
      }

      const t = nowMs / 1000;
      const mx = 486;
      const moonY = 34;

      // 1. Deep Shinkai night sky
      const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
      sky.addColorStop(0, "#030612");
      sky.addColorStop(0.42, "#091430");
      sky.addColorStop(0.78, "#142754");
      sky.addColorStop(1, "#223D73");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, STAGE_W, WATER_Y);

      const neb = ctx.createRadialGradient(STAGE_W * 0.32, 36, 8, STAGE_W * 0.32, 36, 220);
      neb.addColorStop(0, "rgba(125, 211, 252, 0.12)");
      neb.addColorStop(0.5, "rgba(167, 139, 250, 0.06)");
      neb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, STAGE_W, WATER_Y);

      // 2. Twinkling stars + 4-point sparkles
      for (const s of bgStars) {
        const a = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.s + s.p));
        ctx.globalAlpha = a;
        ctx.fillStyle = s.tint;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
        if (s.sparkle && a > 0.68) {
          ctx.strokeStyle = s.tint;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(s.x - 3.5, s.y);
          ctx.lineTo(s.x + 3.5, s.y);
          ctx.moveTo(s.x, s.y - 3.5);
          ctx.lineTo(s.x, s.y + 3.5);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      // 3. Realistic Moon + atmospheric halo
      const halo = ctx.createRadialGradient(mx, moonY, 8, mx, moonY, 56);
      halo.addColorStop(0, "rgba(254, 249, 195, 0.94)");
      halo.addColorStop(0.24, "rgba(254, 243, 199, 0.26)");
      halo.addColorStop(0.6, "rgba(147, 197, 253, 0.08)");
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, moonY, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FEF9C3";
      ctx.beginPath();
      ctx.arc(mx, moonY, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(180, 170, 130, 0.22)";
      ctx.beginPath();
      ctx.arc(mx - 3, moonY - 2, 3.2, 0, Math.PI * 2);
      ctx.arc(mx + 4, moonY + 3, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // 4. Night-biome sculpted Ghibli clouds
      for (const cl of clouds) {
        cl.x = (cl.x + cl.vx * dt) % (STAGE_W + 160);
        drawGhibliCloudBank(ctx, cl.x - 80, cl.y, cl.lobes, cl.alpha, mx, moonY);
      }

      // 5. Luxurious multi-layer alpine mountains + valley mist
      const farGrad = ctx.createLinearGradient(0, WATER_Y - 38, 0, WATER_Y);
      farGrad.addColorStop(0, "#1D3466");
      farGrad.addColorStop(1, "#0E1C3D");
      ctx.fillStyle = farGrad;
      traceRidge(ctx, FAR_PEAKS, WATER_Y, 1);
      ctx.fill();

      const mist1 = ctx.createLinearGradient(0, WATER_Y - 22, 0, WATER_Y);
      mist1.addColorStop(0, "rgba(147, 197, 253, 0)");
      mist1.addColorStop(1, "rgba(147, 197, 253, 0.14)");
      ctx.fillStyle = mist1;
      ctx.fillRect(0, WATER_Y - 22, STAGE_W, 22);

      const midGrad = ctx.createLinearGradient(0, WATER_Y - 26, 0, WATER_Y);
      midGrad.addColorStop(0, "#12234A");
      midGrad.addColorStop(1, "#09132B");
      ctx.fillStyle = midGrad;
      traceRidge(ctx, MID_PEAKS, WATER_Y, 1);
      ctx.fill();

      ctx.fillStyle = "#050B1C";
      traceRidge(ctx, NEAR_PEAKS, WATER_Y, 1);
      ctx.fill();

      // 6. Calm Mirror Lake floor
      const water = ctx.createLinearGradient(0, WATER_Y, 0, STAGE_H);
      water.addColorStop(0, "#122752");
      water.addColorStop(0.35, "#0B1938");
      water.addColorStop(1, "#030712");
      ctx.fillStyle = water;
      ctx.fillRect(0, WATER_Y, STAGE_W, STAGE_H - WATER_Y);

      // Inverted mountain reflections
      ctx.fillStyle = "rgba(4, 8, 20, 0.55)";
      traceRidge(ctx, FAR_PEAKS, WATER_Y, -0.58);
      ctx.fill();
      ctx.fillStyle = "rgba(3, 6, 15, 0.65)";
      traceRidge(ctx, MID_PEAKS, WATER_Y, -0.55);
      ctx.fill();

      // Realistic Moon Reflection: soft reflected lunar disc + diffused light path + organic glints
      const refGlow = ctx.createRadialGradient(mx, WATER_Y + 12, 2, mx, WATER_Y + 16, 44);
      refGlow.addColorStop(0, "rgba(254, 249, 195, 0.34)");
      refGlow.addColorStop(0.45, "rgba(186, 230, 253, 0.14)");
      refGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = refGlow;
      ctx.fillRect(mx - 48, WATER_Y, 96, STAGE_H - WATER_Y);

      // Reflected blurred lunar orb near waterline
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = "#FEF9C3";
      ctx.beginPath();
      ctx.ellipse(mx, WATER_Y + 9, 11, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Organic shimmering moonlight path tapering downward
      for (let i = 0; i < 14; i++) {
        const ry = WATER_Y + 1.5 + i * 2.1;
        const taper = 1 - i / 16;
        const rx = mx + Math.sin(t * 2.1 + i * 1.7) * (1.5 + i * 0.18);
        const rw = Math.max(1.8, (13 * taper) + Math.sin(t * 2.8 + i * 1.3) * 2.2);
        const alpha = (0.38 * taper) * (0.72 + 0.28 * Math.sin(t * 3.4 + i * 2.1));
        ctx.fillStyle = i % 3 === 0
          ? `rgba(186, 230, 253, ${Math.max(0.03, alpha * 0.8)})`
          : `rgba(254, 249, 195, ${Math.max(0.04, alpha)})`;
        ctx.beginPath();
        ctx.ellipse(rx, ry, rw, 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle shoreline gleam
      ctx.strokeStyle = "rgba(186, 230, 253, 0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, WATER_Y);
      ctx.lineTo(STAGE_W, WATER_Y);
      ctx.stroke();

      // Expanding water ripples when Momo misses catching an item
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.age += dt;
        if (rp.age >= rp.maxAge) {
          ripples.splice(i, 1);
          continue;
        }
        const p = rp.age / rp.maxAge;
        const ease = 1 - Math.pow(1 - p, 2);
        ctx.save();
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = (1 - p) * 0.7;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, 4 + ease * 20, 1.5 + ease * 5.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (p > 0.18) {
          const p2 = (p - 0.18) / 0.82;
          ctx.globalAlpha = (1 - p2) * 0.45;
          ctx.beginPath();
          ctx.ellipse(rp.x, rp.y, 2 + p2 * 14, 1 + p2 * 3.8, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Update fiery BotEngine once per frame (always open angry eyes)
      fieryBot.lookX = 0;
      fieryBot.lookY = 0.6;
      fieryBot.update(dt);

      for (const it of items) {
        if (it.kind === "star") {
          drawStar(ctx, it.x, it.y, it.r, it.rot, "#FDE047", "rgba(253,224,71,0.85)");
        } else if (it.kind === "shoot") {
          const tx = it.x - it.vx * 0.22;
          const ty = it.y - it.vy * 0.22;
          const tg = ctx.createLinearGradient(it.x, it.y, tx, ty);
          tg.addColorStop(0, "rgba(125,211,252,0.95)");
          tg.addColorStop(1, "rgba(125,211,252,0)");
          ctx.strokeStyle = tg;
          ctx.lineWidth = 3.5;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(it.x, it.y);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          drawStar(ctx, it.x, it.y, 10, it.rot * 1.6, "#7DD3FC", "rgba(56,189,248,0.95)");
        } else if (it.kind === "heart") {
          ctx.save();
          ctx.translate(it.x, it.y);
          ctx.shadowColor = "#F472B6";
          ctx.shadowBlur = 8;
          ctx.fillStyle = "#F472B6";
          ctx.font = "16px system-ui";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("♥", 0, 0);
          ctx.restore();
        } else {
          drawFieryAura(ctx, it.x, it.y, t);
          ctx.save();
          ctx.translate(it.x - 20, it.y - 20);
          fieryBot.draw(ctx, 40, 40);
          ctx.restore();
        }
      }

      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        if (p.life >= p.max) {
          parts.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.globalAlpha = 1 - p.life / p.max;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        p.life += dt;
        p.y -= 28 * dt;
        if (p.life >= 0.65) {
          pops.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = 1 - p.life / 0.65;
        ctx.font = "700 11px system-ui";
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x - 10, p.y);
      }
      ctx.globalAlpha = 1;

      if (streak >= 5 && !gameOver) {
        const aura = ctx.createRadialGradient(momoX, my, 8, momoX, my, 28);
        aura.addColorStop(0, "rgba(125,211,252,0.35)");
        aura.addColorStop(1, "rgba(125,211,252,0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(momoX, my, 28, 0, Math.PI * 2);
        ctx.fill();
      }

      // Make Momo's eyes watch the nearest falling star/shooting star (or cursor if sky is empty)
      let watchX = targetX;
      let watchY = my - 60;
      let bestDist = Infinity;
      for (const it of items) {
        if (it.kind === "fiery") continue;
        const d = Math.hypot(it.x - momoX, it.y - my);
        if (d < bestDist) {
          bestDist = d;
          watchX = it.x;
          watchY = it.y;
        }
      }
      const dx = watchX - momoX;
      const dy = watchY - my;
      playerBot.lookX = Math.max(-1, Math.min(1, dx / 90));
      playerBot.lookY = Math.max(-1, Math.min(0.2, dy / 90));
      playerBot.tgTilt = Math.max(-0.2, Math.min(0.2, (momoX - prevX) * 0.025));
      playerBot.update(dt);

      // Inverted Momo reflection on the mirror lake
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.translate(momoX, WATER_Y + 14);
      ctx.scale(1, -0.58);
      ctx.translate(-BOT_BOX / 2, -BOT_BOX / 2);
      playerBot.draw(ctx, BOT_BOX, BOT_BOX);
      ctx.restore();

      // Real Momo standing above the water
      ctx.save();
      ctx.translate(momoX - BOT_BOX / 2, my - BOT_BOX / 2);
      playerBot.draw(ctx, BOT_BOX, BOT_BOX);
      ctx.restore();

      // 3-second head start countdown overlay
      if (countdown > 0 && !gameOver) {
        const n = Math.ceil(countdown);
        const frac = countdown - Math.floor(countdown);
        const scale = 0.88 + frac * 0.28;
        ctx.save();
        ctx.translate(STAGE_W / 2, STAGE_H / 2 - 10);
        ctx.scale(scale, scale);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "700 38px system-ui";
        ctx.shadowColor = "rgba(56, 189, 248, 0.7)";
        ctx.shadowBlur = 16;
        ctx.fillStyle = "#F8FAFC";
        ctx.fillText(String(n), 0, 0);
        ctx.shadowBlur = 0;
        ctx.font = "600 11px system-ui";
        ctx.fillStyle = "#94A3B8";
        ctx.fillText("Get ready!", 0, 28);
        ctx.restore();
      }

      return !gameOver || parts.length > 0 || pops.length > 0 || ripples.length > 0;
    },
  };
}
