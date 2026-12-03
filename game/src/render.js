// Canvas rendering: top-down settlement, buildings by silhouette, fenced
// housing plots with growth stages, named colonists at work, HUD resource
// counts, goal panel, colony log, build bar, and the build menu card that
// opens OVER the map. Title, trader, storm and results screens live here too.

import {
  MAP_W, MAP_H, TILE_WATER, TILE_SHORE, BUILDINGS, BUILD_ORDER_KEYS, DIFFICULTIES,
  GAME_TITLE, GAME_PITCH, GOAL_LINE, GOAL_RESIDENTS, GOAL_RAINY_SEASONS, RECLAIM_SAND_COST,
} from "./config.js";
import {
  tileIndex, wallPercent, housingCapacity, seasonOfDay, rainySeasonsCompleted,
  buildingAt, resultsStats, validatePlacement, validateReclaim,
} from "./world.js";
import { visualJitter } from "./random.js";

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const MAP_X = 10;
export const MAP_Y = 64;
export const TILE_PX = 33;
export const MAP_PX_W = MAP_W * TILE_PX;
export const MAP_PX_H = MAP_H * TILE_PX;
export const PANEL_X = MAP_X + MAP_PX_W + 12;
export const PANEL_W = VIEW_W - PANEL_X - 10;
export const BAR_Y = MAP_Y + MAP_PX_H + 10;

const COLORS = {
  ink: "#12212b", paper: "#f6ecd7", panel: "#fff8ea", panelEdge: "#c9a86a",
  water: "#1d6f8e", waterDeep: "#155a76", shore: "#e8cf9a", land: "#b9cf8f",
  landAlt: "#a9c47e", hud: "#17384a", hudText: "#fff6e3", accent: "#e4572e",
  gold: "#e8a33d", good: "#3f9142", bad: "#c0392b", labelBg: "rgba(18,33,43,0.82)",
};

export function tileCenter(x, y) {
  return { px: MAP_X + x * TILE_PX + TILE_PX / 2, py: MAP_Y + y * TILE_PX + TILE_PX / 2 };
}

export function pixelToTile(px, py) {
  const x = Math.floor((px - MAP_X) / TILE_PX);
  const y = Math.floor((py - MAP_Y) / TILE_PX);
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return null;
  return { x, y };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, value, x, y, size = 14, color = COLORS.ink, weight = "400", align = "left") {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(value, x, y);
}

export function drawSettlementMap(ctx, state, ui) {
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const tile = state.tiles[tileIndex(x, y)];
      const px = MAP_X + x * TILE_PX;
      const py = MAP_Y + y * TILE_PX;
      if (tile === TILE_WATER) {
        ctx.fillStyle = (x + y) % 2 === 0 ? COLORS.water : COLORS.waterDeep;
        ctx.fillRect(px, py, TILE_PX, TILE_PX);
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1.4;
        const wave = visualJitter(state.day, x * 3 + y, 1) * 8;
        ctx.beginPath();
        ctx.moveTo(px + 4 + wave, py + TILE_PX - 7);
        ctx.quadraticCurveTo(px + TILE_PX / 2, py + TILE_PX - 12, px + TILE_PX - 5 - wave, py + TILE_PX - 7);
        ctx.stroke();
      } else if (tile === TILE_SHORE) {
        ctx.fillStyle = COLORS.shore;
        ctx.fillRect(px, py, TILE_PX, TILE_PX);
        ctx.fillStyle = "rgba(180,140,70,0.25)";
        ctx.fillRect(px, py + TILE_PX - 4, TILE_PX, 3);
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? COLORS.land : COLORS.landAlt;
        ctx.fillRect(px, py, TILE_PX, TILE_PX);
      }
      ctx.strokeStyle = "rgba(18,33,43,0.08)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, TILE_PX - 1, TILE_PX - 1);
    }
  }
  drawWallSegments(ctx, state);
  drawValidTileHighlights(ctx, state, ui);
  for (const building of state.buildings) drawBuildingSilhouette(ctx, state, building);
  drawNamedColonistsAtWork(ctx, state, ui);
  drawHoverGhost(ctx, state, ui);
  if (ui.rain) drawStormRain(ctx, state, ui.frame || 0);
}

