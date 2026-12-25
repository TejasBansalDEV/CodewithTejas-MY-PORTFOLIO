"use client";
import { useRef, useState } from "react";
import { sounds } from "@/lib/client/sound";

export function LetterForm({ to }: { to: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [problem, setProblem] = useState("");
  const opened = useRef(0);

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("busy");
    setProblem("");
    try {
      const r = await fetch("/x/letter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(f), took: Date.now() - opened.current }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Your letter could not be sent. Try again in a minute.");
      sounds.paper();
      setState("sent");
    } catch (err) {
      setProblem(navigator.onLine ? (err as Error).message : "You are offline. Your letter is still here; send it when you are back.");
      setState("idle");
    }
  }

  if (state === "sent")
    return (
      <div className="sent" role="status">
        <svg viewBox="0 0 220 150" fill="none" aria-hidden>
          <path d="M10 40h200v104a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z" fill="var(--sheet-2)" />
          <g className="paper"><rect x="26" y="22" width="168" height="100" rx="4" fill="#fffaf0" stroke="#ddd0b6" /><path d="M44 46h120M44 62h132M44 78h96" stroke="#2440c8" strokeOpacity=".45" strokeWidth="4" strokeLinecap="round" /></g>
          <path d="m10 42 100 66 100-66v102a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z" fill="#fcf6ea" stroke="#ddd0b6" />
          <path className="flap" d="M10 42h200l-96 63a8 8 0 0 1-8 0z" fill="#f3e9d5" stroke="#ddd0b6" />
          <circle className="seal" cx="110" cy="103" r="12" fill="#e4573d" />
        </svg>
        <h3>Sent. Thank you!</h3>
        <p className="quiet-text">Your letter is in {to}&rsquo;s inbox.</p>
        <button className="btn quiet" onClick={() => setState("idle")}>Write another</button>
      </div>
    );

  return (
    <form className="form" onSubmit={send} onFocus={() => (opened.current ||= Date.now())}>
      <div className="field">
        <label htmlFor="l-body">Dear {to},</label>
        <textarea id="l-body" name="body" className="input ruled" required minLength={5} maxLength={4000} />
      </div>
      <div className="two">
        <div className="field"><label htmlFor="l-name">Your name</label><input id="l-name" name="name" className="input" required maxLength={80} autoComplete="name" /></div>
        <div className="field"><label htmlFor="l-email">Your email, for a reply</label><input id="l-email" name="email" type="email" className="input" required maxLength={160} autoComplete="email" /></div>
      </div>
      <div className="trap" aria-hidden><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {problem && <p className="note bad" role="alert">{problem}</p>}
      <div><button className="btn" disabled={state === "busy"}>{state === "busy" ? "Sending…" : "Send letter"}</button></div>
    </form>
  );
}
