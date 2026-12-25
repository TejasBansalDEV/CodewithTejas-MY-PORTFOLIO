import { createHash } from "node:crypto";
import { Pool } from "pg";
import { type Store, StoreError } from "./types.ts";
import { SUPABASE_CA } from "./supabase-ca.ts";

const SCHEMA = `
  create table if not exists site_documents (
    key        text collate "C" primary key,
    type       text        not null,
    body       bytea       not null,
    updated_at timestamptz not null default now()
  );
  -- Supabase publishes tables over a web API by default. Row security with no
  -- policies keeps this one private; the site connects as the owner.
  alter table site_documents enable row level security;
`;

function parseUrl(connection: string) {
  const text = connection.trim().replace(/^(["'])(.*)\1$/, "$2");
  if (/\[YOUR[-_ ]?PASSWORD\]/i.test(text)) throw new StoreError("DATABASE_URL still says [YOUR-PASSWORD]. Put the real database password there, without the brackets.");
  if (!/^postgres(ql)?:\/\//.test(text)) throw new StoreError("DATABASE_URL should start with postgresql://. Copy the whole connection string.");
  if (!URL.canParse(text)) throw new StoreError("DATABASE_URL could not be read. A database password with symbols such as # / ? can cause this: reset it to letters and numbers only.");
  return new URL(text);
}

/** Any Postgres: Supabase, Neon, Prisma Postgres, your own. */
export function postgresStore(connection: string): Store {
  const url = parseUrl(connection);
  const local = ["localhost", "127.0.0.1", "[::1]", ""].includes(url.hostname);
  const supabase = /\.supabase\.(com|co)$/.test(url.hostname);
  for (const p of ["sslmode", "channel_binding", "pgbouncer", "supa"]) url.searchParams.delete(p);
  const pool = new Pool({
    connectionString: url.toString(),
    ssl: local ? false : supabase ? { ca: SUPABASE_CA } : true,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on("error", (e) => console.error("postgres pool:", e.message));

  let ready: Promise<unknown> | null = null;
  async function run<T extends object>(sql: string, args: unknown[] = []) {
    try {
      // The table makes itself on first use, so there is no setup step.
      await (ready ??= pool.query(SCHEMA));
      return await pool.query<T>(sql, args);
    } catch (e) {
      ready = null;
      const why = e instanceof Error ? e.message : "unknown error";
      if (/ENOTFOUND|ENETUNREACH|EHOSTUNREACH/.test(why) && supabase)
        throw new StoreError("Could not reach Supabase. Use the “Transaction pooler” connection string, not the direct one.");
      if (/password authentication|SASL/i.test(why)) throw new StoreError("The database password in DATABASE_URL was not accepted.");
      throw new StoreError(`The database had a problem: ${why}`);
    }
  }

  return {
    name: supabase ? "Supabase" : /neon\.tech$/.test(url.hostname) ? "Neon" : "Postgres",
    id: `pg:${createHash("sha256").update(url.host + url.pathname + url.username).digest("hex").slice(0, 10)}`,
    dailyViews: 5000,
    async get(key) {
      const { rows } = await run<{ type: string; body: Buffer }>("select type, body from site_documents where key = $1", [key]);
      return rows[0] ? { type: rows[0].type, bytes: new Uint8Array(rows[0].body) } : null;
    },
    async put(key, bytes, type) {
      await run(
        `insert into site_documents (key, type, body) values ($1, $2, $3)
         on conflict (key) do update set type = excluded.type, body = excluded.body, updated_at = now()`,
        [key, type, Buffer.from(bytes)],
      );
    },
    async create(key, bytes, type) {
      const { rowCount } = await run("insert into site_documents (key, type, body) values ($1, $2, $3) on conflict do nothing", [key, type, Buffer.from(bytes)]);
      return rowCount === 1;
    },
    async remove(key) {
      await run("delete from site_documents where key = $1", [key]);
    },
    async list(prefix) {
      const { rows } = await run<{ key: string }>("select key from site_documents where starts_with(key, $1) order by key", [prefix]);
      return rows.map((r) => r.key);
    },
  };
}
