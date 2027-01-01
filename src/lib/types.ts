export type LngLat = [number, number];
export type TravelMode = "car" | "bike" | "foot";
export type Rarity = "common" | "rare" | "epic" | "legendary";

export interface Step {
  text: string;
  icon: string;
  location: LngLat;
  /** metres from the start of the route */
  offset: number;
}

export interface Route {
  coords: LngLat[];
  distance: number;
  duration: number;
  steps: Step[];
}

export interface Quest {
  id: string;
  title: string;
  story: string;
  poiName: string;
  poi: LngLat;
  extraDistance: number;
  extraDuration: number;
  bonusXp: number;
  bonusCoins: number;
  route: Route;
}

export interface Checkpoint {
  id: string;
  questId: string | null;
  kind: "gem" | "chest" | "relic";
  lat: number;
  lng: number;
  radius: number;
  rarity: Rarity;
  name: string;
  emoji: string;
  xp: number;
  coins: number;
  collected: boolean;
}

export interface Trip {
  id: string;
  shareId: string;
  mode: TravelMode;
  status: "planned" | "active" | "completed" | "abandoned";
  toName: string;
  from: LngLat;
  to: LngLat;
  route: Route;
  quests: Quest[];
  activeQuestId: string | null;
  checkpoints: Checkpoint[];
}

export interface Player {
  id: string;
  name: string;
  xp: number;
  coins: number;
  vehicle: string;
  owned: string[];
}

export interface Badge {
  id: string;
  emoji: string;
  name: string;
  hint: string;
  earned: boolean;
}

export interface TripSummary {
  id: string;
  toName: string;
  status: string;
  mode: string;
  simulated: boolean;
  distanceM: number;
  createdAt: string;
  collected: number;
  total: number;
}

export interface Profile {
  player: Player;
  stats: { trips: number; distanceM: number; collected: number; quests: number; legendary: number; bestHaul: number };
  badges: Badge[];
  history: TripSummary[];
  collection: { name: string; emoji: string; rarity: Rarity; count: number }[];
}
