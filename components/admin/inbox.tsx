"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { removeLetter, setRead } from "@/app/admin/actions";
import type { Message } from "@/lib/model";
import { run } from "./tools";

export function Inbox({ letters }: { letters: (Message & { read: boolean })[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [, soon] = useTransition();
  const change = (job: Promise<{ ok: boolean }>, said = "") => soon(async () => void ((await run(job, said)) && router.refresh()));
  if (!letters.length) return <section className="panel"><p className="quiet-text">No letters yet. When someone writes from the home page, it lands here.</p></section>;
  return (
    <section className="panel">
      <ul className="rows letters">
        {letters.map((m) => (
          <li key={m.id} data-unread={!m.read || undefined}>
            <button className="open" aria-expanded={open === m.id} onClick={() => { setOpen(open === m.id ? null : m.id); if (!m.read && open !== m.id) change(setRead(m.id, true)); }}>
              <b>{m.name}</b><span>{m.body.slice(0, 110)}</span><time dateTime={m.at}>{new Date(m.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</time>
            </button>
            {open === m.id && (
              <div className="body">
                <p>{m.body}</p>
                <p className="quiet-text">From {m.email}. Be careful with links and never share personal details with someone you do not know.</p>
                <div className="acts">
                  <a className="btn small" href={`mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent("Your letter")}`}>Reply by email</a>
                  <button className="btn quiet small" onClick={() => { setOpen(null); change(setRead(m.id, false)); }}>Mark unread</button>
                  <button className="btn quiet small danger" onClick={() => confirm("Delete this letter for good?") && change(removeLetter(m.id), "Deleted")}>Delete</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
