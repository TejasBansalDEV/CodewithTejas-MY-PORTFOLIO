import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Store } from "./types.ts";

/** Plain files in ./.data, so the site runs on a laptop with nothing set up. */
export function fileStore(dir: string): Store {
  const at = (key: string) => {
    const p = path.join(dir, key);
    if (!p.startsWith(path.resolve(dir) + path.sep)) throw new Error("bad key");
    return p;
  };
  const types: Record<string, string> = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".avif": "image/avif" };
  const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";
  async function write(key: string, bytes: Uint8Array, flag: "w" | "wx") {
    await mkdir(path.dirname(at(key)), { recursive: true });
    await writeFile(at(key), bytes, { flag });
  }
  return {
    name: "Local files",
    id: `files:${dir}`,
    dailyViews: 5000,
    async get(key) {
      try {
        return { bytes: new Uint8Array(await readFile(at(key))), type: types[path.extname(key)] ?? "text/plain" };
      } catch (e) {
        if (missing(e)) return null;
        throw e;
      }
    },
    put: (key, bytes) => write(key, bytes, "w"),
    async create(key, bytes) {
      try {
        await write(key, bytes, "wx");
        return true;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
        throw e;
      }
    },
    remove: (key) => rm(at(key), { force: true }),
    async list(prefix) {
      try {
        const all = await readdir(dir, { recursive: true, withFileTypes: true });
        return all
          .filter((f) => f.isFile())
          .map((f) => path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join("/"))
          .filter((k) => k.startsWith(prefix))
          .sort();
      } catch (e) {
        if (missing(e)) return [];
        throw e;
      }
    },
  };
}
