"use server";
import { createHash, randomBytes } from "node:crypto";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { endSession, knownDevice, requireAdmin, startSession, visitor } from "@/lib/auth";
import { bodyTag, changeGithub, changeIndex, GITHUB_TAG, INDEX_TAG, markMessage, newSlug, removeBody, removeMessage, saveBody } from "@/lib/content";
import { attempt, LOGIN, sweep } from "@/lib/guard";
import { cleanHtml, markdownToHtml, minutesToRead, plainText } from "@/lib/html";
import { type Post, type Project, type Repo, type Settings, shares, slugify, titleFromRepo } from "@/lib/model";
import { sameText, signingKey } from "@/lib/secret";
import { maybeStore, store, storeProblem, StoreError } from "@/lib/store";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Checks the login, then turns any failure into words the studio can show. */
async function act<T extends object>(job: () => Promise<T>): Promise<Result<T>> {
  await requireAdmin();
  try {
    return { ok: true, ...(await job()) };
  } catch (e) {
    console.error("studio:", e);
    return { ok: false, error: e instanceof StoreError || e instanceof Refused ? e.message : "The database did not answer. Nothing was changed; try again in a moment." };
  }
}
class Refused extends Error {}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "");
const link = (v: unknown) => {
  const s = text(v, 600);
  if (!s) return "";
  if (!URL.canParse(s) || !/^https?:$/.test(new URL(s).protocol)) throw new Refused(`“${s.slice(0, 60)}” is not a complete link. Links start with https://`);
  return s;
};
const words = (v: unknown, max = 12) => (Array.isArray(v) ? [...new Set(v.map((x) => text(x, 40)).filter(Boolean))].slice(0, max) : []);
const picture = (v: unknown) => (typeof v === "string" && /^[a-f0-9]{16}\.(webp|png|jpg|gif)$/.test(v) ? v : "");
const day = (v: unknown, fallback: string) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : fallback);
const newId = () => randomBytes(6).toString("hex");

// ---------------------------------------------------------------------- login

export async function login(_: string, form: FormData): Promise<string> {
  const s = maybeStore();
  if (!process.env.ADMIN_PASSWORD) return "No password is set. Add ADMIN_PASSWORD to the site’s settings, then deploy again.";
  if (!s || !signingKey()) return `${storeProblem() ?? "No database is connected yet."} The README shows how to connect one.`;
  let undo: Awaited<ReturnType<typeof attempt>>;
  try {
    undo = await attempt(s, LOGIN, await visitor(false), await knownDevice());
  } catch (e) {
    console.error("login:", e);
    return e instanceof StoreError ? e.message : "The database did not answer. Try again in a moment.";
  }
  if (!undo) return "Too many tries. Wait 15 minutes, then try again.";
  if (!sameText(String(form.get("password") ?? ""), process.env.ADMIN_PASSWORD)) return "That password is not right.";
  await startSession();
  await Promise.allSettled([undo(), sweep(s)]);
  redirect("/admin");
}

export async function logout() {
  await endSession();
  redirect("/");
}

// ------------------------------------------------------------------- projects

export async function saveProject(input: Partial<Project> & { id: string; html?: string }) {
  return act(async () => {
    const now = new Date().toISOString();
    const saved = await changeIndex(async (i) => {
      const p = i.projects.find((x) => x.id === input.id);
      if (!p) throw new Refused("This project was deleted.");
      const title = text(input.title, 120);
      if (!title) throw new Refused("Give the project a name first.");
      Object.assign(p, {
        title, summary: text(input.summary, 300), repo: link(input.repo), live: link(input.live), tags: words(input.tags), year: text(input.year, 20),
        cover: picture(input.cover), gallery: (input.gallery ?? []).map(picture).filter(Boolean).slice(0, 12), featured: !!input.featured, status: input.status === "live" ? "live" : "draft", updatedAt: now,
      } satisfies Partial<Project>);
      p.slug = await newSlug(slugify(text(input.slug, 80) || title), i.projects, p.id);
      return p;
    });
    if (typeof input.html === "string") {
      await saveBody(saved.id, cleanHtml(input.html.slice(0, 2_000_000)));
      updateTag(bodyTag(saved.id));
    }
    updateTag(INDEX_TAG);
    return { slug: saved.slug };
  });
}

const blankProject = (): Project => {
  const now = new Date().toISOString();
  return { id: newId(), slug: "", title: "Untitled project", summary: "", status: "draft", featured: true, repo: "", live: "", tags: [], languages: [], cover: "", gallery: [], year: now.slice(0, 4), createdAt: now, updatedAt: now };
};