export function drawWallSegments(ctx, state) {
  ctx.fillStyle = "#8d99a6";
  ctx.strokeStyle = "#5d6b78";
  for (const idx of state.wallTiles) {
    const x = idx % MAP_W;
    const y = Math.floor(idx / MAP_W);
    const px = MAP_X + x * TILE_PX;
    const py = MAP_Y + y * TILE_PX;
    ctx.fillRect(px + 1, py + 3, 7, TILE_PX - 6);
    ctx.strokeRect(px + 1.5, py + 3.5, 6, TILE_PX - 7);
    ctx.fillStyle = "#aeb9c4";
    ctx.fillRect(px + 1, py + 3, 7, 4);
    ctx.fillStyle = "#8d99a6";
  }
}

export function drawValidTileHighlights(ctx, state, ui) {
  if (!ui.menuOpen || !ui.selectedTool || ui.selectedTool === "demolish") return;
  // Subtle ground tint on valid tiles — the settlement must stay readable
  // under the open menu, so no heavy grid of outlines.
  ctx.fillStyle = "rgba(63,145,66,0.13)";
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const ok = ui.selectedTool === "reclaim"
        ? validateReclaim(state, x, y).ok
        : validatePlacement(state, ui.selectedTool, x, y).ok;
      if (!ok) continue;
      ctx.fillRect(MAP_X + x * TILE_PX + 1, MAP_Y + y * TILE_PX + 1, TILE_PX - 2, TILE_PX - 2);
    }
  }
}

export function drawHoverGhost(ctx, state, ui) {
  if (!ui.hoverTile || !ui.selectedTool) return;
  const { x, y } = ui.hoverTile;
  const ok = ui.selectedTool === "reclaim"
    ? validateReclaim(state, x, y).ok
    : ui.selectedTool === "demolish"
      ? Boolean(buildingAt(state, x, y) || state.wallTiles.has(tileIndex(x, y)))
      : validatePlacement(state, ui.selectedTool, x, y).ok;
  ctx.strokeStyle = ok ? COLORS.good : COLORS.bad;
  ctx.lineWidth = 3;
  ctx.strokeRect(MAP_X + x * TILE_PX + 1.5, MAP_Y + y * TILE_PX + 1.5, TILE_PX - 3, TILE_PX - 3);
}

// Buildings told apart by silhouette: house plots, crane, hut, rows, stall,
// generator box, clinic cross. Flooded and broken buildings carry labels.
export function drawBuildingSilhouette(ctx, state, building) {
  const { px, py } = tileCenter(building.x, building.y);
  const flooded = building.floodedDays > 0;
  ctx.save();
  if (flooded) ctx.globalAlpha = 0.75;
  if (building.type === "housing") drawHousingPlot(ctx, building, px, py);
  else if (building.type === "dredger") drawDredger(ctx, px, py);
  else if (building.type === "fishery") drawFishery(ctx, px, py);
  else if (building.type === "farm") drawCassavaFarm(ctx, px, py);
  else if (building.type === "market") drawMarketStall(ctx, px, py, building.powered);
  else if (building.type === "generator") drawGenerator(ctx, px, py, building.brokenDays > 0);
  else if (building.type === "clinic") drawClinic(ctx, px, py);
  ctx.restore();
  if (flooded) drawStatusLabel(ctx, px, py - 20, "FLOODED", COLORS.bad);
  else if (building.brokenDays > 0) drawStatusLabel(ctx, px, py - 20, "BROKEN", COLORS.accent);
}

