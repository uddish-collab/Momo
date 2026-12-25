// Games view — Games picker + Star Catcher (1) + Fruit Slasher (2) + Brick Breaker (3).

import { clear, h, svg } from "./dom";
import { ICONS } from "./icons";
import type { ViewActions, ViewHost } from "./views";
import { State } from "../core/state";
import { Sound } from "../core/sound";
import { BotEngine, hexToRGB } from "../momo/engine";

type GameId = "starcatch" | "fruitslasher" | "brickbreaker" | "momogalaga" | "g2048";

const BEST_STORAGE_KEY = "momo.games.best.v1";
const LEGACY_STAR_KEY = "momo.games.starcatch.best.v1";
const OUTFIT_UNLOCK_KEY = "momo.games.unlockedOutfit.v1";
const STAGE_W = 596;
const STAGE_H = 208;
const WATER_Y = STAGE_H - 36;
const BOT_BOX = 52;

type BestScores = Partial<Record<GameId, number>>;

function loadAllBest(): BestScores {
  try {
    const raw = localStorage.getItem(BEST_STORAGE_KEY);
    const parsed: BestScores = raw ? (JSON.parse(raw) as BestScores) : {};
    if (parsed.starcatch == null) {
      const legacy = Number(localStorage.getItem(LEGACY_STAR_KEY));
      if (Number.isFinite(legacy) && legacy > 0) parsed.starcatch = legacy;
    }
    return parsed;
  } catch {
    return {};
  }
}

function saveBest(id: GameId, score: number) {
  try {
    const all = loadAllBest();
    all[id] = score;
    localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

function unlockVictoryOutfit() {
  try {
    localStorage.setItem(OUTFIT_UNLOCK_KEY, "1");
  } catch {
    // ignore storage errors
  }
}

// ── Realistic 3D SVG Hearts ──────────────────────────────────────────────────

function renderHearts(container: HTMLElement, lives: number, total = 3) {
  clear(container);
  const NS = "http://www.w3.org/2000/svg";
  for (let i = 0; i < total; i++) {
    const lost = i >= lives;
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", lost ? "games-heart lost" : "games-heart");

    const defs = document.createElementNS(NS, "defs");
    const grad = document.createElementNS(NS, "radialGradient");
    const gid = `momo-hg-${i}`;
    grad.setAttribute("id", gid);
    grad.setAttribute("cx", "35%");
    grad.setAttribute("cy", "30%");
    grad.setAttribute("r", "70%");

    for (const [offset, color] of [
      ["0%", "#FF9AA2"],
      ["42%", "#F43F5E"],
      ["100%", "#9F1239"],
    ] as const) {
      const stop = document.createElementNS(NS, "stop");
      stop.setAttribute("offset", offset);
      stop.setAttribute("stop-color", color);
      grad.append(stop);
    }
    defs.append(grad);

    const path = document.createElementNS(NS, "path");
    path.setAttribute("fill", `url(#${gid})`);
    path.setAttribute(
      "d",
      "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
    );

    const shine = document.createElementNS(NS, "ellipse");
    shine.setAttribute("cx", "8.2");
    shine.setAttribute("cy", "7.3");
    shine.setAttribute("rx", "2.1");
    shine.setAttribute("ry", "1.1");
    shine.setAttribute("transform", "rotate(-30 8.2 7.3)");
    shine.setAttribute("fill", "rgba(255,255,255,0.55)");

    s.append(defs, path, shine);
    container.append(s);
  }
}

// ── Shared & Star Catcher types ──────────────────────────────────────────────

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

// ── Fruit Slasher types ──────────────────────────────────────────────────────

type SlashFruitKind =
  | "watermelon" | "apple" | "orange" | "strawberry" | "kiwi" | "banana"
  | "freeze" | "frenzy" | "double" | "minimomo";

const NORMAL_FRUITS = ["watermelon", "apple", "orange", "strawberry", "kiwi", "banana"] as const;
const POWER_BANANAS = ["freeze", "frenzy", "double"] as const;
const BABY_MOMO_HEX = ["#e08438", "#ebd4b0", "#6ba3d6", "#a78bd6", "#e07b8a", "#7ec49e", "#ebb47a"];

const JUICE_COLORS: Record<Exclude<SlashFruitKind, "minimomo">, string> = {
  watermelon: "#F87171",
  apple: "#FDE68A",
  orange: "#FB923C",
  strawberry: "#FB7185",
  kiwi: "#A3E635",
  banana: "#FEF08A",
  freeze: "#7DD3FC",
  frenzy: "#FB923C",
  double: "#FDE047",
};

interface LaunchedFruit {
  kind: SlashFruitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vr: number;
  momoIdx: number;
  fromFrenzy: boolean;
}

interface SlicedHalf {
  kind: Exclude<SlashFruitKind, "minimomo">;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  side: -1 | 1;
  rot: number;
}

interface JuiceSplatter {
  x: number;
  y: number;
  r: number;
  color: string;
  life: number;
  max: number;
  blobs: Array<{ dx: number; dy: number; r: number }>;
}

// ── Brick Breaker types (5 Color Levels: Black -> Red) ───────────────────────

interface BrickLevel {
  name: string;
  accent: string;
  skyTop: string;
  skyBot: string;
  glow: string;
  rows: [string, string, string, string];
}

const BRICK_LEVELS: BrickLevel[] = [
  { name: "Obsidian", accent: "#94A3B8", skyTop: "#06070A", skyBot: "#151821", glow: "rgba(148,163,184,0.14)", rows: ["#475569", "#334155", "#1E293B", "#64748B"] },
  { name: "Emerald",  accent: "#34D399", skyTop: "#04120D", skyBot: "#0D2B20", glow: "rgba(52,211,153,0.15)", rows: ["#10B981", "#34D399", "#059669", "#6EE7B7"] },
  { name: "Sapphire", accent: "#38BDF8", skyTop: "#040B1A", skyBot: "#0E224A", glow: "rgba(56,189,248,0.16)", rows: ["#2563EB", "#38BDF8", "#60A5FA", "#818CF8"] },
  { name: "Amethyst", accent: "#C084FC", skyTop: "#0E071B", skyBot: "#24113D", glow: "rgba(192,132,252,0.16)", rows: ["#9333EA", "#A855F7", "#C084FC", "#E879F9"] },
  { name: "Crimson",  accent: "#F43F5E", skyTop: "#140509", skyBot: "#360D16", glow: "rgba(244,63,94,0.18)", rows: ["#BE123C", "#E11D48", "#F43F5E", "#FB7185"] },
];

type BrickBuffKind = "multi" | "wide" | "fire" | "slow" | "heart";

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  color: string;
  flash: number;
}

interface MomoBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  spin: number;
  botIdx: number; // -1 = main playerBot, >=0 = babyBots[idx]
  trail: Array<{ x: number; y: number }>;
}

interface FallingBuff {
  x: number;
  y: number;
  vy: number;
  age: number;
  kind: BrickBuffKind;
}

interface BrickShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  s: number;
  rot: number;
  vr: number;
  life: number;
  max: number;
  color: string;
}

interface FireworkRocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fuse: number;
  pal: [string, string];
}

interface FireworkSpark {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  col: string;
  r: number;
}

const FW_PALETTES: Array<[string, string]> = [
  ["#FEF08A", "#FB923C"],
  ["#BAE6FD", "#38BDF8"],
  ["#FBCFE8", "#F472B6"],
  ["#DDD6FE", "#A78BFA"],
  ["#A7F3D0", "#34D399"],
];

