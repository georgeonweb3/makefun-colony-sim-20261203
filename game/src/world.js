// Colony simulation core: state, staffing, power balance, nightly fuel burn,
// breakdowns, seasons, storm surge against the Wall, trader ship, morale and
// exodus, housing-plot growth, land reclamation, and the win/lose check.
// Pure and deterministic: stepDay advances exactly one day from the seed.

import {
  MAP_W, MAP_H, TILE_WATER, TILE_SHORE, TILE_LAND, GOAL_RESIDENTS, GOAL_WALL_PCT,
  GOAL_RAINY_SEASONS, DRY_DAYS, SEASON_CYCLE, RECLAIM_SAND_COST, FOOD_PER_RESIDENT,
  FOUNDING_CAMP_CAPACITY, HOUSING_CAPACITY, HOUSING_BUILD_DAYS, TRADER_INTERVAL_DAYS,
  TRADER_FUEL_DRUMS, TRADER_FUEL_COST, TRADER_FOOD_UNITS, TRADER_FOOD_COST,
  BREAKDOWN_DAYS, FLOOD_DAYS, BUILDINGS, DIFFICULTIES, COLONIST_NAMES, JOB_LABELS,
} from "./config.js";
import { createRng } from "./random.js";

export function tileIndex(x, y) {
  return y * MAP_W + x;
}

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
}

// The Lagos shoreline: Atlantic water in the west, a shore band, land inland.
// The shore edge steps by row so the settlement shape is memorable, not a ruler line.
export function buildShorelineTiles() {
  const tiles = new Array(MAP_W * MAP_H).fill(TILE_LAND);
  for (let y = 0; y < MAP_H; y++) {
    const edge = 5 + (y % 4 === 1 ? 1 : 0) + (y % 7 === 3 ? 1 : 0);
    for (let x = 0; x < MAP_W; x++) {
      if (x < edge) tiles[tileIndex(x, y)] = TILE_WATER;
      else if (x <= edge + 1) tiles[tileIndex(x, y)] = TILE_SHORE;
      else tiles[tileIndex(x, y)] = TILE_LAND;
    }
  }
  return tiles;
}

export function seasonOfDay(day) {
  const cycleDay = (day - 1) % SEASON_CYCLE;
  return cycleDay < DRY_DAYS ? "Dry" : "Rainy";
}

export function rainySeasonsCompleted(day) {
  return Math.floor((day - 1) / SEASON_CYCLE);
}

export function createColony({ seed = 20261203, difficultyId = "standard" } = {}) {
  const diff = DIFFICULTIES[difficultyId] || DIFFICULTIES.standard;
  const state = {
    seed,
    difficultyId: diff.id,
    day: 1,
    tiles: buildShorelineTiles(),
    wallTiles: new Set(),
    buildings: [],
    nextBuildingId: 1,
    pop: diff.founders,
    peakPop: diff.founders,
    food: diff.food,
    sand: diff.sand,
    naira: diff.naira,
    fuel: diff.fuel,
    morale: diff.moraleStart,
    growthCarry: 0,
    colonists: [],
    log: [],
    lastEvent: null,
    traderPending: false,
    traderOffer: null,
    autoTrader: true,
    phase: "playing",
    endReason: "",
    stats: {
      buildingsRaised: 0, stormsWeathered: 0, nairaEarned: 0, blackoutNights: 0,
      landReclaimed: 0, floodedBuildings: 0, breakdowns: 0, traderDeals: 0,
    },
    rngState: seed,
  };
  refreshColonistRoster(state);
  pushLog(state, `${state.colonists[0].name} leads ${diff.founders} founders ashore at Eko Atlantic.`);
  pushLog(state, `Day 1: the founding camp raises tents behind the shore.`);
  return state;
}

