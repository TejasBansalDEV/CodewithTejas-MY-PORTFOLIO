import type { Metadata } from "next";
import { Cover, Typed } from "@/components/site/bits";
import { Arrow } from "@/components/site/icons";
import { WorkList } from "@/components/site/work-list";
import { getSettings, liveProjects } from "@/lib/content";

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Work", description: `Projects built by ${(await getSettings()).name}.`, alternates: { canonical: "/work" } };
}

export default async function Work() {
  const [projects, s] = await Promise.all([liveProjects(), getSettings()]);
  return (
    <div className="page">
      <div className="wrap">
        <h1 className="big"><Typed text="Work" /></h1>
        {projects.length ? <WorkList projects={projects} /> : (
          <div className="empty">
            <Cover src="" name="first project" />
            <div>
              <h2>The first write-up is on its way</h2>
              <p>Projects appear here as soon as they are published. The code behind them is already on GitHub.</p>
              {s.github && <a className="btn" href={`https://github.com/${s.github}`} target="_blank" rel="noopener">Open GitHub <Arrow /></a>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
