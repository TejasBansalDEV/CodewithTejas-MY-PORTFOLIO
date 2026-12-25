import { getBody, getSettings, livePosts, liveProjects } from "@/lib/content";
import { siteUrl } from "@/lib/site";

const x = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function GET() {
  const [s, posts, projects] = await Promise.all([getSettings(), livePosts(), liveProjects()]);
  const items = [
    ...(await Promise.all(posts.map(async (p) => ({ title: p.title, url: p.kind === "link" ? p.url : `${siteUrl}/writing/${p.slug}`, at: p.publishedAt, about: p.summary, body: p.kind === "post" ? await getBody(p.id) : "" })))),
    ...projects.map((p) => ({ title: p.title, url: `${siteUrl}/work/${p.slug}`, at: p.createdAt, about: p.summary, body: "" })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${x(s.name)}</title><link>${siteUrl}</link><description>${x(s.description)}</description><language>en</language>
<atom:link href="${siteUrl}/feed.xml" rel="self" type="application/rss+xml"/>
${items.map((i) => `<item><title>${x(i.title)}</title><link>${x(i.url)}</link><guid>${x(i.url)}</guid><pubDate>${new Date(i.at).toUTCString()}</pubDate><description>${x(i.about)}</description>${i.body ? `<content:encoded>${x(i.body.replace(/src="\/x\//g, `src="${siteUrl}/x/`))}</content:encoded>` : ""}</item>`).join("\n")}
</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
