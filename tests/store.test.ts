import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { dbbyteStore } from "../lib/store/dbbyte.ts";
import { fileStore } from "../lib/store/files.ts";
import { firestoreStore, parseAccount } from "../lib/store/firestore.ts";
import { pickStore } from "../lib/store/index.ts";
import { postgresStore } from "../lib/store/postgres.ts";
import type { Store } from "../lib/store/types.ts";
import { dbbyteStub } from "./dbbyte-stub.ts";

const bytes = (s: string) => new TextEncoder().encode(s);
const text = (d: { bytes: Uint8Array } | null) => (d ? new TextDecoder().decode(d.bytes) : null);

/** The promises every database has to keep for the site to work on it. */
async function contract(s: Store) {
  const p = `t${randomBytes(4).toString("hex")}/`;
  assert.equal(await s.get(`${p}none.txt`), null, "missing reads as null");
  await s.remove(`${p}none.txt`);

  await s.put(`${p}a.txt`, bytes("één ✏️"), "text/plain");
  assert.equal(text(await s.get(`${p}a.txt`)), "één ✏️");
  await s.put(`${p}a.txt`, bytes("two"), "text/plain");
  assert.equal(text(await s.get(`${p}a.txt`)), "two", "put replaces");

  assert.equal(await s.create(`${p}b/one.txt`, bytes("1"), "text/plain"), true);
  assert.equal(await s.create(`${p}b/one.txt`, bytes("2"), "text/plain"), false, "create never replaces");
  assert.equal(text(await s.get(`${p}b/one.txt`)), "1");
  const race = await Promise.all(Array.from({ length: 6 }, (_, i) => s.create(`${p}race.txt`, bytes(String(i)), "text/plain")));
  assert.equal(race.filter(Boolean).length, 1, "only one racer wins");

  const big = randomBytes(2_300_000);
  await s.put(`${p}pic.webp`, big, "image/webp");
  const back = await s.get(`${p}pic.webp`);
  assert.ok(back && Buffer.from(back.bytes).equals(big), "large files survive");
  assert.equal(back.type, "image/webp");

  assert.deepEqual(await s.list(`${p}b/`), [`${p}b/one.txt`]);
  assert.deepEqual(await s.list(p), ["a.txt", "b/one.txt", "pic.webp", "race.txt"].map((k) => p + k));
  for (const k of await s.list(p)) await s.remove(k);
  assert.deepEqual(await s.list(p), []);
  assert.equal(await s.get(`${p}pic.webp`), null);
}

test("local files", () => contract(fileStore(mkdtempSync(path.join(tmpdir(), "desk-")))));

test("DBByte (stand-in)", async () => {
  const stub = await dbbyteStub(0, 2); // tiny pages, to prove paging works
  try {
    await contract(dbbyteStore("dbk_test", "portfolio", stub.url));
    await assert.rejects(dbbyteStore("wrong", "portfolio", stub.url).get("a"), /API key/);
  } finally {
    stub.close();
  }
});

test("Postgres", { skip: !process.env.TEST_DATABASE_URL && "set TEST_DATABASE_URL" }, () => contract(postgresStore(process.env.TEST_DATABASE_URL!)));

test("Firestore (emulator)", { skip: !process.env.FIRESTORE_EMULATOR_HOST && "set FIRESTORE_EMULATOR_HOST" }, () =>
  contract(firestoreStore(JSON.stringify({ project_id: "demo-desk", client_email: "a@b.c", private_key: "x" }))));

test("the database is picked from whichever settings exist", () => {
  const account = JSON.stringify({ project_id: "p", client_email: "e", private_key: "k" });
  assert.equal(pickStore({ NODE_ENV: "production" }), null);
  assert.equal(pickStore({})?.name, "Local files");
  assert.equal(pickStore({ DBBYTE_API_KEY: "k", DBBYTE_BUCKET: "b" })?.name, "DBByte");
  assert.equal(pickStore({ FIREBASE_SERVICE_ACCOUNT: account })?.name, "Firebase");
  assert.equal(pickStore({ DATABASE_URL: "postgres://u:p@aws-0-eu.pooler.supabase.com:6543/postgres?sslmode=require" })?.name, "Supabase");
  assert.equal(pickStore({ DATABASE_URL: "postgres://u:p@x.neon.tech/db", DBBYTE_API_KEY: "k", DATABASE: "neon" })?.name, "Neon");
  assert.throws(() => pickStore({ DBBYTE_API_KEY: "k" }), /DBBYTE_BUCKET/);
  assert.equal(parseAccount(Buffer.from(account).toString("base64")).project_id, "p");
});

test("a mistyped DATABASE_URL is explained in plain words", () => {
  const said = (DATABASE_URL: string) => {
    try { pickStore({ DATABASE_URL }); return ""; } catch (e) { return (e as Error).message; }
  };
  assert.match(said("postgresql://postgres.abc:[YOUR-PASSWORD]@aws-0-eu.pooler.supabase.com:6543/postgres"), /YOUR-PASSWORD/);
  assert.match(said("https://abc.supabase.co"), /postgresql:/);
  assert.match(said("postgresql://postgres:a#b/c@host:6543/postgres"), /letters and numbers/);
  assert.equal(said('"postgresql://postgres.abc:p@ss@aws-0-eu.pooler.supabase.com:6543/postgres"'), "");
});

test("Firebase: the key is signed the way Google checks it, and the pass is reused", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const account = JSON.stringify({ project_id: "p", client_email: "me@p.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }), private_key_id: "k1" });
  const real = globalThis.fetch;
  let passes = 0;
  const seen: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (url === "https://oauth2.googleapis.com/token") {
      passes++;
      const [h, c, sig] = (init.body as URLSearchParams).get("assertion")!.split(".");
      assert.ok(verify("RSA-SHA256", Buffer.from(`${h}.${c}`), publicKey, Buffer.from(sig, "base64url")), "signature");
      const claim = JSON.parse(Buffer.from(c, "base64url").toString());
      assert.equal(claim.iss, "me@p.iam.gserviceaccount.com");
      assert.equal(claim.exp - claim.iat, 3600);
      return Response.json({ access_token: "pass-1", expires_in: 3600 });
    }
    seen.push(`${new URL(url).host} ${(init.headers as Record<string, string>).Authorization}`);
    return Response.json({ error: { message: "none" } }, { status: 404 });
  }) as typeof fetch;
  try {
    for (const raw of [account, Buffer.from(account).toString("base64")]) {
      const s = firestoreStore(raw, "");
      await s.get("a").catch(() => {});
      await s.get("b").catch(() => {});
    }
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(passes, 2, "one sign-in for each store, not for each request");
  assert.ok(seen.length >= 4 && seen.every((x) => x === "firestore.googleapis.com Bearer pass-1"), seen.join());
});
