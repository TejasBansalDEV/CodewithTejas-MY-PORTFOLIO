"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { copy, setCalm, setSound, toast, usePrefs } from "@/lib/client/prefs";
import { printCover } from "@/lib/wasm";
import { Heart, Share } from "./icons";

/** A picture, or cover art printed from the name when there is no picture. */
export function Cover({ src, name, eager }: { src: string; name: string; eager?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      printCover(c, name).then(() => (c.dataset.printed = ""), () => {});
    }, { rootMargin: "300px" });
    seen.observe(c);
    return () => seen.disconnect();
  }, [name, src]);
  return (
    <div className="cover">
      {src ? <img src={src} alt="" loading={eager ? "eager" : "lazy"} decoding="async" /> : <canvas ref={ref} width={960} height={600} />}
    </div>
  );
}

/** A heading that types itself in once. Readers and search engines get it whole. */
export function Typed({ text }: { text: string }) {
  return (
    <>
      <span className="sr">{text}</span>
      <span className="typed" aria-hidden>
        {[...text].map((c, i) => <span key={i} style={{ "--i": i } as React.CSSProperties}>{c}</span>)}
      </span>
    </>
  );
}

export function Like({ id, count }: { id: string; count: number }) {
  const [n, setN] = useState(count);
  const [on, setOn] = useState(false);
  const busy = useRef(false);
  useEffect(() => setOn(localStorage.getItem(`like:${id}`) === "1"), [id]);
  async function flip() {
    if (busy.current) return;
    busy.current = true;
    const next = !on;
    setOn(next);
    setN((v) => Math.max(0, v + (next ? 1 : -1)));
    try {
      const r = await fetch("/x/like", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, on: next }) });
      if (!r.ok) throw 0;
      setN((await r.json()).count);
      if (next) localStorage.setItem(`like:${id}`, "1");
      else localStorage.removeItem(`like:${id}`);
    } catch {
      setOn(!next);
      setN((v) => Math.max(0, v + (next ? -1 : 1)));
      toast("That did not go through. Try again in a moment.");
    }
    busy.current = false;
  }
  return (
    <button className="like" aria-pressed={on} onClick={flip}>
      <Heart /> {n ? `${n} ${n === 1 ? "like" : "likes"}` : "Like"}
    </button>
  );
}

export function ShareButton({ title }: { title: string }) {
  return (
    <button
      className="like"
      onClick={() => (navigator.share ? navigator.share({ title, url: location.href }).catch(() => {}) : copy(location.href, "Link copied"))}
    >
      <Share /> Share
    </button>
  );
}

/** The address is put together in the browser, so address harvesters miss it. */
export function Email({ parts }: { parts: [string, string] | null }) {
  const [shown, setShown] = useState(false);
  if (!parts) return null;
  const address = parts.map((p) => atob(p)).join("@");
  return shown ? (
    <span>
      <a className="link" href={`mailto:${address}`}>{address}</a>{" "}
      <button className="link" onClick={() => copy(address, "Email address copied")}>Copy</button>
    </span>
  ) : (
    <button className="link" onClick={() => setShown(true)}>Show my email address</button>
  );
}

export function Switches() {
  const { calm, sound } = usePrefs();
  return (
    <>
      <li><button aria-pressed={sound} onClick={() => setSound(!sound)}>Sound {sound ? "on" : "off"}</button></li>
      <li><button aria-pressed={!calm} onClick={() => setCalm(!calm)}>Animation {calm ? "off" : "on"}</button></li>
    </>
  );
}

/** Counts a page once per visitor per day, and keeps the site usable offline. */
export function Beacon() {
  const path = usePathname();
  useEffect(() => {
    const day = new Date().toISOString().slice(0, 10);
    try {
      const seen = JSON.parse(localStorage.getItem("seen") ?? "{}");
      if (seen.day !== day) Object.assign(seen, { day, paths: [] });
      if (seen.paths.includes(path)) return;
      seen.paths.push(path);
      localStorage.setItem("seen", JSON.stringify(seen));
    } catch {
      return;
    }
    navigator.sendBeacon("/x/view", path);
  }, [path]);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, []);
  return null;
}

/** Copy buttons on code, and a contents list that follows along. */
export function ArticleTools() {
  useEffect(() => {
    const made: Element[] = [];
    document.querySelectorAll<HTMLElement>(".prose pre").forEach((pre) => {
      const b = Object.assign(document.createElement("button"), { className: "copy", textContent: "Copy", type: "button" });
      b.onclick = () => copy(pre.querySelector("code")?.innerText ?? "", "Code copied");
      pre.append(b);
      made.push(b);
    });
    const links = new Map([...document.querySelectorAll<HTMLAnchorElement>(".toc a")].map((a) => [a.hash.slice(1), a]));
    const seen = new IntersectionObserver(
      (es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((a) => a.removeAttribute("aria-current"));
        links.get(e.target.id)?.setAttribute("aria-current", "true");
      }),
      { rootMargin: "-15% 0px -70%" },
    );
    links.forEach((_, id) => {
      const h = document.getElementById(id);
      if (h) seen.observe(h);
    });
    return () => {
      made.forEach((b) => b.remove());
      seen.disconnect();
    };
  }, []);
  return null;
}
