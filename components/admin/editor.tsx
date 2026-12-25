"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { removePage, savePost, saveProject } from "@/app/admin/actions";
import { Cover } from "@/components/site/bits";
import { type Post, type Project, slugify } from "@/lib/model";
import { run, upload } from "./tools";

const Rich = dynamic(() => import("./rich").then((m) => m.Rich), { ssr: false, loading: () => <div className="rich" /> });

type Props = { kind: "projects"; page: Project; html: string } | { kind: "posts"; page: Post; html: string };
type Copy = { page: Project | Post; html: string; at: number };

export function Editor({ kind, page: first, html: firstHtml }: Props) {
  const router = useRouter();
  const [page, setPage] = useState<Project | Post>(first);
  const [seed, setSeed] = useState({ html: firstHtml, n: 0 });
  const html = useRef(firstHtml);
  const touched = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState<Copy | null>(null);
  const key = `draft:${first.id}`;
  const isProject = kind === "projects", post = page as Post, project = page as Project;
  const path = `/${isProject ? "work" : "writing"}/${page.slug}`;

  // A copy stays in this browser until it is saved, in case the tab closes.
  useEffect(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? "null") as Copy | null;
      if (kept && kept.at > Date.parse(first.updatedAt)) setOlder(kept);
    } catch {}
  }, [key, first.updatedAt]);
  const timer = useRef(0);
  const latest = useRef(page);
  latest.current = page;
  const touch = useCallback(() => {
    touched.current = true;
    setDirty(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify({ page: latest.current, html: html.current, at: Date.now() } satisfies Copy));
      } catch {}
    }, 800);
  }, [key]);
  // The address follows the title until the page is live or the address is typed by hand.
  const follows = useRef(first.status === "draft" && first.slug.startsWith(slugify(first.title)));
  const set = <K extends string>(k: K, v: unknown) => {
    if (k === "slug") follows.current = !v;
    setPage((p) => ({ ...p, [k]: v, ...(k === "title" && follows.current && { slug: slugify(String(v)) }) }));
    touch();
  };

  const save = useCallback(async (status?: "draft" | "live") => {
    setBusy(true);
    const next = { ...latest.current, ...(status && { status }) };
    const body = post.kind === "link" ? undefined : html.current;
    const r = await run(isProject ? saveProject({ ...(next as Project), html: body }) : savePost({ ...(next as Post), html: body }), status === "live" ? "Published" : status === "draft" ? "Taken down" : "Saved");
    if (r) {
      clearTimeout(timer.current);
      localStorage.removeItem(key);
      touched.current = false;
      setDirty(false);
      setOlder(null);
      if (next.status === "live") follows.current = false;
      setPage({ ...next, slug: r.slug });
      router.refresh();
    }
    setBusy(false);
  }, [isProject, key, post.kind, router]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    const leave = (e: BeforeUnloadEvent) => touched.current && e.preventDefault();
    addEventListener("keydown", keys);
    addEventListener("beforeunload", leave);
    return () => {
      removeEventListener("keydown", keys);
      removeEventListener("beforeunload", leave);
    };
  }, [save]);

  const field = (k: string, name: string, value: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field"><label htmlFor={`f-${k}`}>{name}</label><input id={`f-${k}`} className="input" value={value} onChange={(e) => set(k, e.target.value)} {...more} /></div>
  );

  return (
    <>
      <h1 className="sr">Edit {page.title || "an untitled page"}</h1>
      <div className="title stick">
        <Link className="link" href={isProject ? "/admin/work" : "/admin/writing"} onClick={(e) => touched.current && !confirm("Leave without saving? This browser keeps a copy.") && e.preventDefault()}>All {isProject ? "projects" : "posts"}</Link>
        <div className="acts">
          <span className="state" data-live={page.status === "live" || undefined} role="status">{dirty ? "Not saved yet" : page.status === "live" ? "Live" : "Draft"}</span>
          {page.status === "live" && post.kind !== "link" && <a className="btn quiet small" href={path} target="_blank" rel="noopener">See it</a>}
          <button className="btn quiet small" disabled={busy || !dirty} onClick={() => save()}>{busy ? "Saving…" : "Save"}</button>
          <button className="btn small" disabled={busy} onClick={() => save(page.status === "live" ? "draft" : "live")}>{page.status === "live" ? "Unpublish" : "Publish"}</button>
        </div>
      </div>
      {older && (
        <div className="note">
          This browser has changes from {new Date(older.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} that were never saved.{" "}
          <button className="link" onClick={() => { setPage({ ...older.page, status: first.status }); html.current = older.html; setSeed((s) => ({ html: older.html, n: s.n + 1 })); setOlder(null); touch(); }}>Bring them back</button>{" or "}
          <button className="link" onClick={() => { localStorage.removeItem(key); setOlder(null); }}>throw them away</button>
        </div>
      )}
      <div className="edit">
        <div>
          <textarea className="headline" rows={1} value={page.title} onChange={(e) => set("title", e.target.value.replace(/\n/g, " "))} aria-label="Title" placeholder="Title" maxLength={160} />
          <textarea className="input" rows={2} value={page.summary} onChange={(e) => set("summary", e.target.value)} aria-label="Summary" placeholder="One or two sentences: what it is, and who it is for." maxLength={300} />
          {post.kind !== "link" && <Rich key={seed.n} html={seed.html} onChange={(h) => { html.current = h; touch(); }} />}
        </div>
        <aside>
          {post.kind === "link" && field("url", "Opens", post.url, { type: "url" })}
          {isProject && (
            <>
              {field("live", "Where to try it", project.live, { type: "url", placeholder: "https://" })}
              {field("repo", "Code", project.repo, { type: "url", placeholder: "https://github.com/…" })}
              {field("year", "Year", project.year)}
              <label className="pick"><input type="checkbox" checked={project.featured} onChange={(e) => set("featured", e.target.checked)} /><span><b>Show on the desk</b><small>The first six appear on the computer on the home page.</small></span></label>
            </>
          )}
          <Tags value={page.tags} onChange={(t) => set("tags", t)} />
          {!isProject && field("publishedAt", "Date", post.publishedAt.slice(0, 10), { type: "date" })}
          {post.kind !== "link" && (
            <div className="field">
              <span className="label">{isProject ? "Picture" : "Picture (optional)"}</span>
              {(isProject || page.cover) && <Cover src={page.cover && `/x/media/${page.cover}`} name={page.title} />}
              <Pick label={page.cover ? "Change" : "Choose a picture"} onPick={async ([f]) => { const n = await upload(f); if (n) set("cover", n); }}>
                {page.cover && <button className="btn quiet small" onClick={() => set("cover", "")}>Remove</button>}
              </Pick>
              {isProject && !page.cover && <small className="quiet-text">Without a picture, this artwork is drawn from the name.</small>}
            </div>
          )}
          {isProject && (
            <div className="field">
              <span className="label">Screenshots</span>
              {project.gallery.length > 0 && <div className="thumbs">{project.gallery.map((g) => <button key={g} onClick={() => set("gallery", project.gallery.filter((x) => x !== g))} aria-label="Remove this screenshot" title="Remove"><img src={`/x/media/${g}`} alt="" /></button>)}</div>}
              <Pick label="Add screenshots" multiple onPick={async (files) => { let g = project.gallery; for (const f of files) { const n = await upload(f); if (n && !g.includes(n)) set("gallery", (g = [...g, n].slice(0, 12))); } }} />
            </div>
          )}
          {post.kind !== "link" && field("slug", "Address", page.slug, { placeholder: "made from the title" })}
          <button className="btn quiet small danger" onClick={async () => {
            if (!confirm(`Delete “${page.title}” for good?`)) return;
            if (await run(removePage(kind, page.id), "Deleted")) { touched.current = false; localStorage.removeItem(key); router.push(isProject ? "/admin/work" : "/admin/writing"); }
          }}>Delete</button>
        </aside>
      </div>
    </>
  );
}

function Pick({ label, multiple, onPick, children }: { label: string; multiple?: boolean; onPick: (f: File[]) => Promise<void>; children?: React.ReactNode }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="acts">
      <button type="button" className="btn quiet small" disabled={busy} onClick={() => ref.current?.click()}>{busy ? "Uploading…" : label}</button>
      {children}
      <input ref={ref} type="file" accept="image/*" multiple={multiple} hidden onChange={async (e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (!f.length) return; setBusy(true); await onPick(f); setBusy(false); }} />
    </div>
  );
}

export function Tags({ value, onChange, label = "Tags" }: { value: string[]; onChange: (t: string[]) => void; label?: string }) {
  const [text, setText] = useState(value.join(", "));
  const joined = value.join(", ");
  useEffect(() => setText((t) => (split(t).join(", ") === joined ? t : joined)), [joined]);
  return <div className="field"><label htmlFor={`t-${label}`}>{label}, with commas between</label><input id={`t-${label}`} className="input" value={text} onChange={(e) => { setText(e.target.value); onChange(split(e.target.value)); }} /></div>;
}
const split = (s: string) => [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))];
