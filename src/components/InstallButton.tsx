"use client";

import { useEffect, useState } from "react";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

/** Registers the service worker and offers "install as app". */
export default function InstallButton({ toast }: { toast: (m: string) => void }) {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(true);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const media = window.matchMedia("(display-mode: standalone)");
    const check = setTimeout(() => setInstalled(media.matches || !!(navigator as { standalone?: boolean }).standalone), 0);
    const before = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
      setInstalled(false);
    };
    const done = () => {
      setInstalled(true);
      setEvent(null);
    };
    window.addEventListener("beforeinstallprompt", before);
    window.addEventListener("appinstalled", done);
    return () => {
      clearTimeout(check);
      window.removeEventListener("beforeinstallprompt", before);
      window.removeEventListener("appinstalled", done);
    };
  }, []);

  if (installed) return null;

  const install = async () => {
    if (event) {
      await event.prompt();
      await event.userChoice;
      setEvent(null);
      return;
    }
    if (!window.isSecureContext) toast("Installing needs HTTPS (or localhost).");
    else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) toast("In Safari tap Share, then “Add to Home Screen”.");
    else toast("Open your browser menu and choose “Install app” or “Add to Home screen”.");
  };

  return (
    <button className="btn w-full" onClick={install}>
      📲 Install app on this device
    </button>
  );
}
