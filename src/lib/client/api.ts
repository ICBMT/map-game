import type { Profile } from "@/lib/types";

const KEY = "wq_player";
let memoryId: string | null = null;

export const storage = {
  get(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null) {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      // private mode
    }
  },
};

export async function api<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const id = memoryId ?? storage.get(KEY);
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      headers: { "Content-Type": "application/json", ...(id ? { "x-player-id": id } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new Error("You seem to be offline.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "Request failed");
  return data as T;
}

let loading: Promise<Profile> | null = null;

/** Loads the profile, creating the player on first visit. */
export function loadProfile() {
  loading ??= api<Profile>("/api/player")
    .then((p) => {
      memoryId = p.player.id;
      storage.set(KEY, p.player.id);
      return p;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}
