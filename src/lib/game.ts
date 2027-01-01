import type { Badge, Profile, Rarity } from "./types";

export const RARITY: Record<Rarity, { color: string; xp: number; coins: number; weight: number }> = {
  common: { color: "#38bdf8", xp: 20, coins: 5, weight: 60 },
  rare: { color: "#34d399", xp: 45, coins: 12, weight: 28 },
  epic: { color: "#c084fc", xp: 90, coins: 25, weight: 10 },
  legendary: { color: "#fbbf24", xp: 200, coins: 60, weight: 2 },
};

export const LOOT: Record<Rarity, { name: string; emoji: string }[]> = {
  common: [
    { name: "Sky Shard", emoji: "💎" },
    { name: "Lucky Clover", emoji: "🍀" },
    { name: "Road Apple", emoji: "🍎" },
    { name: "Star Candy", emoji: "🍬" },
  ],
  rare: [
    { name: "Explorer Compass", emoji: "🧭" },
    { name: "Magic Mushroom", emoji: "🍄" },
    { name: "Old Key", emoji: "🗝️" },
  ],
  epic: [
    { name: "Crystal Ball", emoji: "🔮" },
    { name: "Baby Dragon Egg", emoji: "🥚" },
  ],
  legendary: [
    { name: "Royal Crown", emoji: "👑" },
    { name: "Golden Unicorn", emoji: "🦄" },
  ],
};

export const VEHICLES = [
  { id: "arrow", emoji: "➤", name: "Navigator", price: 0 },
  { id: "car", emoji: "🚗", name: "City Car", price: 0 },
  { id: "bike", emoji: "🚲", name: "Bicycle", price: 30 },
  { id: "racer", emoji: "🏎️", name: "Racer", price: 120 },
  { id: "ufo", emoji: "🛸", name: "UFO", price: 250 },
  { id: "dino", emoji: "🦖", name: "Dino", price: 350 },
  { id: "unicorn", emoji: "🦄", name: "Unicorn", price: 500 },
  { id: "dragon", emoji: "🐉", name: "Dragon", price: 800 },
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
    { id: "gems", emoji: "💎", name: "Collector", hint: "Collect 10 rewards", earned: s.collected >= 10 },
    { id: "hoard", emoji: "💰", name: "Treasure Hoard", hint: "Collect 50 rewards", earned: s.collected >= 50 },
    { id: "quest", emoji: "🗺️", name: "Side Quester", hint: "Complete a side quest", earned: s.quests >= 1 },
    { id: "hero", emoji: "🦸", name: "Quest Hero", hint: "Complete 5 side quests", earned: s.quests >= 5 },
    { id: "legend", emoji: "👑", name: "Legend Finder", hint: "Find a legendary", earned: s.legendary >= 1 },
    { id: "far", emoji: "🌍", name: "Road Tripper", hint: "Travel 50 km", earned: s.distanceM >= 50000 },
    { id: "lvl", emoji: "⭐", name: "Level 5", hint: "Reach level 5", earned: levelInfo(xp).level >= 5 },
  ];
}