export function drawHousingPlot(ctx, building, px, py) {
  // Fenced plot first: posts and rails mark the room/plot on the ground.
  ctx.strokeStyle = "#7a5a33";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(px - 14, py - 12, 28, 24);
  ctx.fillStyle = "#7a5a33";
  for (const dx of [-14, -5, 5, 13]) {
    ctx.fillRect(px + dx, py - 13, 2.4, 4);
    ctx.fillRect(px + dx, py + 9, 2.4, 4);
  }
  if (building.stage === 0) {
    ctx.fillStyle = "#b7b0a2";
    ctx.fillRect(px - 9, py - 5, 18, 10);
    text(ctx, "FOUNDATION", px, py + 17, 6.5, COLORS.ink, "700", "center");
    return;
  }
  if (building.stage === 1) {
    ctx.strokeStyle = "#8a5a2b";
    ctx.lineWidth = 2;
    ctx.strokeRect(px - 9, py - 8, 18, 15);
    ctx.beginPath();
    ctx.moveTo(px - 11, py - 8);
    ctx.lineTo(px, py - 15);
    ctx.lineTo(px + 11, py - 8);
    ctx.stroke();
    text(ctx, "FRAMING", px, py + 17, 6.5, COLORS.ink, "700", "center");
    return;
  }
  const roofColors = ["#c8553d", "#2e7d6b", "#d9a441", "#5b6abf"];
  ctx.fillStyle = "#f3e3c2";
  ctx.fillRect(px - 9, py - 6, 18, 13);
  ctx.fillStyle = roofColors[building.id % roofColors.length];
  ctx.beginPath();
  ctx.moveTo(px - 12, py - 6);
  ctx.lineTo(px, py - 15);
  ctx.lineTo(px + 12, py - 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#6b4a2a";
  ctx.fillRect(px - 2.5, py + 1, 5, 6);
}

export function drawDredger(ctx, px, py) {
  ctx.fillStyle = "#e8a33d";
  ctx.fillRect(px - 11, py + 3, 22, 7);
  ctx.strokeStyle = "#8a5a12";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(px - 6, py + 4);
  ctx.lineTo(px + 2, py - 13);
  ctx.lineTo(px + 12, py - 6);
  ctx.stroke();
  ctx.fillStyle = "#5d6b78";
  ctx.fillRect(px + 9, py - 8, 6, 5);
  ctx.strokeStyle = "rgba(29,111,142,0.8)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px - 11, py + 8);
  ctx.lineTo(px - 15, py + 12);
  ctx.stroke();
}

export function drawFishery(ctx, px, py) {
  ctx.fillStyle = "#8a5a2b";
  ctx.fillRect(px - 9, py - 4, 16, 11);
  ctx.fillStyle = "#2e7d6b";
  ctx.beginPath();
  ctx.moveTo(px - 12, py - 4);
  ctx.lineTo(px - 1, py - 13);
  ctx.lineTo(px + 10, py - 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#e8f3f7";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(px + 6, py + 2);
  ctx.lineTo(px + 13, py + 9);
  ctx.moveTo(px + 13, py + 2);
  ctx.lineTo(px + 6, py + 9);
  ctx.stroke();
}

export function drawCassavaFarm(ctx, px, py) {
  ctx.fillStyle = "#8a6a35";
  ctx.fillRect(px - 13, py - 11, 26, 22);
  ctx.strokeStyle = "#4e7d32";
  ctx.lineWidth = 2;
  for (let row = -8; row <= 8; row += 5) {
    ctx.beginPath();
    ctx.moveTo(px - 11, py + row);
    ctx.lineTo(px + 11, py + row);
    ctx.stroke();
  }
  ctx.fillStyle = "#7fb069";
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(px - 8 + i * 4, py - 6 + (i % 2) * 9, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawMarketStall(ctx, px, py, powered) {
  ctx.fillStyle = "#f3e3c2";
  ctx.fillRect(px - 11, py - 2, 22, 11);
  ctx.fillStyle = "#c8553d";
  ctx.beginPath();
  ctx.moveTo(px - 13, py - 2);
  ctx.lineTo(px, py - 12);
  ctx.lineTo(px + 13, py - 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e8a33d";
  ctx.fillRect(px - 8, py + 2, 4, 4);
  ctx.fillRect(px + 3, py + 2, 4, 4);
  if (!powered) {
    ctx.fillStyle = "#f6c453";
    ctx.beginPath();
    ctx.arc(px + 10, py - 6, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawGenerator(ctx, px, py, broken) {
  ctx.fillStyle = broken ? "#7d7d7d" : "#4a5a68";
  ctx.fillRect(px - 11, py - 5, 22, 14);
  ctx.fillStyle = "#2f3d49";
  ctx.fillRect(px + 5, py - 13, 5, 9);
  ctx.fillStyle = broken ? "#c0392b" : "#f6c453";
  ctx.beginPath();
  ctx.moveTo(px - 1, py - 3);
  ctx.lineTo(px - 5, py + 4);
  ctx.lineTo(px - 1, py + 4);
  ctx.lineTo(px - 3, py + 8);
  ctx.lineTo(px + 3, py + 1);
  ctx.lineTo(px, py + 1);
  ctx.closePath();
  ctx.fill();
}

export function drawClinic(ctx, px, py) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(px - 10, py - 7, 20, 15);
  ctx.strokeStyle = "#b9c4cc";
  ctx.strokeRect(px - 10, py - 7, 20, 15);
  ctx.fillStyle = "#c0392b";
  ctx.fillRect(px - 2, py - 4, 4, 10);
  ctx.fillRect(px - 5, py - 1, 10, 4);
}

export function drawStatusLabel(ctx, px, py, label, color) {
  ctx.font = "700 8px system-ui, sans-serif";
  const w = ctx.measureText(label).width + 8;
  ctx.fillStyle = color;
  roundRect(ctx, px - w / 2, py - 6, w, 12, 3);
  ctx.fill();
  text(ctx, label, px, py, 8, "#ffffff", "700", "center");
}

// Named colonists doing visible work: each roster person stands at their
// workplace with a name + job label. Labels are capped and staggered so the
// cover reads as people, not dots.
export function drawNamedColonistsAtWork(ctx, state, ui) {
  const jobColors = {
    dredger: "#e8a33d", fishery: "#2e7d6b", farm: "#4e7d32", market: "#c8553d",
    generator: "#4a5a68", clinic: "#c0392b", housing: "#5b6abf", idle: "#7a5a33",
  };
  const labelled = [];
  state.colonists.forEach((colonist, i) => {
    const building = state.buildings.find((b) => b.id === colonist.buildingId);
    let px, py;
    if (building) {
      const centre = tileCenter(building.x, building.y);
      const slot = i % 3;
      px = centre.px - 8 + slot * 8;
      py = centre.py + 13;
    } else {
      const centre = tileCenter(colonist.x, colonist.y);
      px = centre.px + ((i % 3) - 1) * 7;
      py = centre.py;
    }
    ctx.fillStyle = jobColors[colonist.jobType] || "#333333";
    ctx.beginPath();
    ctx.arc(px, py - 3, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(px - 2.2, py - 1, 4.4, 5);
    if (building && labelled.length < 14) labelled.push({ colonist, px, py, slot: labelled.length });
  });
  for (const { colonist, px, py, slot } of labelled) {
    const label = `${colonist.name} · ${colonist.job}`;
    ctx.font = "600 9px system-ui, sans-serif";
    const w = Math.min(150, ctx.measureText(label).width + 10);
    const lx = Math.max(MAP_X + 2, Math.min(px - w / 2, MAP_X + MAP_PX_W - w - 2));
    const ly = Math.max(MAP_Y + 9, py - 22 - (slot % 3) * 13);
    ctx.fillStyle = COLORS.labelBg;
    roundRect(ctx, lx, ly - 7, w, 14, 4);
    ctx.fill();
    text(ctx, label, lx + w / 2, ly, 9, "#fff6e3", "600", "center");
  }
}

export function drawStormRain(ctx, state, frame) {
  ctx.strokeStyle = "rgba(220,240,250,0.55)";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < 90; i++) {
    const rx = MAP_X + visualJitter(state.day, i, frame % 7) * MAP_PX_W;
    const ry = MAP_Y + visualJitter(state.day, i, 40 + (frame % 5)) * MAP_PX_H;
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + 12);
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(21,90,118,0.16)";
  ctx.fillRect(MAP_X, MAP_Y, MAP_PX_W, MAP_PX_H);
}

export function drawHudChips(ctx, state, ui) {
  ctx.fillStyle = COLORS.hud;
  ctx.fillRect(0, 0, VIEW_W, 56);
  const capacity = housingCapacity(state);
  const power = state.lastPower || { supply: 0, demand: 0 };
  const staffing = state.lastStaffing || { jobsFilled: 0, jobsTotal: 0 };
  const chips = [
    `Day ${state.day} · ${seasonOfDay(state.day)}`,
    `Pop ${Math.floor(state.pop)}/${capacity}`,
    `Food ${Math.floor(state.food)}`,
    `Sand ${Math.floor(state.sand)}`,
    `Naira ${Math.floor(state.naira)}`,
    `Fuel ${Math.floor(state.fuel)}`,
    `Power ${power.supply}/${power.demand} MW`,
    `Jobs ${staffing.jobsFilled}/${staffing.jobsTotal}`,
  ];
  let x = 12;
  text(ctx, "EKO ATLANTIC", x, 28, 17, COLORS.gold, "800");
  x += 132;
  for (const chip of chips) {
    ctx.font = "600 12.5px system-ui, sans-serif";
    const w = ctx.measureText(chip).width + 16;
    ctx.fillStyle = "rgba(255,246,227,0.12)";
    roundRect(ctx, x, 14, w, 28, 6);
    ctx.fill();
    text(ctx, chip, x + w / 2, 28, 12.5, COLORS.hudText, "600", "center");
    x += w + 7;
  }
  text(ctx, `Morale ${Math.round(state.morale)}%`, x + 4, 28, 12.5, COLORS.hudText, "700");
  ctx.fillStyle = "rgba(255,246,227,0.2)";
  ctx.fillRect(x + 86, 22, 64, 10);
  ctx.fillStyle = state.morale >= 50 ? COLORS.good : state.morale >= 30 ? COLORS.gold : COLORS.bad;
  ctx.fillRect(x + 86, 22, 64 * (state.morale / 100), 10);
  text(ctx, ui.muted ? "Sound OFF (M)" : "Sound ON (M)", VIEW_W - 12, 28, 11.5, COLORS.hudText, "600", "right");
}

export function drawGoalPanel(ctx, state, ui) {
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.5;
  roundRect(ctx, PANEL_X, MAP_Y, PANEL_W, MAP_PX_H, 10);
  ctx.fill();
  ctx.stroke();
  let y = MAP_Y + 24;
  text(ctx, "DISTRICT GOAL", PANEL_X + 14, y, 14, COLORS.ink, "800");
  y += 26;
  const goals = [
    [`Residents ${Math.floor(state.pop)}/${GOAL_RESIDENTS}`, state.pop / GOAL_RESIDENTS],
    [`Atlantic Wall ${wallPercent(state)}%`, wallPercent(state) / 100],
    [`Rainy seasons ${rainySeasonsCompleted(state.day)}/${GOAL_RAINY_SEASONS}`, rainySeasonsCompleted(state.day) / GOAL_RAINY_SEASONS],
  ];
  for (const [label, ratio] of goals) {
    text(ctx, label, PANEL_X + 14, y, 12.5, COLORS.ink, "600");
    ctx.fillStyle = "#e7d9b8";
    ctx.fillRect(PANEL_X + 14, y + 9, PANEL_W - 28, 9);
    ctx.fillStyle = COLORS.good;
    ctx.fillRect(PANEL_X + 14, y + 9, (PANEL_W - 28) * Math.min(1, ratio), 9);
    y += 36;
  }
  y += 4;
  text(ctx, "TIME", PANEL_X + 14, y, 12, COLORS.ink, "800");
  y += 20;
  const speeds = [["pause", "Pause"], ["1", "1x"], ["3", "3x"]];
  speeds.forEach(([id, label], i) => {
    const bx = PANEL_X + 14 + i * 74;
    const active = String(ui.speed) === id || (id === "pause" && ui.paused);
    ctx.fillStyle = active ? COLORS.accent : "#efe3c8";
    roundRect(ctx, bx, y - 11, 64, 24, 5);
    ctx.fill();
    text(ctx, label, bx + 32, y + 1, 12, active ? "#ffffff" : COLORS.ink, "700", "center");
  });
  ui.timeButtons = speeds.map(([id], i) => ({ id, x: PANEL_X + 14 + i * 74, y: y - 11, w: 64, h: 24 }));
  y += 34;
  text(ctx, "SELECTED TOOL", PANEL_X + 14, y, 12, COLORS.ink, "800");
  y += 18;
  const toolText = describeTool(ui.selectedTool);
  for (const line of wrapText(ctx, toolText, PANEL_W - 28, 11.5)) {
    text(ctx, line, PANEL_X + 14, y, 11.5, "#43535e");
    y += 15;
  }
  y += 8;
  text(ctx, "COLONY LOG", PANEL_X + 14, y, 12, COLORS.ink, "800");
  y += 17;
  const lines = state.log.slice(-9);
  for (const entry of lines) {
    for (const line of wrapText(ctx, `D${entry.day} ${entry.text}`, PANEL_W - 28, 10.5)) {
      text(ctx, line, PANEL_X + 14, y, 10.5, "#43535e");
      y += 13.5;
      if (y > MAP_Y + MAP_PX_H - 12) break;
    }
    if (y > MAP_Y + MAP_PX_H - 12) break;
  }
}

export function describeTool(tool) {
  if (!tool) return "Pick a building below (keys 1-8), R to reclaim water, X to demolish. B opens the build menu over the map.";
  if (tool === "reclaim") return `Reclaim: turn shore-touching water into new shore for ${RECLAIM_SAND_COST} sand.`;
  if (tool === "demolish") return "Demolish: click a building or Wall segment to remove it. No refund.";
  const spec = BUILDINGS[tool];
  return `${spec.name} — ${spec.sand} sand, ${spec.naira} naira, ${spec.jobs} jobs, ${spec.power < 0 ? `supplies ${-spec.power} MW` : `${spec.power} MW`}. ${spec.blurb}`;
}

export function wrapText(ctx, value, maxWidth, size) {
  ctx.font = `400 ${size}px system-ui, sans-serif`;
  const words = value.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export function drawBuildBar(ctx, state, ui) {
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.panelEdge;
  roundRect(ctx, 10, BAR_Y, VIEW_W - 20, VIEW_H - BAR_Y - 10, 10);
  ctx.fill();
  ctx.stroke();
  text(ctx, "BUILD (B = menu over map)", 22, BAR_Y + 16, 11, COLORS.ink, "800");
  ui.buildButtons = [];
  const tools = [...BUILD_ORDER_KEYS, "reclaim", "demolish"];
  tools.forEach((tool, i) => {
    const bx = 22 + i * 122;
    const by = BAR_Y + 28;
    const active = ui.selectedTool === tool;
    ctx.fillStyle = active ? COLORS.accent : "#efe3c8";
    roundRect(ctx, bx, by, 114, 52, 7);
    ctx.fill();
    let label, sub;
    if (tool === "reclaim") { label = "Reclaim (R)"; sub = `${RECLAIM_SAND_COST} sand`; }
    else if (tool === "demolish") { label = "Demolish (X)"; sub = "free"; }
    else {
      const spec = BUILDINGS[tool];
      label = `${spec.name} (${spec.key})`;
      sub = `${spec.sand} sand · ${spec.naira} naira`;
    }
    const ink = active ? "#ffffff" : COLORS.ink;
    text(ctx, label, bx + 57, by + 17, label.length > 16 ? 10.5 : 11.5, ink, "700", "center");
    text(ctx, sub, bx + 57, by + 36, 10.5, ink, "400", "center");
    ui.buildButtons.push({ tool, x: bx, y: by, w: 114, h: 52 });
  });
}

// The build menu card, drawn OVER the settlement tiles: selected building,
// costs, jobs, power, valid ground, and the click-to-build instruction.
export function drawBuildMenuOverMap(ctx, state, ui) {
  if (!ui.menuOpen) return;
  const tool = ui.selectedTool && BUILDINGS[ui.selectedTool] ? ui.selectedTool : "housing";
  const spec = BUILDINGS[tool];
  const mx = MAP_X + 462;
  const my = MAP_Y + 262;
  const mw = 380;
  const mh = 254;
  ctx.fillStyle = "rgba(18,33,43,0.28)";
  ctx.fillRect(MAP_X, MAP_Y, MAP_PX_W, MAP_PX_H);
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 2.5;
  roundRect(ctx, mx, my, mw, mh, 12);
  ctx.fill();
  ctx.stroke();
  text(ctx, "BUILD MENU", mx + 20, my + 26, 12, COLORS.accent, "800");
  text(ctx, spec.name, mx + 20, my + 52, 23, COLORS.ink, "800");
  text(ctx, `Key ${spec.key} · builds on ${spec.tiles.join(" / ")} tiles`, mx + 20, my + 76, 12.5, "#43535e");
  const rows = [
    ["Cost", `${spec.sand} sand · ${spec.naira} naira`],
    ["Jobs", `${spec.jobs} colonists`],
    ["Power", spec.power < 0 ? `supplies ${-spec.power} MW` : spec.power === 0 ? "none" : `draws ${spec.power} MW`],
    ["You hold", `${Math.floor(state.sand)} sand · ${Math.floor(state.naira)} naira`],
  ];
  let y = my + 104;
  for (const [k, v] of rows) {
    text(ctx, k, mx + 20, y, 12.5, COLORS.ink, "700");
    text(ctx, v, mx + mw - 20, y, 12.5, COLORS.ink, "400", "right");
    y += 21;
  }
  y += 2;
  for (const line of wrapText(ctx, spec.blurb, mw - 40, 12)) {
    text(ctx, line, mx + 20, y, 12, "#43535e");
    y += 16;
  }
  y += 6;
  text(ctx, "Green tiles are valid ground. Click one to build · Esc closes", mx + 20, y, 11.5, COLORS.good, "700");
  ui.menuRect = { x: mx, y: my, w: mw, h: mh };
}

export function drawEventBanner(ctx, state) {
  if (!state.lastEvent || state.lastEvent.day < state.day - 1) return;
  const label = state.lastEvent.text;
  ctx.font = "700 14px system-ui, sans-serif";
  const w = Math.min(MAP_PX_W - 30, ctx.measureText(label).width + 30);
  const bx = MAP_X + (MAP_PX_W - w) / 2;
  ctx.fillStyle = state.lastEvent.kind === "storm" ? COLORS.bad : COLORS.hud;
  roundRect(ctx, bx, MAP_Y + 10, w, 32, 8);
  ctx.fill();
  text(ctx, label, bx + w / 2, MAP_Y + 26, 14, "#ffffff", "700", "center");
}

export function drawTraderModal(ctx, state, ui) {
  if (!state.traderPending || !state.traderOffer) return;
  ctx.fillStyle = "rgba(18,33,43,0.45)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const mx = VIEW_W / 2 - 250;
  const my = 190;
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, mx, my, 500, 300, 14);
  ctx.fill();
  ctx.stroke();
  const offer = state.traderOffer;
  text(ctx, "TRADER SHIP IN PORT", mx + 250, my + 36, 15, COLORS.accent, "800", "center");
  text(ctx, `Day ${state.day} · You hold ${Math.floor(state.naira)} naira`, mx + 250, my + 64, 13, "#43535e", "400", "center");
  const options = [
    ["fuel", `Buy fuel — ${offer.fuelDrums} drums for ${offer.fuelCost} naira`],
    ["food", `Buy food — ${offer.foodUnits} food for ${offer.foodCost} naira`],
    ["decline", "Decline — wave the ship off"],
  ];
  ui.traderButtons = options.map(([id, label], i) => {
    const by = my + 100 + i * 56;
    ctx.fillStyle = "#efe3c8";
    roundRect(ctx, mx + 40, by, 420, 44, 8);
    ctx.fill();
    text(ctx, label, mx + 250, by + 22, 13.5, COLORS.ink, "600", "center");
    return { id, x: mx + 40, y: by, w: 420, h: 44 };
  });
}

export function drawTitleScreen(ctx, ui) {
  const grad = ctx.createLinearGradient(0, 0, VIEW_W, VIEW_H);
  grad.addColorStop(0, "#155a76");
  grad.addColorStop(0.45, "#1d6f8e");
  grad.addColorStop(0.46, "#e8cf9a");
  grad.addColorStop(1, "#b9cf8f");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = "rgba(255,248,234,0.94)";
  roundRect(ctx, 120, 54, VIEW_W - 240, VIEW_H - 108, 18);
  ctx.fill();
  text(ctx, GAME_TITLE, VIEW_W / 2, 118, 40, COLORS.ink, "800", "center");
  text(ctx, GAME_PITCH, VIEW_W / 2, 156, 15.5, "#43535e", "400", "center");
  text(ctx, GOAL_LINE, VIEW_W / 2, 188, 16, COLORS.accent, "700", "center");
  const how = [
    "1. Dredgers pump sand: reclaim water into shore and raise the Atlantic Wall.",
    "2. Fisheries and cassava farms feed named colonists; housing plots grow into homes.",
    "3. Markets earn naira, generators burn fuel for power, clinics lift morale.",
    "4. Rainy-season surges flood unwalled shore — wall it, staff it, survive three rainy seasons.",
  ];
  how.forEach((line, i) => text(ctx, line, VIEW_W / 2, 228 + i * 26, 14, COLORS.ink, "400", "center"));
  ui.difficultyCards = [];
  Object.values(DIFFICULTIES).forEach((diff, i) => {
    const cx = 220 + i * 290;
    const cy = 350;
    const selected = ui.difficultyId === diff.id;
    ctx.fillStyle = selected ? "#fdeeda" : "#efe3c8";
    ctx.strokeStyle = selected ? COLORS.accent : COLORS.panelEdge;
    ctx.lineWidth = selected ? 3 : 1.5;
    roundRect(ctx, cx, cy, 260, 150, 12);
    ctx.fill();
    ctx.stroke();
    text(ctx, diff.name, cx + 130, cy + 28, 17, COLORS.ink, "800", "center");
    text(ctx, `${diff.founders} founders · ${diff.food} food`, cx + 130, cy + 56, 12.5, "#43535e", "400", "center");
    text(ctx, `${diff.sand} sand · ${diff.naira} naira · ${diff.fuel} fuel`, cx + 130, cy + 76, 12.5, "#43535e", "400", "center");
    wrapText(ctx, diff.blurb, 220, 12).forEach((line, j) =>
      text(ctx, line, cx + 130, cy + 104 + j * 16, 12, "#43535e", "400", "center"));
    ui.difficultyCards.push({ id: diff.id, x: cx, y: cy, w: 260, h: 150 });
  });
  ctx.fillStyle = COLORS.accent;
  roundRect(ctx, VIEW_W / 2 - 150, 528, 300, 52, 10);
  ctx.fill();
  text(ctx, "START FOUNDING", VIEW_W / 2, 554, 18, "#ffffff", "800", "center");
  ui.startButton = { x: VIEW_W / 2 - 150, y: 528, w: 300, h: 52 };
  text(ctx, "Mouse builds · Keys 1-8 select · B build menu · R reclaim · X demolish · Space pause · M mute",
    VIEW_W / 2, 612, 12.5, "#43535e", "400", "center");
}

export function drawResultsScreen(ctx, state, ui) {
  drawSettlementMap(ctx, state, { ...ui, menuOpen: false, rain: false });
  drawHudChips(ctx, state, ui);
  ctx.fillStyle = "rgba(18,33,43,0.5)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const won = state.phase === "won";
  ctx.fillStyle = COLORS.panel;
  ctx.strokeStyle = won ? COLORS.good : COLORS.bad;
  ctx.lineWidth = 3;
  roundRect(ctx, VIEW_W / 2 - 300, 90, 600, 500, 16);
  ctx.fill();
  ctx.stroke();
  text(ctx, won ? "DISTRICT FOUNDED — VICTORY" : "THE SHORE GOES QUIET", VIEW_W / 2, 140, 26, won ? COLORS.good : COLORS.bad, "800", "center");
  text(ctx, state.endReason, VIEW_W / 2, 172, 13.5, "#43535e", "400", "center");
  let y = 214;
  for (const [label, value] of resultsStats(state)) {
    text(ctx, label, VIEW_W / 2 - 240, y, 15, COLORS.ink, "600");
    text(ctx, String(value), VIEW_W / 2 + 240, y, 15, COLORS.ink, "800", "right");
    y += 30;
  }
  ctx.fillStyle = COLORS.accent;
  roundRect(ctx, VIEW_W / 2 - 130, 522, 260, 48, 10);
  ctx.fill();
  text(ctx, "PLAY AGAIN", VIEW_W / 2, 546, 17, "#ffffff", "800", "center");
  ui.playAgainButton = { x: VIEW_W / 2 - 130, y: 522, w: 260, h: 48 };
}

export function renderFrame(ctx, state, ui) {
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (ui.screen === "title") {
    drawTitleScreen(ctx, ui);
    return;
  }
  if (state.phase === "won" || state.phase === "lost") {
    drawResultsScreen(ctx, state, ui);
    return;
  }
  drawSettlementMap(ctx, state, ui);
  drawEventBanner(ctx, state);
  drawBuildMenuOverMap(ctx, state, ui);
  drawHudChips(ctx, state, ui);
  drawGoalPanel(ctx, state, ui);
  drawBuildBar(ctx, state, ui);
  drawTraderModal(ctx, state, ui);
  if (ui.message) {
    ctx.font = "600 13px system-ui, sans-serif";
    const w = ctx.measureText(ui.message).width + 24;
    ctx.fillStyle = COLORS.labelBg;
    roundRect(ctx, MAP_X + 10, BAR_Y - 38, w, 28, 6);
    ctx.fill();
    text(ctx, ui.message, MAP_X + 22, BAR_Y - 24, 13, "#fff6e3", "600");
  }
}
