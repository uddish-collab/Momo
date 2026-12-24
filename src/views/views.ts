// Island views — DOM ports of IslandViewContent.swift.

import { h, svg, clear } from "./dom";
import { ICONS } from "./icons";
import { State, type AgentTask } from "../core/state";
import { washRGBA, type IslandViewName, type Wash } from "../core/layout";
import { createMiniBot, pruneMiniBots } from "../momo/minibots";
import { SnowEffect } from "../momo/snow";
import { RainEffect } from "../momo/rain";
import { SakuraEffect } from "../momo/sakura";
import { NightEffect } from "../momo/night";
import { MeadowEffect } from "../momo/meadow";
import { HearthEffect } from "../momo/hearth";
import { buildWardrobe } from "./wardrobe";
import { buildGames } from "./games";
import type { Outfit, OutfitSelection } from "../momo/wardrobe";
import { t, tl } from "../i18n/i18n";
export interface ViewActions {
  setView(v: IslandViewName): void;
  /** "Cancel" on a dropped file: forgets it and goes back home. */
  cancelDrop(): void;
  collapse(): void;
  /** Folds a waiting card to the compact island without answering it. */
  foldApproval(): void;
  setFocus(id: string): void;
  openTerminal(): void;
  /** The ↗ button: opens whatever the focused pill points at. */
  openTarget(): void;
  openUrl(url: string): void;
  decide(d: "allow" | "deny"): void;
  /** Answers the question Claude Code asked: question text → chosen label. */
  answer(answers: Record<string, string | string[]>): void;
  /** Hands the pending request back to the terminal. */
  answerInTerminal(): void;
  toggleSound(): void;
  setVolume(v: number): void;
  toggleSettingsPanel(): void;
  isSettingsOpen?(): boolean;
  blip(): void;
  /** Wardrobe click: keeps the outfit ("auto" and "none" included). */
  chooseOutfit(selection: OutfitSelection): void;
  /** Wardrobe hover: shows an outfit on Momo without keeping it; null ends it. */
  previewOutfit(outfit: Outfit | null): void;
}

export interface ViewHost {
  el: HTMLElement;
  sync(): void;
  /** Called when the view becomes active, for views with a text field. */
  focus?(): void;
  /** Called every frame while the view is on screen. True = needs another frame. */
  tick?(nowMs: number): boolean | void;
}

// ── Shared pieces ─────────────────────────────────────────────────────────────

function card(wash: Wash, ...children: (Node | string)[]): HTMLElement {
  const el = h("div", { class: wash ? "card wash" : "card" }, ...children);
  if (wash) el.style.setProperty("--wash", washRGBA(wash));
  return el;
}

// ── Header ────────────────────────────────────────────────────────────────────

export function buildHeader(actions: ViewActions): ViewHost {
  const tabHome = h("button", { class: "tab", title: tl("Overview"), onclick: () => go("overview") }, svg(ICONS.house, 13));

  const gearBtn = h("button", { title: tl("Settings"), onclick: () => { actions.blip(); actions.toggleSettingsPanel(); } }, svg(ICONS.gear, 14));
  function go(v: IslandViewName) {
    actions.blip();
    actions.setView(v);
  }

  const el = h(
    "div",
    { id: "header" },
    h("div", { class: "tabs" }, tabHome),
    h("div", { class: "header-actions" }, gearBtn),
  );

  return {
    el,
    sync() {
      const v = State.view;
      tabHome.classList.toggle("on", v === "overview" || v === "empty");
      const isOpen = actions.isSettingsOpen?.() || v === "settings";
      gearBtn.classList.toggle("on", isOpen);
      clear(gearBtn);
      gearBtn.append(svg(isOpen ? ICONS.gearFill : ICONS.gear, 14));

      el.style.opacity = v === "confused" ? "0" : "1";
    },
  };
}

// ── Overview ──────────────────────────────────────────────────────────────────

