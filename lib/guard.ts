import { randomBytes } from "node:crypto";
import { type Store, TEXT } from "./store/types.ts";

const one = new TextEncoder().encode("1");
const lockedUntil = new Map<string, number>();

export type Limit = { kind: string; perPerson: number; total: number; windowMinutes: number };

export const LOGIN: Limit = { kind: "login", perPerson: 5, total: 40, windowMinutes: 15 };
export const LETTER: Limit = { kind: "letter", perPerson: 4, total: 60, windowMinutes: 60 * 6 };

/**
 * Counts an attempt before it is judged, so a burst of parallel tries cannot
 * all slip under the limit. Returns null when the person is over the limit, or
 * a function that takes the attempt back.
 */
export async function attempt(store: Store, limit: Limit, person: string, trusted = false, now = Date.now()) {
  const size = limit.windowMinutes * 60_000;
  const win = Math.floor(now / size);
  const lock = `${store.id}:${limit.kind}:${win}`;
  // Once a window is full, remember it here so more tries cost the database nothing.
  if ((lockedUntil.get(`${lock}:${person}`) ?? 0) > now || (!trusted && (lockedUntil.get(lock) ?? 0) > now)) return null;

  const dir = `guard/${limit.kind}/${win}/`;
  const mine = `${dir}${person}.${randomBytes(5).toString("hex")}.txt`;
  await store.put(mine, one, TEXT);
  const all = await store.list(dir);
  const byMe = all.filter((k) => k.startsWith(`${dir}${person}.`)).length;
  const end = (win + 1) * size;
  if (lockedUntil.size > 5000) lockedUntil.clear();
  if (byMe > limit.perPerson) {
    lockedUntil.set(`${lock}:${person}`, end);
    return null;
  }
  // A device that has signed in before can still get in while strangers are locked out.
  if (all.length > limit.total && !trusted) {
    lockedUntil.set(lock, end);
    return null;
  }
  return () => store.remove(mine);
}

/** Throws away counters from finished windows, a few at a time. */
export async function sweep(store: Store, limits = [LOGIN, LETTER], now = Date.now()) {
  for (const l of limits) {
    const win = Math.floor(now / (l.windowMinutes * 60_000));
    const old = (await store.list(`guard/${l.kind}/`)).filter((k) => Number(k.split("/")[2]) < win).slice(0, 25);
    await Promise.all(old.map((k) => store.remove(k)));
  }
}

const recent = new Map<string, number[]>();

/** A quick limit kept in memory, so floods never reach the database at all. */
export function throttle(key: string, max: number, seconds: number, now = Date.now()) {
  if (recent.size > 5000) recent.clear();
  const times = (recent.get(key) ?? []).filter((t) => now - t < seconds * 1000);
  const ok = times.length < max;
  if (ok) times.push(now);
  recent.set(key, times);
  return ok;
}
