import { createHash, createHmac, timingSafeEqual } from "node:crypto";

type Env = Record<string, string | undefined>;

/**
 * The key that signs the studio's login. It is derived from settings that are
 * already secret, so there is nothing extra to invent. Changing the password
 * signs everyone out. The Go and Python services derive the same key.
 */
export function signingKey(env: Env = process.env): Buffer | null {
  if (!env.ADMIN_PASSWORD) return null;
  const secret = env.SESSION_SECRET || env.DBBYTE_API_KEY || env.FIREBASE_SERVICE_ACCOUNT || env.DATABASE_URL || env.POSTGRES_URL
    || (env.NODE_ENV !== "production" || env.DATABASE === "files" ? "local-only" : "");
  return secret ? createHash("sha256").update(`desk\n${secret}\n${env.ADMIN_PASSWORD}`).digest() : null;
}

export const sign = (key: Buffer, text: string) => createHmac("sha256", key).update(text).digest("hex");

export function sameText(a: string, b: string) {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
}

/** Tokens look like "admin.1767000000.f3a1…": purpose, expiry, signature. */
export function makeToken(key: Buffer, purpose: string, seconds: number, now = Date.now()) {
  const exp = Math.floor(now / 1000) + seconds;
  return `${purpose}.${exp}.${sign(key, `${purpose}.${exp}`)}`;
}

export function checkToken(key: Buffer, purpose: string, token: string | undefined, now = Date.now()) {
  const [p, exp, sig, extra] = (token ?? "").split(".");
  if (p !== purpose || !/^\d+$/.test(exp ?? "") || !sig || extra !== undefined) return false;
  return Number(exp) * 1000 > now && sameText(sig, sign(key, `${p}.${exp}`));
}