function buildOverview(actions: ViewActions): ViewHost {
  const focusTitle = h("div", { class: "title", text: "Momo" });
  const titleWrap = h(
    "div",
    { style: "flex:1;min-width:0;display:flex;align-items:center;justify-content:center" },
    focusTitle,
  );
  const pills = h("div", {
    class: "pills",
    style: "width:310px;flex:0 0 auto;height:auto;grid-auto-rows:34px;gap:6px;padding:0",
  });
  const body = h(
    "div",
    {
      class: "stack",
      style: "position:relative;z-index:1;padding:0 16px 0 108px;flex-direction:row;align-items:center;justify-content:space-between;gap:12px",
    },
    titleWrap,
    pills,
  );
  const snowCanvas = h("canvas", { id: "snow-canvas" }) as HTMLCanvasElement;
  const rainCanvas = h("canvas", { id: "rain-canvas" }) as HTMLCanvasElement;
  const sakuraCanvas = h("canvas", { id: "sakura-canvas" }) as HTMLCanvasElement;
  const nightCanvas = h("canvas", { id: "night-canvas" }) as HTMLCanvasElement;
  const meadowCanvas = h("canvas", { id: "meadow-canvas" }) as HTMLCanvasElement;
  const hearthCanvas = h("canvas", { id: "hearth-canvas" }) as HTMLCanvasElement;
  const overviewCard = card(null, snowCanvas, rainCanvas, sakuraCanvas, nightCanvas, meadowCanvas, hearthCanvas, body);
  const snow = new SnowEffect(snowCanvas, overviewCard, pills);
  const rain = new RainEffect(rainCanvas, overviewCard, pills);
  const sakura = new SakuraEffect(sakuraCanvas, overviewCard, pills);
  const night = new NightEffect(nightCanvas, overviewCard, pills);
  const meadow = new MeadowEffect(meadowCanvas, overviewCard, pills);
  const hearth = new HearthEffect(hearthCanvas, overviewCard, pills);

  let pillIds = "";
  let lastFocus: string | null = null;

  return {
    el: h("div", { class: "view" }, overviewCard),
    tick(nowMs: number) {
      const inOverview = State.mode === "expanded" && State.view === "overview";
      const isRain = inOverview && State.settings.weather === "rain";
      const isSakura = inOverview && State.settings.weather === "sakura";
      const isNight = inOverview && State.settings.weather === "night";
      const isMeadow = inOverview && State.settings.weather === "meadow";
      const isHearth = inOverview && State.settings.weather === "hearth";
      overviewCard.classList.toggle("rain-biome", isRain);
      overviewCard.classList.toggle("sakura-biome", isSakura);
      overviewCard.classList.toggle("night-biome", isNight);
      overviewCard.classList.toggle("meadow-biome", isMeadow);
      overviewCard.classList.toggle("hearth-biome", isHearth);
      if (inOverview) {
        if (State.settings.weather === "snow") {
          rain.clear();
          sakura.clear();
          night.clear();
          meadow.clear();
          hearth.clear();
          snow.tick(nowMs, !State.momoOnDesktop);
          return true;
        }
        if (isRain) {
          snow.clear();
          sakura.clear();
          night.clear();
          meadow.clear();
          hearth.clear();
          rain.tick(nowMs, !State.momoOnDesktop);
          const watch = rain.getWatchTarget();
          State.rainFishX = watch.x;
          State.rainFishY = watch.y;
          return true;
        }
        if (isSakura) {
          snow.clear();
          rain.clear();
          night.clear();
          meadow.clear();
          hearth.clear();
          sakura.tick(nowMs, !State.momoOnDesktop);
          return true;
        }
        if (isNight) {
          snow.clear();
          rain.clear();
          sakura.clear();
          meadow.clear();
          hearth.clear();
          night.tick(nowMs, !State.momoOnDesktop);
          const watch = night.getWatchTarget();
          State.nightWatchX = watch.x;
          State.nightWatchY = watch.y;
          return true;
        }
        if (isMeadow) {
          snow.clear();
          rain.clear();
          sakura.clear();
          night.clear();
          hearth.clear();
          meadow.tick(nowMs, !State.momoOnDesktop);
          const watch = meadow.getWatchTarget();
          State.meadowWatchX = watch.x;
          State.meadowWatchY = watch.y;
          return true;
        }
        if (isHearth) {
          snow.clear();
          rain.clear();
          sakura.clear();
          night.clear();
          meadow.clear();
          hearth.tick(nowMs, !State.momoOnDesktop);
          const watch = hearth.getWatchTarget();
          State.hearthWatchX = watch.x;
          State.hearthWatchY = watch.y;
          return true;
        }
      }
      snow.clear();
      rain.clear();
      sakura.clear();
      night.clear();
      meadow.clear();
      hearth.clear();
      return false;
    },
    sync() {
      const list = State.tasks.slice(0, 4);
      const pillKey = list.map((x) => `${x.id}:${x.color}:${x.pillBadge ?? ""}`).join("|");
      if (pillKey !== pillIds) {
        pillIds = pillKey;
        clear(pills);
        for (const item of list) pills.append(buildPill(item, actions));
        pruneMiniBots();
      }

      const focus = State.focusTask;
      const focusKey = focus ? `${focus.id}:${focus.name}` : "Momo";
      if (focusKey !== lastFocus) {
        lastFocus = focusKey;
        focusTitle.textContent = focus?.name ?? "Momo";
      }
    },
  };
}

