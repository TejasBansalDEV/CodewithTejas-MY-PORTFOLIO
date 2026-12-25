"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { setDark, usePrefs } from "@/lib/client/prefs";
import { sounds } from "@/lib/client/sound";
import { LampIcon, SearchIcon } from "./icons";
import { Menu, openMenu } from "./menu";

export function Header({ name }: { name: string }) {
  const path = usePathname();
  const { dark } = usePrefs();
  const lamp = useRef<HTMLButtonElement>(null);
  const [atTop, setAtTop] = useState(true);

  // The big nameplate already says the name, so the small tag waits its turn.
  useEffect(() => {
    if (path !== "/") return;
    const f = () => setAtTop(scrollY < innerHeight * 0.55);
    f();
    addEventListener("scroll", f, { passive: true });
    return () => removeEventListener("scroll", f);
  }, [path]);

  const here = (p: string) => (path === p || path.startsWith(`${p}/`) ? "page" : undefined);
  return (
    <>
      <a className="skip" href="#main">Skip to the content</a>
      <header className={`top${path === "/" && atTop ? " home-top" : ""}`}>
        <Link className="tag me" href="/" aria-label={name}>{name.split(" ")[0]}<span className="rest">&nbsp;{name.split(" ").slice(1).join(" ")}</span></Link>
        <div className="tag">
          <nav aria-label="Main">
            <Link href="/work" aria-current={here("/work")}>Work</Link>
            <Link href="/writing" aria-current={here("/writing")}>Writing</Link>
            <Link href="/#letter" className="wide">Contact</Link>
          </nav>
          <button className="ico" onClick={openMenu} aria-label="Search and menu" title="Search and menu (Ctrl K)"><SearchIcon /></button>
          <button
            ref={lamp} className="ico" aria-pressed={dark} aria-label="Lamp: dark mode" title="Lamp (L)"
            onClick={() => {
              const r = lamp.current!.getBoundingClientRect();
              sounds.lamp();
              setDark(!dark, { x: r.x + r.width / 2, y: r.y + r.height / 2 });
            }}
          >
            <LampIcon on={dark} />
          </button>
        </div>
      </header>
      <Menu />
    </>
  );
}
