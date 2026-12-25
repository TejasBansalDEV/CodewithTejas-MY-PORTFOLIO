"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { hideRepo, moveProject, newProject, saveRepos, setStatus } from "@/app/admin/actions";
import { type GithubFile, prettyDate, type Project, type Repo } from "@/lib/model";
import { toast } from "@/lib/client/prefs";
import { ask, run } from "./tools";

export function Projects({ projects, github, user }: { projects: Project[]; github: GithubFile; user: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [, soon] = useTransition();
  const [problem, setProblem] = useState("");
  const [all, setAll] = useState(false);
  const url = useRef<HTMLInputElement>(null);
  const has = new Set(projects.map((p) => p.repo));
  const fresh = github.repos.filter((r) => !has.has(r.url) && !github.hidden.includes(r.name) && !r.fork);
  const hidden = github.repos.filter((r) => !has.has(r.url) && (github.hidden.includes(r.name) || r.fork));

  async function sync(quiet = false) {
    if (!user) return;
    setBusy("sync");
    setProblem("");
    try {
      const { repos } = await ask<{ repos: Repo[] }>(`/api/github?user=${encodeURIComponent(user)}`);
      const r = await run(saveRepos(user, repos), quiet ? "" : "GitHub checked");
      if (r) router.refresh();
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy("");
  }
  // Checks by itself when the last look was more than six hours ago.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || (github.user === user && Date.now() - Date.parse(github.syncedAt || "0") < 6 * 3600e3)) return;
    started.current = true;
    void sync(true);
  });

  async function start(repo?: string) {
    setBusy(repo ?? "new");
    setProblem("");
    try {
      const from = repo ? await ask<{ repo: Repo; readme: string }>(`/api/github?repo=${encodeURIComponent(repo)}`) : undefined;
      const r = await run(newProject(from));
      if (r) return router.push(`/admin/work/${r.id}`);
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy("");
  }
  const change = (job: Promise<{ ok: boolean }>, said = "") => soon(async () => void ((await run(job, said)) && router.refresh()));

  const repoRow = (r: Repo, isHidden = false) => (
    <li key={r.full_name}>
      <div><b>{r.name}</b><p>{r.description || "No description on GitHub."}</p><small>{[r.language, `updated ${prettyDate(r.pushed_at)}`, r.fork && "fork"].filter(Boolean).join(", ")}</small></div>
      <div className="acts">
        <button className="btn small" disabled={!!busy} onClick={() => start(r.full_name)}>{busy === r.full_name ? "Reading…" : "Make a page"}</button>
        {!r.fork && <button className="btn quiet small" onClick={() => change(hideRepo(r.name, !isHidden))}>{isHidden ? "Bring back" : "Not this one"}</button>}
      </div>
    </li>
  );

  return (
    <>
      <div className="title"><h1>Projects</h1><button className="btn" disabled={!!busy} onClick={() => start()}>New project</button></div>
      {problem && <p className="note bad" role="alert">{problem}</p>}
      <section className="panel">
        {projects.length ? (
          <ul className="rows">
            {projects.map((p, i) => (
              <li key={p.id}>
                <div className="acts">
                  <button className="nudge" disabled={!i} onClick={() => change(moveProject(p.id, -1))} aria-label={`Move ${p.title} up`}>↑</button>
                  <button className="nudge" disabled={i === projects.length - 1} onClick={() => change(moveProject(p.id, 1))} aria-label={`Move ${p.title} down`}>↓</button>
                </div>
                <div className="grow"><Link href={`/admin/work/${p.id}`}><b>{p.title}</b></Link><p>{p.summary || "No summary yet."}</p></div>
                <span className="state" data-live={p.status === "live" || undefined}>{p.status === "live" ? (p.featured ? "Live, on the desk" : "Live") : "Draft"}</span>
                <div className="acts">
                  <Link className="btn quiet small" href={`/admin/work/${p.id}`}>Edit</Link>
                  <button className="btn quiet small" onClick={() => change(setStatus("projects", p.id, p.status !== "live"), p.status === "live" ? "Taken down" : "Published")}>{p.status === "live" ? "Unpublish" : "Publish"}</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="quiet-text">No projects yet. Pick one of your repositories below, or start with a blank page.</p>}
      </section>

      <section className="panel">
        <div className="title">
          <h2>From GitHub</h2>
          <button className="btn quiet small" disabled={!!busy || !user} onClick={() => sync()}>{busy === "sync" ? "Checking…" : "Check now"}</button>
        </div>
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            const m = url.current!.value.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/);
            if (m) void start(`${m[1]}/${m[2]}`);
            else toast("Paste a link like https://github.com/name/repository");
          }}
        >
          <input ref={url} className="input" placeholder="Paste any public repository link" aria-label="Repository link" required />
          <button className="btn quiet" disabled={!!busy}>Add</button>
        </form>
        {!user && <p className="note">Add your GitHub name in <Link className="link" href="/admin/settings">Settings</Link> to list your repositories here.</p>}
        {fresh.length > 0 && <ul className="rows">{fresh.map((r) => repoRow(r))}</ul>}
        {!fresh.length && github.repos.length > 0 && <p className="quiet-text">Every repository has a page or was put aside. New ones appear here by themselves.</p>}
        {hidden.length > 0 && <button className="link" onClick={() => setAll(!all)}>{all ? "Hide" : "Show"} {hidden.length} put aside or forked</button>}
        {all && <ul className="rows">{hidden.map((r) => repoRow(r, true))}</ul>}
        {github.syncedAt && <p className="quiet-text">Last checked {new Date(github.syncedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}.</p>}
      </section>
    </>
  );
}
