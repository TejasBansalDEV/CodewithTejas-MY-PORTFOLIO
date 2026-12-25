"use client";
import Link from "next/link";
import { useActionState } from "react";
import { login } from "@/app/admin/actions";

export function LoginForm() {
  const [problem, go, busy] = useActionState(login, "");
  return (
    <form className="slip" action={go}>
      <h1>The studio</h1>
      <p className="quiet-text">This is where the site is written.</p>
      <div className="field">
        <label htmlFor="pw">Password</label>
        <input id="pw" name="password" type="password" className="input" required autoFocus autoComplete="current-password" />
      </div>
      {problem && <p className="note bad" role="alert">{problem}</p>}
      <button className="btn" disabled={busy}>{busy ? "Checking…" : "Sign in"}</button>
      <Link className="link" href="/">Back to the site</Link>
    </form>
  );
}
