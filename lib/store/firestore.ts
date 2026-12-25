import { createSign } from "node:crypto";
import { type Store, StoreError } from "./types.ts";

type Account = { project_id: string; client_email: string; private_key: string; private_key_id?: string };
type Value = { stringValue?: string; bytesValue?: string; integerValue?: string };
type Fields = Record<string, Value>;
type Write = Record<string, unknown>;

// A Firestore document tops out at 1 MiB, so larger files are split.
const CHUNK = 900_000;
const b64url = (s: string | Uint8Array) => Buffer.from(s).toString("base64url");

/** Reads the service account whether it was pasted as JSON or as base64. */
export function parseAccount(raw: string): Account {
  try {
    const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const a = JSON.parse(text) as Account;
    if (!a.project_id || !a.client_email || !a.private_key) throw new Error("incomplete");
    return { ...a, private_key: a.private_key.replace(/\\n/g, "\n") };
  } catch {
    throw new StoreError("FIREBASE_SERVICE_ACCOUNT should be the whole JSON file from Firebase → Project settings → Service accounts.");
  }
}

/** Firebase's Firestore, over plain REST. Works on the free Spark plan. */
export function firestoreStore(rawAccount: string, emulator = process.env.FIRESTORE_EMULATOR_HOST): Store {
  const account = parseAccount(rawAccount);
  const host = emulator ? `http://${emulator}` : "https://firestore.googleapis.com";
  const db = `projects/${account.project_id}/databases/(default)`;
  const docs = `${host}/v1/${db}/documents`;
  const idOf = (key: string) => b64url(key);
  const nameOf = (key: string) => `${db}/documents/site/${idOf(key)}`;
  const chunkName = (key: string, i: number) => `${db}/documents/site_chunks/${idOf(key)}_${i}`;

  let token: { value: string; until: number } | null = null;
  async function bearer() {
    if (emulator) return "owner";
    if (token && token.until > Date.now()) return token.value;
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: account.private_key_id }));
    const claim = b64url(JSON.stringify({
      iss: account.client_email, scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
    }));
    const sig = createSign("RSA-SHA256").update(`${head}.${claim}`).sign(account.private_key, "base64url");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${sig}` }),
      cache: "no-store",
    });
    if (!res.ok) throw new StoreError("Google did not accept the Firebase service account. Make a new key and paste it again.");
    const t = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000 };
    return token.value;
  }

  async function call(url: string, body?: unknown): Promise<Response> {
    const res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${await bearer()}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429) throw new StoreError("Firebase says today's free quota is used up. It resets every day.");
    if (res.status === 403) throw new StoreError("Firebase refused the request. Check that Firestore is created in this project.");
    return res;
  }

  async function must(res: Response) {
    if (res.ok) return res;
    const e = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new StoreError(`Firebase had a problem: ${e?.error?.message ?? res.status}`);
  }

  async function read(url: string): Promise<Fields | null> {
    const res = await call(url);
    if (res.status === 404) return null;
    return ((await (await must(res)).json()) as { fields: Fields }).fields;
  }

  async function write(key: string, bytes: Uint8Array, type: string, onlyNew: boolean) {
    const parts = Math.max(1, Math.ceil(bytes.length / CHUNK));
    const slice = (i: number) => Buffer.from(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)).toString("base64");
    const writes: Write[] = [{
      update: { name: nameOf(key), fields: { key: { stringValue: key }, type: { stringValue: type }, parts: { integerValue: String(parts) }, body: { bytesValue: slice(0) } } },
      ...(onlyNew ? { currentDocument: { exists: false } } : {}),
    }];
    for (let i = 1; i < parts; i++) writes.push({ update: { name: chunkName(key, i), fields: { body: { bytesValue: slice(i) } } } });
    const res = await call(`${docs}:commit`, { writes });
    if (onlyNew && (res.status === 409 || res.status === 412 || res.status === 400)) {
      const e = (await res.json().catch(() => null)) as { error?: { status?: string; message?: string } } | null;
      if (["ALREADY_EXISTS", "FAILED_PRECONDITION"].includes(e?.error?.status ?? "")) return false;
      throw new StoreError(`Firebase had a problem: ${e?.error?.message ?? res.status}`);
    }
    await must(res);
    return true;
  }

  return {
    name: "Firebase",
    id: `firestore:${account.project_id}`,
    dailyViews: 1500, // 20,000 free writes a day, and listing them back costs reads
    async get(key) {
      const f = await read(`${docs}/site/${idOf(key)}`);
      if (!f) return null;
      const rest = await Promise.all(
        Array.from({ length: Number(f.parts.integerValue) - 1 }, (_, i) => read(`${docs}/site_chunks/${idOf(key)}_${i + 1}`)),
      );
      const all = [f, ...rest].map((x) => Buffer.from(x?.body?.bytesValue ?? "", "base64"));
      return { bytes: new Uint8Array(Buffer.concat(all)), type: f.type.stringValue ?? "application/octet-stream" };
    },
    async put(key, bytes, type) {
      await write(key, bytes, type, false);
    },
    create: (key, bytes, type) => write(key, bytes, type, true),
    async remove(key) {
      const f = await read(`${docs}/site/${idOf(key)}?mask.fieldPaths=parts`);
      if (!f) return;
      const writes: Write[] = [{ delete: nameOf(key) }];
      for (let i = 1; i < Number(f.parts.integerValue); i++) writes.push({ delete: chunkName(key, i) });
      await must(await call(`${docs}:commit`, { writes }));
    },
    async list(prefix) {
      const field = { fieldPath: "key" };
      const res = await must(await call(`${docs}:runQuery`, {
        structuredQuery: {
          select: { fields: [field] },
          from: [{ collectionId: "site" }],
          where: { compositeFilter: { op: "AND", filters: [
            { fieldFilter: { field, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: prefix } } },
            { fieldFilter: { field, op: "LESS_THAN", value: { stringValue: `${prefix}\uf8ff` } } },
          ] } },
          orderBy: [{ field }],
        },
      }));
      const rows = (await res.json()) as { document?: { fields: Fields } }[];
      return rows.flatMap((r) => r.document?.fields.key.stringValue ?? []);
    },
  };
}
