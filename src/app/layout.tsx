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
  description: "A 3D adventure map with voice navigation, treasure checkpoints and side quests.",
  applicationName: "WanderQuest",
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
