import { randomBytes } from "node:crypto";
import { sameOrigin, visitor } from "@/lib/auth";
import { saveMessage } from "@/lib/content";
import { attempt, LETTER } from "@/lib/guard";
import { maybeStore } from "@/lib/store";

const no = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return no("Letters can only be sent from this site.", 403);
  const s = maybeStore();
  if (!s) return no("The inbox isn’t connected yet. Please use the email address instead.", 503);
  const d = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const text = (k: string, max: number) => (typeof d[k] === "string" ? (d[k] as string).replace(/\u0000/g, "").trim().slice(0, max) : "");
  const [name, email, body] = [text("name", 80), text("email", 160), text("body", 4000)];
  if (!name || body.length < 5) return no("Add your name and a few words first.", 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return no("That email address doesn’t look complete.", 400);
  // Machines fill the hidden box or answer instantly. Let them think it worked.
  if (text("website", 10) || !(Number(d.took) > 1500)) return Response.json({ ok: true });
  try {
    if (!(await attempt(s, LETTER, await visitor(false)))) return no("That’s a lot of letters! Please try again in a few hours.", 429);
    const now = new Date();
    await saveMessage({ id: `${now.getTime().toString(36)}-${randomBytes(4).toString("hex")}`, name, email, body, at: now.toISOString() });
    return Response.json({ ok: true });
  } catch (e) {
    console.error("letter:", e);
    return no("Your letter could not be saved. Please try again in a minute.", 503);
  }
}
