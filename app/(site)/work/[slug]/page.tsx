import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";
import { ArticleTools, Cover, Like, ShareButton } from "@/components/site/bits";
import { Arrow, Code } from "@/components/site/icons";
import { Languages } from "@/components/site/languages";
import { paintCode } from "@/lib/code";
import { getBody, getLikes, liveProjects } from "@/lib/content";
import { withHeadings } from "@/lib/html";

type Props = { params: Promise<{ slug: string }> };
export const generateStaticParams = async () => (await liveProjects()).map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = (await liveProjects()).find((x) => x.slug === slug);
  if (!p) return { title: "Not found" };
  return {
    title: p.title, description: p.summary || undefined, alternates: { canonical: `/work/${slug}` },
    openGraph: { title: p.title, description: p.summary || undefined, images: [p.cover ? `/x/media/${p.cover}` : `/x/card?title=${encodeURIComponent(p.title)}`] },
  };
}

export default async function ProjectPage({ params }: Props) {
  const { slug } = await params;
  const all = await liveProjects();
  const i = all.findIndex((x) => x.slug === slug);
  if (i < 0) notFound();
  const p = all[i], next = all.length > 1 ? all[(i + 1) % all.length] : null;
  const [body, likes] = await Promise.all([getBody(p.id), getLikes(p.id)]);
  const { html, headings } = withHeadings(body);
  return (
    <article className="page">
      <div className="progress" aria-hidden />
      <div className="wrap">
        <header className="head">
          <h1>{p.title}</h1>
          {p.summary && <p className="lead">{p.summary}</p>}
          <div className="row">
            {p.live && <a className="btn" href={p.live} target="_blank" rel="noopener">Open it <Arrow /></a>}
            {p.repo && <a className={`btn${p.live ? " quiet" : ""}`} href={p.repo} target="_blank" rel="noopener"><Code /> View the code</a>}
          </div>
        </header>
        <ViewTransition name={`cover-${p.id}`}><Cover src={p.cover && `/x/media/${p.cover}`} name={p.title} eager /></ViewTransition>
        <div className="cols">
          <aside className="side"><div>
            {(p.year || p.tags.length > 0) && <p>{p.year}{p.year && p.tags.length > 0 && <br />}<span className="quiet-text">{p.tags.join(", ")}</span></p>}
            {headings.length > 2 && <nav className="toc" aria-label="On this page">{headings.map((h) => <a key={h.id} href={`#${h.id}`} className={`l${h.level}`}>{h.text}</a>)}</nav>}
          </div></aside>
          <div>
            <Languages list={p.languages} />
            {html && <div className="prose" style={{ marginTop: p.languages.length ? "2.5rem" : 0 }} dangerouslySetInnerHTML={{ __html: paintCode(html) }} />}
            {p.gallery.length > 0 && <div className="shots">{p.gallery.map((g) => <img key={g} src={`/x/media/${g}`} alt={`${p.title} screenshot`} loading="lazy" />)}</div>}
            <div className="head"><div className="row"><Like id={p.id} count={likes} /><ShareButton title={p.title} /></div></div>
          </div>
          <span className="side" />
        </div>
        {next && <Link className="next" href={`/work/${next.slug}`}><span className="quiet-text">Next project</span><b>{next.title}</b></Link>}
      </div>
      <ArticleTools />
    </article>
  );
}
