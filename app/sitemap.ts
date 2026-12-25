import type { MetadataRoute } from "next";
import { livePosts, liveProjects } from "@/lib/content";
import { siteUrl } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [projects, posts] = await Promise.all([liveProjects(), livePosts()]);
  return [
    ...["", "/work", "/writing"].map((p) => ({ url: siteUrl + p })),
    ...projects.map((p) => ({ url: `${siteUrl}/work/${p.slug}`, lastModified: p.updatedAt })),
    ...posts.filter((p) => p.kind === "post").map((p) => ({ url: `${siteUrl}/writing/${p.slug}`, lastModified: p.updatedAt })),
  ];
}
