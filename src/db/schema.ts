import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { LngLat, Quest, Route } from "@/lib/types";

export const players = pgTable("players", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().default("Explorer"),
  xp: integer("xp").notNull().default(0),
  coins: integer("coins").notNull().default(0),
  vehicle: text("vehicle").notNull().default("arrow"),
  owned: jsonb("owned").$type<string[]>().notNull().default(["arrow", "car"]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const trips = pgTable(
  "trips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shareId: uuid("share_id").notNull().unique().defaultRandom(),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    mode: text("mode").notNull(),
    status: text("status").notNull().default("planned"),
    toName: text("to_name").notNull(),
    from: jsonb("from_point").$type<LngLat>().notNull(),
    to: jsonb("to_point").$type<LngLat>().notNull(),
    route: jsonb("route").$type<Route>().notNull(),
    quests: jsonb("quests").$type<Quest[]>().notNull(),
    activeQuestId: text("active_quest_id"),
    simulated: boolean("simulated").notNull().default(false),
    trail: jsonb("trail").$type<LngLat[]>().notNull().default([]),
    distanceM: doublePrecision("distance_m").notNull().default(0),
    lastLat: doublePrecision("last_lat"),
    lastLng: doublePrecision("last_lng"),
    heading: doublePrecision("heading"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("trips_player_idx").on(t.playerId)],
);

export const checkpoints = pgTable(
  "checkpoints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    questId: text("quest_id"),
    kind: text("kind").$type<"gem" | "chest" | "relic">().notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    radius: integer("radius").notNull(),
    rarity: text("rarity").$type<"common" | "rare" | "epic" | "legendary">().notNull(),
    name: text("name").notNull(),
    emoji: text("emoji").notNull(),
    xp: integer("xp").notNull(),
    coins: integer("coins").notNull(),
    collectedAt: timestamp("collected_at", { withTimezone: true }),
  },
  (t) => [index("checkpoints_trip_idx").on(t.tripId)],
);
