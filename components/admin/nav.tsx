"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/admin/actions";
import { LampIcon } from "@/components/site/icons";
import { setDark, usePrefs } from "@/lib/client/prefs";

const PAGES = [["/admin", "Overview"], ["/admin/work", "Projects"], ["/admin/writing", "Posts"], ["/admin/inbox", "Letters"], ["/admin/settings", "Settings"]];

export function AdminNav({ unread }: { unread: number }) {
  const path = usePathname();
  const { dark } = usePrefs();
  return (
    <header className="rail">
      <nav aria-label="Studio">
        {PAGES.map(([href, name]) => (
          <Link key={href} href={href} aria-current={(href === "/admin" ? path === href : path.startsWith(href)) ? "page" : undefined}>
            {name}{href === "/admin/inbox" && unread > 0 && <b aria-label={`${unread} unread`}>{unread}</b>}
          </Link>
        ))}
      </nav>
      <div className="rail-end">
        <button className="ico" onClick={() => setDark(!dark)} aria-pressed={dark} aria-label="Lamp: dark mode"><LampIcon on={dark} /></button>
        <Link href="/" target="_blank">View site</Link>
        <form action={logout}><button>Sign out</button></form>
      </div>
    </header>
  );
}
