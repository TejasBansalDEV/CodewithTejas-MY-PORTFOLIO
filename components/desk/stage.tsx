"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { setDark, usePrefs } from "@/lib/client/prefs";
import { sounds } from "@/lib/client/sound";
import type { Desk, DeskContent, Thing } from "./scene";

const TITLES: Partial<Record<Thing, string>> = { lamp: "Lamp", screen: "See the work", notebook: "Read the notes", envelope: "Write a letter", books: "Languages", keyboard: "Keyboard" };

/** The 3D desk. Until it is ready, or if it cannot run, a still picture stands in. */
export function Stage({ content, name, role }: { content: DeskContent; name: string; role: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const desk = useRef<Desk | null>(null);
  const router = useRouter();
  const { dark, calm } = usePrefs();
  const latest = useRef(content);
  latest.current = content;

  useEffect(() => {
    let off = false;
    const root = stage.current!.parentElement!;
    const css = getComputedStyle(document.documentElement);
    const font = (v: string) => css.getPropertyValue(v).trim() || "sans-serif";
    let over: Thing | null = null;
    const begin = () =>
      import("./scene")
        .then(({ createDesk }) => createDesk(canvas.current!, root, {
          calm: document.documentElement.dataset.calm !== undefined,
          dark: document.documentElement.dataset.theme === "dark",
          fonts: { mono: font("--font-mono"), hand: font("--font-hand"), sans: font("--font-sans") },
          onReady: () => stage.current && (stage.current.dataset.ready = ""),
          onHover: (t) => {
            over = t;
            root.style.cursor = t && t !== "mug" ? "pointer" : "";
            root.title = (t && TITLES[t]) || "";
          },
          onLamp: () => sounds.lamp(),
          onKey: () => scrollY < innerHeight && sounds.key(),
        }))
        .then((d) => {
          if (off) return d.dispose();
          desk.current = d;
          d.start(latest.current);
        })
        .catch((e) => console.info("The desk is shown as a picture:", e.message ?? e));
    // Let the words arrive first; the scene can take a moment.
    const idle = "requestIdleCallback" in window ? requestIdleCallback(begin, { timeout: 900 }) : setTimeout(begin, 200);

    const click = (e: MouseEvent) => {
      if ((e.target as Element).closest("a,button,[data-solid]")) return;
      const thing = desk.current?.at(e) ?? over;
      if (thing === "lamp") setDark(document.documentElement.dataset.theme !== "dark", { x: e.clientX, y: e.clientY });
      else if (thing === "screen") router.push("/work");
      else if (thing === "notebook") router.push("/writing");
      else if (thing === "envelope") document.getElementById("letter")?.scrollIntoView({ behavior: "smooth" });
      else if (thing === "books") document.getElementById("about")?.scrollIntoView({ behavior: "smooth", block: "center" });
      else if (thing === "robot") sounds.robot();
      else if (thing === "keyboard") sounds.key();
    };
    root.addEventListener("click", click);

    // If the graphics card gives up, go back to the still picture.
    const glass = canvas.current!, frame = stage.current!;
    const lost = () => !off && delete frame.dataset.ready;
    glass.addEventListener("webglcontextlost", lost);

    // The nameplate drifts up as you lean in.
    const drift = () => stage.current?.style.setProperty("--leave", String(Math.min(1, scrollY / innerHeight).toFixed(3)));
    drift();
    addEventListener("scroll", drift, { passive: true });
    return () => {
      off = true;
      if ("requestIdleCallback" in window) cancelIdleCallback(idle as number);
      else clearTimeout(idle);
      root.removeEventListener("click", click);
      glass.removeEventListener("webglcontextlost", lost);
      removeEventListener("scroll", drift);
      desk.current?.dispose();
      desk.current = null;
      document.documentElement.style.removeProperty("--night");
    };
  }, [router, calm]);

  useEffect(() => desk.current?.setDark(dark), [dark]);

  const words = name.split(" ");
  return (
    <div className="stage" ref={stage} key={String(calm)}>
      <div className="nameplate" style={{ "--chars": name.length, "--long": Math.max(...words.map((w) => w.length)) } as React.CSSProperties}>
        <p>{role}</p>
        <h1>{words.map((w, i) => <span key={i}>{w}{i < words.length - 1 && "\u00a0"}</span>)}</h1>
      </div>
      <img className="still light" src={`/desk/still-day.webp?v=${process.env.NEXT_PUBLIC_DESK}`} alt="" decoding="async" />
      <img className="still dark" src={`/desk/still-night.webp?v=${process.env.NEXT_PUBLIC_DESK}`} alt="" decoding="async" />
      <canvas ref={canvas} aria-hidden />
    </div>
  );
}
