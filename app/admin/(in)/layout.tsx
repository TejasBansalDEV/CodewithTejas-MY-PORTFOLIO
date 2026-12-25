import type { Metadata } from "next";
import { AdminNav } from "@/components/admin/nav";
import { requireAdmin } from "@/lib/auth";
import { getInbox } from "@/lib/content";
import "../admin.css";

export const metadata: Metadata = { title: { default: "Studio", template: "%s · Studio" }, robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const unread = await getInbox().then((all) => all.filter((m) => !m.read).length, () => 0);
  return (
    <div className="studio">
      <AdminNav unread={unread} />
      <main id="main">{children}</main>
    </div>
  );
}
