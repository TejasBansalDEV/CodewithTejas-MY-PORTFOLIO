import { unstable_cache } from "next/cache";
import { isAdmin, sameOrigin, visitor } from "@/lib/auth";
import { throttle } from "@/lib/guard";
import { maybeStore, TEXT } from "@/lib/store";

const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|axios/i;

/** Leaves one tiny mark per person, page and day. Nothing personal is kept. */
export async function POST(req: Request) {
  const done = new Response(null, { status: 204 });
  const s = maybeStore();
  const path = (await req.text()).slice(0, 120);
  const ok = s && sameOrigin(req) && /^\/[\w/-]*$/.test(path) && !BOTS.test(req.headers.get("user-agent") ?? "bot");
  if (!ok || (await isAdmin()) || !throttle(`view:${await visitor(false)}`, 40, 60) || !throttle("views", s.dailyViews, 86400)) return done;
  try {
    const day = new Date().toISOString().slice(0, 10);
    // Checked hourly at most, so counting views never eats a free plan's quota.
    const today = await unstable_cache(async () => (await s.list(`views/${day}/`)).length, [s.id, "today", day], { revalidate: 3600 })();
    if (today < s.dailyViews) await s.create(`views/${day}/${Buffer.from(path).toString("base64url")}.${await visitor()}.txt`, new Uint8Array([49]), TEXT);
  } catch (e) {
    console.error("view:", e);
  }
  return done;
}
