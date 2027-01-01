import type { Badge, Profile, Rarity } from "./types";

/**
 * Reward economy — treasure is scarce on purpose.
 *
 * A route carries only a handful of gems (see spreadCheckpoints in
 * server/quests.ts), so each one is worth real XP/coins, rare drops feel
 * genuinely rare, and the per-trip streak multiplier (collect route)
 * rewards finishing a route cleanly. The destination chest is always epic.
 */
export const RARITY: Record<Rarity, { color: string; xp: number; coins: number; weight: number }> = {
  common: { color: "#38bdf8", xp: 35, coins: 10, weight: 68 },
  rare: { color: "#34d399", xp: 80, coins: 22, weight: 23 },
  epic: { color: "#c084fc", xp: 170, coins: 48, weight: 7 },
  legendary: { color: "#fbbf24", xp: 420, coins: 130, weight: 2 },
};

export const RARITY_ORDER: Rarity[] = ["common", "rare", "epic", "legendary"];
export const rarityRank = (r: Rarity) => RARITY_ORDER.indexOf(r);

export const LOOT: Record<Rarity, { name: string; emoji: string }[]> = {
  common: [
    { name: "Sky Shard", emoji: "💎" },
    { name: "Lucky Clover", emoji: "🍀" },
    { name: "Star Candy", emoji: "🍬" },
    { name: "Roadside Peach", emoji: "🍑" },
    { name: "Pocket Sunrise", emoji: "🌅" },
    { name: "Tin Compass", emoji: "🧭" },
  ],
  rare: [
    { name: "Moon Lantern", emoji: "🏮" },
    { name: "Magic Mushroom", emoji: "🍄" },
    { name: "Old Brass Key", emoji: "🗝️" },
    { name: "Falcon Feather", emoji: "🪶" },
    { name: "Traveller's Journal", emoji: "📕" },
  ],
  epic: [
    { name: "Crystal Ball", emoji: "🔮" },
    { name: "Dragon Egg", emoji: "🐉" },
    { name: "Aurora Prism", emoji: "🌈" },
    { name: "Star Map", emoji: "🗺️" },
    { name: "Velvet Charm", emoji: "🧧" },
  ],
  legendary: [
    { name: "Royal Crown", emoji: "👑" },
    { name: "Golden Unicorn", emoji: "🦄" },
    { name: "Phoenix Relic", emoji: "🔥" },
    { name: "Atlas of Wonders", emoji: "📜" },
  ],
};

export const VEHICLES = [
  { id: "arrow", emoji: "➤", name: "Navigator", price: 0 },
  { id: "car", emoji: "🚗", name: "City Car", price: 0 },
  { id: "bike", emoji: "🚲", name: "Bicycle", price: 60 },
  { id: "racer", emoji: "🏎️", name: "Racer", price: 250 },
  { id: "ufo", emoji: "🛸", name: "UFO", price: 600 },
  { id: "dino", emoji: "🦖", name: "Dino", price: 950 },
  { id: "unicorn", emoji: "🦄", name: "Unicorn", price: 1500 },
  { id: "dragon", emoji: "🐉", name: "Dragon", price: 2400 },
];

/** Level n starts at 100 * (n-1)^2 XP. */
export function levelInfo(xp: number) {
  const level = Math.floor(Math.sqrt(xp / 100)) + 1;
  const floor = 100 * (level - 1) ** 2;
  const next = 100 * level ** 2;
  return { level, floor, next, progress: (xp - floor) / (next - floor) };
}

export function badgesFor(s: Profile["stats"], xp: number): Badge[] {
  return [
    { id: "first", emoji: "🚩", name: "First Journey", hint: "Finish a trip", earned: s.trips >= 1 },
    { id: "gems", emoji: "💎", name: "Collector", hint: "Collect 8 rewards", earned: s.collected >= 8 },
    { id: "hoard", emoji: "💰", name: "Treasure Hoard", hint: "Collect 30 rewards", earned: s.collected >= 30 },
    { id: "haul", emoji: "🎒", name: "Big Haul", hint: "Collect 6+ rewards in one trip", earned: s.bestHaul >= 6 },
    { id: "quest", emoji: "🗺️", name: "Side Quester", hint: "Complete a side quest", earned: s.quests >= 1 },
    { id: "hero", emoji: "🦸", name: "Quest Hero", hint: "Complete 5 side quests", earned: s.quests >= 5 },
    { id: "legend", emoji: "👑", name: "Legend Finder", hint: "Find a legendary", earned: s.legendary >= 1 },
    { id: "far", emoji: "🌍", name: "Road Tripper", hint: "Travel 50 km", earned: s.distanceM >= 50000 },
    { id: "lvl", emoji: "⭐", name: "Level 5", hint: "Reach level 5", earned: levelInfo(xp).level >= 5 },
  ];
}
