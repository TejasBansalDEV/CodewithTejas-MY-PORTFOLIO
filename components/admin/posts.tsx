"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addLinks, newPost, removePage, setStatus } from "@/app/admin/actions";
import { type Post, prettyDate } from "@/lib/model";
import { toast } from "@/lib/client/prefs";
import { ask, run } from "./tools";

type Found = { url: string; title: string; summary: string; published: string };

export function Posts({ posts }: { posts: Post[] }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [, soon] = useTransition();
  const has = new Set(posts.map((p) => p.url));

  async function look(e: React.FormEvent) {
    e.preventDefault();
    setBusy("look");
    setProblem("");
    try {
      const r = await ask<{ link: Found; posts: Found[] }>(`/api/link?url=${encodeURIComponent(/^https?:/.test(url) ? url : `https://${url}`)}`);
      // A blog's front page offers its posts; anything else offers itself.
      const list = r.posts.some((p) => p.url === r.link.url) || !r.posts.length ? [r.link] : r.posts;
      setFound(list);
      setPicked(new Set(list.filter((p) => !has.has(p.url)).map((p) => p.url)));
    } catch (err) {
      setProblem((err as Error).message);
    }
    setBusy("");
  }
  async function add() {
    setBusy("add");
    const r = await run(addLinks(found.filter((f) => picked.has(f.url))));
    if (r) {
      toast(r.added === 1 ? "1 post added" : `${r.added} posts added`);
      setFound([]);
      setUrl("");
      router.refresh();
    }
    setBusy("");
  }
  const change = (job: Promise<{ ok: boolean }>, said: string) => soon(async () => void ((await run(job, said)) && router.refresh()));

  return (
    <>
      <div className="title">
        <h1>Posts</h1>
        <button className="btn" disabled={!!busy} onClick={async () => {
          setBusy("new");
          const r = await run(newPost());
          if (r) router.push(`/admin/writing/${r.id}`);
          else setBusy("");
        }}>Write a post</button>
      </div>
      <section className="panel">
        <h2>Add from Blogger</h2>
        <p className="quiet-text">Paste a post to add it, or your blog&rsquo;s address to choose from everything on it. Links to other sites work too.</p>
        <form className="inline" onSubmit={look}>
          <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://yourblog.blogspot.com" aria-label="Post or blog link" required inputMode="url" />
          <button className="btn quiet" disabled={!!busy}>{busy === "look" ? "Reading…" : "Look"}</button>
        </form>
        {problem && <p className="note bad" role="alert">{problem}</p>}
        {found.length > 0 && (
          <>
            <ul className="rows">
              {found.map((f) => (
                <li key={f.url}>
                  <label className="pick">
                    <input type="checkbox" checked={picked.has(f.url)} disabled={has.has(f.url)} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(f.url); else n.delete(f.url); return n; })} />
                    <span><b>{f.title || f.url}</b><small>{has.has(f.url) ? "already added" : [prettyDate(f.published), f.summary].filter(Boolean).join(": ").slice(0, 140)}</small></span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="acts"><button className="btn" disabled={!picked.size || !!busy} onClick={add}>{busy === "add" ? "Adding…" : `Add ${picked.size} to the site`}</button><button className="btn quiet" onClick={() => setFound([])}>Cancel</button></div>
          </>
        )}
      </section>
      <section className="panel">
        {posts.length ? (
          <ul className="rows">
            {posts.map((p) => (
              <li key={p.id}>
                <div className="grow"><Link href={`/admin/writing/${p.id}`}><b>{p.title}</b></Link><p>{prettyDate(p.publishedAt)}, {p.kind === "link" ? new URL(p.url).hostname : `${p.minutes} min`}</p></div>
                <span className="state" data-live={p.status === "live" || undefined}>{p.status === "live" ? "Live" : "Draft"}</span>
                <div className="acts">
                  <Link className="btn quiet small" href={`/admin/writing/${p.id}`}>Edit</Link>
                  <button className="btn quiet small" onClick={() => change(setStatus("posts", p.id, p.status !== "live"), p.status === "live" ? "Taken down" : "Published")}>{p.status === "live" ? "Unpublish" : "Publish"}</button>
                  {p.kind === "link" && <button className="btn quiet small" onClick={() => confirm(`Remove “${p.title}” from the site? The original stays where it is.`) && change(removePage("posts", p.id), "Removed")}>Remove</button>}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="quiet-text">Nothing here yet.</p>}
      </section>
    </>
  );
}
