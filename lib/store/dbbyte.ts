import { type Doc, type Store, StoreError } from "./types.ts";

type ListPage = { files: { name: string }[]; nextCursor: string | null; hasMore: boolean };

/**
 * DBByte: object storage over a small REST API. https://dbbyte.com/api-reference
 * The bucket stays private; the site hands out images itself.
 */
export function dbbyteStore(apiKey: string, bucket: string, base = "https://api.dbbyte.com"): Store {
  const root = `${base.replace(/\/$/, "")}/storage/${encodeURIComponent(bucket)}`;
  const path = (key: string) => key.split("/").map(encodeURIComponent).join("/");

  async function call(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const res = await fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    // A 429 with Retry-After is a short burst limit; without it the plan is used up.
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after"));
      if (retry && wait > 0 && wait <= 5) {
        await new Promise((r) => setTimeout(r, wait * 1000));
        return call(url, init, false);
      }
      throw new StoreError("DBByte says this month's free requests are used up. Saving works again when the 30-day window moves on.");
    }
    if (res.status === 401) throw new StoreError("DBByte did not accept the API key. Check DBBYTE_API_KEY.");
    if (res.status === 403) throw new StoreError("The DBByte key needs read, write and delete permission for this bucket.");
    return res;
  }

  async function fail(res: Response, doing: string): Promise<never> {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new StoreError(`DBByte could not ${doing}: ${body.error ?? `status ${res.status}`}`);
  }

  async function upload(key: string, bytes: Uint8Array, type: string, overwrite: boolean) {
    const form = new FormData();
    form.append("file", new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), key);
    return call(`${root}/upload${overwrite ? "?overwrite=true" : ""}`, { method: "POST", body: form });
  }

  return {
    name: "DBByte",
    id: `dbbyte:${bucket}`,
    dailyViews: 150, // the free plan allows 10,000 requests in 30 days
    async get(key): Promise<Doc | null> {
      const res = await call(`${root}/download/${path(key)}`);
      if (res.status === 404) return null;
      if (!res.ok) await fail(res, "read a file");
      return { bytes: new Uint8Array(await res.arrayBuffer()), type: res.headers.get("content-type") ?? "application/octet-stream" };
    },
    async put(key, bytes, type) {
      const res = await upload(key, bytes, type, true);
      if (!res.ok) await fail(res, "save a file");
    },
    async create(key, bytes, type) {
      const res = await upload(key, bytes, type, false);
      if (res.status === 409) return false;
      if (!res.ok) await fail(res, "save a file");
      return true;
    },
    async remove(key) {
      const res = await call(`${root}/delete/${path(key)}?version=all`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) await fail(res, "delete a file");
    },
    async list(prefix) {
      const names: string[] = [];
      let cursor: string | null = null;
      do {
        const q: URLSearchParams = new URLSearchParams({ prefix, limit: "1000", ...(cursor ? { cursor } : {}) });
        const res = await call(`${root}/list?${q}`);
        if (!res.ok) await fail(res, "list files");
        const page = (await res.json()) as ListPage;
        names.push(...page.files.map((f) => f.name));
        cursor = page.hasMore ? page.nextCursor : null;
      } while (cursor);
      return names.filter((n) => n.startsWith(prefix)).sort();
    },
  };
}
