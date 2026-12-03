// Eko Atlantic Reclamation Colony — every balance number lives here.
// One job: declare the map, goal, seasons, buildings, difficulties and names
// so the source outline alone proves the sim's shape.

export const MAP_W = 26;
export const MAP_H = 16;
export const TILE_WATER = "water";
export const TILE_SHORE = "shore";
export const TILE_LAND = "land";

export const GOAL_RESIDENTS = 400;
export const GOAL_WALL_PCT = 100;
export const GOAL_RAINY_SEASONS = 3;

export const DRY_DAYS = 20;
export const RAINY_DAYS = 12;
export const SEASON_CYCLE = DRY_DAYS + RAINY_DAYS;

export const RECLAIM_SAND_COST = 8;
export const FOOD_PER_RESIDENT = 0.18;
export const FOUNDING_CAMP_CAPACITY = 40;
export const HOUSING_CAPACITY = 12;
export const HOUSING_BUILD_DAYS = 2;

export const TRADER_INTERVAL_DAYS = 7;
export const TRADER_FUEL_DRUMS = 20;
export const TRADER_FUEL_COST = 70;
export const TRADER_FOOD_UNITS = 60;
export const TRADER_FOOD_COST = 40;

export const STORM_SURGE_CHANCE = 0.38;
export const GENERATOR_BREAKDOWN_CHANCE = 0.04;
export const BREAKDOWN_DAYS = 2;
export const FLOOD_DAYS = 2;

// Building catalogue: silhouette key, costs, jobs, power, valid tiles, blurb.
// power > 0 draws MW; power < 0 supplies MW (generator supplies 20).
export const BUILDINGS = {
  housing: {
    key: "1", name: "Housing Block", sand: 10, naira: 20, jobs: 0, power: 1,
    tiles: ["land", "shore"], silhouette: "house-plot",
    blurb: "Fenced housing plots that grow foundation to home. Homes for 12 residents.",
  },
  dredger: {
    key: "2", name: "Dredger", sand: 0, naira: 40, jobs: 3, power: 2,
    tiles: ["shore"], silhouette: "dredger-crane", sandPerDay: 7,
    blurb: "Pumps Atlantic sand ashore: +7 sand a day for reclaim and the Wall.",
  },
  fishery: {
    key: "3", name: "Fishery", sand: 4, naira: 25, jobs: 2, power: 1,
    tiles: ["shore"], silhouette: "fishery-hut", foodPerDay: 6, rainyFoodPerDay: 9,
    blurb: "Boats and nets on the shore: +6 food a day, +9 in the rains.",
  },
  farm: {
    key: "4", name: "Cassava Farm", sand: 5, naira: 15, jobs: 2, power: 0,
    tiles: ["land"], silhouette: "cassava-rows", foodPerDay: 5, dryFoodPerDay: 7,
    blurb: "Cassava rows inland: +5 food a day, +7 in the dry season.",
  },
  market: {
    key: "5", name: "Market", sand: 8, naira: 20, jobs: 2, power: 2,
    tiles: ["land"], silhouette: "market-stall", nairaPerDay: 12,
    blurb: "Stalls and traders: +12 naira a day powered, lantern trade earns a third unpowered.",
  },
  generator: {
    key: "6", name: "Generator", sand: 6, naira: 40, jobs: 1, power: -20,
    tiles: ["land"], silhouette: "generator-box", fuelPerNight: 1,
    blurb: "Supplies 20 MW, burns 1 fuel drum a night, and can break down for two dark days.",
  },
  wall: {
    key: "7", name: "Atlantic Wall", sand: 12, naira: 10, jobs: 0, power: 0,
    tiles: ["shore"], silhouette: "wall-segment",
    blurb: "One Wall segment on a shore tile. Walled shore never floods in a surge.",
  },
  clinic: {
    key: "8", name: "Clinic", sand: 8, naira: 35, jobs: 2, power: 2,
    tiles: ["land"], silhouette: "clinic-cross",
    blurb: "Care for the district: morale rises while the clinic is powered.",
  },
};

export const BUILD_ORDER_KEYS = ["housing", "dredger", "fishery", "farm", "market", "generator", "wall", "clinic"];

export const DIFFICULTIES = {
  calm: {
    id: "calm", name: "Calm Coast", founders: 30, food: 90, sand: 45, naira: 220, fuel: 12,
    stormChance: 0.24, breakdownChance: 0.02, moraleStart: 68,
    blurb: "Gentle seas, kind breakdowns. Learn the shoreline.",
  },
  standard: {
    id: "standard", name: "Lagos Standard", founders: 24, food: 70, sand: 35, naira: 190, fuel: 9,
    stormChance: STORM_SURGE_CHANCE, breakdownChance: GENERATOR_BREAKDOWN_CHANCE, moraleStart: 62,
    blurb: "The real Atlantic: surges, fuel bills and market days.",
  },
  storm: {
    id: "storm", name: "Storm Season", founders: 20, food: 60, sand: 30, naira: 150, fuel: 7,
    stormChance: 0.52, breakdownChance: 0.06, moraleStart: 56,
    blurb: "Fewer founders, harsher rains. Wall early or swim.",
  },
};

// Lagos colonist names — every walker on the map is a named person with a job.
export const COLONIST_NAMES = [
  "Adaeze", "Tunde", "Funke", "Chidi", "Yetunde", "Ibrahim", "Ngozi", "Segun",
  "Amara", "Bolaji", "Kemi", "Emeka", "Folake", "Yusuf", "Blessing", "Ayodele",
  "Chiamaka", "Oluwaseun", "Halima", "Ifeanyi", "Temilade", "Umar", "Nkiru", "Damilola",
  "Olufemi", "Zainab", "Obinna", "Titilayo", "Suleiman", "Adaeze N.", "Kolawole", "Rukayat",
  "Chukwuemeka", "Modupe", "Abdullahi", "Ijeoma", "Opeyemi", "Fatima", "Nnamdi", "Simisola",
  "Adebayo", "Hauwa", "Chinonso", "Omolara", "Musa", "Ebele", "Tolulope", "Aisha",
];

export const JOB_LABELS = {
  housing: "Resident", dredger: "Dredger crew", fishery: "Fisher", farm: "Farmer",
  market: "Trader", generator: "Engineer", wall: "Wall crew", clinic: "Medic", idle: "Settler",
};

export const GAME_TITLE = "Eko Atlantic Reclamation Colony";
export const GAME_PITCH = "Found a Lagos district on reclaimed Atlantic sand — dredge, build, feed, and hold the Wall.";
export const GOAL_LINE = "Goal: 400 residents + Atlantic Wall 100% + survive 3 rainy seasons";