export function pushLog(state, text) {
  state.log.push({ day: state.day, text });
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

export function shoreTileCount(state) {
  let count = 0;
  for (const tile of state.tiles) if (tile === TILE_SHORE) count++;
  return count;
}

export function wallPercent(state) {
  const shore = shoreTileCount(state);
  if (shore === 0) return 100;
  return Math.round((state.wallTiles.size / shore) * 100);
}

export function housingCapacity(state) {
  let capacity = FOUNDING_CAMP_CAPACITY;
  for (const building of state.buildings) {
    if (building.type === "housing" && building.stage >= 2) capacity += HOUSING_CAPACITY;
  }
  return capacity;
}

export function buildingAt(state, x, y) {
  return state.buildings.find((b) => b.x === x && b.y === y) || null;
}

export function countBuildings(state, type) {
  return state.buildings.filter((b) => b.type === type).length;
}

export function isBuildingWorking(building) {
  return building.floodedDays <= 0 && building.brokenDays <= 0 && building.stage >= 2;
}

export function canAfford(state, type) {
  const spec = BUILDINGS[type];
  return state.sand >= spec.sand && state.naira >= spec.naira;
}

export function validatePlacement(state, type, x, y) {
  if (!inBounds(x, y)) return { ok: false, reason: "off the map" };
  const spec = BUILDINGS[type];
  const tile = state.tiles[tileIndex(x, y)];
  if (type === "wall") {
    if (tile !== TILE_SHORE) return { ok: false, reason: "the Wall stands on shore tiles" };
    if (state.wallTiles.has(tileIndex(x, y))) return { ok: false, reason: "Wall segment already stands here" };
    return { ok: true };
  }
  if (!spec.tiles.includes(tile)) return { ok: false, reason: `${spec.name} needs ${spec.tiles.join(" or ")} tiles` };
  if (buildingAt(state, x, y)) return { ok: false, reason: "tile already occupied" };
  return { ok: true };
}

// Place a building (or Wall segment). Housing starts as a fenced plot and
// grows foundation -> frame -> home over HOUSING_BUILD_DAYS days.
export function placeBuilding(state, type, x, y) {
  const check = validatePlacement(state, type, x, y);
  if (!check.ok) return check;
  if (!canAfford(state, type)) return { ok: false, reason: "not enough sand or naira" };
  const spec = BUILDINGS[type];
  state.sand -= spec.sand;
  state.naira -= spec.naira;
  if (type === "wall") {
    state.wallTiles.add(tileIndex(x, y));
    state.stats.buildingsRaised++;
    pushLog(state, `Wall crew seals another shore segment — Wall ${wallPercent(state)}%.`);
    return { ok: true, wall: true };
  }
  const building = {
    id: state.nextBuildingId++, type, x, y, builtDay: state.day,
    stage: type === "housing" ? 0 : 2, stageDays: 0,
    floodedDays: 0, brokenDays: 0, staffed: 0, staffRatio: 0, powered: true,
  };
  state.buildings.push(building);
  state.stats.buildingsRaised++;
  const named = state.colonists[building.id % Math.max(1, state.colonists.length)];
  pushLog(state, `${named ? named.name : "Settlers"} raise a ${spec.name} (day ${state.day}).`);
  return { ok: true, building };
}

export function demolishAt(state, x, y) {
  if (!inBounds(x, y)) return { ok: false, reason: "off the map" };
  const idx = tileIndex(x, y);
  const building = buildingAt(state, x, y);
  if (building) {
    state.buildings = state.buildings.filter((b) => b.id !== building.id);
    pushLog(state, `${BUILDINGS[building.type].name} demolished. No refund.`);
    refreshColonistRoster(state);
    return { ok: true, demolished: building.type };
  }
  if (state.wallTiles.has(idx)) {
    state.wallTiles.delete(idx);
    pushLog(state, `Wall segment pulled down — Wall ${wallPercent(state)}%.`);
    return { ok: true, demolished: "wall" };
  }
  return { ok: false, reason: "nothing to demolish here" };
}

export function validateReclaim(state, x, y) {
  if (!inBounds(x, y)) return { ok: false, reason: "off the map" };
  if (state.tiles[tileIndex(x, y)] !== TILE_WATER) return { ok: false, reason: "only water can be reclaimed" };
  const touchesShore = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
    const nx = x + dx, ny = y + dy;
    return inBounds(nx, ny) && state.tiles[tileIndex(nx, ny)] !== TILE_WATER;
  });
  if (!touchesShore) return { ok: false, reason: "reclaim must touch the shore" };
  return { ok: true };
}

// Dredged sand turns one water tile into new shore — real, counted expansion.
export function reclaimTile(state, x, y) {
  const check = validateReclaim(state, x, y);
  if (!check.ok) return check;
  if (state.sand < RECLAIM_SAND_COST) return { ok: false, reason: `reclaim needs ${RECLAIM_SAND_COST} sand` };
  state.sand -= RECLAIM_SAND_COST;
  state.tiles[tileIndex(x, y)] = TILE_SHORE;
  state.stats.landReclaimed++;
  pushLog(state, `Dredgers reclaim new shore (${state.stats.landReclaimed} tiles reclaimed).`);
  return { ok: true };
}