function tidyRepo(r: Repo): Repo {
  const languages: Record<string, number> = {};
  for (const [k, n] of Object.entries(r.languages ?? {}).slice(0, 30)) if (Number.isFinite(n) && n > 0) languages[k.slice(0, 40)] = Math.round(n);
  return {
    name: text(r.name, 100), full_name: text(r.full_name, 140), description: text(r.description, 400), url: link(r.url), homepage: URL.canParse(r.homepage ?? "") ? link(r.homepage) : "",
    topics: words(r.topics, 20), language: text(r.language, 40), languages, stars: Math.max(0, Math.round(Number(r.stars) || 0)), fork: !!r.fork, archived: !!r.archived,
    created_at: day(r.created_at, ""), pushed_at: day(r.pushed_at, ""),
  };
}

/** Starts a draft: empty, or filled in from a repository and its README. */
export async function newProject(from?: { repo: Repo; readme: string }) {
  return act(async () => {
    const p = blankProject();
    let html = "";
    if (from) {
      const r = tidyRepo(from.repo);
      Object.assign(p, {
        title: titleFromRepo(r.name), summary: r.description, repo: r.url, live: r.homepage, tags: r.topics.slice(0, 6), year: (r.created_at || p.createdAt).slice(0, 4),
        languages: shares(Object.keys(r.languages).length ? r.languages : r.language ? { [r.language]: 1 } : {}),
      });
      html = markdownToHtml(text(from.readme, 400_000), r.full_name)
        .replace(/<a [^>]*>\s*(<img[^>]*(?:shields\.io|badge)[^>]*>\s*)+<\/a>|<img[^>]*(?:shields\.io|badge)[^>]*>/gi, "")
        .replace(/<p>\s*<\/p>/g, "");
      const first = html.match(/^\s*<h2>([\s\S]*?)<\/h2>/);
      if (first && slugify(plainText(first[1])) === slugify(r.name)) html = html.slice(first[0].length).trim();
    }
    await saveBody(p.id, html);
    await changeIndex(async (i) => {
      const twin = p.repo && i.projects.find((x) => x.repo === p.repo);
      if (twin) throw new Refused(`That repository already has a page: “${twin.title}”.`);
      p.slug = await newSlug(slugify(p.title), i.projects, p.id);
      i.projects.unshift(p);
    });
    updateTag(INDEX_TAG);
    return { id: p.id };
  });
}

export async function moveProject(id: string, by: -1 | 1) {
  return act(async () => {
    await changeIndex((i) => {
      const at = i.projects.findIndex((p) => p.id === id), to = at + (by < 0 ? -1 : 1);
      if (at < 0 || to < 0 || to >= i.projects.length) return;
      [i.projects[at], i.projects[to]] = [i.projects[to], i.projects[at]];
    });
    updateTag(INDEX_TAG);
    return {};
  });
}

export async function setStatus(kind: "projects" | "posts", id: string, live: boolean) {
  return act(async () => {
    await changeIndex((i) => {
      const x = (kind === "projects" ? i.projects : i.posts).find((p) => p.id === id);
      if (!x) throw new Refused("That page was deleted.");
      x.status = live ? "live" : "draft";
    });
    updateTag(INDEX_TAG);
    return {};
  });
}

export async function removePage(kind: "projects" | "posts", id: string) {
  return act(async () => {
    await changeIndex((i) => {
      if (kind === "projects") i.projects = i.projects.filter((p) => p.id !== id);
      else i.posts = i.posts.filter((p) => p.id !== id);
    });
    await removeBody(id);
    updateTag(INDEX_TAG);
    updateTag(bodyTag(id));
    return {};
  });
}

// --------------------------------------------------------------------- GitHub

export async function saveRepos(user: string, repos: Repo[]) {
  return act(async () => {
    const clean = repos.slice(0, 500).map(tidyRepo);
    await changeGithub((g) => Object.assign(g, { user: text(user, 40), repos: clean, syncedAt: new Date().toISOString() }));
    // Projects keep their language bars up to date with the code.
    const byUrl = new Map(clean.map((r) => [r.url, shares(r.languages)]));
    await changeIndex((i) => i.projects.forEach((p) => {
      const now = byUrl.get(p.repo);
      if (now?.length) p.languages = now;
    }));
    updateTag(GITHUB_TAG);
    updateTag(INDEX_TAG);
    return { count: clean.length };
  });
}

export async function hideRepo(name: string, hide: boolean) {
  return act(async () => {
    await changeGithub((g) => void (g.hidden = hide ? [...new Set([...g.hidden, name])] : g.hidden.filter((n) => n !== name)));
    updateTag(GITHUB_TAG);
    return {};
  });
}

// ---------------------------------------------------------------------- posts

const blankPost = (): Post => {
  const now = new Date().toISOString();
  return { id: newId(), slug: "", title: "Untitled post", summary: "", status: "draft", kind: "post", url: "", tags: [], cover: "", minutes: 1, publishedAt: now, updatedAt: now };
};

