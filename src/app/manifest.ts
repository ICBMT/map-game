import type { MetadataRoute } from "next";

/** Every URL is relative, so installing works on localhost or any domain. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "WanderQuest — every road has treasure",
    short_name: "WanderQuest",
    description: "3D adventure map with voice navigation, treasure and side quests.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#111a2e",
    theme_color: "#4f46e5",
    categories: ["navigation", "games", "travel"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