// Staffing: build order is staffing priority. Earlier-built workplaces fill
// first; a partly staffed workplace produces at its staffed ratio.
export function assignStaffing(state) {
  let workersLeft = Math.floor(state.pop);
  let jobsTotal = 0;
  let jobsFilled = 0;
  for (const building of state.buildings) {
    const spec = BUILDINGS[building.type];
    jobsTotal += spec.jobs;
    if (!isBuildingWorking(building) || spec.jobs === 0) {
      building.staffed = 0;
      building.staffRatio = 0;
      continue;
    }
    const staffed = Math.min(spec.jobs, Math.max(0, workersLeft));
    building.staffed = staffed;
    building.staffRatio = spec.jobs > 0 ? staffed / spec.jobs : 0;
    workersLeft -= staffed;
    jobsFilled += staffed;
  }
  return { jobsTotal, jobsFilled };
}

// Power balance with the nightly fuel burn: each staffed, unbroken generator
// that finds a fuel drum supplies 20 MW tonight; the rest supply nothing.
export function computePowerBalance(state) {
  let demand = 0;
  for (const building of state.buildings) {
    const spec = BUILDINGS[building.type];
    if (spec.power > 0 && building.stage >= 2) demand += spec.power;
  }
  const generators = state.buildings.filter(
    (b) => b.type === "generator" && isBuildingWorking(b) && b.staffed > 0
  );
  const fueledGenerators = Math.min(generators.length, Math.floor(state.fuel));
  const supply = fueledGenerators * 20;
  return { supply, demand, generators: generators.length, fueledGenerators };
}

export function applyNightlyFuelBurn(state, power) {
  state.fuel = Math.max(0, state.fuel - power.fueledGenerators);
  const hasGenerator = countBuildings(state, "generator") > 0;
  const blackout = hasGenerator && power.supply < power.demand;
  if (blackout) {
    state.stats.blackoutNights++;
    state.morale = clampMorale(state.morale - 3);
  }
  return blackout;
}

export function rollGeneratorBreakdowns(state, rng) {
  const diff = DIFFICULTIES[state.difficultyId];
  for (const building of state.buildings) {
    if (building.type !== "generator" || building.brokenDays > 0 || building.stage < 2) continue;
    if (rng.chance(diff.breakdownChance)) {
      building.brokenDays = BREAKDOWN_DAYS;
      state.stats.breakdowns++;
      const engineer = state.colonists.find((c) => c.buildingId === building.id);
      pushLog(state, `${engineer ? engineer.name : "The engineer"} reports a generator breakdown — two dark days.`);
    }
  }
}

// Daily production: dredger sand, fishery/farm food (season-aware), market
// naira (lantern trade at a third when unpowered), clinic morale.
export function runDailyProduction(state, power) {
  const season = seasonOfDay(state.day);
  const powerRatio = power.demand === 0 ? 1 : Math.min(1, power.supply / power.demand);
  let foodMade = 0;
  for (const building of state.buildings) {
    if (!isBuildingWorking(building) || building.staffRatio <= 0) { building.powered = powerRatio >= 1; continue; }
    const spec = BUILDINGS[building.type];
    const poweredFactor = spec.power > 0 ? 0.4 + 0.6 * powerRatio : 1;
    building.powered = powerRatio >= 1 || spec.power === 0;
    if (building.type === "dredger") state.sand += spec.sandPerDay * building.staffRatio * poweredFactor;
    if (building.type === "fishery") {
      const rate = season === "Rainy" ? spec.rainyFoodPerDay : spec.foodPerDay;
      foodMade += rate * building.staffRatio * poweredFactor;
    }
    if (building.type === "farm") {
      const rate = season === "Dry" ? spec.dryFoodPerDay : spec.foodPerDay;
      foodMade += rate * building.staffRatio;
    }
    if (building.type === "market") {
      const earned = (building.powered ? spec.nairaPerDay : spec.nairaPerDay / 3) * building.staffRatio;
      state.naira += earned;
      state.stats.nairaEarned += earned;
    }
    if (building.type === "clinic" && building.powered) state.morale = clampMorale(state.morale + 0.7);
  }
  state.food += foodMade;
  return { foodMade, powerRatio };
}

