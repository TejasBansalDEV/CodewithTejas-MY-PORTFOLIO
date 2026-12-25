import Link from "next/link";
import { Beacon, Switches } from "@/components/site/bits";
import { Header } from "@/components/site/header";
import { getSettings } from "@/lib/content";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  return (
    <>
      <Header name={s.name} />
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="foot">
        <span>© {new Date().getFullYear()} {s.name}</span>
        <ul>
          {s.github && <li><a href={`https://github.com/${s.github}`} rel="me noopener" target="_blank">GitHub</a></li>}
          <li><Link href="/feed.xml" prefetch={false}>RSS</Link></li>
          <Switches />
        </ul>
      </footer>
      <Beacon />
    </>
  );
}