export function buildGames(actions: ViewActions): ViewHost {
  let bestScores = loadAllBest();
  let lastTickMs = 0;
  let activeGame: GameId | null = null;

  // Real BotEngine instances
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

  const babyBots = BABY_MOMO_HEX.map((hex) => {
    const bot = new BotEngine();
    bot.isMini = true;
    bot.bodyColor = hexToRGB(hex);
    bot.setState("idle", true);
    return bot;
  });

  // Fanned 5-Card Picker DOM (real main BotEngine Momo + per-card ~1.3s hover animations)
  const pickerEl = h("div", { class: "games-picker" });
  const PICKER_BRICK_COLS = ["#b8685c", "#c49358", "#7f9a72", "#64859c"];
  interface PickerBrick { x: number; y: number; w: number; h: number; c: string; alive: boolean; flash: number }
  interface PickerDrop { x: number; y: number; vx: number; vy: number; r: number; drip: boolean }
  interface PickerCard {
    id: GameId;
    title: string;
    ctx: CanvasRenderingContext2D;
    bot: BotEngine;
    t: number;
    hot: boolean;
    drops: PickerDrop[];
    bricks: PickerBrick[];
  }
  function makePickerBricks(): PickerBrick[] {
    const list: PickerBrick[] = [];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        if (row === 3 && col === 2) continue;
        list.push({ x: 14 + col * 21, y: 14 + row * 13, w: 19, h: 10, c: PICKER_BRICK_COLS[row], alive: true, flash: 0 });
      }
    }
    return list;
  }
  function makePickerSplash(cx: number, cy: number): PickerDrop[] {
    const drops: PickerDrop[] = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const sp = 28 + Math.random() * 58;
      drops.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 18, r: 1.3 + Math.random() * 2.8, drip: Math.random() < 0.45 });
    }
    return drops;
  }
  let pickerCards: PickerCard[] = [];

  function renderPicker() {
    clear(pickerEl);
    const defs: Array<[GameId, string]> = [
      ["starcatch", "Star Catcher"],
      ["fruitslasher", "Fruit Slasher"],
      ["brickbreaker", "Brick Breaker"],
      ["momogalaga", "Momo Galaga"],
      ["g2048", "2048"],
    ];
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    pickerCards = defs.map(([id, title], i) => {
      const k = i - 2;
      const cv = h("canvas") as HTMLCanvasElement;
      cv.width = Math.round(110 * dpr);
      cv.height = Math.round(142 * dpr);
      const ctx = cv.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const bot = new BotEngine();
      bot.isMini = false;
      bot.setState("idle", true);

      const card: PickerCard = { id, title, ctx, bot, t: 0, hot: false, drops: [], bricks: makePickerBricks() };
      const setHot = (v: boolean) => {
        card.hot = v;
        card.t = 0;
        if (id === "fruitslasher") card.drops = v ? makePickerSplash(55, 48) : [];
        if (id === "brickbreaker") card.bricks = makePickerBricks();
        card.bot.eyeOverride = v ? "happy" : null;
        card.bot.eyeOverrideUntil = v ? Number.POSITIVE_INFINITY : 0;
        if (v) Sound.play("hover");
      };

      const btn = h(
        "button",
        {
          class: "games-slot",
          style: `--x:${k * 109}px;--y:${k * k * 3.5}px;--a:${k * 4.5}deg;--z:${i + 1}`,
          onclick: () => { actions.blip(); enterGame(id); },
          onmouseenter: () => setHot(true),
          onmouseleave: () => setHot(false),
          onfocus: () => setHot(true),
          onblur: () => setHot(false),
        },
        h("div", { class: "games-face" }, cv, h("span", { text: title })),
      );
      pickerEl.append(btn);
      return card;
    });
  }
  renderPicker();

  // Minimal island-matching Topbar + Stage DOM
  const backBtn = h("button", { class: "games-icon-btn", title: "All Games" }, svg(ICONS.chevronLeft, 13, { stroke: 2 }));
  const titleEl = h("span", { class: "games-stage-title" });
  const levelEl = h("span", { class: "games-level-title", style: "display:none" });
  const fxPill1 = h("span", { class: "games-fx-pill", style: "display:none" });
  const fxPill2 = h("span", { class: "games-fx-pill", style: "display:none" });
  const fxPill3 = h("span", { class: "games-fx-pill", style: "display:none" });
  const fxPill4 = h("span", { class: "games-fx-pill", style: "display:none" });

  const scoreEl = h("span", { class: "games-score", text: "0" });
  const bestEl = h("span", { class: "games-best", text: "Best —" });
  const heartsEl = h("div", { class: "games-hearts" });
  const restartBtn = h("button", { class: "games-icon-btn", title: "Restart" }, svg(ICONS.arrowClockwise, 13, { stroke: 2 }));

  const topBar = h(
    "div",
    { class: "games-topbar" },
    backBtn,
    titleEl,
    fxPill1,
    fxPill2,
    fxPill3,
    fxPill4,
    levelEl,
    h("div", { class: "grow" }),
    scoreEl,
    bestEl,
    heartsEl,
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

  // Shared scenic sky data (used in Star Catcher + Victory Screen)
  const bgStars = Array.from({ length: 92 }, (_, i) => ({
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

  // Shared game state
  let score = 0;
  let lives = 3;
  let lastHearts = -1;
  let gameOver = false;
  let victory = false;
  let countdown = 3.0;
  let lastCountdownNum = 0;
  let parts: Particle[] = [];
  let pops: Popup[] = [];
  const keys = new Set<string>();

  // Star Catcher state
  let momoX = STAGE_W / 2;
  let targetX = STAGE_W / 2;
  let prevX = STAGE_W / 2;
  let hasScored = false;
  let streak = 0;
  let spawnT = 0.25;
  let shootT = 3.0;
  let items: FallingItem[] = [];
  let ripples: WaterRipple[] = [];

  // Fruit Slasher state
  let fsWaveT = 0.35;
  let fsFruits: LaunchedFruit[] = [];
  let fsHalves: SlicedHalf[] = [];
  let fsSplatters: JuiceSplatter[] = [];
  let fsTrail: Array<{ x: number; y: number; life: number }> = [];
  let fsCombo = 0;
  let fsComboT = 0;
  let fsBlitz = 0;
  let fsBlitzT = 0;
  let fsFreezeT = 0;
  let fsFrenzyT = 0;
  let fsFrenzySpawnT = 0;
  let fsDoubleT = 0;
  let fsFlash = 0;

  // Brick Breaker state
  let bbLevel = 0;
  let bbPadX = STAGE_W / 2;
  let bbTargetPadX = STAGE_W / 2;
  let bbPrevPadX = STAGE_W / 2;
  let bbWideT = 0;
  let bbFireT = 0;
  let bbSlowT = 0;
  let bbShakeT = 0;
  let bbBricks: Brick[] = [];
  let bbMomos: MomoBall[] = [];
  let bbBuffs: FallingBuff[] = [];
  let bbShards: BrickShard[] = [];
  let fwRockets: FireworkRocket[] = [];
  let fwSparks: FireworkSpark[] = [];
  let fwFlashes: Array<{ x: number; y: number; col: string; a: number }> = [];
  let fwSpawnT = 0.1;

  // Momo Galaga state
  interface GalagaEnemy {
    id: number;
    baseX: number;
    baseY: number;
    x: number;
    y: number;
    kind: 0 | 1 | 2;
    hp: number;
    hitOnce: boolean;
    col: string;
    phase: number;
    enterT: number;
    enterDelay: number;
    enterSide: -1 | 1;
    heading: number;
    state: "entering" | "grid" | "diving" | "beam" | "challenge";
    diveT: number;
    diveStartX: number;
    diveStartY: number;
    diveDir: -1 | 1;
    shotFired: boolean;
    beamT: number;
    hasCaptured: boolean;
  }
  interface GalagaBuff {
    x: number;
    y: number;
    vy: number;
    age: number;
    kind: "dual" | "rapid" | "heart";
  }
  const GALAGA_PALETTES: Array<[string, string, string]> = [
    ["#22C55E", "#F43F5E", "#FACC15"],
    ["#38BDF8", "#818CF8", "#E879F9"],
    ["#FB923C", "#EF4444", "#FBBF24"],
    ["#4ADE80", "#22D3EE", "#A3E635"],
    ["#F472B6", "#C084FC", "#7DD3FC"],
  ];
  const galagaStars = Array.from({ length: 90 }, (_, i) => {
    const layer = i % 3;
    return {
      x: Math.random() * STAGE_W,
      y: Math.random() * STAGE_H,
      vy: layer === 0 ? 10 : layer === 1 ? 20 : 34,
      r: layer === 0 ? 0.9 : layer === 1 ? 1.2 : 1.6,
      col: ["#EF4444", "#38BDF8", "#FDE047", "#FFFFFF"][i % 4],
      p: Math.random() * 6.28,
    };
  });
  let mgWave = 1;
  let mgShipX = STAGE_W / 2;
  let mgTargetX = STAGE_W / 2;
  let mgPrevX = STAGE_W / 2;
  let mgFireT = 0;
  let mgEnemyFireT = 0.9;
  let mgDualT = 0;
  let mgDualPermanent = false;
  let mgCaptured = false;
  let mgRapidT = 0;
  let mgInvulnT = 0;
  let mgLasers: Array<{ x: number; y: number; vx: number; vy: number }> = [];
  let mgELasers: Array<{ x: number; y: number; vx: number; vy: number }> = [];
  let mgEnemies: GalagaEnemy[] = [];
  let mgBuffs: GalagaBuff[] = [];
  let mgWaves: Array<{ x: number; y: number; age: number; col: string }> = [];

  // ── 2048 state ─────────────────────────────────────────────────────────────
  interface Tile2048 {
    r: number;
    c: number;
    v: number;
    born?: number;
    pop?: number;
    from?: [number, number];
    old?: number;
    merged?: boolean;
  }
  const COL_2048: Record<number, string> = {
    2: "#32333a", 4: "#433d39", 8: "#6e4c37", 16: "#885538",
    32: "#9b5141", 64: "#ab4844", 128: "#98793f", 256: "#aa893f",
    512: "#bb9642", 1024: "#cca548", 2048: "#e5bb58",
  };
  const B2048_S = 196;
  const B2048_G = 5;
  const B2048_T = (B2048_S - B2048_G * 5) / 4;
  const B2048_OX = (STAGE_W - B2048_S) / 2;
  const B2048_OY = 5;
  let g2048Tiles: Tile2048[] = [];
  let g2048Anim: { t: number; ghosts: Tile2048[] } | null = null;
  let g2048Won = false;
  let g2048Mood = 0;
  let g2048SwipeStart: [number, number] | null = null;
  const g2048Bot = new BotEngine();
  g2048Bot.isMini = false;
  g2048Bot.setState("idle", true);

  function tileAt2048(r: number, c: number) {
    return g2048Tiles.find((q) => q.r === r && q.c === c);
  }
  function spawn2048() {
    const free: Array<[number, number]> = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!tileAt2048(r, c)) free.push([r, c]);
    if (!free.length) return;
    const [r, c] = free[Math.floor(Math.random() * free.length)];
    g2048Tiles.push({ r, c, v: Math.random() < 0.9 ? 2 : 4, born: performance.now() });
  }
  function canMove2048() {
    if (g2048Tiles.length < 16) return true;
    return g2048Tiles.some((q) => {
      const right = q.c + 1 < 4 ? tileAt2048(q.r, q.c + 1) : undefined;
      const down = q.r + 1 < 4 ? tileAt2048(q.r + 1, q.c) : undefined;
      return (right && right.v === q.v) || (down && down.v === q.v);
    });
  }
  function move2048(dr: number, dc: number) {
    if (activeGame !== "g2048" || countdown > 0 || gameOver || g2048Anim || overlayEl.style.display === "flex") return;
    const next: Tile2048[] = [];
    const ghosts: Tile2048[] = [];
    let moved = false;
    let gain = 0;
    let top = 0;
    for (let line = 0; line < 4; line++) {
      const cell = (i: number): [number, number] => (dc ? [line, dc > 0 ? 3 - i : i] : [dr > 0 ? 3 - i : i, line]);
      let n = 0;
      let last: Tile2048 | null = null;
      for (let i = 0; i < 4; i++) {
        const [cr, cc] = cell(i);
        const q = tileAt2048(cr, cc);
        if (!q) continue;
        if (last && !last.merged && last.v === q.v) {
          ghosts.push({ ...q, from: [q.r, q.c], r: last.r, c: last.c });
          last.v *= 2;
          last.merged = true;
          gain += last.v;
          top = Math.max(top, last.v);
          moved = true;
        } else {
          const [nr, nc] = cell(n++);
          if (nr !== q.r || nc !== q.c) moved = true;
          last = { r: nr, c: nc, v: q.v, from: [q.r, q.c], old: q.v };
          next.push(last);
        }
      }
    }
    if (!moved) return;
    g2048Tiles = next;
    g2048Anim = { t: performance.now(), ghosts };
    score += gain;
    if (score > (bestScores.g2048 ?? 0)) {
      bestScores.g2048 = score;
      saveBest("g2048", score);
    }
    updateHud();
    Sound.playGameSfx("slide");
    if (gain > 0) {
      Sound.playGameSfx("merge");
      pops.push({ x: B2048_OX + B2048_S + 28, y: 46, text: `+${gain}`, color: "#e3b566", life: 0 });
      if (top >= 64) {
        g2048Bot.eyeOverride = "happy";
        g2048Bot.eyeOverrideUntil = Number.POSITIVE_INFINITY;
        g2048Mood = 1.4;
      }
    }
    window.setTimeout(() => {
      if (!g2048Anim || activeGame !== "g2048") return;
      g2048Anim = null;
      const now = performance.now();
      for (const q of g2048Tiles) {
        if (q.merged) q.pop = now;
        delete q.from;
        delete q.merged;
      }
      spawn2048();
      if (!g2048Won && g2048Tiles.some((q) => q.v >= 2048)) {
        g2048Won = true;
        Sound.playGameSfx("victory");
        updateHud();
        overlayTitle.textContent = "You made 2048!";
        overlaySub.textContent = `Score: ${score}`;
        playAgainBtn.textContent = "Keep Going";
        overlayEl.style.display = "flex";
      } else if (!canMove2048()) {
        gameOver = true;
        g2048Mood = 99;
        g2048Bot.setState("dizzy", true);
        Sound.playGameSfx("gameover");
        const isBest = score > 0 && score >= (bestScores.g2048 ?? 0);
        overlayTitle.textContent = isBest ? "New Best!" : "Game Over";
        overlaySub.textContent = `No moves left · Score: ${score}`;
        playAgainBtn.textContent = "Play Again";
        overlayEl.style.display = "flex";
      }
    }, 110);
  }

  function isGalagaChallenging(s: number) {
    return s >= 3 && (s - 3) % 4 === 0;
  }

  function setPill(el: HTMLElement, show: boolean, text = "", style = "") {
    el.style.display = show ? "inline-block" : "none";
    if (show) {
      el.textContent = text;
      if (style) el.setAttribute("style", `display:inline-block;${style}`);
    }
  }

  function updateHud() {
    if (!activeGame) return;
    const best = bestScores[activeGame] ?? 0;
    scoreEl.textContent = String(score);
    bestEl.textContent = best > 0 ? `Best ${best}` : "Best —";
    heartsEl.style.display = activeGame === "g2048" ? "none" : "flex";
    if (activeGame !== "g2048" && lives !== lastHearts) {
      lastHearts = lives;
      renderHearts(heartsEl, lives, 3);
    }

    if (activeGame === "starcatch") {
      levelEl.style.display = "none";
      setPill(fxPill1, streak >= 3, `★ ${streak}x`, "color:#7DD3FC;background:rgba(56,189,248,0.16)");
      setPill(fxPill2, false);
      setPill(fxPill3, false);
      setPill(fxPill4, false);
    } else if (activeGame === "fruitslasher") {
      levelEl.style.display = "none";
      setPill(fxPill1, fsFreezeT > 0, "❄ FREEZE", "color:#BAE6FD;background:rgba(56,189,248,0.2)");
      setPill(fxPill2, fsFrenzyT > 0, "🔥 FRENZY", "color:#FED7AA;background:rgba(249,115,22,0.22)");
      setPill(fxPill3, fsDoubleT > 0, "2× SCORE", "color:#FDE047;background:rgba(234,179,8,0.2)");
      setPill(fxPill4, false);
    } else if (activeGame === "brickbreaker") {
      const lv = BRICK_LEVELS[bbLevel];
      levelEl.style.display = "inline-block";
      levelEl.textContent = `${bbLevel + 1} · ${lv.name}`;
      levelEl.style.color = lv.accent;
      setPill(fxPill1, bbWideT > 0, "↔ WIDE", "color:#4ADE80;background:rgba(74,222,128,0.18)");
      setPill(fxPill2, bbFireT > 0, "🔥 FIERY", "color:#FB923C;background:rgba(249,115,22,0.2)");
      setPill(fxPill3, bbSlowT > 0, "❄ SLOW", "color:#BAE6FD;background:rgba(56,189,248,0.2)");
      setPill(fxPill4, false);
    } else if (activeGame === "g2048") {
      levelEl.style.display = "inline-block";
      levelEl.textContent = g2048Won ? "2048 Reached!" : "Reach 2048";
      levelEl.style.color = "#E3B566";
      setPill(fxPill1, false);
      setPill(fxPill2, false);
      setPill(fxPill3, false);
      setPill(fxPill4, false);
    } else {
      const pal = GALAGA_PALETTES[(mgWave - 1) % GALAGA_PALETTES.length];
      levelEl.style.display = "inline-block";
      levelEl.textContent = isGalagaChallenging(mgWave) ? `Challenging ${mgWave}` : `Stage ${mgWave}`;
      levelEl.style.color = isGalagaChallenging(mgWave) ? "#FACC15" : pal[0];
      setPill(fxPill1, mgDualT > 0 || mgDualPermanent, "DUAL FIGHTER", "color:#FDE047;background:rgba(234,179,8,0.2)");
      setPill(fxPill2, mgRapidT > 0, "RAPID", "color:#4ADE80;background:rgba(74,222,128,0.18)");
      setPill(fxPill3, false);
      setPill(fxPill4, false);
    }
  }

  function buildBrickLevel() {
    bbBricks = [];
    const lv = BRICK_LEVELS[bbLevel];
    const cols = 10;
    const bw = 50;
    const bh = 12;
    const gap = 5;
    const startX = (STAGE_W - (cols * bw + (cols - 1) * gap)) / 2;
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < cols; col++) {
        if (bbLevel === 1 && r === 3 && (col < 2 || col > 7)) continue;
        if (bbLevel === 2 && (r + col) % 2 === 1 && r === 3) continue;
        const hp = (r === 0 && bbLevel >= 2) || (bbLevel === 4 && r <= 1) ? 2 : 1;
        bbBricks.push({
          x: startX + col * (bw + gap),
          y: 16 + r * (bh + 5),
          w: bw,
          h: bh,
          hp,
          maxHp: hp,
          color: lv.rows[r],
          flash: 0,
        });
      }
    }
  }

  function spawnGalagaWave() {
    mgEnemies = [];
    const challenge = isGalagaChallenging(mgWave);
    const pal = GALAGA_PALETTES[(mgWave - 1) % GALAGA_PALETTES.length];
    const cols = 10;
    const startX = (STAGE_W - (cols - 1) * 38) / 2;
    let idx = 0;
    for (let r = 0; r < 5; r++) {
      for (let col = 0; col < cols; col++) {
        if (r === 0 && (col < 3 || col > 6)) continue;
        if (r === 1 && (col < 1 || col > 8)) continue;
        const kind: 0 | 1 | 2 = r === 0 ? 2 : r <= 2 ? 1 : 0;
        const side: -1 | 1 = col < 5 ? -1 : 1;
        const squad = Math.floor(idx / 8);
        mgEnemies.push({
          id: idx + 1,
          baseX: startX + col * 38,
          baseY: 20 + r * 17,
          x: STAGE_W / 2 + side * 260,
          y: -25,
          kind,
          hp: kind === 2 ? 2 : 1,
          hitOnce: false,
          col: pal[kind === 2 ? 0 : kind === 1 ? 1 : 2],
          phase: col * 0.4 + r,
          enterT: 0,
          enterDelay: squad * 0.65 + (idx % 8) * 0.08,
          enterSide: side,
          heading: 0,
          state: challenge ? "challenge" : "entering",
          diveT: 0,
          diveStartX: 0,
          diveStartY: 0,
          diveDir: side,
          shotFired: false,
          beamT: 0,
          hasCaptured: false,
        });
        idx++;
      }
    }
  }

  function spawnMomoBall(
    x = bbPadX,
    y = STAGE_H - 26,
    vx = (Math.random() < 0.5 ? -1 : 1) * 108,
    vy = -172,
    botIdx = -1,
    r = 9.5,
  ) {
    bbMomos.push({ x, y, vx, vy, r, angle: 0, spin: (Math.random() - 0.5) * 3, botIdx, trail: [] });
  }

  function resetGame() {
    score = 0;
    lives = 3;
    lastHearts = -1;
    gameOver = false;
    victory = false;
    countdown = 3.0;
    lastCountdownNum = 3;
    Sound.playGameSfx("countdown");
    parts = [];
    pops = [];
    overlayEl.style.display = "none";
    overlayEl.style.background = "";
    overlayEl.style.backdropFilter = "";
    playAgainBtn.textContent = "Play Again";
    State.lastActivity = performance.now();

    if (activeGame === "starcatch") {
      hasScored = false;
      streak = 0;
      spawnT = 0.25;
      shootT = 3.0;
      items = [];
      ripples = [];
      momoX = STAGE_W / 2;
      targetX = STAGE_W / 2;
      prevX = STAGE_W / 2;
      playerBot.setState("idle", true);
      canvas.style.cursor = "default";
    } else if (activeGame === "fruitslasher") {
      fsWaveT = 0.35;
      fsFruits = [];
      fsHalves = [];
      fsSplatters = [];
      fsTrail = [];
      fsCombo = 0;
      fsComboT = 0;
      fsBlitz = 0;
      fsBlitzT = 0;
      fsFreezeT = 0;
      fsFrenzyT = 0;
      fsFrenzySpawnT = 0;
      fsDoubleT = 0;
      fsFlash = 0;
      canvas.style.cursor = "crosshair";
    } else if (activeGame === "brickbreaker") {
      bbLevel = 0;
      bbPadX = STAGE_W / 2;
      bbTargetPadX = STAGE_W / 2;
      bbPrevPadX = STAGE_W / 2;
      bbWideT = 0;
      bbFireT = 0;
      bbSlowT = 0;
      bbShakeT = 0;
      bbMomos = [];
      bbBuffs = [];
      bbShards = [];
      fwRockets = [];
      fwSparks = [];
      fwFlashes = [];
      playerBot.setState("idle", true);
      buildBrickLevel();
      spawnMomoBall();
      canvas.style.cursor = "default";
    } else if (activeGame === "momogalaga") {
      mgWave = 1;
      mgShipX = STAGE_W / 2;
      mgTargetX = STAGE_W / 2;
      mgPrevX = STAGE_W / 2;
      mgFireT = 0;
      mgEnemyFireT = 0.9;
      mgDualT = 0;
      mgDualPermanent = false;
      mgCaptured = false;
      mgRapidT = 0;
      mgInvulnT = 0;
      mgLasers = [];
      mgELasers = [];
      mgBuffs = [];
      mgWaves = [];
      playerBot.setState("idle", true);
      spawnGalagaWave();
      canvas.style.cursor = "default";
    } else if (activeGame === "g2048") {
      g2048Tiles = [];
      g2048Anim = null;
      g2048Won = false;
      g2048Mood = 0;
      g2048Bot.eyeOverride = null;
      g2048Bot.eyeOverrideUntil = 0;
      g2048Bot.setState("idle", true);
      spawn2048();
      spawn2048();
      canvas.style.cursor = "grab";
    }
    updateHud();
    State.notify();
  }

  function enterGame(id: GameId) {
    activeGame = id;
    titleEl.textContent =
      id === "starcatch" ? "Star Catcher"
        : id === "fruitslasher" ? "Fruit Slasher"
          : id === "brickbreaker" ? "Brick Breaker"
            : id === "g2048" ? "2048"
              : "Momo Galaga";
    pickerEl.style.display = "none";
    stageEl.style.display = "flex";
    resetGame();
  }

  function exitToPicker() {
    activeGame = null;
    gameOver = false;
    victory = false;
    overlayEl.style.display = "none";
    stageEl.style.display = "none";
    pickerEl.style.display = "block";
    bestScores = loadAllBest();
    renderPicker();
    State.notify();
  }

  function endGame(reason: string) {
    if (gameOver || !activeGame) return;
    gameOver = true;
    Sound.playGameSfx("gameover");
    if (activeGame === "starcatch" || activeGame === "brickbreaker") playerBot.setState("dizzy", true);
    const prevBest = bestScores[activeGame] ?? 0;
    const isNewBest = score > prevBest;
    if (isNewBest) {
      bestScores[activeGame] = score;
      saveBest(activeGame, score);
    }
    updateHud();
    overlayTitle.textContent = isNewBest && score > 0 ? "New Best!" : "Game Over";
    overlaySub.textContent = `${reason} · Score: ${score}`;
    overlayEl.style.display = "flex";
  }

  function triggerBrickVictory() {
    victory = true;
    gameOver = true;
    Sound.playGameSfx("victory");
    score += 200;
    unlockVictoryOutfit();
    if (score > (bestScores.brickbreaker ?? 0)) {
      bestScores.brickbreaker = score;
      saveBest("brickbreaker", score);
    }
    fwRockets = [];
    fwSparks = [];
    fwFlashes = [];
    fwSpawnT = 0.08;
    updateHud();
    overlayTitle.textContent = "Victory!";
    overlaySub.textContent = "Check your wardrobe, you've unlocked a new outfit.";
    overlayEl.style.background = "rgba(4, 7, 16, 0.32)";
    overlayEl.style.backdropFilter = "none";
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
    Sound.playGameSfx("splash");
    ripples.push({
      x: Math.max(16, Math.min(STAGE_W - 16, x)),
      y: WATER_Y + 6 + Math.random() * 6,
      age: 0,
      maxAge: 0.9,
      color,
    });
  }

  // ── Shared Night Mirror Lake Renderer (Star Catcher + Victory Screen) ──────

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

  function drawNightMirrorLake(ctx: CanvasRenderingContext2D, dt: number, t: number, withFlashes: boolean) {
    const mx = 486;
    const moonY = 34;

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

    for (const cl of clouds) {
      cl.x = (cl.x + cl.vx * dt) % (STAGE_W + 160);
      drawGhibliCloudBank(ctx, cl.x - 80, cl.y, cl.lobes, cl.alpha, mx, moonY);
    }

    if (withFlashes) {
      for (let i = fwFlashes.length - 1; i >= 0; i--) {
        const fl = fwFlashes[i];
        fl.a -= dt * 1.7;
        if (fl.a <= 0) {
          fwFlashes.splice(i, 1);
          continue;
        }
        const fg = ctx.createRadialGradient(fl.x, fl.y, 4, fl.x, fl.y, 130);
        fg.addColorStop(0, fl.col + "38");
        fg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, STAGE_W, WATER_Y);
      }
    }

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

    const water = ctx.createLinearGradient(0, WATER_Y, 0, STAGE_H);
    water.addColorStop(0, "#122752");
    water.addColorStop(0.35, "#0B1938");
    water.addColorStop(1, "#030712");
    ctx.fillStyle = water;
    ctx.fillRect(0, WATER_Y, STAGE_W, STAGE_H - WATER_Y);

    ctx.fillStyle = "rgba(4, 8, 20, 0.55)";
    traceRidge(ctx, FAR_PEAKS, WATER_Y, -0.58);
    ctx.fill();
    ctx.fillStyle = "rgba(3, 6, 15, 0.65)";
    traceRidge(ctx, MID_PEAKS, WATER_Y, -0.55);
    ctx.fill();

    const refGlow = ctx.createRadialGradient(mx, WATER_Y + 12, 2, mx, WATER_Y + 16, 44);
    refGlow.addColorStop(0, "rgba(254, 249, 195, 0.34)");
    refGlow.addColorStop(0.45, "rgba(186, 230, 253, 0.14)");
    refGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = refGlow;
    ctx.fillRect(mx - 48, WATER_Y, 96, STAGE_H - WATER_Y);

    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#FEF9C3";
    ctx.beginPath();
    ctx.ellipse(mx, WATER_Y + 9, 11, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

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

    ctx.strokeStyle = "rgba(186, 230, 253, 0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, WATER_Y);
    ctx.lineTo(STAGE_W, WATER_Y);
    ctx.stroke();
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

  function drawFieryAura(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, radius = 26) {
    ctx.save();
    ctx.translate(x, y);
    const aura = ctx.createRadialGradient(0, -2, 4, 0, -2, radius);
    aura.addColorStop(0, "rgba(251, 146, 60, 0.55)");
    aura.addColorStop(0.55, "rgba(239, 68, 68, 0.25)");
    aura.addColorStop(1, "rgba(239, 68, 68, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -2, radius, 0, Math.PI * 2);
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

  // ── Fruit Slasher helpers ──────────────────────────────────────────────────

  let walnutCache: HTMLCanvasElement | null = null;
  function getWalnutBackdrop(): HTMLCanvasElement {
    if (walnutCache) return walnutCache;
    const c = document.createElement("canvas");
    c.width = STAGE_W * 2;
    c.height = STAGE_H * 2;
    const gctx = c.getContext("2d");
    if (!gctx) return c;
    gctx.scale(2, 2);

    const plankH = STAGE_H / 4;
    const tones = [
      ["#2E1D13", "#24160E"],
      ["#281910", "#1E120B"],
      ["#321F15", "#26170F"],
      ["#26170F", "#1B100A"],
    ];

    let seed = 4219;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let p = 0; p < 4; p++) {
      const py = p * plankH;
      const [cTop, cBot] = tones[p];
      const pg = gctx.createLinearGradient(0, py, 0, py + plankH);
      pg.addColorStop(0, cTop);
      pg.addColorStop(0.55, cTop);
      pg.addColorStop(1, cBot);
      gctx.fillStyle = pg;
      gctx.fillRect(0, py, STAGE_W, plankH);

      gctx.save();
      gctx.beginPath();
      gctx.rect(0, py, STAGE_W, plankH);
      gctx.clip();

      for (let i = 0; i < 42; i++) {
        const baseY = py + rnd() * plankH;
        const amp = 1.2 + rnd() * 3.5;
        const freq = 0.008 + rnd() * 0.014;
        const phase = rnd() * 6.28;
        const dark = rnd() > 0.35;
        gctx.strokeStyle = dark
          ? `rgba(14, 7, 3, ${0.14 + rnd() * 0.16})`
          : `rgba(82, 52, 34, ${0.12 + rnd() * 0.14})`;
        gctx.lineWidth = 0.5 + rnd() * 1.1;
        gctx.beginPath();
        for (let x = 0; x <= STAGE_W; x += 12) {
          const y = baseY + Math.sin(x * freq + phase) * amp;
          if (x === 0) gctx.moveTo(x, y);
          else gctx.lineTo(x, y);
        }
        gctx.stroke();
      }

      const kx = 110 + ((p * 173) % (STAGE_W - 220));
      const ky = py + plankH * (0.35 + rnd() * 0.3);
      for (let r = 1; r <= 4; r++) {
        gctx.strokeStyle = `rgba(15, 7, 3, ${0.22 - r * 0.035})`;
        gctx.lineWidth = 0.9;
        gctx.beginPath();
        gctx.ellipse(kx, ky, r * 14, r * 2.8, (rnd() - 0.5) * 0.08, 0, Math.PI * 2);
        gctx.stroke();
      }

      gctx.fillStyle = "rgba(10, 4, 2, 0.22)";
      for (let i = 0; i < 55; i++) {
        gctx.fillRect(rnd() * STAGE_W, py + rnd() * plankH, 2 + rnd() * 5, 0.6);
      }
      gctx.restore();

      if (p > 0) {
        gctx.fillStyle = "rgba(8, 3, 1, 0.72)";
        gctx.fillRect(0, py - 0.8, STAGE_W, 1.6);
        gctx.fillStyle = "rgba(255, 210, 170, 0.065)";
        gctx.fillRect(0, py + 0.8, STAGE_W, 1);
      }
      const vx = ((p * 197 + 130) % (STAGE_W - 100)) + 50;
      gctx.fillStyle = "rgba(8, 3, 1, 0.55)";
      gctx.fillRect(vx, py, 1.2, plankH);
      gctx.fillStyle = "rgba(255, 210, 170, 0.04)";
      gctx.fillRect(vx + 1.2, py, 0.8, plankH);
    }

    const vig = gctx.createRadialGradient(STAGE_W * 0.5, STAGE_H * 0.45, 28, STAGE_W * 0.5, STAGE_H * 0.5, STAGE_W * 0.66);
    vig.addColorStop(0, "rgba(255, 224, 185, 0.07)");
    vig.addColorStop(0.55, "rgba(0, 0, 0, 0.08)");
    vig.addColorStop(1, "rgba(4, 2, 1, 0.52)");
    gctx.fillStyle = vig;
    gctx.fillRect(0, 0, STAGE_W, STAGE_H);

    walnutCache = c;
    return c;
  }

  function spawnFruitWave() {
    const n = 1 + Math.floor(Math.random() * 3) + (score > 30 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const roll = Math.random();
      const kind: SlashFruitKind =
        roll < 0.18
          ? "minimomo"
          : roll < 0.24
            ? POWER_BANANAS[Math.floor(Math.random() * POWER_BANANAS.length)]
            : NORMAL_FRUITS[Math.floor(Math.random() * NORMAL_FRUITS.length)];
      const x = 64 + Math.random() * (STAGE_W - 128);
      fsFruits.push({
        kind,
        x,
        y: STAGE_H + 18,
        vx: (STAGE_W / 2 - x) * (0.28 + Math.random() * 0.35) + (Math.random() - 0.5) * 44,
        vy: -(245 + Math.random() * 55),
        r: kind === "watermelon" ? 16 : kind === "minimomo" ? 14 : 13,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 4.5,
        momoIdx: Math.floor(Math.random() * babyBots.length),
        fromFrenzy: false,
      });
    }
  }

  function spawnFrenzyFruit() {
    const fromLeft = Math.random() < 0.5;
    const kind = NORMAL_FRUITS[Math.floor(Math.random() * NORMAL_FRUITS.length)];
    fsFruits.push({
      kind,
      x: fromLeft ? -10 : STAGE_W + 10,
      y: STAGE_H - 20 - Math.random() * 60,
      vx: (fromLeft ? 1 : -1) * (170 + Math.random() * 90),
      vy: -(180 + Math.random() * 55),
      r: kind === "watermelon" ? 16 : 13,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 5,
      momoIdx: 0,
      fromFrenzy: true,
    });
  }

  function drawRealFruit(ctx: CanvasRenderingContext2D, f: LaunchedFruit) {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    const r = f.r;

    if (f.kind === "freeze" || f.kind === "frenzy" || f.kind === "double") {
      ctx.shadowColor = f.kind === "freeze" ? "#38BDF8" : f.kind === "frenzy" ? "#FB923C" : "#FDE047";
      ctx.shadowBlur = 12;
      ctx.strokeStyle = f.kind === "freeze" ? "#7DD3FC" : f.kind === "frenzy" ? "#FB923C" : "#FDE047";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 6, r * 1.08, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 5, r * 1.08, Math.PI * 1.25, Math.PI * 1.75);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (f.kind === "watermelon") {
      const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, r);
      g.addColorStop(0, "#4ADE80");
      g.addColorStop(0.55, "#15803D");
      g.addColorStop(1, "#052E16");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.12, r * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#064E3B";
      ctx.lineWidth = 2.2;
      for (const sx of [-7, 0, 7]) {
        ctx.beginPath();
        ctx.moveTo(sx, -r * 0.85);
        ctx.quadraticCurveTo(sx + 3, 0, sx, r * 0.85);
        ctx.stroke();
      }
    } else if (f.kind === "apple") {
      const g = ctx.createRadialGradient(-4, -4, 2, 0, 0, r);
      g.addColorStop(0, "#FB7185");
      g.addColorStop(0.5, "#DC2626");
      g.addColorStop(1, "#7F1D1D");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.65);
      ctx.bezierCurveTo(r * 0.7, -r * 1.1, r * 1.15, -r * 0.1, r * 0.55, r * 0.85);
      ctx.quadraticCurveTo(0, r * 1.05, -r * 0.55, r * 0.85);
      ctx.bezierCurveTo(-r * 1.15, -r * 0.1, -r * 0.7, -r * 1.1, 0, -r * 0.65);
      ctx.fill();
      ctx.strokeStyle = "#78350F";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.65);
      ctx.lineTo(2, -r * 1.05);
      ctx.stroke();
      ctx.fillStyle = "#4ADE80";
      ctx.beginPath();
      ctx.ellipse(5, -r * 0.9, 4.5, 2.2, -0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.kind === "orange") {
      const g = ctx.createRadialGradient(-4, -4, 2, 0, 0, r);
      g.addColorStop(0, "#FDBA74");
      g.addColorStop(0.5, "#F97316");
      g.addColorStop(1, "#9A3412");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#22C55E";
      ctx.beginPath();
      ctx.ellipse(3, -r * 0.88, 4, 2, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.kind === "strawberry") {
      const g = ctx.createRadialGradient(-3, -3, 1, 0, 0, r);
      g.addColorStop(0, "#FB7185");
      g.addColorStop(0.6, "#E11D48");
      g.addColorStop(1, "#881337");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, r * 1.05);
      ctx.quadraticCurveTo(-r * 1.05, 0, -r * 0.72, -r * 0.65);
      ctx.quadraticCurveTo(0, -r * 0.88, r * 0.72, -r * 0.65);
      ctx.quadraticCurveTo(r * 1.05, 0, 0, r * 1.05);
      ctx.fill();
      ctx.fillStyle = "#FEF08A";
      for (const [sx, sy] of [[-4, -2], [3, -3], [0, 2], [-3, 4], [3, 4]]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#22C55E";
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.72, 6.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (f.kind === "kiwi") {
      const g = ctx.createRadialGradient(-3, -3, 2, 0, 0, r);
      g.addColorStop(0, "#A16207");
      g.addColorStop(0.6, "#78350F");
      g.addColorStop(1, "#451A03");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.05, r * 0.84, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#FACC15";
      ctx.lineWidth = 6.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 6, r * 1.05, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.strokeStyle = "#FEF08A";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 5, r * 1.05, Math.PI * 1.25, Math.PI * 1.75);
      ctx.stroke();
    }

    if (f.kind !== "banana") {
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.32, r * 0.24, r * 0.13, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSlicedHalf(ctx: CanvasRenderingContext2D, hHalf: SlicedHalf) {
    ctx.save();
    ctx.translate(hHalf.x, hHalf.y);
    ctx.rotate(hHalf.rot);
    const a1 = hHalf.side < 0 ? Math.PI / 2 : -Math.PI / 2;
    const a2 = hHalf.side < 0 ? Math.PI * 1.5 : Math.PI / 2;
    const rindCol =
      hHalf.kind === "watermelon" ? "#15803D"
        : hHalf.kind === "apple" ? "#DC2626"
          : hHalf.kind === "orange" ? "#EA580C"
            : hHalf.kind === "strawberry" ? "#E11D48"
              : hHalf.kind === "kiwi" ? "#78350F"
                : "#EAB308";
    const fleshCol =
      hHalf.kind === "watermelon" ? "#EF4444"
        : hHalf.kind === "apple" ? "#FEF3C7"
          : hHalf.kind === "orange" ? "#FB923C"
            : hHalf.kind === "strawberry" ? "#FDA4AF"
              : hHalf.kind === "kiwi" ? "#84CC16"
                : "#FEF08A";

    ctx.fillStyle = rindCol;
    ctx.beginPath();
    ctx.arc(0, 0, hHalf.r, a1, a2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = fleshCol;
    ctx.beginPath();
    ctx.arc(0, 0, hHalf.r * 0.8, a1, a2);
    ctx.closePath();
    ctx.fill();

    if (hHalf.kind === "watermelon" || hHalf.kind === "kiwi") {
      ctx.fillStyle = "#18181B";
      for (const dy of [-4, 0, 4]) {
        ctx.beginPath();
        ctx.arc(hHalf.side * 4, dy, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function sliceAt(x: number, y: number, prevXPos: number, prevYPos: number) {
    if (countdown > 0 || gameOver || Math.hypot(x - prevXPos, y - prevYPos) < 2.5) return;
    for (let i = fsFruits.length - 1; i >= 0; i--) {
      const f = fsFruits[i];
      if (Math.hypot(f.x - x, f.y - y) <= f.r + 10) {
        fsFruits.splice(i, 1);
        if (f.kind === "minimomo") {
          lives--;
          Sound.play("annoyed");
          fsBlitz = 0;
          fsFlash = 0.65;
          burst(f.x, f.y, BABY_MOMO_HEX[f.momoIdx], 14);
          pop(f.x, f.y - 10, "-1 ♥", "#F43F5E");
          updateHud();
          if (lives <= 0) endGame("Out of hearts");
          continue;
        }
        if (f.kind === "freeze") {
          fsFreezeT = 4.5;
          Sound.playGameSfx("powerup");
          pop(f.x, f.y - 12, "FREEZE!", "#7DD3FC");
        } else if (f.kind === "frenzy") {
          fsFrenzyT = 4.0;
          fsFrenzySpawnT = 0.05;
          Sound.playGameSfx("powerup");
          pop(f.x, f.y - 12, "FRENZY!", "#FB923C");
        } else if (f.kind === "double") {
          fsDoubleT = 5.5;
          Sound.playGameSfx("powerup");
          pop(f.x, f.y - 12, "2× SCORE!", "#FDE047");
        }

        const mult = fsDoubleT > 0 ? 2 : 1;
        const crit = Math.random() < 0.08;
        const pts = (crit ? 10 : 1) * mult;
        score += pts;
        fsCombo++;
        fsComboT = 0.24;
        if (crit) Sound.playGameSfx("combo");
        else Sound.playGameSfx("slice");

        const jCol = JUICE_COLORS[f.kind];
        pop(f.x, f.y - 8, crit ? `CRITICAL +${pts}!` : `+${pts}`, crit ? "#FDE047" : jCol);
        burst(f.x, f.y, jCol, 12);
        fsSplatters.push({
          x: f.x,
          y: f.y,
          r: f.r * 1.35,
          color: jCol,
          life: 0,
          max: 2.3,
          blobs: Array.from({ length: 6 }, () => ({
            dx: (Math.random() - 0.5) * 28,
            dy: (Math.random() - 0.5) * 22,
            r: 2 + Math.random() * 4,
          })),
        });
        fsHalves.push({ kind: f.kind, x: f.x - 3, y: f.y, vx: f.vx - 52, vy: f.vy - 25, r: f.r, side: -1, rot: f.rot });
        fsHalves.push({ kind: f.kind, x: f.x + 3, y: f.y, vx: f.vx + 52, vy: f.vy - 25, r: f.r, side: 1, rot: f.rot });
        updateHud();
      }
    }
  }

  // ── Input handlers ─────────────────────────────────────────────────────────

  canvas.addEventListener("mousemove", (e) => {
    if (!activeGame || State.view !== "games" || gameOver) return;
    State.lastActivity = performance.now();
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const x = ((e.clientX - r.left) / r.width) * STAGE_W;
    const y = ((e.clientY - r.top) / r.height) * STAGE_H;

    if (activeGame === "starcatch") {
      targetX = Math.max(24, Math.min(STAGE_W - 24, x));
    } else if (activeGame === "brickbreaker") {
      bbTargetPadX = x;
    } else if (activeGame === "momogalaga") {
      mgTargetX = Math.max(22, Math.min(STAGE_W - 22, x));
    } else if (activeGame === "fruitslasher") {
      const prev = fsTrail[fsTrail.length - 1];
      fsTrail.push({ x, y, life: 0 });
      if (fsTrail.length > 16) fsTrail.shift();
      if (prev) sliceAt(x, y, prev.x, prev.y);
    }
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (activeGame !== "g2048" || State.view !== "games" || gameOver) return;
    g2048SwipeStart = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!g2048SwipeStart || activeGame !== "g2048") return;
    const dx = e.clientX - g2048SwipeStart[0];
    const dy = e.clientY - g2048SwipeStart[1];
    g2048SwipeStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) move2048(0, Math.sign(dx));
    else move2048(Math.sign(dy), 0);
  });

  const DIR_2048: Record<string, [number, number]> = {
    arrowup: [-1, 0], w: [-1, 0],
    arrowdown: [1, 0], s: [1, 0],
    arrowleft: [0, -1], a: [0, -1],
    arrowright: [0, 1], d: [0, 1],
  };

  window.addEventListener("keydown", (e) => {
    if (State.mode !== "expanded" || State.view !== "games") return;
    if (activeGame === "g2048") {
      const dir = DIR_2048[e.key.toLowerCase()];
      if (dir) {
        e.preventDefault();
        State.lastActivity = performance.now();
        move2048(dir[0], dir[1]);
        return;
      }
    }
    if ((activeGame === "starcatch" || activeGame === "brickbreaker" || activeGame === "momogalaga") && (e.code === "ArrowLeft" || e.code === "ArrowRight")) {
      e.preventDefault();
      keys.add(e.code);
      State.lastActivity = performance.now();
    } else if (e.code === "Escape") {
      if (activeGame) exitToPicker();
      else actions.setView("overview");
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  backBtn.addEventListener("click", () => { actions.blip(); exitToPicker(); });
  exitBtn.addEventListener("click", () => { actions.blip(); exitToPicker(); });
  restartBtn.addEventListener("click", () => { actions.blip(); resetGame(); });
  playAgainBtn.addEventListener("click", () => {
    actions.blip();
    if (activeGame === "g2048" && g2048Won && !gameOver) {
      overlayEl.style.display = "none";
      return;
    }
    resetGame();
  });

  // ── Per-game frame runners ─────────────────────────────────────────────────

  function tickStarCatcher(dt: number, t: number, ctx: CanvasRenderingContext2D) {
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
              if (lives <= 0) endGame("Lost all 3 hearts");
            } else if (it.kind === "heart") {
              lives = Math.min(3, lives + 1);
              Sound.playGameSfx("powerup");
              playerBot.triggerEmote("love", 0.6);
              pop(it.x, it.y - 8, "+1 ♥", "#F472B6");
              burst(it.x, it.y, "#F472B6", 12);
            } else if (it.kind === "shoot") {
              score += 15;
              hasScored = true;
              streak++;
              Sound.playGameSfx("shootStar");
              playerBot.triggerEmote("happy", 0.55);
              pop(it.x, it.y - 8, "+15", "#38BDF8");
              burst(it.x, it.y, "#38BDF8", 14);
            } else {
              score += 5;
              hasScored = true;
              streak++;
              Sound.playGameSfx("star");
              playerBot.triggerEmote("happy", 0.4);
              pop(it.x, it.y - 8, "+5", "#FDE047");
              burst(it.x, it.y, "#FDE047", 9);
            }
            updateHud();
            continue;
          }

          if (it.y >= WATER_Y + 4) {
            items.splice(i, 1);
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

    drawNightMirrorLake(ctx, dt, t, false);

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

    if (streak >= 5 && !gameOver) {
      const aura = ctx.createRadialGradient(momoX, my, 8, momoX, my, 28);
      aura.addColorStop(0, "rgba(125,211,252,0.35)");
      aura.addColorStop(1, "rgba(125,211,252,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(momoX, my, 28, 0, Math.PI * 2);
      ctx.fill();
    }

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
    playerBot.lookX = Math.max(-1, Math.min(1, (watchX - momoX) / 90));
    playerBot.lookY = Math.max(-1, Math.min(0.2, (watchY - my) / 90));
    playerBot.tgTilt = Math.max(-0.2, Math.min(0.2, (momoX - prevX) * 0.025));
    playerBot.update(dt);

    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.translate(momoX, WATER_Y + 14);
    ctx.scale(1, -0.58);
    ctx.translate(-BOT_BOX / 2, -BOT_BOX / 2);
    playerBot.draw(ctx, BOT_BOX, BOT_BOX);
    ctx.restore();

    ctx.save();
    ctx.translate(momoX - BOT_BOX / 2, my - BOT_BOX / 2);
    playerBot.draw(ctx, BOT_BOX, BOT_BOX);
    ctx.restore();
  }

  function tickFruitSlasher(rawDt: number, ctx: CanvasRenderingContext2D) {
    const simDt = fsFreezeT > 0 ? rawDt * 0.45 : rawDt;

    if (!gameOver) {
      if (fsFreezeT > 0) {
        fsFreezeT = Math.max(0, fsFreezeT - rawDt);
        if (fsFreezeT === 0) updateHud();
      }
      if (fsFrenzyT > 0) {
        fsFrenzyT = Math.max(0, fsFrenzyT - rawDt);
        fsFrenzySpawnT -= rawDt;
        if (fsFrenzySpawnT <= 0) {
          fsFrenzySpawnT = 0.22;
          spawnFrenzyFruit();
        }
        if (fsFrenzyT === 0) updateHud();
      }
      if (fsDoubleT > 0) {
        fsDoubleT = Math.max(0, fsDoubleT - rawDt);
        if (fsDoubleT === 0) updateHud();
      }
      if (fsBlitzT > 0) {
        fsBlitzT = Math.max(0, fsBlitzT - rawDt);
        if (fsBlitzT === 0) fsBlitz = 0;
      }
      if (fsComboT > 0) {
        fsComboT -= rawDt;
        if (fsComboT <= 0) {
          if (fsCombo >= 3) {
            fsBlitz = Math.min(4, fsBlitz + 1);
            fsBlitzT = 4.0;
            const blitzPts = fsBlitz >= 2 ? fsBlitz * 5 : 0;
            const total = fsCombo + blitzPts;
            score += total;
            Sound.playGameSfx("combo");
            pop(
              STAGE_W / 2,
              34,
              fsBlitz >= 2 ? `${fsCombo} COMBO + BLITZ! +${total}` : `${fsCombo} FRUIT COMBO! +${fsCombo}`,
              "#FDE047",
            );
            updateHud();
          }
          fsCombo = 0;
        }
      }

      if (countdown > 0) {
        countdown = Math.max(0, countdown - rawDt);
      } else {
        fsWaveT -= simDt;
        if (fsWaveT <= 0) {
          fsWaveT = 0.8 + Math.random() * 0.55;
          spawnFruitWave();
        }
      }

      for (let i = fsFruits.length - 1; i >= 0; i--) {
        const f = fsFruits[i];
        f.x += f.vx * simDt;
        f.y += f.vy * simDt;
        f.vy += 290 * simDt;
        f.rot += f.vr * simDt;
        if (f.y > STAGE_H + 26 && f.vy > 0) {
          fsFruits.splice(i, 1);
          if (
            f.kind !== "minimomo" &&
            !f.fromFrenzy &&
            f.kind !== "freeze" &&
            f.kind !== "frenzy" &&
            f.kind !== "double"
          ) {
            lives--;
            Sound.play("annoyed");
            fsBlitz = 0;
            pop(Math.max(24, Math.min(STAGE_W - 24, f.x)), STAGE_H - 18, "-1 ♥", "#F43F5E");
            updateHud();
            if (lives <= 0) endGame("Out of hearts");
          }
        }
      }
    }

    ctx.drawImage(getWalnutBackdrop(), 0, 0, STAGE_W, STAGE_H);
    if (fsFreezeT > 0) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }

    for (let i = fsSplatters.length - 1; i >= 0; i--) {
      const sp = fsSplatters[i];
      sp.life += rawDt;
      if (sp.life >= sp.max) {
        fsSplatters.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = 0.3 * (1 - sp.life / sp.max);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
      for (const b of sp.blobs) {
        ctx.beginPath();
        ctx.arc(sp.x + b.dx, sp.y + b.dy, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const bot of babyBots) bot.update(simDt);

    for (const f of fsFruits) {
      if (f.kind === "minimomo") {
        const bot = babyBots[f.momoIdx];
        ctx.save();
        ctx.translate(f.x - 21, f.y - 21);
        bot.draw(ctx, 42, 42);
        ctx.restore();
      } else {
        drawRealFruit(ctx, f);
      }
    }

    for (let i = fsHalves.length - 1; i >= 0; i--) {
      const hHalf = fsHalves[i];
      hHalf.x += hHalf.vx * simDt;
      hHalf.y += hHalf.vy * simDt;
      hHalf.vy += 320 * simDt;
      hHalf.rot += hHalf.side * simDt * 4.5;
      if (hHalf.y > STAGE_H + 26) {
        fsHalves.splice(i, 1);
        continue;
      }
      drawSlicedHalf(ctx, hHalf);
    }

    for (let i = fsTrail.length - 1; i >= 0; i--) {
      fsTrail[i].life += rawDt;
      if (fsTrail[i].life > 0.14) fsTrail.splice(i, 1);
    }
    if (fsTrail.length > 1) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.shadowColor = fsFreezeT > 0 ? "#BAE6FD" : fsDoubleT > 0 ? "#FDE047" : "#38BDF8";
      ctx.shadowBlur = 10;
      for (let i = 1; i < fsTrail.length; i++) {
        ctx.strokeStyle = `rgba(224,242,254,${1 - fsTrail[i].life / 0.14})`;
        ctx.lineWidth = (i / fsTrail.length) * 4.8;
        ctx.beginPath();
        ctx.moveTo(fsTrail[i - 1].x, fsTrail[i - 1].y);
        ctx.lineTo(fsTrail[i].x, fsTrail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (fsFlash > 0) {
      fsFlash = Math.max(0, fsFlash - rawDt * 2.5);
      ctx.fillStyle = `rgba(255,255,255,${fsFlash * 0.75})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
  }

  function drawAnimatedBuff(ctx: CanvasRenderingContext2D, b: FallingBuff, t: number) {
    const col =
      b.kind === "multi" ? "#38BDF8"
        : b.kind === "wide" ? "#4ADE80"
          : b.kind === "fire" ? "#FB923C"
            : b.kind === "slow" ? "#BAE6FD"
              : "#F43F5E";

    const sway = Math.sin(b.age * 4.8) * 0.14;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(sway);

    // Subtle soft ambient glow behind the icon itself (no pill/rectangle)
    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 15);
    aura.addColorStop(0, col + "55");
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();

    if (b.kind === "heart") {
      // Popping, beating glossy red 3D heart
      const beat = 1 + Math.abs(Math.sin(b.age * 6.5)) * 0.22;
      ctx.scale(beat, beat);
      const hg = ctx.createRadialGradient(-2.5, -3, 1, 0, 1, 10);
      hg.addColorStop(0, "#FF9AA2");
      hg.addColorStop(0.42, "#F43F5E");
      hg.addColorStop(1, "#9F1239");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(0, 7.5);
      ctx.bezierCurveTo(-10, 1.5, -10, -6.5, -4.5, -6.5);
      ctx.bezierCurveTo(-1.5, -6.5, 0, -4, 0, -2.8);
      ctx.bezierCurveTo(0, -4, 1.5, -6.5, 4.5, -6.5);
      ctx.bezierCurveTo(10, -6.5, 10, 1.5, 0, 7.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.beginPath();
      ctx.ellipse(-3.6, -3.2, 1.9, 1.0, -0.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.kind === "multi") {
      // 3 orbiting mini Momos
      for (let k = 0; k < 3; k++) {
        const a = t * 4.5 + (k * Math.PI * 2) / 3;
        const mx = Math.cos(a) * 6.5;
        const my = Math.sin(a) * 4.5;
        ctx.fillStyle = k === 0 ? "#38BDF8" : k === 1 ? "#F472B6" : "#4ADE80";
        ctx.beginPath();
        ctx.roundRect(mx - 3.6, my - 3.1, 7.2, 6.2, 2.2);
        ctx.fill();
        ctx.fillStyle = "#111318";
        ctx.beginPath();
        ctx.roundRect(mx - 2.4, my - 1.6, 4.8, 3.6, 1.4);
        ctx.fill();
      }
    } else if (b.kind === "fire") {
      // Flickering layered flame
      const fh = 9 + Math.sin(t * 16) * 2.2;
      ctx.fillStyle = "#EF4444";
      ctx.beginPath();
      ctx.moveTo(0, -fh);
      ctx.quadraticCurveTo(8, -1, 5.5, 6);
      ctx.quadraticCurveTo(0, 9, -5.5, 6);
      ctx.quadraticCurveTo(-8, -1, 0, -fh);
      ctx.fill();
      ctx.fillStyle = "#FDE047";
      ctx.beginPath();
      ctx.moveTo(0, -fh * 0.55);
      ctx.quadraticCurveTo(4, 0, 2.8, 5);
      ctx.quadraticCurveTo(0, 6.8, -2.8, 5);
      ctx.quadraticCurveTo(-4, 0, 0, -fh * 0.55);
      ctx.fill();
    } else if (b.kind === "slow") {
      // Rotating glowing ice crystal snowflake
      ctx.rotate(t * 2.2);
      ctx.strokeStyle = "#E0F2FE";
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      for (let k = 0; k < 3; k++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(-7.5, 0);
        ctx.lineTo(7.5, 0);
        ctx.moveTo(-5, -2.2);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-5, 2.2);
        ctx.moveTo(5, -2.2);
        ctx.lineTo(3, 0);
        ctx.lineTo(5, 2.2);
        ctx.stroke();
      }
    } else {
      // Pulsing emerald wide-paddle arrows
      const span = 7 + Math.sin(t * 7) * 1.8;
      ctx.fillStyle = "#4ADE80";
      ctx.beginPath();
      ctx.roundRect(-span, -2.2, span * 2, 4.4, 2.2);
      ctx.fill();
      ctx.strokeStyle = "#DCFCE7";
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-span - 1.5, -3);
      ctx.lineTo(-span - 4.5, 0);
      ctx.lineTo(-span - 1.5, 3);
      ctx.moveTo(span + 1.5, -3);
      ctx.lineTo(span + 4.5, 0);
      ctx.lineTo(span + 1.5, 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function tickBrickBreaker(dt: number, t: number, ctx: CanvasRenderingContext2D) {
    if (victory) {
      drawNightMirrorLake(ctx, dt, t, true);

      fwSpawnT -= dt;
      if (fwSpawnT <= 0) {
        fwSpawnT = 0.34 + Math.random() * 0.42;
        const pal = FW_PALETTES[Math.floor(Math.random() * FW_PALETTES.length)];
        fwRockets.push({
          x: 80 + Math.random() * (STAGE_W - 160),
          y: WATER_Y,
          vx: (Math.random() - 0.5) * 22,
          vy: -(150 + Math.random() * 55),
          fuse: 0.4 + Math.random() * 0.26,
          pal,
        });
      }
      for (let i = fwRockets.length - 1; i >= 0; i--) {
        const r = fwRockets[i];
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.fuse -= dt;
        ctx.fillStyle = "#FEF9C3";
        ctx.beginPath();
        ctx.arc(r.x, r.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
        fwSparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: (Math.random() - 0.5) * 10, vy: 18, life: 0, max: 0.2, col: "#FDE68A", r: 1.1 });
        if (r.fuse <= 0) {
          fwRockets.splice(i, 1);
          fwFlashes.push({ x: r.x, y: r.y, col: r.pal[1], a: 1 });
          for (let ring = 0; ring < 2; ring++) {
            const count = ring === 0 ? 30 : 16;
            const baseSpd = ring === 0 ? 74 : 40;
            const col = r.pal[ring];
            for (let k = 0; k < count; k++) {
              const a = (Math.PI * 2 * k) / count + ring * 0.15;
              const sp = baseSpd + Math.random() * 14;
              fwSparks.push({ x: r.x, y: r.y, px: r.x, py: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.95, col, r: ring === 0 ? 1.8 : 1.4 });
            }
          }
        }
      }

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = fwSparks.length - 1; i >= 0; i--) {
        const s = fwSparks[i];
        s.life += dt;
        if (s.life >= s.max) {
          fwSparks.splice(i, 1);
          continue;
        }
        s.px = s.x;
        s.py = s.y;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 0.975;
        s.vy = s.vy * 0.975 + 58 * dt;
        const al = 1 - s.life / s.max;
        ctx.globalAlpha = al;
        ctx.strokeStyle = s.col;
        ctx.lineWidth = s.r;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        if (s.y < WATER_Y) {
          const ry = WATER_Y + (WATER_Y - s.y) * 0.25;
          if (ry < STAGE_H) {
            ctx.globalAlpha = al * 0.25;
            ctx.fillStyle = s.col;
            ctx.beginPath();
            ctx.ellipse(s.x + Math.sin(t * 4 + i) * 1.4, ry, s.r * 1.6, 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      return;
    }

    const padW = bbWideT > 0 ? 116 : 80;
    const padY = STAGE_H - 16;
    const simScale = bbSlowT > 0 ? 0.6 : 1;

    if (!gameOver) {
      if (keys.has("ArrowLeft")) bbTargetPadX -= 390 * dt;
      if (keys.has("ArrowRight")) bbTargetPadX += 390 * dt;
      bbTargetPadX = Math.max(padW / 2 + 6, Math.min(STAGE_W - padW / 2 - 6, bbTargetPadX));
      bbPrevPadX = bbPadX;
      bbPadX += (bbTargetPadX - bbPadX) * Math.min(1, dt * 18);
      const padVx = (bbPadX - bbPrevPadX) / Math.max(0.001, dt);

      if (bbWideT > 0) { bbWideT = Math.max(0, bbWideT - dt); if (bbWideT === 0) updateHud(); }
      if (bbFireT > 0) { bbFireT = Math.max(0, bbFireT - dt); if (bbFireT === 0) updateHud(); }
      if (bbSlowT > 0) { bbSlowT = Math.max(0, bbSlowT - dt); if (bbSlowT === 0) updateHud(); }
      if (bbShakeT > 0) bbShakeT = Math.max(0, bbShakeT - dt);

      if (countdown > 0) {
        countdown = Math.max(0, countdown - dt);
        if (bbMomos[0]) {
          bbMomos[0].x = bbPadX;
          bbMomos[0].y = padY - bbMomos[0].r;
        }
      } else {
        const steps = 2;
        const sDt = (dt * simScale) / steps;
        for (let st = 0; st < steps; st++) {
          for (let bi = bbMomos.length - 1; bi >= 0; bi--) {
            const m = bbMomos[bi];
            if (st === 0) {
              m.trail.push({ x: m.x, y: m.y });
              if (m.trail.length > 7) m.trail.shift();
            }
            m.x += m.vx * sDt;
            m.y += m.vy * sDt;
            m.angle += m.spin * sDt;

            if (m.x - m.r < 0) { m.x = m.r; m.vx = Math.abs(m.vx); m.spin = (Math.random() - 0.5) * 8; Sound.playGameSfx("bounce"); }
            if (m.x + m.r > STAGE_W) { m.x = STAGE_W - m.r; m.vx = -Math.abs(m.vx); m.spin = (Math.random() - 0.5) * 8; Sound.playGameSfx("bounce"); }
            if (m.y - m.r < 0) { m.y = m.r; m.vy = Math.abs(m.vy); m.spin = -m.spin; Sound.playGameSfx("bounce"); }

            if (m.vy > 0 && m.y + m.r >= padY && m.y - m.r <= padY + 8 && Math.abs(m.x - bbPadX) <= padW / 2 + m.r) {
              const hit = (m.x - bbPadX) / (padW / 2);
              const angle = hit * (Math.PI * 0.36);
              const spd = Math.min(265, Math.hypot(m.vx, m.vy) * 1.01);
              m.vx = Math.sin(angle) * spd;
              m.vy = -Math.cos(angle) * spd;
              m.y = padY - m.r - 0.5;
              m.spin = hit * 7 + padVx * 0.015;
              Sound.playGameSfx("bounce");
            }

            for (let i = bbBricks.length - 1; i >= 0; i--) {
              const br = bbBricks[i];
              const cx = Math.max(br.x, Math.min(m.x, br.x + br.w));
              const cy = Math.max(br.y, Math.min(m.y, br.y + br.h));
              if (Math.hypot(m.x - cx, m.y - cy) <= m.r) {
                if (bbFireT <= 0) {
                  const ox = Math.min(m.x + m.r - br.x, br.x + br.w - (m.x - m.r));
                  const oy = Math.min(m.y + m.r - br.y, br.y + br.h - (m.y - m.r));
                  if (ox < oy) m.vx = -m.vx;
                  else m.vy = -m.vy;
                  m.spin = (m.vx >= 0 ? 1 : -1) * (4 + Math.random() * 5);
                }
                br.hp = bbFireT > 0 ? 0 : br.hp - 1;
                br.flash = 0.14;
                bbShakeT = 0.06;
                Sound.playGameSfx("brick");
                if (br.hp <= 0) {
                  bbBricks.splice(i, 1);
                  score += 10;
                  for (let k = 0; k < 7; k++) {
                    bbShards.push({
                      x: br.x + Math.random() * br.w,
                      y: br.y + Math.random() * br.h,
                      vx: (Math.random() - 0.5) * 130,
                      vy: -30 - Math.random() * 80,
                      s: 2.5 + Math.random() * 2.5,
                      rot: Math.random() * 6,
                      vr: (Math.random() - 0.5) * 9,
                      life: 0,
                      max: 0.55,
                      color: br.color,
                    });
                  }
                  pop(br.x + br.w / 2, br.y, "+10", br.color);
                  if (Math.random() < 0.22) {
                    const kind: BrickBuffKind = (["multi", "wide", "fire", "slow", "heart"] as const)[Math.floor(Math.random() * 5)];
                    bbBuffs.push({ x: br.x + br.w / 2, y: br.y + br.h / 2, vy: 82, age: 0, kind });
                  }
                  updateHud();
                } else {
                  score += 5;
                  updateHud();
                }
                if (bbFireT <= 0) break;
              }
            }

            if (m.y - m.r > STAGE_H + 12) {
              bbMomos.splice(bi, 1);
              if (bbMomos.length === 0) {
                lives--;
                Sound.play("annoyed");
                updateHud();
                if (lives <= 0) endGame("Out of hearts");
                else {
                  countdown = 1.4;
                  spawnMomoBall();
                }
              }
            }
          }
        }

        if (bbBricks.length === 0) {
          if (bbLevel >= BRICK_LEVELS.length - 1) {
            triggerBrickVictory();
            return;
          }
          bbLevel++;
          score += 50;
          Sound.playGameSfx("combo");
          buildBrickLevel();
          countdown = 3.0;
          bbMomos = [];
          spawnMomoBall();
          updateHud();
        }

        for (let i = bbBuffs.length - 1; i >= 0; i--) {
          const b = bbBuffs[i];
          b.y += b.vy * dt;
          b.age += dt;
          if (Math.abs(b.x - bbPadX) <= padW / 2 + 12 && b.y >= padY - 6 && b.y <= padY + 12) {
            bbBuffs.splice(i, 1);
            Sound.playGameSfx("powerup");
            if (b.kind === "multi") {
              const base = bbMomos[0];
              if (base) {
                spawnMomoBall(base.x, base.y, -130, -165, 2, 7.5);
                spawnMomoBall(base.x, base.y, 130, -165, 4, 7.5);
              }
              pop(b.x, padY - 12, "×3 MOMOS!", "#38BDF8");
            } else if (b.kind === "wide") {
              bbWideT = 8;
              pop(b.x, padY - 12, "WIDE!", "#4ADE80");
              updateHud();
            } else if (b.kind === "fire") {
              bbFireT = 5;
              pop(b.x, padY - 12, "FIERY MOMO!", "#FB923C");
              updateHud();
            } else if (b.kind === "slow") {
              bbSlowT = 6;
              pop(b.x, padY - 12, "SLOW!", "#BAE6FD");
              updateHud();
            } else {
              lives = Math.min(3, lives + 1);
              pop(b.x, padY - 12, "+1 ♥", "#F43F5E");
              updateHud();
            }
            continue;
          }
          if (b.y > STAGE_H + 14) bbBuffs.splice(i, 1);
        }
      }
    }

    const lv = BRICK_LEVELS[bbLevel];
    ctx.save();
    if (bbShakeT > 0) ctx.translate((Math.random() - 0.5) * 2.5, (Math.random() - 0.5) * 2.5);

    const bg = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    bg.addColorStop(0, lv.skyTop);
    bg.addColorStop(1, lv.skyBot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const glow = ctx.createRadialGradient(STAGE_W / 2, 30, 10, STAGE_W / 2, 30, 260);
    glow.addColorStop(0, lv.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    for (const br of bbBricks) {
      if (br.flash > 0) br.flash = Math.max(0, br.flash - dt);
      ctx.fillStyle = br.flash > 0 ? "#FFFFFF" : br.color;
      ctx.beginPath();
      ctx.roundRect(br.x, br.y, br.w, br.h, 3);
      ctx.fill();
      if (br.maxHp > 1 && br.hp === 1) {
        ctx.strokeStyle = "rgba(15,23,42,0.85)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(br.x + 14, br.y + 2);
        ctx.lineTo(br.x + 24, br.y + 7);
        ctx.lineTo(br.x + 36, br.y + 3);
        ctx.stroke();
      }
    }

    for (const b of bbBuffs) drawAnimatedBuff(ctx, b, t);

    for (let i = bbShards.length - 1; i >= 0; i--) {
      const s = bbShards[i];
      s.life += dt;
      if (s.life >= s.max) {
        bbShards.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 260 * dt;
      s.rot += s.vr * dt;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalAlpha = 1 - s.life / s.max;
      ctx.fillStyle = s.color;
      ctx.fillRect(-s.s / 2, -s.s / 2, s.s, s.s);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = bbWideT > 0 ? "#4ADE80" : "#E2E8F0";
    ctx.beginPath();
    ctx.roundRect(bbPadX - padW / 2, padY, padW, 7, 3.5);
    ctx.fill();

    playerBot.update(dt);
    fieryBot.update(dt);
    for (const bot of babyBots) bot.update(dt);

    for (const m of bbMomos) {
      for (let i = 0; i < m.trail.length; i++) {
        const tr = m.trail[i];
        ctx.globalAlpha = (i / m.trail.length) * 0.25;
        ctx.fillStyle = bbFireT > 0 ? "#FB923C" : lv.accent;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, m.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (bbFireT > 0) drawFieryAura(ctx, m.x, m.y, t, 20);
      const bot = bbFireT > 0 ? fieryBot : m.botIdx < 0 ? playerBot : babyBots[m.botIdx];
      const box = m.r * 3.4;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.translate(-box / 2, -box / 2);
      bot.draw(ctx, box, box);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawGalagaShip(ctx: CanvasRenderingContext2D, x: number, y: number, tilt: number, t: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    if (mgInvulnT > 0 && Math.floor(t * 14) % 2 === 0) ctx.globalAlpha = 0.4;

    // Steady twin plasma thrusters (no flickering)
    ctx.fillStyle = "#38BDF8";
    ctx.beginPath();
    ctx.moveTo(-7.5, 9);
    ctx.lineTo(-5, 16);
    ctx.lineTo(-2.5, 9);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(2.5, 9);
    ctx.lineTo(5, 16);
    ctx.lineTo(7.5, 9);
    ctx.fill();

    // Sleek shaded Galaga Starfighter hull & swept wings
    const wingG = ctx.createLinearGradient(0, -16, 0, 11);
    wingG.addColorStop(0, "#F8FAFC");
    wingG.addColorStop(1, "#94A3B8");
    ctx.fillStyle = wingG;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(5, -7);
    ctx.lineTo(19, 5);
    ctx.lineTo(19, 10);
    ctx.lineTo(11, 8);
    ctx.lineTo(8, 11);
    ctx.lineTo(-8, 11);
    ctx.lineTo(-11, 8);
    ctx.lineTo(-19, 10);
    ctx.lineTo(-19, 5);
    ctx.lineTo(-5, -7);
    ctx.closePath();
    ctx.fill();

    // Red wing accents & twin forward laser cannons
    ctx.fillStyle = "#EF4444";
    ctx.beginPath();
    ctx.moveTo(-19, 5);
    ctx.lineTo(-13, 0);
    ctx.lineTo(-13, 8);
    ctx.lineTo(-19, 10);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(19, 5);
    ctx.lineTo(13, 0);
    ctx.lineTo(13, 8);
    ctx.lineTo(19, 10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#38BDF8";
    ctx.fillRect(-16, -5, 2.2, 8);
    ctx.fillRect(13.8, -5, 2.2, 8);
    ctx.fillRect(-1.4, -18, 2.8, 5);

    // Open crystal cockpit rim + full uncropped real BotEngine Momo piloting!
    ctx.fillStyle = "#0B1224";
    ctx.beginPath();
    ctx.ellipse(0, 1, 10.5, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(-17, -18);
    playerBot.draw(ctx, 34, 34);
    ctx.restore();

    ctx.strokeStyle = "rgba(186, 230, 253, 0.5)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 1, 10.5, 0.15, Math.PI - 0.15);
    ctx.stroke();

    ctx.restore();
  }

  function drawGalagaBuff(ctx: CanvasRenderingContext2D, b: GalagaBuff, t: number) {
    const col = b.kind === "dual" ? "#FDE047" : b.kind === "rapid" ? "#4ADE80" : "#F43F5E";
    const sway = Math.sin(b.age * 4.5) * 0.14;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(sway);

    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
    aura.addColorStop(0, col + "55");
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();

    if (b.kind === "dual") {
      // Two glowing mini Galaga starfighters side-by-side
      const gap = 5 + Math.sin(t * 6) * 1.2;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * gap, 0);
        ctx.fillStyle = "#FDE047";
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(4.5, 4);
        ctx.lineTo(0, 2);
        ctx.lineTo(-4.5, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (b.kind === "rapid") {
      // Triple upward-streaming neon laser bolts inside rotating ring
      ctx.save();
      ctx.rotate(t * 2.5);
      ctx.strokeStyle = "rgba(74, 222, 128, 0.7)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#4ADE80";
      const off = (t * 28) % 6;
      for (const lx of [-3.5, 0, 3.5]) {
        ctx.beginPath();
        ctx.roundRect(lx - 1, -5 - off * 0.4, 2, 7, 1);
        ctx.fill();
      }
    } else {
      // Popping glossy red 3D heart
      const beat = 1 + Math.abs(Math.sin(b.age * 6.5)) * 0.22;
      ctx.scale(beat, beat);
      const hg = ctx.createRadialGradient(-2.5, -3, 1, 0, 1, 10);
      hg.addColorStop(0, "#FF9AA2");
      hg.addColorStop(0.42, "#F43F5E");
      hg.addColorStop(1, "#9F1239");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(0, 7.5);
      ctx.bezierCurveTo(-10, 1.5, -10, -6.5, -4.5, -6.5);
      ctx.bezierCurveTo(-1.5, -6.5, 0, -4, 0, -2.8);
      ctx.bezierCurveTo(0, -4, 1.5, -6.5, 4.5, -6.5);
      ctx.bezierCurveTo(10, -6.5, 10, 1.5, 0, 7.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.beginPath();
      ctx.ellipse(-3.6, -3.2, 1.9, 1.0, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGalagaEnemy(ctx: CanvasRenderingContext2D, en: GalagaEnemy, t: number) {
    const flap = Math.sin(t * 8.5 + en.phase) > 0 ? 1 : 0.72;
    ctx.save();
    ctx.translate(en.x, en.y);
    ctx.rotate(en.heading);

    // Flapping Galaga alien wings behind Momo
    ctx.fillStyle = en.col;
    const span = en.kind === 2 ? 14 : en.kind === 1 ? 11.5 : 10;
    ctx.beginPath();
    ctx.moveTo(-span * flap, -3);
    ctx.lineTo(-4, -7);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(span * flap, -3);
    ctx.lineTo(4, -7);
    ctx.lineTo(4, 5);
    ctx.closePath();
    ctx.fill();

    // Real BotEngine Momo body inside!
    const bot =
      en.kind === 2 ? (en.hitOnce ? babyBots[2] : fieryBot)
        : en.kind === 1 ? babyBots[4]
          : babyBots[6];
    const box = en.kind === 2 ? 22 : en.kind === 1 ? 19 : 17;
    ctx.save();
    ctx.translate(-box / 2, -box / 2);
    bot.draw(ctx, box, box);
    ctx.restore();

    if (en.hasCaptured) {
      ctx.save();
      ctx.translate(0, -15);
      ctx.scale(0.65, 0.65);
      drawGalagaShip(ctx, 0, 0, 0, t);
      ctx.restore();
    }
    ctx.restore();
  }

  function tickMomoGalaga(dt: number, t: number, ctx: CanvasRenderingContext2D) {
    // 3-layer parallax arcade space background
    const bg = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    bg.addColorStop(0, "#000000");
    bg.addColorStop(1, "#040714");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    for (const s of galagaStars) {
      s.y = (s.y + s.vy * dt) % STAGE_H;
      ctx.globalAlpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 4 + s.p));
      ctx.fillStyle = s.col;
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;

    fieryBot.update(dt);
    babyBots[2].update(dt);
    babyBots[4].update(dt);
    babyBots[6].update(dt);

    const dualActive = mgDualPermanent || mgDualT > 0;
    const challenge = isGalagaChallenging(mgWave);

    if (!gameOver) {
      if (keys.has("ArrowLeft")) mgTargetX = Math.max(20, mgTargetX - 245 * dt);
      if (keys.has("ArrowRight")) mgTargetX = Math.min(STAGE_W - 20, mgTargetX + 245 * dt);
      const margin = dualActive ? 28 : 16;
      mgTargetX = Math.max(margin, Math.min(STAGE_W - margin, mgTargetX));
      mgPrevX = mgShipX;
      mgShipX += (mgTargetX - mgShipX) * Math.min(1, dt * 13);

      if (mgDualT > 0) { mgDualT = Math.max(0, mgDualT - dt); if (mgDualT === 0) updateHud(); }
      if (mgRapidT > 0) { mgRapidT = Math.max(0, mgRapidT - dt); if (mgRapidT === 0) updateHud(); }
      if (mgInvulnT > 0) mgInvulnT = Math.max(0, mgInvulnT - dt);
      if (countdown > 0) countdown = Math.max(0, countdown - dt);

      // Continuous automatic lasers (max 2 per ship = 2 single, 4 dual)
      const maxLasers = dualActive ? 4 : 2;
      mgFireT -= dt;
      if (mgFireT <= 0 && mgLasers.length < maxLasers && countdown <= 1.2) {
        mgFireT = mgRapidT > 0 ? 0.14 : 0.23;
        Sound.playGameSfx("laser");
        if (dualActive) {
          mgLasers.push({ x: mgShipX - 13, y: STAGE_H - 28, vx: 0, vy: -300 });
          mgLasers.push({ x: mgShipX + 13, y: STAGE_H - 28, vx: 0, vy: -300 });
        } else {
          mgLasers.push({ x: mgShipX, y: STAGE_H - 28, vx: 0, vy: -300 });
        }
      }

      // Diving & Boss Tractor Beam triggers once formation settles
      const settled = mgEnemies.filter((e) => e.state === "grid");
      const activeDivers = mgEnemies.filter((e) => e.state === "diving" || e.state === "beam").length;
      mgEnemyFireT -= dt;
      if (!challenge && mgEnemyFireT <= 0 && settled.length > 0 && activeDivers < 2) {
        mgEnemyFireT = Math.max(0.9, 1.8 - mgWave * 0.06);
        const pick = settled[Math.floor(Math.random() * settled.length)];
        if (pick.kind === 2 && !dualActive && !mgCaptured && Math.random() < 0.35) {
          pick.state = "beam";
          pick.beamT = 0;
          pick.diveStartX = pick.x;
          pick.diveStartY = pick.y;
          Sound.playGameSfx("beam");
        } else {
          pick.state = "diving";
          pick.diveT = 0;
          pick.diveStartX = pick.x;
          pick.diveStartY = pick.y;
          pick.diveDir = mgShipX >= pick.x ? 1 : -1;
          pick.shotFired = false;
        }
      }

      // Player laser collisions
      for (let i = mgLasers.length - 1; i >= 0; i--) {
        const l = mgLasers[i];
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        if (l.y < -12) { mgLasers.splice(i, 1); continue; }
        for (let j = mgEnemies.length - 1; j >= 0; j--) {
          const en = mgEnemies[j];
          if (Math.hypot(l.x - en.x, l.y - en.y) < 12) {
            mgLasers.splice(i, 1);
            en.hp--;
            actions.blip();
            if (en.hp <= 0) {
              mgEnemies.splice(j, 1);
              Sound.playGameSfx("explode");
              const diving = en.state === "diving" || en.state === "beam";
              const pts = en.kind === 2 ? (diving ? 400 : 150) : en.kind === 1 ? (diving ? 160 : 80) : (diving ? 100 : 50);
              score += pts;
              burst(en.x, en.y, en.col, 11);
              mgWaves.push({ x: en.x, y: en.y, age: 0, col: en.col });
              pop(en.x, en.y, `+${pts}`, "#FDE047");
              if (en.hasCaptured && diving) {
                mgCaptured = false;
                mgDualPermanent = true;
                Sound.playGameSfx("powerup");
                pop(en.x, en.y - 12, "DUAL FIGHTER!", "#38BDF8");
              } else if (en.hasCaptured) {
                mgCaptured = false;
              }
              if (Math.random() < 0.12) {
                const kind = (["dual", "rapid", "heart"] as const)[Math.floor(Math.random() * 3)];
                mgBuffs.push({ x: en.x, y: en.y, vy: 62, age: 0, kind });
              }
              updateHud();
            } else {
              actions.blip();
              en.hitOnce = true;
              en.col = "#22D3EE";
            }
            break;
          }
        }
      }

      // Update enemies (snake entrance, breathing grid, diving arcs, tractor beam)
      const breathe = 1 + Math.sin(t * 2.2) * 0.04;
      for (let i = mgEnemies.length - 1; i >= 0; i--) {
        const en = mgEnemies[i];
        if (en.state === "entering" || en.state === "challenge") {
          if (en.enterDelay > 0) { en.enterDelay -= dt; continue; }
          en.enterT += dt * 0.55;
          const p = en.enterT;
          if (en.state === "challenge") {
            const nx = STAGE_W / 2 + Math.sin(p * Math.PI * 2.2) * 230 * en.enterSide;
            const ny = 24 + Math.sin(p * Math.PI * 4) * 48 + p * 120;
            en.heading = Math.atan2(nx - en.x, ny - en.y) * 0.5;
            en.x = nx;
            en.y = ny;
            if (p >= 1) { mgEnemies.splice(i, 1); continue; }
          } else if (p >= 1) {
            en.state = "grid";
            en.heading = 0;
          } else {
            const ease = 1 - Math.pow(1 - p, 2);
            const snake = Math.sin(p * Math.PI * 2.4) * 90 * (1 - p) * en.enterSide;
            const loopY = Math.sin(p * Math.PI) * 65 * (1 - p);
            const sx = STAGE_W / 2 + en.enterSide * 250;
            const nx = sx + (en.baseX - sx) * ease + snake;
            const ny = -20 + (en.baseY + 20) * ease + loopY;
            en.heading = Math.atan2(nx - en.x, ny - en.y) * 0.4 * (1 - p);
            en.x = nx;
            en.y = ny;
          }
        } else if (en.state === "grid") {
          const tx = STAGE_W / 2 + (en.baseX - STAGE_W / 2) * breathe + Math.sin(t * 1.1) * 14;
          en.x += (tx - en.x) * Math.min(1, dt * 8);
          en.y += (en.baseY - en.y) * Math.min(1, dt * 8);
          en.heading *= 0.8;
        } else if (en.state === "diving") {
          en.diveT += dt * 0.46;
          const p = en.diveT;
          const nx = en.diveStartX + Math.sin(p * Math.PI * 2) * 62 * en.diveDir;
          const ny = en.diveStartY + p * (STAGE_H - en.diveStartY + 28);
          en.heading = Math.atan2(nx - en.x, ny - en.y) * 0.6;
          en.x = nx;
          en.y = ny;
          if (!en.shotFired && p > 0.24) {
            en.shotFired = true;
            const dx = mgShipX - en.x;
            const dy = (STAGE_H - 18) - en.y;
            const len = Math.hypot(dx, dy) || 1;
            mgELasers.push({ x: en.x, y: en.y + 6, vx: (dx / len) * 102, vy: (dy / len) * 102 });
          }
          if (en.y > STAGE_H + 16) {
            en.y = -16;
            en.state = "entering";
            en.enterT = 0.72;
            en.enterDelay = 0;
            en.heading = 0;
          }
        } else if (en.state === "beam") {
          en.beamT += dt;
          if (en.beamT < 0.7) {
            const p = en.beamT / 0.7;
            en.x = en.diveStartX + (mgShipX - en.diveStartX) * 0.25 * p;
            en.y = en.diveStartY + (STAGE_H - 86 - en.diveStartY) * p;
          } else if (en.beamT < 3.0) {
            if (!dualActive && !mgCaptured && mgInvulnT <= 0 && Math.abs(mgShipX - en.x) < 22) {
              en.hasCaptured = true;
              mgCaptured = true;
              lives--;
              mgInvulnT = 1.6;
              playerBot.triggerEmote("annoyed", 0.55);
              pop(en.x, en.y + 20, "CAPTURED!", "#38BDF8");
              updateHud();
              if (lives <= 0) endGame(`Reached Stage ${mgWave}`);
            }
          } else {
            en.state = "entering";
            en.enterT = 0.65;
            en.enterDelay = 0;
          }
        }

        const hitHalf = dualActive ? 22 : 12;
        if (mgInvulnT <= 0 && Math.abs(en.x - mgShipX) < hitHalf && Math.abs(en.y - (STAGE_H - 18)) < 14) {
          mgEnemies.splice(i, 1);
          burst(mgShipX, STAGE_H - 18, "#EF4444", 16);
          mgWaves.push({ x: mgShipX, y: STAGE_H - 18, age: 0, col: "#EF4444" });
          if (mgDualPermanent) { mgDualPermanent = false; mgInvulnT = 1.5; Sound.play("annoyed"); }
          else { lives--; mgInvulnT = 1.6; playerBot.triggerEmote("annoyed", 0.55); }
          updateHud();
          if (lives <= 0) endGame(`Reached Stage ${mgWave}`);
        }
      }

      for (let i = mgELasers.length - 1; i >= 0; i--) {
        const b = mgELasers[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.y > STAGE_H + 12 || b.x < -12 || b.x > STAGE_W + 12) { mgELasers.splice(i, 1); continue; }
        const hitHalf = dualActive ? 22 : 11;
        if (mgInvulnT <= 0 && Math.abs(b.x - mgShipX) < hitHalf && Math.abs(b.y - (STAGE_H - 18)) < 11) {
          mgELasers.splice(i, 1);
          burst(mgShipX, STAGE_H - 18, "#EF4444", 16);
          mgWaves.push({ x: mgShipX, y: STAGE_H - 18, age: 0, col: "#EF4444" });
          if (mgDualPermanent) { mgDualPermanent = false; mgInvulnT = 1.5; Sound.play("annoyed"); }
          else { lives--; mgInvulnT = 1.6; playerBot.triggerEmote("annoyed", 0.55); }
          updateHud();
          if (lives <= 0) endGame(`Reached Stage ${mgWave}`);
        }
      }

      for (let i = mgBuffs.length - 1; i >= 0; i--) {
        const b = mgBuffs[i];
        b.y += b.vy * dt;
        b.age += dt;
        if (Math.hypot(b.x - mgShipX, b.y - (STAGE_H - 18)) < 18) {
          mgBuffs.splice(i, 1);
          Sound.playGameSfx("powerup");
          if (b.kind === "dual") {
            mgDualT = 8;
            pop(b.x, STAGE_H - 34, "DUAL FIGHTER!", "#FDE047");
          } else if (b.kind === "rapid") {
            mgRapidT = 7;
            pop(b.x, STAGE_H - 34, "RAPID FIRE!", "#4ADE80");
          } else {
            lives = Math.min(3, lives + 1);
            pop(b.x, STAGE_H - 34, "+1 ♥", "#F43F5E");
          }
          updateHud();
          continue;
        }
        if (b.y > STAGE_H + 14) mgBuffs.splice(i, 1);
      }

      if (mgEnemies.length === 0) {
        mgWave++;
        score += challenge ? 1000 : 200;
        Sound.playGameSfx("combo");
        countdown = 2.6;
        spawnGalagaWave();
        updateHud();
      }
    }

    // Draw Boss Tractor Beams
    for (const en of mgEnemies) {
      if (en.state === "beam" && en.beamT >= 0.7 && en.beamT < 3.0) {
        const pulse = (Math.sin(t * 14) + 1) * 0.5;
        const g = ctx.createLinearGradient(en.x, en.y + 8, en.x, STAGE_H - 6);
        g.addColorStop(0, "rgba(56, 189, 248, 0.55)");
        g.addColorStop(1, "rgba(56, 189, 248, 0.12)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(en.x - 5, en.y + 8);
        ctx.lineTo(en.x - 26, STAGE_H - 6);
        ctx.lineTo(en.x + 26, STAGE_H - 6);
        ctx.lineTo(en.x + 5, en.y + 8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(186, 230, 253, ${0.4 + pulse * 0.4})`;
        ctx.lineWidth = 1.5;
        for (let r = 0; r < 5; r++) {
          const y = en.y + 18 + r * 14 + ((t * 45) % 14);
          if (y < STAGE_H - 8) {
            const hw = 6 + ((y - en.y) / 80) * 18;
            ctx.beginPath();
            ctx.moveTo(en.x - hw, y);
            ctx.lineTo(en.x + hw, y);
            ctx.stroke();
          }
        }
      }
    }

    // Explosion shockwave rings
    for (let i = mgWaves.length - 1; i >= 0; i--) {
      const wv = mgWaves[i];
      wv.age += dt;
      if (wv.age >= 0.45) { mgWaves.splice(i, 1); continue; }
      const p = wv.age / 0.45;
      ctx.save();
      ctx.strokeStyle = wv.col;
      ctx.lineWidth = 2 * (1 - p);
      ctx.globalAlpha = 1 - p;
      ctx.beginPath();
      ctx.arc(wv.x, wv.y, 6 + p * 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const en of mgEnemies) drawGalagaEnemy(ctx, en, t);

    ctx.shadowColor = "#38BDF8";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "#BAE6FD";
    for (const l of mgLasers) {
      ctx.beginPath();
      ctx.roundRect(l.x - 1.4, l.y - 5, 2.8, 10, 1.4);
      ctx.fill();
    }
    ctx.shadowColor = "#F97316";
    ctx.fillStyle = "#FB923C";
    for (const b of mgELasers) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    for (const b of mgBuffs) {
      drawGalagaBuff(ctx, b, t);
    }

    playerBot.lookX = Math.max(-1, Math.min(1, (mgTargetX - mgShipX) * 0.08));
    playerBot.lookY = -0.3;
    playerBot.update(dt);
    const tilt = Math.max(-0.2, Math.min(0.2, (mgShipX - mgPrevX) * 0.028));
    if (dualActive) {
      drawGalagaShip(ctx, mgShipX - 13, STAGE_H - 20, tilt, t);
      drawGalagaShip(ctx, mgShipX + 13, STAGE_H - 20, tilt, t);
    } else {
      drawGalagaShip(ctx, mgShipX, STAGE_H - 20, tilt, t);
    }
  }

  function tick2048(dt: number, nowMs: number, ctx: CanvasRenderingContext2D) {
    if (!gameOver && countdown > 0) countdown = Math.max(0, countdown - dt);

    const rr = (X: number, Y: number, W: number, H: number, r: number, fill: string) => {
      ctx.beginPath();
      ctx.roundRect(X, Y, W, H, r);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const drawTile = (v: number, r: number, c: number, s: number) => {
      const X = B2048_OX + B2048_G + c * (B2048_T + B2048_G) + B2048_T / 2;
      const Y = B2048_OY + B2048_G + r * (B2048_T + B2048_G) + B2048_T / 2;
      const w = B2048_T * s;
      rr(X - w / 2, Y - w / 2, w, w, 8 * s, COL_2048[v] || "#e5bb58");
      ctx.fillStyle = v >= 2048 ? "#2a1f10" : "#f4efe7";
      ctx.font = `700 ${(v < 100 ? 18 : v < 1000 ? 15 : 12.5) * s}px system-ui`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(v), X, Y + 1);
    };

    const g = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    g.addColorStop(0, "#17161a");
    g.addColorStop(1, "#1d1a18");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    rr(B2048_OX, B2048_OY, B2048_S, B2048_S, 13, "#121114");
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        rr(B2048_OX + B2048_G + c * (B2048_T + B2048_G), B2048_OY + B2048_G + r * (B2048_T + B2048_G), B2048_T, B2048_T, 8, "rgba(255,255,255,.045)");
      }
    }

    const p = g2048Anim ? Math.min(1, (nowMs - g2048Anim.t) / 110) : 1;
    const ease = 1 - Math.pow(1 - p, 3);
    const lerp = (a: number, b: number) => a + (b - a) * ease;
    if (g2048Anim) {
      for (const q of g2048Anim.ghosts) {
        if (q.from) drawTile(q.v, lerp(q.from[0], q.r), lerp(q.from[1], q.c), 1);
      }
    }
    for (const q of g2048Tiles) {
      if (g2048Anim && q.from) {
        drawTile(q.old ?? q.v, lerp(q.from[0], q.r), lerp(q.from[1], q.c), 1);
        continue;
      }
      let s = 1;
      if (q.born) s = Math.min(1, 0.5 + (nowMs - q.born) / 220);
      if (q.pop) {
        const k = (nowMs - q.pop) / 150;
        if (k < 1) s = 1 + 0.13 * Math.sin(k * Math.PI);
      }
      drawTile(q.v, q.r, q.c, s);
    }

    if (g2048Mood > 0 && g2048Mood < 90) {
      g2048Mood -= dt;
      if (g2048Mood <= 0) {
        g2048Bot.eyeOverride = null;
        g2048Bot.eyeOverrideUntil = 0;
      }
    }
    g2048Bot.update(dt);
    ctx.save();
    ctx.translate(100 - 38, 92 - 38);
    g2048Bot.draw(ctx, 76, 76);
    ctx.restore();

    const top = Math.max(2, ...g2048Tiles.map((q) => q.v));
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "500 11px system-ui";
    ctx.fillStyle = "#8e939c";
    ctx.fillText(`Top tile ${top}`, 100, 146);
    ctx.fillText("Arrows · WASD · drag", 496, 152);
    for (const [k, X, Y] of [["↑", 496, 82], ["←", 472, 106], ["↓", 496, 106], ["→", 520, 106]] as const) {
      rr(X - 10, Y - 10, 20, 20, 6, "rgba(255,255,255,.06)");
      ctx.fillStyle = "#b9b4ac";
      ctx.fillText(k, X, Y + 1);
    }
  }

  function drawPickerCard(c: PickerCard, dt: number) {
    const x = c.ctx;
    const t = c.t;
    x.clearRect(0, 0, 110, 142);

    const rr = (X: number, Y: number, W: number, H: number, r: number, fill: string) => {
      x.beginPath(); x.roundRect(X, Y, W, H, r); x.fillStyle = fill; x.fill();
    };
    const dot = (X: number, Y: number, r: number, f: string) => {
      x.beginPath(); x.arc(X, Y, r, 0, Math.PI * 2); x.fillStyle = f; x.fill();
    };
    const sky = (a: string, b: string) => {
      const g = x.createLinearGradient(0, 0, 0, 142);
      g.addColorStop(0, a); g.addColorStop(1, b);
      x.fillStyle = g; x.fillRect(0, 0, 110, 142);
    };
    const star = (X: number, Y: number, r: number, f: string) => {
      x.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const q = i % 2 ? r * 0.46 : r;
        x.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q);
      }
      x.closePath(); x.fillStyle = f; x.fill();
    };
    const momo = (cx: number, cy: number, s: number, rot = 0) => {
      x.save(); x.translate(cx, cy); x.rotate(rot); x.translate(-s / 2, -s / 2);
      c.bot.draw(x, s, s);
      x.restore();
    };
    const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
    const easeOut = (u: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 3);

    if (c.id === "starcatch") {
      sky("#171b2e", "#2c2a40");
      [[14, 18], [38, 40], [92, 56], [70, 14], [22, 66], [99, 24], [56, 62]].forEach(([X, Y], i) =>
        dot(X, Y, 0.9, `rgba(240,232,214,${0.45 + 0.3 * Math.sin(t * 2 + i)})`),
      );
      dot(86, 27, 9, "#eadfc4"); dot(82, 24, 8.5, "#1c2033");
      if (!c.hot || t >= 1.3) {
        star(42, 30, 8, "#e8b65a"); star(76, 62, 5, "#d9a85a");
      } else if (t < 1.0) {
        const y1 = 30 + t * 95, y2 = 62 + t * 95;
        x.save(); x.shadowColor = "#38BDF8"; x.shadowBlur = 12;
        if (y1 < 120) star(42, y1, 8, "#7DD3FC");
        if (y2 < 120) star(76, y2, 5, "#7DD3FC");
        x.restore();
      } else {
        x.save(); x.globalAlpha = (t - 1.0) / 0.3;
        star(42, 30, 8, "#e8b65a"); star(76, 62, 5, "#d9a85a");
        x.restore();
      }
      x.fillStyle = "#232437";
      x.beginPath(); x.moveTo(0, 118); x.quadraticCurveTo(30, 92, 66, 116); x.quadraticCurveTo(90, 100, 110, 112); x.lineTo(110, 142); x.lineTo(0, 142); x.fill();
      x.fillStyle = "#1a1c2a"; x.fillRect(0, 122, 110, 20);
      momo(55, 104, 56);
    } else if (c.id === "fruitslasher") {
      sky("#33221a", "#1d1411");
      x.strokeStyle = "rgba(255,220,185,0.05)"; x.lineWidth = 1;
      for (let X = 18; X < 110; X += 27) { x.beginPath(); x.moveTo(X, 0); x.lineTo(X, 142); x.stroke(); }
      const cx = 55, cy = 48;
      if (!c.hot) {
        x.save(); x.translate(cx, cy);
        const r = 20;
        const g = x.createRadialGradient(-r * 0.3, -r * 0.35, 2, 0, 0, r * 1.1);
        g.addColorStop(0, "#4ADE80"); g.addColorStop(0.55, "#15803D"); g.addColorStop(1, "#052E16");
        x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, r * 1.1, r * 0.92, 0, 0, Math.PI * 2); x.fill();
        x.strokeStyle = "#064E3B"; x.lineWidth = 2;
        for (const sx of [-6.5, 0, 6.5]) { x.beginPath(); x.moveTo(sx, -r * 0.82); x.quadraticCurveTo(sx + 2.8, 0, sx, r * 0.82); x.stroke(); }
        x.fillStyle = "rgba(255,255,255,0.28)";
        x.beginPath(); x.ellipse(-r * 0.32, -r * 0.32, r * 0.25, r * 0.13, -0.5, 0, Math.PI * 2); x.fill();
        x.restore();
      } else {
        if (t > 0.12) {
          const sp = Math.min(1, (t - 0.12) / 0.25);
          const mist = x.createRadialGradient(cx, cy, 2, cx, cy, 62 * sp);
          mist.addColorStop(0, `rgba(220, 38, 38, ${0.25 * (1 - Math.min(0.55, t * 0.35))})`);
          mist.addColorStop(1, "transparent");
          x.fillStyle = mist; x.fillRect(0, 0, 110, 142);
          for (const d of c.drops) {
            if (t < 1.3) { d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 170 * dt; d.vx *= 0.96; d.x = Math.max(4, Math.min(106, d.x)); d.y = Math.min(138, d.y); }
            else if (d.drip && d.y < 138) d.y += 6 * dt;
            const alpha = Math.max(0.25, 1 - Math.max(0, t - 1.2) * 0.35);
            x.fillStyle = `rgba(225, 48, 48, ${alpha})`;
            x.beginPath(); x.arc(d.x, d.y, d.r, 0, Math.PI * 2); x.fill();
          }
        }
        const half = (hx: number, hy: number, r: number, rot: number, side: number) => {
          x.save(); x.translate(hx, hy); x.rotate(rot);
          const a1 = side < 0 ? Math.PI / 2 : -Math.PI / 2, a2 = side < 0 ? Math.PI * 1.5 : Math.PI / 2;
          const rg = x.createRadialGradient(0, 0, r * 0.7, 0, 0, r);
          rg.addColorStop(0, "#22C55E"); rg.addColorStop(1, "#14532D");
          x.fillStyle = rg; x.beginPath(); x.arc(0, 0, r, a1, a2); x.closePath(); x.fill();
          x.fillStyle = "#ECFDF5"; x.beginPath(); x.arc(0, 0, r * 0.86, a1, a2); x.closePath(); x.fill();
          const fg = x.createRadialGradient(side * 2, 0, 1, 0, 0, r * 0.8);
          fg.addColorStop(0, "#F87171"); fg.addColorStop(0.7, "#DC2626"); fg.addColorStop(1, "#991B1B");
          x.fillStyle = fg; x.beginPath(); x.arc(0, 0, r * 0.78, a1, a2); x.closePath(); x.fill();
          x.fillStyle = "#18181B";
          for (const dy of [-5, 0, 5]) { x.beginPath(); x.ellipse(side * 5, dy, 0.95, 1.5, 0.2 * side, 0, Math.PI * 2); x.fill(); }
          x.restore();
        };
        const fallT = Math.max(0, t - 0.14);
        const sep = Math.min(26, fallT * 36), dropY = 0.5 * 210 * fallT * fallT;
        const halfAlpha = Math.max(0, 1 - Math.max(0, (cy + dropY - 108) / 36));
        if (halfAlpha > 0.02) {
          x.save(); x.globalAlpha = halfAlpha;
          half(cx - 3 - sep, cy + dropY, 19, 0.55 - fallT * 1.4, -1);
          half(cx + 3 + sep, cy + dropY, 19, 0.55 + fallT * 1.5, 1);
          x.restore();
        }
        const k = Math.min(1, t / 0.14);
        const a = t < 0.18 ? 1 : Math.max(0, 1 - (t - 0.18) / 0.25);
        if (k > 0.02 && a > 0.01) {
          const steps = 22, pts: Array<{ x: number; y: number; u: number }> = [];
          for (let i = 0; i <= steps; i++) {
            const u = (i / steps) * k;
            pts.push({ x: (1 - u) * (1 - u) * 12 + 2 * (1 - u) * u * 50 + u * u * 98, y: (1 - u) * (1 - u) * 72 + 2 * (1 - u) * u * 34 + u * u * 22, u: i / steps });
          }
          x.save(); x.globalAlpha = a; x.shadowColor = "rgba(226,232,240,0.7)"; x.shadowBlur = 6; x.fillStyle = "#F8FAFC";
          x.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i], nxt = pts[Math.min(pts.length - 1, i + 1)], prv = pts[Math.max(0, i - 1)];
            const dx = nxt.x - prv.x, dy = nxt.y - prv.y, len = Math.hypot(dx, dy) || 1, w = Math.sin(p.u * Math.PI) * 3;
            if (i === 0) x.moveTo(p.x - (dy / len) * w, p.y + (dx / len) * w);
            else x.lineTo(p.x - (dy / len) * w, p.y + (dx / len) * w);
          }
          for (let i = pts.length - 1; i >= 0; i--) {
            const p = pts[i], nxt = pts[Math.min(pts.length - 1, i + 1)], prv = pts[Math.max(0, i - 1)];
            const dx = nxt.x - prv.x, dy = nxt.y - prv.y, len = Math.hypot(dx, dy) || 1, w = Math.sin(p.u * Math.PI) * 3;
            x.lineTo(p.x + (dy / len) * w, p.y - (dx / len) * w);
          }
          x.closePath(); x.fill(); x.restore();
        }
        if (t > 0.06 && t < 0.34) {
          x.save(); x.globalAlpha = 1 - (t - 0.06) / 0.28; x.strokeStyle = "#FFFBEB"; x.lineWidth = 1.4;
          for (let i = 0; i < 4; i++) {
            const ang = -0.8 + i * 1.1, r1 = 4 + (t - 0.06) * 45, r2 = r1 + 6;
            x.beginPath(); x.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1); x.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2); x.stroke();
          }
          x.restore();
        }
      }
      momo(55, 110, 50);
    } else if (c.id === "brickbreaker") {
      sky("#1b222b", "#161a20");
      if (!c.hot || t >= 1.35) {
        c.bricks.forEach((bk) => { if (bk.alive) rr(bk.x, bk.y, bk.w, bk.h, 3, bk.c); });
        x.setLineDash([2, 4]); x.strokeStyle = "rgba(255,255,255,.22)";
        x.beginPath(); x.moveTo(68, 60); x.lineTo(50, 90); x.lineTo(56, 118); x.stroke();
        x.setLineDash([]);
        momo(50, 90, 42, 0);
        rr(34, 122, 46, 7, 3.5, "#d8d3ca");
      } else {
        let mx: number, my: number, padX: number;
        if (t < 0.40) {
          const u = easeOut(t / 0.40);
          mx = lerp(50, 66, u); my = lerp(90, 54, u); padX = lerp(34, 24, u);
        } else if (t < 0.92) {
          const u = (t - 0.40) / 0.52;
          mx = lerp(66, 44, u); my = lerp(54, 108, u * u); padX = lerp(24, 21, u);
          if (c.bricks[10]?.alive) { c.bricks[10].alive = false; c.bricks[10].flash = 1; }
          if (t > 0.46 && c.bricks[14]?.alive) { c.bricks[14].alive = false; c.bricks[14].flash = 1; }
        } else {
          const u = easeOut((t - 0.92) / 0.43);
          mx = lerp(44, 50, u); my = lerp(108, 90, u); padX = lerp(21, 34, u);
        }
        c.bricks.forEach((bk) => {
          if (bk.alive) rr(bk.x, bk.y, bk.w, bk.h, 3, bk.c);
          else if (bk.flash > 0) {
            bk.flash = Math.max(0, bk.flash - dt * 4.5);
            x.save(); x.globalAlpha = bk.flash; rr(bk.x - 1, bk.y - 1, bk.w + 2, bk.h + 2, 3, "#ffffff"); x.restore();
          }
        });
        momo(mx, my, 42, Math.sin(t * 5) * 0.14);
        rr(padX, 122, 46, 7, 3.5, "#d8d3ca");
      }
    } else if (c.id === "momogalaga") {
      sky("#141624", "#211d34");
      const active = c.hot && t < 1.3;
      [[14, 20], [92, 16], [26, 68], [86, 74], [54, 32], [38, 14], [76, 42], [18, 98], [94, 96]].forEach(([X, Y]) => {
        if (!active) dot(X, Y, 0.9, "rgba(235,230,248,0.5)");
        else rr(X, (Y + t * 185) % 142, 1.5, 14, 0.75, "rgba(186,230,253,0.72)");
      });
      const yOff = active ? -Math.sin((t / 1.3) * Math.PI) * 18 : 0;
      x.save(); x.translate(55, 96 + yOff);
      x.fillStyle = "#38BDF8";
      x.beginPath(); x.moveTo(-7, 15); x.lineTo(-4.5, 24); x.lineTo(-2, 15); x.fill();
      x.beginPath(); x.moveTo(2, 15); x.lineTo(4.5, 24); x.lineTo(7, 15); x.fill();
      const wingG = x.createLinearGradient(0, -24, 0, 16);
      wingG.addColorStop(0, "#E2E8F0"); wingG.addColorStop(1, "#64748B");
      x.fillStyle = wingG;
      x.beginPath();
      x.moveTo(0, -25); x.lineTo(7, -10); x.lineTo(27, 8); x.lineTo(24, 15); x.lineTo(11, 11); x.lineTo(8, 16);
      x.lineTo(-8, 16); x.lineTo(-11, 11); x.lineTo(-24, 15); x.lineTo(-27, 8); x.lineTo(-7, -10);
      x.closePath(); x.fill();
      x.fillStyle = "#c96c6b";
      x.beginPath(); x.moveTo(-27, 8); x.lineTo(-18, 0); x.lineTo(-17, 11); x.lineTo(-24, 15); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(27, 8); x.lineTo(18, 0); x.lineTo(17, 11); x.lineTo(24, 15); x.closePath(); x.fill();
      x.fillStyle = "#7DD3FC";
      x.fillRect(-19, -5, 2, 8); x.fillRect(17, -5, 2, 8); x.fillRect(-1.2, -26, 2.4, 5);
      x.fillStyle = "#0B1224"; x.beginPath(); x.ellipse(0, 2, 13, 10, 0, 0, Math.PI * 2); x.fill();
      momo(0, 2, 40);
      x.strokeStyle = "rgba(186, 230, 253, 0.45)"; x.lineWidth = 1;
      x.beginPath(); x.arc(0, 2, 13, 0.15, Math.PI - 0.15); x.stroke();
      x.restore();
    } else {
      sky("#2a2521", "#1f1c1a");
      momo(55, 34, 44, 0);
      rr(11, 51, 88, 80, 10, "#161412");
      const drawTile = (v: string, bg: string, fg: string, X: number, Y: number, sc = 1) => {
        x.save(); x.translate(X + 19, Y + 17); x.scale(sc, sc);
        rr(-19, -17, 38, 34, 7, bg);
        x.fillStyle = fg; x.font = `700 ${v === "2048" ? 12 : 15}px system-ui`;
        x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(v, 0, 1);
        x.restore();
      };
      const items: Array<[string, string, string, number, number, number]> = [
        ["2", "#3a3a40", "#f3eee6", 15, 55, 0],
        ["4", "#4a423b", "#f3eee6", 57, 55, 0.12],
        ["8", "#80583d", "#f3eee6", 15, 93, 0.24],
        ["2048", "#d9ae55", "#2a1f10", 57, 93, 0.36],
      ];
      if (!c.hot || t >= 1.3) {
        items.forEach(([v, bg, fg, X, Y]) => drawTile(v, bg, fg, X, Y, 1));
      } else {
        items.forEach(([v, bg, fg, X, Y, delay], idx) => {
          const lt = Math.max(0, Math.min(1, (t - delay) / 0.38));
          const sc = 1 + 0.1 * Math.sin(lt * Math.PI);
          if (idx === 3) {
            x.save(); x.shadowColor = "rgba(217, 174, 85, 0.65)"; x.shadowBlur = 10 * Math.sin(lt * Math.PI);
            drawTile(v, bg, fg, X, Y, sc); x.restore();
          } else drawTile(v, bg, fg, X, Y, sc);
        });
      }
    }
  }

  return {
    el: root,
    sync() {
      const latest = loadAllBest();
      if (JSON.stringify(latest) !== JSON.stringify(bestScores)) {
        bestScores = latest;
        renderPicker();
      }
      if (State.view !== "games" && activeGame) {
        exitToPicker();
      }
      updateHud();
    },
    tick(nowMs: number) {
      if (State.mode !== "expanded" || State.view !== "games") {
        lastTickMs = nowMs;
        return false;
      }
      const dt = lastTickMs ? Math.min(0.05, (nowMs - lastTickMs) / 1000) : 0.016;
      lastTickMs = nowMs;

      if (!activeGame) {
        for (const c of pickerCards) {
          if (c.hot) c.t += dt;
          c.bot.update(dt);
          drawPickerCard(c, dt);
        }
        return true;
      }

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

      const t = nowMs / 1000;
      if (activeGame === "starcatch") tickStarCatcher(dt, t, ctx);
      else if (activeGame === "fruitslasher") tickFruitSlasher(dt, ctx);
      else if (activeGame === "brickbreaker") tickBrickBreaker(dt, t, ctx);
      else if (activeGame === "g2048") tick2048(dt, nowMs, ctx);
      else tickMomoGalaga(dt, t, ctx);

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
        if (p.life >= 0.72) {
          pops.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = 1 - p.life / 0.72;
        ctx.font = "700 11px system-ui";
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x - 10, p.y);
      }
      ctx.globalAlpha = 1;

      if (countdown > 0 && !gameOver) {
        const n = Math.ceil(countdown);
        if (n !== lastCountdownNum) {
          lastCountdownNum = n;
          Sound.playGameSfx("countdown");
        }
        const frac = countdown - Math.floor(countdown);
        const scale = 0.88 + frac * 0.28;
        ctx.save();
        ctx.translate(STAGE_W / 2, STAGE_H / 2 - 4);
        ctx.scale(scale, scale);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(56, 189, 248, 0.7)";
        ctx.shadowBlur = 16;
        if (activeGame === "brickbreaker") {
          ctx.font = "800 17px system-ui";
          ctx.fillStyle = "#F8FAFC";
          ctx.fillText(`LEVEL ${bbLevel + 1} · ${BRICK_LEVELS[bbLevel].name.toUpperCase()}`, 0, -24);
        } else if (activeGame === "momogalaga") {
          ctx.font = "800 17px system-ui";
          ctx.fillStyle = isGalagaChallenging(mgWave) ? "#FDE047" : "#BAE6FD";
          ctx.fillText(isGalagaChallenging(mgWave) ? "CHALLENGING STAGE" : `STAGE ${mgWave}`, 0, -24);
        }
        ctx.font = "800 36px system-ui";
        ctx.fillStyle = "#F8FAFC";
        ctx.fillText(String(n), 0, 6);
        ctx.shadowBlur = 0;
        if (activeGame !== "brickbreaker" && activeGame !== "momogalaga") {
          ctx.font = "600 11px system-ui";
          ctx.fillStyle = "#E2E8F0";
          ctx.fillText(activeGame === "fruitslasher" ? "Swipe to slice!" : activeGame === "g2048" ? "Slide to merge!" : "Get ready!", 0, 32);
        }
        ctx.restore();
      } else if (lastCountdownNum > 0 && !gameOver) {
        lastCountdownNum = 0;
        Sound.playGameSfx("go");
      }

      return !gameOver || victory || parts.length > 0 || pops.length > 0 || ripples.length > 0 || fsHalves.length > 0 || fsSplatters.length > 0 || fsTrail.length > 0 || bbShards.length > 0 || mgWaves.length > 0;
    },
  };
}
