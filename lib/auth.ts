import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkToken, makeToken, sign, signingKey } from "./secret.ts";

export const SESSION = "desk_session";
const DEVICE = "desk_device";
const WEEK = 7 * 24 * 3600;
const base = { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" && process.env.DATABASE !== "files" && process.env.LOCAL_SERVICES !== "1" } as const;

export async function isAdmin() {
  const key = signingKey();
  return !!key && checkToken(key, "admin", (await cookies()).get(SESSION)?.value);
}

/** Every studio page and action starts here. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}

export async function startSession() {
  const key = signingKey()!;
  const jar = await cookies();
  jar.set(SESSION, makeToken(key, "admin", WEEK), { ...base, maxAge: WEEK });
  jar.set(DEVICE, makeToken(key, "device", WEEK * 26), { ...base, maxAge: WEEK * 26 });
}

export async function endSession() {
  (await cookies()).delete(SESSION);
}

export async function knownDevice() {
  const key = signingKey();
  return !!key && checkToken(key, "device", (await cookies()).get(DEVICE)?.value);
}

/** A stable stand-in for a visitor. The address itself is never stored. */
export async function visitor(withBrowser = true) {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const who = `${ip}|${withBrowser ? h.get("user-agent") ?? "" : ""}`;
  return sign(signingKey() ?? Buffer.from("no-key"), who).slice(0, 20);
}

/** Refuses requests that were started by another website. */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  return !origin || (URL.canParse(origin) ? new URL(origin).host : "") === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
}
