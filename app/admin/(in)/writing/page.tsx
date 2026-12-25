import { Posts } from "@/components/admin/posts";
import { requireAdmin } from "@/lib/auth";
import { getIndex } from "@/lib/content";

export const metadata = { title: "Posts" };
export default async function Page() {
  await requireAdmin();
  const { posts } = await getIndex();
  return <Posts posts={[...posts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))} />;
}
