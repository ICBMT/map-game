import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/vt323/400.css";
import "@fontsource/orbitron/500.css";
import "@fontsource/orbitron/700.css";
import "@fontsource/im-fell-english/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "WanderQuest — every road has treasure",
  description: "A free 3D adventure map game: GPS turn-by-turn navigation, rare 3D treasure crystals, streak bonuses, side quests and voice guidance.",
  applicationName: "WanderQuest",
  keywords: ["map game", "GPS navigation", "treasure hunt", "travel game", "PWA"],
  openGraph: {
    title: "WanderQuest — every road has treasure",
    description: "Turn any drive, ride or walk into a treasure hunt. Free forever, no sign-up.",
    type: "website",
  },
  appleWebApp: { capable: true, title: "WanderQuest", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#4f46e5",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="explorer">
      <body className="antialiased">{children}</body>
    </html>
  );
}
