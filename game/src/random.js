// Seeded RNG — the only randomness in the sim. No clock, no Math.random:
// same seed plus same actions always produces the same colony.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed) {
  const next = mulberry32(seed);
  return {
    seed,
    next,
    chance(probability) {
      return next() < probability;
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
  };
}

// Visual-only jitter for rain streaks and wave sparkle. Derived from day and
// frame numbers, never from wall-clock time, so screenshots stay deterministic.
export function visualJitter(day, index, salt) {
  const x = Math.sin(day * 127.1 + index * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
}
