import { notFound } from "next/navigation";
import { Editor } from "@/components/admin/editor";
import { requireAdmin } from "@/lib/auth";
import { getBody, getIndex } from "@/lib/content";

export const metadata = { title: "Edit project" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const page = (await getIndex()).projects.find((p) => p.id === id);
  if (!page) notFound();
  return <Editor kind="projects" page={page} html={await getBody(id)} />;
}