export async function newPost() {
  return act(async () => {
    const p = blankPost();
    await saveBody(p.id, "");
    await changeIndex(async (i) => {
      p.slug = await newSlug("untitled-post", i.posts, p.id);
      i.posts.unshift(p);
    });
    updateTag(INDEX_TAG);
    return { id: p.id };
  });
}

export async function savePost(input: Partial<Post> & { id: string; html?: string }) {
  return act(async () => {
    const html = typeof input.html === "string" ? cleanHtml(input.html.slice(0, 2_000_000)) : null;
    const saved = await changeIndex(async (i) => {
      const p = i.posts.find((x) => x.id === input.id);
      if (!p) throw new Refused("This post was deleted.");
      const title = text(input.title, 160);
      if (!title) throw new Refused("Give the post a title first.");
      const url = link(input.url);
      if (p.kind === "link" && !url) throw new Refused("Add the link this post should open.");
      Object.assign(p, {
        title, url, summary: text(input.summary, 300), tags: words(input.tags), cover: picture(input.cover), status: input.status === "live" ? "live" : "draft",
        publishedAt: day(input.publishedAt, p.publishedAt), updatedAt: new Date().toISOString(), ...(html !== null && { minutes: minutesToRead(html) }),
      } satisfies Partial<Post>);
      p.slug = await newSlug(slugify(text(input.slug, 80) || title), i.posts, p.id);
      return p;
    });
    if (html !== null) {
      await saveBody(saved.id, html);
      updateTag(bodyTag(saved.id));
    }
    updateTag(INDEX_TAG);
    return { slug: saved.slug };
  });
}

/** Adds posts that live elsewhere. They go up straight away: they are already public. */
export async function addLinks(links: { url: string; title: string; summary: string; published: string }[]) {
  return act(async () => {
    const added = await changeIndex(async (i) => {
      let n = 0;
      for (const l of links.slice(0, 50)) {
        const url = link(l.url), title = text(l.title, 160) || url;
        if (!url || i.posts.some((p) => p.url === url)) continue;
        const p: Post = { ...blankPost(), kind: "link", status: "live", url, title, summary: text(l.summary, 300) };
        p.publishedAt = day(l.published, p.publishedAt);
        p.slug = await newSlug(slugify(title), i.posts, p.id);
        i.posts.push(p);
        n++;
      }
      return n;
    });
    updateTag(INDEX_TAG);
    return { added };
  });
}

// ------------------------------------------------------------------- pictures

const KINDS: [ext: string, type: string, test: (b: Uint8Array) => boolean][] = [
  ["webp", "image/webp", (b) => b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45],
  ["png", "image/png", (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e],
  ["jpg", "image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["gif", "image/gif", (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46],
];

export async function uploadPicture(form: FormData) {
  return act(async () => {
    const file = form.get("file");
    if (!(file instanceof File)) throw new Refused("No picture arrived.");
    if (file.size > 3_500_000) throw new Refused("That picture is over 3.5 MB. Try a smaller one.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = KINDS.find(([, , test]) => test(bytes)); // trust the contents, not the name
    if (!kind) throw new Refused("Use a PNG, JPEG, WebP or GIF picture.");
    const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.${kind[0]}`;
    await store().create(`media/${name}`, bytes, kind[1]);
    return { name };
  });
}

// --------------------------------------------------------- settings and inbox

export async function saveSettings(input: Settings) {
  return act(async () => {
    await changeIndex((i) => {
      const name = text(input.name, 60);
      if (!name) throw new Refused("The site needs a name.");
      const email = text(input.email, 160);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Refused("That email address does not look complete.");
      i.settings = {
        name, email, role: text(input.role, 80), lines: (input.lines ?? []).map((l) => text(l, 90)).filter(Boolean).slice(0, 8), bio: text(input.bio, 2000), now: text(input.now, 160),
        github: text(input.github, 40).replace(/^.*github\.com\//, "").replace(/[^A-Za-z0-9-]/g, ""), skills: words(input.skills, 30), description: text(input.description, 200),
        milestones: (input.milestones ?? []).map((m) => ({ when: text(m.when, 30), what: text(m.what, 120) })).filter((m) => m.what).slice(0, 20),
      };
    });
    updateTag(INDEX_TAG);
    return {};
  });
}

export const setRead = async (id: string, read: boolean) => act(async () => (await markMessage(text(id, 60), read), {}));
export const removeLetter = async (id: string) =>
  act(async () => {
    if (!/^[a-z0-9-]{6,60}$/.test(id)) throw new Refused("No such letter.");
    await removeMessage(id);
    return {};
  });
