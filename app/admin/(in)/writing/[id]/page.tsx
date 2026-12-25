import { notFound } from "next/navigation";
import { Editor } from "@/components/admin/editor";
import { requireAdmin } from "@/lib/auth";
import { getBody, getIndex } from "@/lib/content";

export const metadata = { title: "Edit post" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const page = (await getIndex()).posts.find((p) => p.id === id);
  if (!page) notFound();
  return <Editor kind="posts" page={page} html={page.kind === "post" ? await getBody(id) : ""} />;
}
