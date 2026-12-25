import type { Metadata } from "next";
import Link from "next/link";
import { Stage } from "@/components/desk/stage";
import { Email } from "@/components/site/bits";
import { Arrow, Code } from "@/components/site/icons";
import { LetterForm } from "@/components/site/letter";
import { getIndex, getShelf } from "@/lib/content";
import { prettyDate } from "@/lib/model";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const [{ settings: s, projects, posts }, shelf] = await Promise.all([getIndex(), getShelf()]);
  const live = projects.filter((p) => p.status === "live");
  const starred = live.filter((p) => p.featured);
  const shown = (starred.length ? starred : live).slice(0, 6);
  const notes = posts.filter((p) => p.status === "live").sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 4);
  const first = s.name.split(" ")[0];
  const email = s.email.includes("@") ? (s.email.split("@", 2).map((p) => btoa(p)) as [string, string]) : null;

  return (
    <>
      <div className="desk">
        <Stage
          name={s.name}
          role={s.role}
          content={{
            lines: s.lines.length ? s.lines : [s.role],
            projects: shown.map((p) => ({ title: p.title, cover: p.cover && `/x/media/${p.cover}`, seed: p.title })),
            notes: notes.map((n) => n.title),
            shelf,
          }}
        />
        <div className="beats">
          <section className="beat hero" data-pose="hero"><p className="sr">{s.lines.join(" ")}</p></section>

          <section className={`beat${shown.length ? " project" : ""}`} data-pose="screen" aria-label="Work">
            <div className="hold">
              <div className="card rise" data-solid>
                {shown.length ? (
                  <>
                    <h2>Things I&rsquo;ve built</h2>
                    <p className="quiet-text">Keep scrolling and each one comes up on the screen.</p>
                    <div className="row"><Link className="btn" href="/work">See all {live.length > 1 ? live.length : ""} projects</Link></div>
                  </>
                ) : (
                  <>
                    <h2>Work goes up here</h2>
                    <p className="quiet-text">The first project write-up is on its way. Until then, the code is all on GitHub.</p>
                    {s.github && <div className="row"><a className="btn" href={`https://github.com/${s.github}`} target="_blank" rel="noopener">Open GitHub <Arrow /></a></div>}
                  </>
                )}
              </div>
            </div>
          </section>

          {shown.map((p, i) => (
            <section key={p.id} className="beat project" data-pose="screen" data-show={i} aria-label={p.title}>
              <div className="hold">
                <div className="card rise" data-solid>
                  <h2><Link href={`/work/${p.slug}`}>{p.title}</Link></h2>
                  {p.summary && <p className="quiet-text">{p.summary}</p>}
                  {p.languages.length > 0 && <p>{p.languages.slice(0, 3).map((l) => l.name).join(", ")}</p>}
                  <div className="row">
                    <Link className="btn" href={`/work/${p.slug}`}>Read about it</Link>
                    {p.live && <a className="btn quiet" href={p.live} target="_blank" rel="noopener">Open it <Arrow /></a>}
                    {!p.live && p.repo && <a className="btn quiet" href={p.repo} target="_blank" rel="noopener"><Code /> Code</a>}
                  </div>
                </div>
              </div>
            </section>
          ))}

          <section className="beat" data-pose="notebook" aria-label="Writing">
            <div className="hold">
              <div className="card rise" data-solid>
                <h2>Written down</h2>
                {notes.length ? (
                  <>
                    <ul className="list">
                      {notes.map((n) => (
                        <li key={n.id}>
                          {n.kind === "link" ? <a href={n.url} target="_blank" rel="noopener">{n.title}<small>{prettyDate(n.publishedAt)}, on {hostOf(n.url)}</small></a>
                            : <Link href={`/writing/${n.slug}`}>{n.title}<small>{prettyDate(n.publishedAt)}, {n.minutes} min</small></Link>}
                        </li>
                      ))}
                    </ul>
                    <div className="row"><Link className="btn quiet" href="/writing">All writing</Link></div>
                  </>
                ) : (
                  <p className="quiet-text">Notes on what I&rsquo;m learning will live in this book. The first page is still blank.</p>
                )}
              </div>
            </div>
          </section>

          <section className="beat" id="about" data-pose="shelf" data-show={-2} aria-label="About">
            <div className="hold">
              <div className="card rise" data-solid>
                <h2>Hi, I&rsquo;m {first}</h2>
                {s.bio.split(/\n{2,}/).map((p, i) => <p key={i} className="quiet-text">{p}</p>)}
                {(s.now || s.skills.length > 0 || s.milestones.length > 0) && (
                  <dl className="facts">
                    {s.now && <div><dt>Right now</dt><dd>{s.now}</dd></div>}
                    {s.skills.length > 0 && <div><dt>Works with</dt><dd>{s.skills.join(", ")}</dd></div>}
                    {s.milestones.map((m) => <div key={m.when + m.what}><dt>{m.what}</dt><dd>{m.when}</dd></div>)}
                  </dl>
                )}
              </div>
            </div>
          </section>

          {shelf.length > 0 && (
            <section className="beat project" data-pose="shelf" data-show={-2} aria-label="Languages">
              <div className="hold">
                <div className="card rise" data-solid>
                  <h2>What I write in</h2>
                  <p className="quiet-text">Each book is a language in my public GitHub code. The more I&rsquo;ve written in it, the thicker the book.</p>
                  <dl className="facts">
                    {shelf.map((l) => <div key={l.name}><dt>{l.name}</dt><dd>{l.share < 0.01 ? "under 1" : Math.round(l.share * 100)}%</dd></div>)}
                  </dl>
                </div>
              </div>
            </section>
          )}

          <section className="beat last" data-pose="envelope" aria-hidden />
        </div>
      </div>

      <section className="sheet" id="letter" aria-labelledby="letter-title">
        <div className="letter">
          <div className="aside">
            <h2 id="letter-title">Write to {first}</h2>
            <p className="quiet-text">Questions, ideas, bugs you found. Everything lands straight in my inbox.</p>
            <Email parts={email} />
          </div>
          <LetterForm to={first} />
        </div>
      </section>
    </>
  );
}

function hostOf(url: string) {
  const h = new URL(url).hostname.replace(/^www\./, "");
  return h.endsWith("blogspot.com") ? "Blogger" : h;
}
