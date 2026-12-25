import { Projects } from "@/components/admin/projects";
import { requireAdmin } from "@/lib/auth";
import { getGithub, getIndex } from "@/lib/content";

export const metadata = { title: "Projects" };
export default async function Page() {
  await requireAdmin();
  const [{ projects, settings }, github] = await Promise.all([getIndex(), getGithub()]);
  return <Projects projects={projects} github={github} user={settings.github} />;
}