export function clampMorale(value) {
  return Math.max(0, Math.min(100, value));
}

// Morale, growth, starvation and exodus: fed, housed, powered districts grow;
// hungry or dark ones shrink, and a morale collapse empties the shore.
export function applyPopulationDynamics(state, power) {
  const capacity = housingCapacity(state);
  const eaten = Math.floor(state.pop) * FOOD_PER_RESIDENT;
  let starving = false;
  if (state.food >= eaten) {
    state.food -= eaten;
  } else {
    starving = true;
    state.food = 0;
    state.morale = clampMorale(state.morale - 7);
  }
  const hasGenerator = countBuildings(state, "generator") > 0;
  if (hasGenerator && power.supply >= power.demand && power.demand > 0) state.morale = clampMorale(state.morale + 1.6);
  // A fed district steadies itself: morale drifts back toward a working
  // baseline unless hunger or darkness keeps pushing it down.
  if (!starving && state.morale < 55) state.morale = clampMorale(state.morale + 0.9);
  if (state.pop > capacity) state.morale = clampMorale(state.morale - 3);
  if (!starving && state.morale >= 40 && state.pop < capacity) {
    const growth = Math.max(1, Math.round(state.pop * 0.035)) + (state.morale > 72 ? 1 : 0);
    state.pop = Math.min(capacity, state.pop + growth);
  } else if (starving) {
    const loss = Math.max(1, Math.round(state.pop * 0.06));
    state.pop = Math.max(0, state.pop - loss);
    pushLog(state, `Hunger bites: ${loss} residents lost on day ${state.day}.`);
  }
  if (state.morale < 25 && state.pop > 0) {
    const leaving = Math.max(1, Math.round(state.pop * 0.05));
    state.pop = Math.max(0, state.pop - leaving);
    pushLog(state, `Morale collapse: ${leaving} residents leave Eko Atlantic.`);
  }
  state.peakPop = Math.max(state.peakPop, Math.floor(state.pop));
  return { starving, capacity };
}

// Storm surge: rainy-season surges flood shore buildings standing on unwalled
// shore tiles. A walled tile protects its buildings — the Wall is a water-edge
// set, so fisheries keep working behind their own segment at 100% Wall.
export function rollStormSurge(state, rng) {
  if (seasonOfDay(state.day) !== "Rainy") return null;
  const diff = DIFFICULTIES[state.difficultyId];
  if (!rng.chance(diff.stormChance)) return null;
  let flooded = 0;
  for (const building of state.buildings) {
    if (state.tiles[tileIndex(building.x, building.y)] !== TILE_SHORE) continue;
    if (state.wallTiles.has(tileIndex(building.x, building.y))) continue;
    if (building.floodedDays > 0) continue;
    building.floodedDays = FLOOD_DAYS;
    flooded++;
  }
  state.stats.stormsWeathered++;
  state.stats.floodedBuildings += flooded;
  const pct = wallPercent(state);
  const event = {
    day: state.day, kind: "storm", flooded, wallPct: pct,
    text: flooded > 0
      ? `STORM SURGE — ${flooded} building${flooded === 1 ? "" : "s"} flooded · Wall ${pct}%`
      : `STORM SURGE — the Wall held · Wall ${pct}%`,
  };
  state.lastEvent = event;
  pushLog(state, event.text + ".");
  return event;
}

export function makeTraderOffer(state) {
  const bundles = Math.max(1, countBuildings(state, "generator"));
  return {
    fuelDrums: TRADER_FUEL_DRUMS * bundles,
    fuelCost: TRADER_FUEL_COST * bundles,
    foodUnits: TRADER_FOOD_UNITS,
    foodCost: TRADER_FOOD_COST,
    bundles,
  };
}

