"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { copy, setCalm, setDark, setSound, usePrefs } from "@/lib/client/prefs";
import { rank } from "@/lib/wasm";

type Entry = { title: string; hint: string; words: string; go: () => void; key?: string };
type Found = { title: string; href: string; kind: string; words: string };

export const openMenu = () => dispatchEvent(new Event("open-menu"));

/** One box for everything: pages, projects, posts, light, motion and sound. */
export function Menu() {
  const router = useRouter();
  const box = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { dark, calm, sound } = usePrefs();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [found, setFound] = useState<Found[]>([]);
  const [shown, setShown] = useState<Entry[]>([]);
  const id = useId();

  const entries = useMemo<Entry[]>(() => {
    const to = (href: string) => () => (/^https?:/.test(href) ? void open(href, "_blank", "noopener") : router.push(href));
    return [
      { title: "Home", hint: "", words: "desk start", go: to("/"), key: "G H" },
      { title: "Work", hint: "", words: "projects code", go: to("/work"), key: "G W" },
      { title: "Writing", hint: "", words: "blog posts notes", go: to("/writing"), key: "G B" },
      { title: "Send a letter", hint: "", words: "contact message email", go: to("/#letter"), key: "G C" },
      ...found.map((f) => ({ title: f.title, hint: f.kind, words: f.words, go: to(f.href) })),
      { title: dark ? "Turn the lamp off" : "Turn the lamp on", hint: "", words: "dark light mode theme night day", go: () => setDark(!dark), key: "L" },
      { title: sound ? "Turn sound off" : "Turn sound on", hint: "", words: "audio mute", go: () => setSound(!sound), key: "S" },
      { title: calm ? "Turn animation on" : "Turn animation down", hint: "", words: "reduced motion accessibility", go: () => setCalm(!calm), key: "M" },
      { title: "Copy a link to this page", hint: "", words: "share url", go: () => copy(location.href, "Link copied"), key: "C" },
      { title: "RSS feed", hint: "", words: "subscribe", go: () => location.assign("/feed.xml") },
    ];
  }, [found, dark, calm, sound, router]);

  const show = useCallback(() => {
    if (box.current?.open) return;
    setQ("");
    setAt(0);
    box.current?.showModal();
    fetch("/x/search").then((r) => r.json()).then(setFound).catch(() => {});
  }, []);

  useEffect(() => {
    let stale = false;
    if (!q.trim()) setShown(entries);
    else rank(q, entries, (e) => `${e.title}\n${e.words} ${e.hint}`).then((r) => !stale && setShown(r)).catch(() => setShown(entries.filter((e) => e.title.toLowerCase().includes(q.toLowerCase()))));
    return () => void (stale = true);
  }, [q, entries]);

  useEffect(() => {
    let g = 0;
    const keys = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        return box.current?.open ? box.current.close() : show();
      }
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || box.current?.open || t.closest("input,textarea,select,[contenteditable]")) return;
      const k = e.key.toUpperCase();
      if (k === "/" || k === "?") {
        e.preventDefault();
        return show();
      }
      if (k === "G") return void (g = Date.now());
      const want = Date.now() - g < 1200 ? `G ${k}` : k;
      g = 0;
      entries.find((x) => x.key === want)?.go();
    };
    addEventListener("keydown", keys);
    addEventListener("open-menu", show);
    return () => {
      removeEventListener("keydown", keys);
      removeEventListener("open-menu", show);
    };
  }, [entries, show]);

  const move = (n: number) => {
    const next = (n + shown.length) % Math.max(1, shown.length);
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };
  const choose = (e: Entry) => {
    box.current?.close();
    e.go();
  };

  return (
    <dialog ref={box} className="menu" aria-label="Search and menu" onClick={(e) => e.target === box.current && box.current.close()}>
      <input
        value={q} placeholder="Search, or jump to a page" autoFocus autoComplete="off" spellCheck={false}
        role="combobox" aria-label="Search" aria-expanded aria-controls={id} aria-activedescendant={shown[at] ? `${id}-${at}` : undefined}
        onChange={(e) => {
          setQ(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") move(at + 1);
          else if (e.key === "ArrowUp") move(at - 1);
          else if (e.key === "Enter" && shown[at]) choose(shown[at]);
          else return;
          e.preventDefault();
        }}
      />
      <ul ref={list} id={id} role="listbox" aria-label="Results">
        {shown.map((e, i) => (
          <li key={e.title + e.hint} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => choose(e)}>
            <span>{e.title}</span>
            {e.key ? <small>{e.key.split(" ").map((k) => <kbd key={k}>{k}</kbd>)}</small> : <small>{e.hint}</small>}
          </li>
        ))}
      </ul>
      {!shown.length && <p className="none">Nothing matches “{q}”.</p>}
    </dialog>
  );
}
