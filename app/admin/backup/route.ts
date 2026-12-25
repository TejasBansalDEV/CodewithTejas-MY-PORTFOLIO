import { requireAdmin } from "@/lib/auth";
import { getBody, getGithub, getInbox, getIndex } from "@/lib/content";

/** Everything written on the site, as one readable file. */
export async function GET() {
  await requireAdmin();
  const index = await getIndex();
  const pages = [...index.projects, ...index.posts];
  const bodies = Object.fromEntries(await Promise.all(pages.map(async (p) => [p.id, await getBody(p.id)])));
  const file = { savedAt: new Date().toISOString(), ...index, bodies, github: await getGithub(), inbox: await getInbox() };
  return new Response(JSON.stringify(file, null, 2), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="site-backup-${file.savedAt.slice(0, 10)}.json"` },
  });
}
