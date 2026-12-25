import path from "node:path";
import { dbbyteStore } from "./dbbyte.ts";
import { fileStore } from "./files.ts";
import { firestoreStore } from "./firestore.ts";
import { postgresStore } from "./postgres.ts";
import { type Store, StoreError } from "./types.ts";

export * from "./types.ts";

type Env = Record<string, string | undefined>;

/**
 * Works out which database to use from whichever settings are filled in.
 * Set DATABASE=dbbyte | firebase | postgres | files to choose by hand.
 */
export function pickStore(env: Env): Store | null {
  const pg = env.DATABASE_URL || env.POSTGRES_URL;
  const want = (env.DATABASE || "").toLowerCase().trim()
    || (env.DBBYTE_API_KEY && "dbbyte") || (env.FIREBASE_SERVICE_ACCOUNT && "firebase") || (pg && "postgres")
    || (env.NODE_ENV !== "production" && "files");
  switch (want) {
    case "dbbyte":
      if (!env.DBBYTE_API_KEY || !env.DBBYTE_BUCKET) throw new StoreError("DBByte needs both DBBYTE_API_KEY and DBBYTE_BUCKET.");
      return dbbyteStore(env.DBBYTE_API_KEY, env.DBBYTE_BUCKET, env.DBBYTE_URL || undefined);
    case "firebase":
    case "firestore":
      if (!env.FIREBASE_SERVICE_ACCOUNT) throw new StoreError("Firebase needs FIREBASE_SERVICE_ACCOUNT.");
      return firestoreStore(env.FIREBASE_SERVICE_ACCOUNT);
    case "postgres":
    case "supabase":
    case "neon":
      if (!pg) throw new StoreError("Postgres and Supabase need DATABASE_URL.");
      return postgresStore(pg);
    case "files":
      return fileStore(path.resolve(/* turbopackIgnore: true */ env.DATA_DIR || ".data"));
    default:
      return null;
  }
}

const kept = globalThis as { __deskStore?: { store: Store | null; problem: string | null } };

function load() {
  if (kept.__deskStore) return kept.__deskStore;
  try {
    const store = pickStore(process.env);
    kept.__deskStore = { store, problem: store ? null : "No database is connected yet." };
  } catch (e) {
    kept.__deskStore = { store: null, problem: e instanceof Error ? e.message : "The database settings are wrong." };
  }
  return kept.__deskStore;
}

/** The database, or null while none is connected. */
export const maybeStore = () => load().store;
export const storeProblem = () => load().problem;
export function store(): Store {
  const { store, problem } = load();
  if (!store) throw new StoreError(problem ?? "No database is connected yet.");
  return store;
}