function buildPill(task: AgentTask, actions: ViewActions): HTMLElement {
  const canvas = createMiniBot(task, 26);
  const lbl = h("span", { class: "lbl", style: "left:34px;right:10px;padding:0;font-size:11px", text: task.name });
  const pill = h(
    "div",
    { class: "pill", style: "height:34px", onclick: () => actions.setFocus(task.id) },
    canvas,
    lbl,
  );
  pill.style.borderColor = "transparent";
  pill.addEventListener("mouseenter", () => {
    pill.style.borderColor = `${task.color}80`;
    pill.style.boxShadow = `0 0 8px ${task.color}33`;
  });
  pill.addEventListener("mouseleave", () => {
    pill.style.borderColor = "transparent";
    pill.style.boxShadow = "";
  });

  if (task.pillBadge) {
    const colors = { approval: "#F5A524", finished: "#22C55E", error: "#F4505E" } as const;
    const icons = { approval: ICONS.bang, finished: ICONS.check, error: ICONS.xmark } as const;
    const inner = h("i", { style: `background:${colors[task.pillBadge]}` }, svg(icons[task.pillBadge], 6, { stroke: task.pillBadge === "finished" ? 3 : 0 }));
    const badge = h("div", { class: "pill-badge" }, inner);
    badge.style.boxShadow = `0 0 4px ${colors[task.pillBadge]}99`;
    pill.append(badge);
  }
  return pill;
}
// ── Empty ─────────────────────────────────────────────────────────────────────

function buildEmpty(): ViewHost {
  const body = h(
    "div",
    { class: "stack", style: "padding:0 18px 0 118px;flex-direction:row;align-items:center;gap:16px" },
    h(
      "div",
      { style: "display:flex;flex-direction:column;gap:5px" },
      h("div", { class: "title", text: tl("Nothing running right now.") }),
    ),
  );
  return { el: h("div", { class: "view" }, card(null, body)), sync() {} };
}

// ── Confused ──────────────────────────────────────────────────────────────────

function buildConfused(): ViewHost {
  const body = h(
    "div",
    { class: "stack", style: "padding:0 18px 0 128px" },
    h("div", { class: "title", text: tl("Too many hits at once.") }),
    h("div", { class: "sub", text: tl("Give me a sec — back to work in three seconds.") }),
  );
  return { el: h("div", { class: "view" }, card("pink", body)), sync() {} };
}

// ── In-island settings ────────────────────────────────────────────────────────

function buildSettings(actions: ViewActions): ViewHost {
  const soundSwitch = h("button", { class: "switch", onclick: () => actions.toggleSound() });
  const volume = h("input", {
    type: "range", min: "0", max: "0.2", step: "0.005",
    oninput: (e: Event) => actions.setVolume(Number((e.target as HTMLInputElement).value)),
  }) as HTMLInputElement;
  const autoLabel = h("span", {});

  const rows = h(
    "div",
    { class: "settings-rows" },
    h("div", { class: "settings-row" }, soundSwitch, h("span", { text: tl("Sound") }), volume),
    h(
      "div",
      { class: "settings-row" },
      svg(ICONS.timer, 12),
      autoLabel,
    ),
    h(
      "div",
      { class: "settings-row", style: "gap:14px" },
      h("div", { class: "grow" }),
      h("button", {
        class: "link-btn",
        style: "color:#8e939c;font-size:11.5px",
        text: tl("Settings…"),
        onclick: () => actions.toggleSettingsPanel(),
      }),
    ),
  );

  const el = h("div", { class: "view" },
    card(null, h("div", { class: "stack", style: "padding:14px 16px 14px 84px" }, rows)));

  return {
    el,
    sync() {
      const s = State.settings;
      soundSwitch.classList.toggle("on", s.soundEnabled);
      volume.value = String(s.soundVolume);
      volume.style.opacity = s.soundEnabled ? "1" : "0.4";
      autoLabel.textContent = t("Auto-close · {seconds}s", { seconds: Math.round(s.autoCloseInterval) });
    },
  };
}

// ── Registry ──────────────────────────────────────────────────────────────────

export function buildViews(
  actions: ViewActions,
): Map<IslandViewName, ViewHost> {
  const map = new Map<IslandViewName, ViewHost>();
  map.set("overview", buildOverview(actions));
  map.set("empty", buildEmpty());
  map.set("confused", buildConfused());
  map.set("settings", buildSettings(actions));
  map.set("wardrobe", buildWardrobe(actions));
  map.set("games", buildGames(actions));
  return map;
}
