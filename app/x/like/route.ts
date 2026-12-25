import { revalidateTag } from "next/cache";
import { sameOrigin, visitor } from "@/lib/auth";
import { getIndex, likeDir, likeTag } from "@/lib/content";
import { throttle } from "@/lib/guard";
import { store, TEXT } from "@/lib/store";

/** One like per person per thing: the mark's name is the person, so repeats change nothing. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Not allowed" }, { status: 403 });
  const { id, on } = (await req.json().catch(() => ({}))) as { id?: string; on?: boolean };
  const { projects, posts } = await getIndex();
  if (![...projects, ...posts].some((x) => x.id === id && x.status === "live")) return Response.json({ error: "Nothing to like" }, { status: 404 });
  if (!throttle(`like:${await visitor(false)}`, 12, 60) || !throttle("like", 120, 60)) return Response.json({ error: "Slow down a little" }, { status: 429 });
  try {
    const key = `${likeDir(id!)}${await visitor()}.txt`;
    if (on) await store().create(key, new Uint8Array([49]), TEXT);
    else await store().remove(key);
    revalidateTag(likeTag(id!), { expire: 0 });
    return Response.json({ count: (await store().list(likeDir(id!))).length });
  } catch (e) {
    console.error("like:", e);
    return Response.json({ error: "Could not save that" }, { status: 503 });
  }
}
