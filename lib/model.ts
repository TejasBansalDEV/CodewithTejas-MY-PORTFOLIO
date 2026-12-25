/** The shape of everything on the site. Safe to import from the browser. */

export type Share = { name: string; share: number };

export type Project = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  status: "draft" | "live";
  featured: boolean;
  repo: string;
  live: string;
  tags: string[];
  languages: Share[];
  cover: string;
  gallery: string[];
  year: string;
  createdAt: string;
  updatedAt: string;
};

export type Post = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  status: "draft" | "live";
  /** "post" is written here; "link" points at Blogger or anywhere else. */
  kind: "post" | "link";
  url: string;
  tags: string[];
  cover: string;
  minutes: number;
  publishedAt: string;
  updatedAt: string;
};

export type Milestone = { when: string; what: string };

export type Settings = {
  name: string;
  role: string;
  /** Typed out, one after another, on the computer in the first scene. */
  lines: string[];
  bio: string;
  now: string;
  email: string;
  github: string;
  skills: string[];
  milestones: Milestone[];
  description: string;
};

export type Index = { v: 1; settings: Settings; projects: Project[]; posts: Post[] };

export const DEFAULTS: Settings = {
  name: "Tejas Bansal",
  role: "Teen AI developer",
  lines: [
    "I build things to find out how they work.",
    "Then I break them, and build them better.",
    "Have a look around the desk.",
  ],
  bio:
    "I'm Tejas, a teen AI developer. I learn by building: I pick something I wish existed, break it a few times, and keep going until it works.\n\n" +
    "My public code runs from C and C# to Kotlin and TypeScript. I like finding out which language suits a job, and why.",
  now: "",
  email: "",
  github: "TejasBansalDEV",
  skills: [],
  milestones: [],
  description: "Tejas Bansal is a teen AI developer. Projects, notes and experiments, all from one desk.",
};

/** One repository as the Go service returns it. */
export type Repo = {
  name: string;
  full_name: string;
  description: string;
  url: string;
  homepage: string;
  topics: string[];
  language: string;
  languages: Record<string, number>;
  stars: number;
  fork: boolean;
  archived: boolean;
  created_at: string;
  pushed_at: string;
};

export type GithubFile = { syncedAt: string; user: string; repos: Repo[]; hidden: string[] };

export type Message = { id: string; name: string; email: string; body: string; at: string };

/** Languages across every public repo, biggest first, as shares of 1. */
export function shares(bytes: Record<string, number>, max = 6): Share[] {
  const all = Object.entries(bytes).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const total = all.reduce((s, [, n]) => s + n, 0);
  if (!total) return [];
  const top = all.slice(0, max).map(([name, n]) => ({ name, share: n / total }));
  return top.filter((l) => l.share >= 0.004).map((l) => ({ ...l, share: Math.round(l.share * 1000) / 1000 }));
}

export function slugify(s: string) {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "untitled";
}

/** "SNKTAXFIN-ANDROID-APP" stays as typed; "easy-live-wallpaper" becomes a title. */
export function titleFromRepo(name: string) {
  const words = name.replace(/[-_]+/g, " ").trim();
  return /[A-Z]/.test(words) ? words : words.charAt(0).toUpperCase() + words.slice(1);
}

export const prettyDate = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
