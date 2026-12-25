import { livePosts, liveProjects } from "@/lib/content";

export async function GET() {
  const [projects, posts] = await Promise.all([liveProjects(), livePosts()]);
  return Response.json([
    ...projects.map((p) => ({ title: p.title, href: `/work/${p.slug}`, kind: "Project", words: [p.summary, ...p.tags, ...p.languages.map((l) => l.name)].join(" ") })),
    ...posts.map((p) => ({ title: p.title, href: p.kind === "link" ? p.url : `/writing/${p.slug}`, kind: "Post", words: [p.summary, ...p.tags].join(" ") })),
  ]);
}
