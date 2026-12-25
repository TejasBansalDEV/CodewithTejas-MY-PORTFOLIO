import type { Metadata } from "next";
import Link from "next/link";
import { Cover, Typed } from "@/components/site/bits";
import { getSettings, livePosts } from "@/lib/content";
import { prettyDate } from "@/lib/model";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Writing", description: `Notes and posts by ${(await getSettings()).name}.`, alternates: { canonical: "/writing" } };
}

export default async function Writing() {
  const posts = await livePosts();
  return (
    <div className="page">
      <div className="wrap">
        <h1 className="big"><Typed text="Writing" /></h1>
        {posts.length ? (
          <div className="years">
            {posts.map((p) => {
              const inner = (
                <>
                  <time dateTime={p.publishedAt}>{prettyDate(p.publishedAt)}</time>
                  <h2>{p.title}</h2>
                  <span className="where">{p.kind === "link" ? `on ${where(p.url)} ↗` : `${p.minutes} min`}</span>
                  {p.summary && <p>{p.summary}</p>}
                </>
              );
              return p.kind === "link"
                ? <a key={p.id} className="entry" href={p.url} target="_blank" rel="noopener">{inner}</a>
                : <Link key={p.id} className="entry" href={`/writing/${p.slug}`}>{inner}</Link>;
            })}
          </div>
        ) : (
          <div className="empty">
            <Cover src="" name="blank page" />
            <div>
              <h2>The first page is still blank</h2>
              <p>Posts will show up here once they are published. You can follow the <a className="link" href="/feed.xml">RSS feed</a> to catch the first one.</p>
              <Link className="btn quiet" href="/">Back to the desk</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
const where = (url: string) => {
  const h = new URL(url).hostname.replace(/^www\./, "");
  return h.endsWith("blogspot.com") ? "Blogger" : h;
};