// Trader ship: buys scale with the generator fleet so fuel supply keeps up.
export function resolveTraderChoice(state, choice) {
  const offer = state.traderOffer || makeTraderOffer(state);
  state.traderPending = false;
  state.traderOffer = null;
  if (choice === "fuel") {
    const affordableBundles = Math.min(offer.bundles, Math.floor(state.naira / TRADER_FUEL_COST));
    if (affordableBundles <= 0) {
      pushLog(state, `Trader ship leaves: no naira for fuel on day ${state.day}.`);
      return { ok: false, reason: "cannot afford fuel" };
    }
    state.naira -= affordableBundles * TRADER_FUEL_COST;
    state.fuel += affordableBundles * TRADER_FUEL_DRUMS;
    state.stats.traderDeals++;
    pushLog(state, `Trader ship: ${affordableBundles * TRADER_FUEL_DRUMS} fuel drums landed.`);
    return { ok: true, bought: "fuel" };
  }
  if (choice === "food") {
    if (state.naira < offer.foodCost) {
      pushLog(state, `Trader ship leaves: no naira for food on day ${state.day}.`);
      return { ok: false, reason: "cannot afford food" };
    }
    state.naira -= offer.foodCost;
    state.food += offer.foodUnits;
    state.stats.traderDeals++;
    pushLog(state, `Trader ship: ${offer.foodUnits} food landed for the district.`);
    return { ok: true, bought: "food" };
  }
  pushLog(state, `Trader ship waved off on day ${state.day}.`);
  return { ok: true, bought: "declined" };
}

export function autoTraderPolicy(state) {
  const gens = Math.max(1, countBuildings(state, "generator"));
  // Keep roughly two weeks of fuel per generator in reserve; a dark week
  // costs more morale than the drums cost naira.
  if (state.fuel < gens * 14 && state.naira >= TRADER_FUEL_COST) return "fuel";
  if (state.food < state.pop * FOOD_PER_RESIDENT * 6 && state.naira >= TRADER_FOOD_COST) return "food";
  if (state.naira >= TRADER_FUEL_COST * 2) return "fuel";
  return "decline";
}

export function advanceHousingPlots(state) {
  for (const building of state.buildings) {
    if (building.type !== "housing" || building.stage >= 2) continue;
    building.stageDays++;
    if (building.stageDays >= HOUSING_BUILD_DAYS) {
      building.stage = 2;
      pushLog(state, `A housing plot on the shore road is finished — homes for ${HOUSING_CAPACITY} more.`);
    } else {
      building.stage = 1;
    }
  }
}

export function tickDownTimers(state) {
  for (const building of state.buildings) {
    if (building.floodedDays > 0) building.floodedDays--;
    if (building.brokenDays > 0) building.brokenDays--;
  }
}

// Named colonist roster: up to 48 named people carry jobs from staffing, so
// walkers, labels and log lines always name a real resident.
export function refreshColonistRoster(state) {
  const rosterSize = Math.min(48, Math.max(1, Math.floor(state.pop)));
  const colonists = [];
  const assignments = [];
  for (const building of state.buildings) {
    const spec = BUILDINGS[building.type];
    const staffed = Math.round(building.staffed || 0);
    for (let i = 0; i < staffed; i++) assignments.push(building);
    if (spec.jobs > 0 && staffed === 0 && isBuildingWorking(building)) {
      // Unstaffed workplaces still name their next crew in the roster queue.
    }
  }
  for (let i = 0; i < rosterSize; i++) {
    const building = assignments[i] || null;
    const jobType = building ? building.type : "idle";
    colonists.push({
      id: i,
      name: COLONIST_NAMES[i % COLONIST_NAMES.length] + (i >= COLONIST_NAMES.length ? ` ${Math.floor(i / COLONIST_NAMES.length) + 1}` : ""),
      job: JOB_LABELS[jobType],
      jobType,
      buildingId: building ? building.id : null,
      x: building ? building.x : 8 + (i % 8),
      y: building ? building.y : 7 + (i % 4),
    });
  }
  state.colonists = colonists;
  return colonists;
}

export function checkWinLose(state) {
  const pct = wallPercent(state);
  const rainy = rainySeasonsCompleted(state.day);
  if (state.pop >= GOAL_RESIDENTS && pct >= GOAL_WALL_PCT && rainy >= GOAL_RAINY_SEASONS) {
    state.phase = "won";
    state.endReason = "400 residents behind a complete Atlantic Wall, three rainy seasons survived.";
    return state.phase;
  }
  if (state.pop <= 4 && state.day > 5) {
    state.phase = "lost";
    state.endReason = "The settlement emptied — hunger and exodus took the shore back.";
    return state.phase;
  }
  return state.phase;
}

