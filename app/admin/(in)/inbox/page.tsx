import { Inbox } from "@/components/admin/inbox";
import { requireAdmin } from "@/lib/auth";
import { getInbox } from "@/lib/content";

export const metadata = { title: "Letters" };
export default async function Page() {
  await requireAdmin();
  const letters = await getInbox().catch(() => null);
  return <><div className="title"><h1>Letters</h1></div>{letters ? <Inbox letters={letters} /> : <p className="note bad">The database did not answer, so letters cannot be shown.</p>}</>;
}
