"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveSettings } from "@/app/admin/actions";
import type { Settings } from "@/lib/model";
import { Tags } from "./editor";
import { run } from "./tools";

export function SettingsForm({ settings }: { settings: Settings }) {
  const router = useRouter();
  const [s, setS] = useState(settings);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => ({ ...x, [k]: v }));
  const field = (k: "name" | "role" | "email" | "github" | "now" | "description", name: string, hint = "") => (
    <div className="field"><label htmlFor={k}>{name}</label><input id={k} className="input" value={s[k]} onChange={(e) => set(k, e.target.value)} />{hint && <small className="quiet-text">{hint}</small>}</div>
  );
  return (
    <form className="settings" onSubmit={async (e) => { e.preventDefault(); setBusy(true); if (await run(saveSettings(s), "Saved")) router.refresh(); setBusy(false); }}>
      <div className="title stick"><h1>Settings</h1><button className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
      <section className="panel form">
        <h2>You</h2>
        <div className="two">{field("name", "Name")}{field("role", "What you do")}</div>
        <div className="field"><label htmlFor="bio">About you</label><textarea id="bio" className="input" rows={7} value={s.bio} onChange={(e) => set("bio", e.target.value)} maxLength={2000} /><small className="quiet-text">Leave an empty line between paragraphs. Keep your exact age, school and address out of it.</small></div>
        {field("now", "Right now", "What you are working on or learning. Leave it empty to hide the line.")}
        <Tags label="Skills" value={s.skills} onChange={(t) => set("skills", t)} />
      </section>
      <section className="panel form">
        <h2>The computer screen</h2>
        <p className="quiet-text">These lines type themselves out on the home page, one after another.</p>
        <textarea className="input" rows={5} aria-label="Lines on the screen, one per row" value={s.lines.join("\n")} onChange={(e) => set("lines", e.target.value.split("\n"))} />
      </section>
      <section className="panel form">
        <h2>Milestones</h2>
        <p className="quiet-text">Things worth remembering, shown under your introduction.</p>
        {s.milestones.map((m, i) => {
          const put = (x: Partial<typeof m>) => set("milestones", s.milestones.map((o, j) => (j === i ? { ...o, ...x } : o)));
          return (
            <div className="milestone" key={i}>
              <input className="input" aria-label="When" placeholder="2026" value={m.when} onChange={(e) => put({ when: e.target.value })} />
              <input className="input" aria-label="What happened" placeholder="What happened" value={m.what} onChange={(e) => put({ what: e.target.value })} />
              <button type="button" className="btn quiet small" onClick={() => set("milestones", s.milestones.filter((_, j) => j !== i))}>Remove</button>
            </div>
          );
        })}
        <div><button type="button" className="btn quiet small" onClick={() => set("milestones", [...s.milestones, { when: "", what: "" }])}>Add a milestone</button></div>
      </section>
      <section className="panel form">
        <h2>Contact and links</h2>
        <div className="two">{field("email", "Email", "Visitors press a button to see it, which keeps most spam robots away. Leave it empty to hide it.")}{field("github", "GitHub name")}</div>
        {field("description", "Description for search engines")}
      </section>
    </form>
  );
}
