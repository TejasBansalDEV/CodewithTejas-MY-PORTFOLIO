import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleTools, Like, ShareButton } from "@/components/site/bits";
import { paintCode } from "@/lib/code";
import { getBody, getLikes, getSettings, livePosts } from "@/lib/content";
import { withHeadings } from "@/lib/html";
import { prettyDate } from "@/lib/model";
import { siteUrl } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };
const own = async () => (await livePosts()).filter((p) => p.kind === "post");
export const generateStaticParams = async () => (await own()).map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = (await own()).find((x) => x.slug === slug);
  if (!p) return { title: "Not found" };
  return {
    title: p.title, description: p.summary || undefined, alternates: { canonical: `/writing/${slug}` },
    openGraph: { type: "article", publishedTime: p.publishedAt, title: p.title, description: p.summary || undefined, images: [p.cover ? `/x/media/${p.cover}` : `/x/card?title=${encodeURIComponent(p.title)}`] },
  };
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const all = await own();
  const i = all.findIndex((x) => x.slug === slug);
  if (i < 0) notFound();
  const p = all[i], next = all[i + 1] ?? (i > 0 ? all[0] : null);
  const [body, likes, s] = await Promise.all([getBody(p.id), getLikes(p.id), getSettings()]);
  const { html, headings } = withHeadings(body);
  const ld = { "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, datePublished: p.publishedAt, dateModified: p.updatedAt, url: `${siteUrl}/writing/${slug}`, author: { "@type": "Person", name: s.name, url: siteUrl } };
  return (
    <article className="page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <div className="progress" aria-hidden />
      <div className="wrap">
        <header className="head">
          <h1>{p.title}</h1>
          {p.summary && <p className="lead">{p.summary}</p>}
          <p className="quiet-text" style={{ marginTop: "1.2rem" }}><time dateTime={p.publishedAt}>{prettyDate(p.publishedAt)}</time>, {p.minutes} min to read{p.tags.length > 0 && `, ${p.tags.join(", ")}`}</p>
        </header>
        {p.cover && <div className="cover"><img src={`/x/media/${p.cover}`} alt="" /></div>}
        <div className="cols">
          <aside className="side"><div>{headings.length > 1 && <nav className="toc" aria-label="On this page">{headings.map((h) => <a key={h.id} href={`#${h.id}`} className={`l${h.level}`}>{h.text}</a>)}</nav>}</div></aside>
          <div>
            <div className="prose" dangerouslySetInnerHTML={{ __html: paintCode(html) }} />
            <div className="head"><div className="row"><Like id={p.id} count={likes} /><ShareButton title={p.title} /></div></div>
          </div>
          <span className="side" />
        </div>
        {next && <Link className="next" href={`/writing/${next.slug}`}><span className="quiet-text">Read next</span><b>{next.title}</b></Link>}
      </div>
      <ArticleTools />
    </article>
  );
}
