// Screenshot staging hooks: deterministic scenes for the four dossier shots.
// cover — thriving colony, build menu open over the map, named colonists at
// work; title — founding screen; storm — rainy surge behind a partial Wall;
// results — victory with land reclaimed. Fixed seeds, bot-driven, no clock.

import { createColony, runBotDays, runBotToEnd, stepDay, placeBuilding, wallPercent, seasonOfDay } from "./world.js";

export const SHOT_SEED = 20261203;

export function stageCoverShot() {
  const state = createColony({ seed: SHOT_SEED, difficultyId: "standard" });
  let guard = 0;
  while (state.phase === "playing" && guard < 220) {
    runBotDays(state, 1);
    guard++;
    // Stop at a thriving pre-victory colony: 300+ residents behind a complete
    // Wall, before the third rainy season completes and ends the game.
    if (state.pop >= 315 && wallPercent(state) >= 100) break;
    if (state.day >= 94 && state.pop >= 300) break;
  }
  state.lastEvent = { day: state.day, kind: "market", text: "Market day at Eko Atlantic — stalls busy, naira moving." };
  return {
    state,
    ui: { screen: "game", selectedTool: "housing", menuOpen: true, paused: true, speed: 1, rain: false, frame: 12 },
  };
}

export function stageTitleShot() {
  const state = createColony({ seed: SHOT_SEED, difficultyId: "standard" });
  return { state, ui: { screen: "title", difficultyId: "standard", selectedTool: "housing", menuOpen: false, paused: true, speed: 1, rain: false, frame: 0 } };
}

export function stageStormShot() {
  const state = createColony({ seed: SHOT_SEED + 7, difficultyId: "standard" });
  // Grow the district with the Wall deliberately late, then raise a partial
  // Wall (every second shore tile) as the second rainy season opens, so the
  // surge floods unwalled shore buildings behind a half-built Wall.
  let guard = 0;
  while (state.phase === "playing" && state.day < 53 && guard < 80) {
    runBotDays(state, 1, { wallFromDay: 1000 });
    guard++;
  }
  state.sand += 400;
  state.naira += 200;
  let shoreSeen = 0;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 26; x++) {
      if (state.tiles[y * 26 + x] !== "shore") continue;
      shoreSeen++;
      if (shoreSeen % 2 === 0) placeBuilding(state, "wall", x, y);
    }
  }
  let floodedSeen = 0;
  guard = 0;
  while (state.phase === "playing" && guard < 40) {
    const before = state.stats.floodedBuildings;
    stepDay(state);
    guard++;
    if (state.stats.floodedBuildings > before) floodedSeen = state.stats.floodedBuildings - before;
    if (floodedSeen > 0 && seasonOfDay(state.day) === "Rainy") break;
  }
  if (!state.lastEvent || state.lastEvent.kind !== "storm") {
    state.lastEvent = {
      day: state.day, kind: "storm", flooded: Math.max(1, floodedSeen), wallPct: wallPercent(state),
      text: `STORM SURGE — ${Math.max(1, floodedSeen)} buildings flooded · Wall ${wallPercent(state)}%`,
    };
  }
  return {
    state,
    ui: { screen: "game", selectedTool: "wall", menuOpen: false, paused: true, speed: 1, rain: true, frame: 23 },
  };
}

export function stageResultsShot() {
  const state = createColony({ seed: SHOT_SEED, difficultyId: "standard" });
  runBotToEnd(state, 320);
  return {
    state,
    ui: { screen: "game", selectedTool: "housing", menuOpen: false, paused: true, speed: 1, rain: false, frame: 0 },
  };
}

export function stageShot(name) {
  if (name === "cover") return stageCoverShot();
  if (name === "title") return stageTitleShot();
  if (name === "storm") return stageStormShot();
  if (name === "results") return stageResultsShot();
  return null;
}
