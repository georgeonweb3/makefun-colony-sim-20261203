// Input: mouse building on tiles, build-menu toggling, time controls,
// trader choices, difficulty cards and keyboard shortcuts. Everything here
// only mutates ui state or calls world actions — the sim stays in world.js.

import { BUILDINGS, BUILD_ORDER_KEYS } from "./config.js";
import { placeBuilding, reclaimTile, demolishAt, resolveTraderChoice } from "./world.js";
import { pixelToTile, MAP_X, MAP_Y, MAP_PX_W, MAP_PX_H } from "./render.js";
import { playBuildChime, playClick, playTraderBell, setMuted, isMuted } from "./audio.js";

export function createUiState() {
  return {
    screen: "title",
    difficultyId: "standard",
    selectedTool: "housing",
    menuOpen: false,
    hoverTile: null,
    paused: false,
    speed: 1,
    muted: false,
    message: "",
    frame: 0,
    rain: false,
    buildButtons: [],
    timeButtons: [],
    traderButtons: [],
    difficultyCards: [],
    startButton: null,
    playAgainButton: null,
    menuRect: null,
  };
}

function inside(rect, px, py) {
  return rect && px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

export function selectTool(ui, tool, openMenu = true) {
  ui.selectedTool = tool;
  if (BUILDINGS[tool]) ui.menuOpen = openMenu;
  else ui.menuOpen = false;
  ui.message = "";
}

export function applyToolAtTile(state, ui, tile) {
  if (!tile) return;
  if (ui.selectedTool === "reclaim") {
    const result = reclaimTile(state, tile.x, tile.y);
    ui.message = result.ok ? "New shore reclaimed." : `Cannot reclaim: ${result.reason}`;
    if (result.ok) playBuildChime();
    return;
  }
  if (ui.selectedTool === "demolish") {
    const result = demolishAt(state, tile.x, tile.y);
    ui.message = result.ok ? "Demolished." : `Cannot demolish: ${result.reason}`;
    return;
  }
  if (BUILDINGS[ui.selectedTool]) {
    const result = placeBuilding(state, ui.selectedTool, tile.x, tile.y);
    ui.message = result.ok
      ? `${BUILDINGS[ui.selectedTool].name} placed.`
      : `Cannot build: ${result.reason}`;
    if (result.ok) playBuildChime();
  }
}

export function handleCanvasClick(state, ui, px, py, hooks = {}) {
  if (ui.screen === "title") {
    for (const card of ui.difficultyCards || []) {
      if (inside(card, px, py)) {
        ui.difficultyId = card.id;
        playClick();
        return "difficulty";
      }
    }
    if (inside(ui.startButton, px, py)) {
      playClick();
      if (hooks.onStart) hooks.onStart(ui.difficultyId);
      return "start";
    }
    return null;
  }
  if (state.phase === "won" || state.phase === "lost") {
    if (inside(ui.playAgainButton, px, py)) {
      playClick();
      if (hooks.onRestart) hooks.onRestart();
      return "restart";
    }
    return null;
  }
  if (state.traderPending) {
    for (const button of ui.traderButtons || []) {
      if (inside(button, px, py)) {
        resolveTraderChoice(state, button.id);
        playTraderBell();
        ui.message = button.id === "decline" ? "Trader waved off." : "Trader deal done.";
        return "trader";
      }
    }
    return null;
  }
  for (const button of ui.timeButtons || []) {
    if (inside(button, px, py)) {
      if (button.id === "pause") ui.paused = !ui.paused;
      else { ui.speed = Number(button.id); ui.paused = false; }
      playClick();
      return "time";
    }
  }
  for (const button of ui.buildButtons || []) {
    if (inside(button, px, py)) {
      selectTool(ui, button.tool, true);
      playClick();
      return "tool";
    }
  }
  if (ui.menuOpen && inside(ui.menuRect, px, py)) return "menu";
  if (px >= MAP_X && px <= MAP_X + MAP_PX_W && py >= MAP_Y && py <= MAP_Y + MAP_PX_H) {
    applyToolAtTile(state, ui, pixelToTile(px, py));
    return "build";
  }
  return null;
}

export function handleMouseMove(ui, px, py) {
  ui.hoverTile = pixelToTile(px, py);
}

export function handleKey(state, ui, key, hooks = {}) {
  const lower = key.toLowerCase();
  if (lower === "m") {
    ui.muted = setMuted(!isMuted());
    return "mute";
  }
  if (ui.screen === "title") {
    if (key === "Enter" && hooks.onStart) hooks.onStart(ui.difficultyId);
    return null;
  }
  if (key === " ") {
    ui.paused = !ui.paused;
    return "pause";
  }
  if (key === "Escape") {
    ui.menuOpen = false;
    return "menu-close";
  }
  if (lower === "b") {
    ui.menuOpen = !ui.menuOpen;
    if (!BUILDINGS[ui.selectedTool]) ui.selectedTool = "housing";
    return "menu";
  }
  if (lower === "r") { selectTool(ui, "reclaim", false); return "tool"; }
  if (lower === "x") { selectTool(ui, "demolish", false); return "tool"; }
  const byKey = BUILD_ORDER_KEYS.find((tool) => BUILDINGS[tool].key === key);
  if (byKey) {
    selectTool(ui, byKey, true);
    return "tool";
  }
  if (state.traderPending && ["1", "2", "3"].includes(key)) {
    const choices = ["fuel", "food", "decline"];
    resolveTraderChoice(state, choices[Number(key) - 1]);
    playTraderBell();
    return "trader";
  }
  return null;
}