// One full day: trader, staffing, power, production, population, weather, plots.
export function stepDay(state, decisions = {}) {
  if (state.phase !== "playing") return state;
  const rng = createRng(state.rngState);
  const draw = () => rng.next();
  const rngAdapter = { chance: (p) => draw() < p, next: draw };

  if (state.day % TRADER_INTERVAL_DAYS === 0) {
    state.traderOffer = makeTraderOffer(state);
    state.traderPending = true;
    state.lastEvent = { day: state.day, kind: "trader", text: `Trader ship in port — fuel or food?` };
    pushLog(state, `Trader ship anchors off Eko Atlantic (day ${state.day}).`);
    if (decisions.traderChoice) resolveTraderChoice(state, decisions.traderChoice);
    else if (state.autoTrader) resolveTraderChoice(state, autoTraderPolicy(state));
  }
  if (state.day % TRADER_INTERVAL_DAYS === 3) {
    state.lastEvent = { day: state.day, kind: "market", text: `Market day at Eko Atlantic — stalls busy, naira moving.` };
  }

  const staffing = assignStaffing(state);
  const power = computePowerBalance(state);
  const blackout = applyNightlyFuelBurn(state, power);
  rollGeneratorBreakdowns(state, rngAdapter);
  runDailyProduction(state, power);
  applyPopulationDynamics(state, power);
  rollStormSurge(state, rngAdapter);
  advanceHousingPlots(state);
  tickDownTimers(state);
  refreshColonistRoster(state);

  state.lastStaffing = staffing;
  state.lastPower = { ...power, blackout };
  state.rngState = (state.rngState + 0x9e3779b9) >>> 0;
  // Advance the stored seed by the draws consumed so runs stay deterministic.
  state.rngState = (state.rngState ^ Math.floor(rng.next() * 0xffffffff)) >>> 0;
  state.day++;
  checkWinLose(state);
  return state;
}

export function foodProductionPerDay(state) {
  const season = seasonOfDay(state.day);
  let total = 0;
  for (const building of state.buildings) {
    if (!isBuildingWorking(building)) continue;
    if (building.type === "fishery") total += season === "Rainy" ? 9 : 6;
    if (building.type === "farm") total += season === "Dry" ? 7 : 5;
  }
  return total;
}

export function serializeColony(state) {
  return JSON.stringify({
    day: state.day, pop: Math.floor(state.pop), peakPop: state.peakPop,
    food: Math.round(state.food * 100) / 100, sand: Math.round(state.sand * 100) / 100,
    naira: Math.round(state.naira * 100) / 100, fuel: state.fuel,
    morale: Math.round(state.morale * 100) / 100,
    wallPct: wallPercent(state), rainy: rainySeasonsCompleted(state.day),
    capacity: housingCapacity(state), phase: state.phase,
    buildings: state.buildings.map((b) => [b.type, b.x, b.y, b.stage, b.floodedDays, b.brokenDays]),
    wall: [...state.wallTiles].sort((a, b) => a - b),
    tiles: state.tiles.join(""),
    stats: state.stats, rngState: state.rngState,
    colonists: state.colonists.map((c) => [c.name, c.job, c.buildingId]),
  });
}

export function resultsStats(state) {
  return [
    ["Days founded", state.day - 1],
    ["Final population", Math.floor(state.pop)],
    ["Peak population", state.peakPop],
    ["Atlantic Wall", `${wallPercent(state)}%`],
    ["Rainy seasons survived", rainySeasonsCompleted(state.day)],
    ["Buildings raised", state.stats.buildingsRaised],
    ["Storms weathered", state.stats.stormsWeathered],
    ["Naira earned", Math.round(state.stats.nairaEarned)],
    ["Blackout nights", state.stats.blackoutNights],
    ["Land reclaimed", `${state.stats.landReclaimed} tiles`],
  ];
}

