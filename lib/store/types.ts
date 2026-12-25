/**
 * The whole site keeps its data as small named documents ("content/index.txt",
 * "inbox/abc.txt", "media/xyz.webp"). Any service that can do these five things
 * can run it, so the database can be swapped by changing one setting.
 */
export type Doc = { bytes: Uint8Array; type: string };

export interface Store {
  /** Shown in the studio, e.g. "DBByte". */
  readonly name: string;
  /** Tells caches apart if the site is ever pointed at a different database. */
  readonly id: string;
  /** Most page views worth recording a day without eating a free plan's quota. */
  readonly dailyViews: number;
  get(key: string): Promise<Doc | null>;
  /** Write, replacing whatever was there. */
  put(key: string, bytes: Uint8Array, type: string): Promise<void>;
  /** Write only if the name is free. Returns false when it was already taken. */
  create(key: string, bytes: Uint8Array, type: string): Promise<boolean>;
  remove(key: string): Promise<void>;
  /** Every key that starts with this prefix, sorted. */
  list(prefix: string): Promise<string[]>;
}

/** An error whose message is safe and useful to show in the studio. */
export class StoreError extends Error {}

export const TEXT = "text/plain";
