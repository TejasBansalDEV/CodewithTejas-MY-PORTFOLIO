import { maybeStore } from "@/lib/store";

/** Pictures are named after their contents, so they can be cached for good. */
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-f0-9]{16}\.(webp|png|jpg|gif)$/.test(name)) return new Response("Not found", { status: 404 });
  try {
    const doc = await maybeStore()?.get(`media/${name}`);
    if (!doc) return new Response("Not found", { status: 404 });
    return new Response(doc.bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        "Content-Type": { webp: "image/webp", png: "image/png", jpg: "image/jpeg", gif: "image/gif" }[name.split(".")[1]]!,
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      },
    });
  } catch {
    return new Response("Unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
