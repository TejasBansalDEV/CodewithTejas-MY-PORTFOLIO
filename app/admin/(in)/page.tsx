import Link from "next/link";
import { ViewsChart } from "@/components/admin/chart";
import { requireAdmin } from "@/lib/auth";
import { getGithub, getInbox, getIndex, getLikes, getViews, type Views } from "@/lib/content";
import { prettyDate } from "@/lib/model";
import { maybeStore, storeProblem } from "@/lib/store";

export default async function Overview() {
  await requireAdmin();
  const s = maybeStore();
  let problem = storeProblem();
  const [index, github] = await Promise.all([getIndex(), getGithub()]);
  let views: Views | null = null, letters = 0;
  if (s) {
    try {
      [views, letters] = await Promise.all([getViews(), getInbox().then((m) => m.filter((x) => !x.read).length)]);
    } catch (e) {
      problem = e instanceof Error ? e.message : "The database did not answer.";
    }
  }
  const { projects, posts, settings } = index;
  const live = [...projects, ...posts].filter((x) => x.status === "live");
  const likes = (await Promise.all(live.map((x) => getLikes(x.id)))).reduce((a, b) => a + b, 0);
  const known = new Set(projects.map((p) => p.repo));
  const fresh = github.repos.filter((r) => !r.fork && !known.has(r.url) && !github.hidden.includes(r.name)).length;
  const drafts = [...projects.filter((p) => p.status === "draft").map((p) => ({ ...p, at: `/admin/work/${p.id}` })), ...posts.filter((p) => p.status === "draft").map((p) => ({ ...p, at: `/admin/writing/${p.id}` }))];

  const todo = [
    { done: !problem, what: problem ? "Connect a database" : `Saving to ${s!.name}`, how: problem ?? "", href: "" },
    { done: github.repos.length > 0, what: github.repos.length ? `${github.repos.length} repositories read from GitHub` : "Read your GitHub repositories", how: "Your code fills the bookshelf, and every repository can become a project page.", href: "/admin/work" },
    { done: projects.some((p) => p.status === "live"), what: "Publish your first project", how: "It appears on the computer in the first scene.", href: "/admin/work" },
    { done: posts.some((p) => p.status === "live"), what: "Add your first post", how: "Write it here, or paste a Blogger link.", href: "/admin/writing" },
    { done: !!settings.email, what: "Add a contact email", how: "Without one, people can only use the letter form.", href: "/admin/settings" },
    { done: (process.env.ADMIN_PASSWORD ?? "").length >= 14, what: "Use a longer password", how: "A name and a year are the first things people guess. Change ADMIN_PASSWORD in your hosting settings to 14 characters or more.", href: "" },
  ];
  const left = todo.filter((t) => !t.done);

  return (
    <>
      <div className="title"><h1>Overview</h1><a className="btn quiet small" href="/admin/backup" download>Download a backup</a></div>
      {left.length > 0 && (
        <section className="panel">
          <h2>Left to set up</h2>
          <ul className="todo">
            {left.map((t) => <li key={t.what}><div><b>{t.what}</b><p>{t.how}</p></div>{t.href && <Link className="btn quiet small" href={t.href}>Open</Link>}</li>)}
          </ul>
        </section>
      )}
      <dl className="counts">
        <div><dt>Letters to read</dt><dd><Link href="/admin/inbox">{letters}</Link></dd></div>
        <div><dt>New on GitHub</dt><dd><Link href="/admin/work">{fresh}</Link></dd></div>
        <div><dt>Likes</dt><dd>{likes}</dd></div>
        <div><dt>Pages live</dt><dd>{live.length}</dd></div>
      </dl>
      {views && <section className="panel"><ViewsChart views={views} titles={Object.fromEntries([...projects.map((p) => [`/work/${p.slug}`, p.title]), ...posts.map((p) => [`/writing/${p.slug}`, p.title])])} /></section>}
      {drafts.length > 0 && (
        <section className="panel">
          <h2>Drafts</h2>
          <ul className="rows">{drafts.map((d) => <li key={d.id}><Link href={d.at}><b>{d.title}</b></Link><span className="quiet-text">edited {prettyDate(d.updatedAt)}</span></li>)}</ul>
        </section>
      )}
    </>
  );
}
