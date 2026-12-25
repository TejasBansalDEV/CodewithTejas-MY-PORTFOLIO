import { SettingsForm } from "@/components/admin/settings";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/content";

export const metadata = { title: "Settings" };
export default async function Page() {
  await requireAdmin();
  return <SettingsForm settings={await getSettings()} />;
}
