import { defineConfig } from "drizzle-kit";

/**
 * Database connection for drizzle-kit (push/generate).
 * Uses DATABASE_URL when set; otherwise the local Linux default database
 * `map_game_arena_db` (create it once with: createdb map_game_arena_db).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://postgres:postgres@127.0.0.1:5432/map_game_arena_db",
  },
});
