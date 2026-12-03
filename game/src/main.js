// Browser boot and game loop: canvas setup, day timer at pause/1x/3x,
// trader pause, storm rain flagging, end jingles, and shot staging by query.

import { createColony, stepDay, seasonOfDay } from "./world.js";
import { renderFrame, VIEW_W, VIEW_H } from "./render.js";
import { createUiState, handleCanvasClick, handleMouseMove, handleKey } from "./input.js";
import { stageShot } from "./shots.js";
import { startWaveAmbience, playStormRumble, playWinJingle, playLoseJingle } from "./audio.js";

const DAY_MS_AT_1X = 900;

export function bootGame(canvas) {
  const ctx = canvas.getContext("2d");
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const ui = createUiState();
  let state = createColony({ seed: 20261203, difficultyId: "standard" });
  let dayAccumulator = 0;
  let lastTimestamp = 0;
  let endJinglePlayed = false;
  let staged = false;

  const params = new URLSearchParams(window.location.search);
  const shotName = params.get("shot");
  if (shotName) {
    const scene = stageShot(shotName);
    if (scene) {
      state = scene.state;
      Object.assign(ui, scene.ui);
      staged = true;
    }
  }

  function startColony(difficultyId) {
    state = createColony({ seed: 20261203, difficultyId });
    state.autoTrader = false; // the player answers the trader ship personally
    ui.screen = "game";
    ui.paused = false;
    ui.speed = 1;
    ui.menuOpen = false;
    ui.selectedTool = "housing";
    ui.message = "Founding day: build a Fishery on the shore (key 3).";
    endJinglePlayed = false;
    startWaveAmbience();
  }

  function restartToTitle() {
    state = createColony({ seed: 20261203, difficultyId: ui.difficultyId });
    ui.screen = "title";
    endJinglePlayed = false;
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      px: ((event.clientX - rect.left) / rect.width) * VIEW_W,
      py: ((event.clientY - rect.top) / rect.height) * VIEW_H,
    };
  }

  canvas.addEventListener("click", (event) => {
    const { px, py } = canvasPoint(event);
    handleCanvasClick(state, ui, px, py, { onStart: startColony, onRestart: restartToTitle });
    renderFrame(ctx, state, ui);
  });
  canvas.addEventListener("mousemove", (event) => {
    const { px, py } = canvasPoint(event);
    handleMouseMove(ui, px, py);
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === " ") event.preventDefault();
    handleKey(state, ui, event.key, { onStart: startColony });
    renderFrame(ctx, state, ui);
  });

  function frame(timestamp) {
    const delta = lastTimestamp ? timestamp - lastTimestamp : 16;
    lastTimestamp = timestamp;
    ui.frame++;
    if (!staged && ui.screen === "game" && state.phase === "playing" && !ui.paused && !state.traderPending) {
      dayAccumulator += delta * ui.speed;
      while (dayAccumulator >= DAY_MS_AT_1X && state.phase === "playing" && !state.traderPending) {
        dayAccumulator -= DAY_MS_AT_1X;
        const stormsBefore = state.stats.stormsWeathered;
        stepDay(state);
        if (state.stats.stormsWeathered > stormsBefore) playStormRumble();
      }
    }
    if (state.traderPending) {
      // The trader ship holds the day until the player chooses.
      state.autoTrader = false;
    }
    ui.rain = ui.rain || (ui.screen === "game" && seasonOfDay(state.day) === "Rainy" && state.lastEvent?.kind === "storm" && state.lastEvent.day >= state.day - 1);
    if ((state.phase === "won" || state.phase === "lost") && !endJinglePlayed) {
      endJinglePlayed = true;
      if (state.phase === "won") playWinJingle();
      else playLoseJingle();
    }
    renderFrame(ctx, state, ui);
    window.requestAnimationFrame(frame);
  }

  renderFrame(ctx, state, ui);
  window.requestAnimationFrame(frame);
  return { getState: () => state, ui };
}

const canvas = document.getElementById("game");
if (canvas) bootGame(canvas);
