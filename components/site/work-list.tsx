"use client";
import Link from "next/link";
import { useMemo, useState, ViewTransition } from "react";
import type { Project } from "@/lib/model";
import { Cover } from "./bits";

export function WorkList({ projects }: { projects: Project[] }) {
  const [only, setOnly] = useState("");
  const [q, setQ] = useState("");
  const kinds = useMemo(() => {
    const n = new Map<string, number>();
    projects.forEach((p) => new Set([...p.tags, ...p.languages.slice(0, 2).map((l) => l.name)]).forEach((t) => n.set(t, (n.get(t) ?? 0) + 1)));
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t);
  }, [projects]);
  const shown = projects.filter(
    (p) => (!only || p.tags.includes(only) || p.languages.some((l) => l.name === only)) && `${p.title} ${p.summary} ${p.tags.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <>
      {projects.length > 3 && (
        <div className="filters">
          <button className="chip" aria-pressed={!only} onClick={() => setOnly("")}>All</button>
          {kinds.map((k) => <button key={k} className="chip" aria-pressed={only === k} onClick={() => setOnly(only === k ? "" : k)}>{k}</button>)}
          <input className="input" type="search" placeholder="Filter by name" aria-label="Filter projects by name" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      <div className="grid" style={{ marginTop: projects.length > 3 ? undefined : "clamp(2.5rem, 5vw, 5rem)" }}>
        {shown.map((p, i) => (
          <article className="work" key={p.id}>
            <Link href={`/work/${p.slug}`}>
              <ViewTransition name={`cover-${p.id}`}><Cover src={p.cover && `/x/media/${p.cover}`} name={p.title} eager={i < 2} /></ViewTransition>
              <div>
                <h2>{p.title}</h2>
                {p.summary && <p>{p.summary}</p>}
                <div className="meta"><span>{p.languages.slice(0, 3).map((l) => l.name).join(", ") || p.tags.slice(0, 3).join(", ")}</span><span>{p.year}</span></div>
              </div>
            </Link>
          </article>
        ))}
      </div>
      {!shown.length && <p className="note" role="status">No project matches that. <button className="link" onClick={() => { setOnly(""); setQ(""); }}>Show all of them</button></p>}
    </>
  );
}