// --- Founding bot: the sensible build order used by tests and shot staging ---
// Fishery, generator, market, dredger first; then housing ahead of growth,
// food ahead of hunger, power ahead of demand, Wall steadily, reclaim early
// so the victory path genuinely expands the shore.
export function findPlacementTile(state, type) {
  const spec = BUILDINGS[type];
  const candidates = [];
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const check = validatePlacement(state, type, x, y);
      if (!check.ok) continue;
      const centreDist = Math.abs(x - 13) + Math.abs(y - 7);
      const spread = ((x * 7 + y * 13 + state.buildings.length * 5) % 9);
      const shoreBonus = state.tiles[tileIndex(x, y)] === TILE_SHORE ? 0 : 2;
      // Organic spread: prefer ground a few tiles from existing buildings so
      // the district grows across the map instead of stacking in one block.
      let nearest = 99;
      for (const b of state.buildings) nearest = Math.min(nearest, Math.abs(b.x - x) + Math.abs(b.y - y));
      const spreadBonus = state.buildings.length === 0 ? 0 : -Math.min(nearest, 6) * 1.6;
      candidates.push({ x, y, score: centreDist * 0.55 + spread * 0.6 + shoreBonus + spreadBonus });
    }
  }
  candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
  return candidates[0] || null;
}

export function botBuildAction(state, { wallFromDay = 1 } = {}) {
  const gens = countBuildings(state, "generator");
  const capacity = housingCapacity(state);
  const foodNeed = state.pop * FOOD_PER_RESIDENT;
  const foodMade = foodProductionPerDay(state);
  const power = computePowerBalance(state);
  const jobsTotal = state.buildings.reduce((sum, b) => sum + BUILDINGS[b.type].jobs, 0);
  // Keep a fuel reserve for the next trader ship and never build workplaces
  // the current population cannot staff — build order is staffing priority,
  // so overbuilding starves the generator and clinic of crews.
  const fuelReserve = state.fuel < Math.max(1, gens) * 12 ? TRADER_FUEL_COST * Math.max(1, gens) : 15;

  const tryBuild = (type, { essential = false } = {}) => {
    if (!canAfford(state, type)) return false;
    const spec = BUILDINGS[type];
    if (!essential && state.naira - spec.naira < fuelReserve) return false;
    if (!essential && spec.jobs > 0 && jobsTotal + spec.jobs > Math.max(12, state.pop * 0.92)) return false;
    const tile = findPlacementTile(state, type);
    if (!tile) return false;
    return placeBuilding(state, type, tile.x, tile.y).ok;
  };

  if (countBuildings(state, "fishery") === 0) return tryBuild("fishery", { essential: true });
  if (gens === 0) return tryBuild("generator", { essential: true });
  if (countBuildings(state, "market") === 0) return tryBuild("market", { essential: true });
  if (countBuildings(state, "dredger") === 0) return tryBuild("dredger", { essential: true });

  // Reclaim early: expand the shore for fisheries, housing plots and Wall.
  if (state.stats.landReclaimed < 8 && state.sand >= RECLAIM_SAND_COST + 12 && state.day < 60) {
    for (let y = 2; y < MAP_H - 2; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (validateReclaim(state, x, y).ok) return reclaimTile(state, x, y).ok;
      }
    }
  }

  if (capacity - state.pop < 18) {
    if (tryBuild("housing")) return true;
  }
  if (foodMade < foodNeed * 1.35) {
    const fish = countBuildings(state, "fishery");
    const farms = countBuildings(state, "farm");
    if (tryBuild(fish <= farms ? "fishery" : "farm")) return true;
  }
  if (power.demand > power.supply * 0.8 && state.fuel >= 3) {
    if (tryBuild("generator")) return true;
  }
  if (state.sand < 45 && countBuildings(state, "dredger") < 4) {
    if (tryBuild("dredger")) return true;
  }
  if (state.naira < 180 && countBuildings(state, "market") < 5) {
    if (tryBuild("market")) return true;
  }
  if (state.morale < 58 && countBuildings(state, "clinic") < 2) {
    if (tryBuild("clinic")) return true;
  }
  if (state.day >= wallFromDay && wallPercent(state) < 100) {
    if (tryBuild("wall")) return true;
  }
  if (capacity - state.pop < 40 && tryBuild("housing")) return true;
  if (state.day >= wallFromDay && tryBuild("wall")) return true;
  return false;
}

export function runBotDays(state, days, options = {}) {
  for (let i = 0; i < days && state.phase === "playing"; i++) {
    for (let action = 0; action < 3; action++) {
      if (!botBuildAction(state, options)) break;
    }
    stepDay(state);
  }
  return state;
}

export function runBotToEnd(state, maxDays = 320, options = {}) {
  let guard = 0;
  while (state.phase === "playing" && guard < maxDays) {
    for (let action = 0; action < 3; action++) {
      if (!botBuildAction(state, options)) break;
    }
    stepDay(state);
    guard++;
  }
  return state;
}
