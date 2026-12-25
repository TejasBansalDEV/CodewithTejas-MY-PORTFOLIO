import "server-only";
import { unstable_cache } from "next/cache";
import { DEFAULTS, type GithubFile, type Index, type Message, type Post, type Project, type Settings, shares } from "./model.ts";
import { maybeStore, store, TEXT } from "./store/index.ts";

const INDEX = "content/index.txt";
const GITHUB = "content/github.txt";
const READ = "content/inbox-read.txt";
const enc = new TextEncoder();
const dec = new TextDecoder();
const bodyKey = (id: string) => `content/body-${id}.txt`;

export const tagOf = (key: string) => `doc:${key}`;
export const LIVE = "live";

// ---------------------------------------------------------------- raw documents

async function readFresh<T>(key: string): Promise<T | null> {
  const d = await store().get(key);
  return d ? (JSON.parse(dec.decode(d.bytes)) as T) : null;
}

/** Cached until the studio changes it, so visitors almost never touch the database. */
async function readCached<T>(key: string): Promise<T | null> {
  const s = maybeStore();
  if (!s) return null;
  try {
    return await unstable_cache(() => readFresh<T>(key), [s.id, key], { tags: [tagOf(key)], revalidate: false })();
  } catch (e) {
    console.error(`could not read ${key}:`, e instanceof Error ? e.message : e);
    return null; // a database outage should never take the public site down
  }
}

const write = (key: string, value: unknown) => store().put(key, enc.encode(JSON.stringify(value)), TEXT);

const blank = (): Index => ({ v: 1, settings: { ...DEFAULTS }, projects: [], posts: [] });
const fill = (i: Index | null): Index => (i ? { ...i, settings: { ...DEFAULTS, ...i.settings } } : blank());

// ----------------------------------------------------------------- reading it

export async function getIndex(): Promise<Index> {
  const i = fill(await readCached<Index>(INDEX));
  if (!i.settings.email) i.settings.email = process.env.CONTACT_EMAIL ?? "";
  return i;
}
export const getSettings = async (): Promise<Settings> => (await getIndex()).settings;
export const liveProjects = async (): Promise<Project[]> => (await getIndex()).projects.filter((p) => p.status === "live");
export const livePosts = async (): Promise<Post[]> =>
  (await getIndex()).posts.filter((p) => p.status === "live").sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
export const getBody = async (id: string) => (await readCached<{ html: string }>(bodyKey(id)))?.html ?? "";

export const emptyGithub = (): GithubFile => ({ syncedAt: "", user: "", repos: [], hidden: [] });
export const getGithub = async () => (await readCached<GithubFile>(GITHUB)) ?? emptyGithub();

/** Every public repo's languages added together: the books on the shelf. */
export async function getShelf() {
  const { repos } = await getGithub();
  const sum: Record<string, number> = {};
  for (const r of repos) if (!r.fork) for (const [k, n] of Object.entries(r.languages)) sum[k] = (sum[k] ?? 0) + n;
  return shares(sum, 6);
}

// ----------------------------------------------------------------- changing it

let queue: Promise<unknown> = Promise.resolve();
let backedUp = "";

/** Read the newest index, change it, save it. Runs one at a time. */
export function changeIndex<T>(change: (i: Index) => T | Promise<T>): Promise<T> {
  const job = queue.then(async () => {
    const before = await readFresh<Index>(INDEX);
    // The first change of each day keeps a copy of how things were.
    const day = new Date().toISOString().slice(0, 10);
    if (before && backedUp !== day) {
      await store().create(`backup/${day}.txt`, enc.encode(JSON.stringify(before)), TEXT);
      backedUp = day;
    }
    const next = fill(before);
    const result = await change(next);
    await write(INDEX, next);
    return result;
  });
  queue = job.catch(() => {});
  return job;
}
export const INDEX_TAG = tagOf(INDEX);
export const GITHUB_TAG = tagOf(GITHUB);

export const saveBody = (id: string, html: string) => write(bodyKey(id), { html });
export const removeBody = (id: string) => store().remove(bodyKey(id));
export const bodyTag = (id: string) => tagOf(bodyKey(id));

export async function changeGithub(change: (g: GithubFile) => void) {
  const g = (await readFresh<GithubFile>(GITHUB)) ?? emptyGithub();
  change(g);
  await write(GITHUB, g);
  return g;
}

export async function newSlug(base: string, taken: { slug: string; id: string }[], id: string) {
  let slug = base;
  for (let n = 2; taken.some((t) => t.slug === slug && t.id !== id); n++) slug = `${base}-${n}`;
  return slug;
}

// ---------------------------------------------------------------------- inbox

export const saveMessage = (m: Message) => write(`inbox/${m.id}.txt`, m);

export async function getInbox(): Promise<(Message & { read: boolean })[]> {
  const s = store();
  const [keys, read] = await Promise.all([s.list("inbox/"), readFresh<string[]>(READ)]);
  // Letters never change, so each one is fetched once and then remembered.
  const all = await Promise.all(keys.reverse().slice(0, 200).map((k) => readCached<Message>(k)));
  return all.flatMap((m) => (m ? [{ ...m, read: (read ?? []).includes(m.id) }] : []));
}

export async function markMessage(id: string, read: boolean) {
  const now = new Set((await readFresh<string[]>(READ)) ?? []);
  if (read) now.add(id);
  else now.delete(id);
  await write(READ, [...now].slice(-500));
}
export const removeMessage = (id: string) => store().remove(`inbox/${id}.txt`);

// ---------------------------------------------------------------------- likes

export const likeDir = (id: string) => `likes/${id}/`;
export const likeTag = (id: string) => `likes:${id}`;

export async function getLikes(id: string): Promise<number> {
  const s = maybeStore();
  if (!s) return 0;
  try {
    return await unstable_cache(async () => (await s.list(likeDir(id))).length, [s.id, "likes", id], { tags: [likeTag(id)], revalidate: false })();
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------- views

export type Views = { days: { day: string; people: number; views: number }[]; paths: { path: string; views: number }[] };

/** Views from the last 30 days, counted from the marks visitors left. */
export async function getViews(): Promise<Views> {
  const s = store();
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10));
  const months = [...new Set(days.map((d) => d.slice(0, 7)))];
  const keys = await unstable_cache(async () => (await Promise.all(months.map((m) => s.list(`views/${m}`)))).flat(), [s.id, "views", ...months], { revalidate: 600, tags: ["views"] })();
  const byDay = new Map(days.map((d) => [d, { views: 0, people: new Set<string>() }]));
  const byPath = new Map<string, number>();
  for (const k of keys) {
    const [, day, file] = k.split("/");
    const d = byDay.get(day);
    if (!d) continue;
    const [path, who] = file.split(".");
    d.views++;
    d.people.add(who);
    const p = Buffer.from(path, "base64url").toString("utf8");
    byPath.set(p, (byPath.get(p) ?? 0) + 1);
  }
  return {
    days: days.map((day) => ({ day, views: byDay.get(day)!.views, people: byDay.get(day)!.people.size })),
    paths: [...byPath].map(([path, views]) => ({ path, views })).sort((a, b) => b.views - a.views).slice(0, 8),
  };
}
