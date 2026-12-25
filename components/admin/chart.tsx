"use client";
import { useState } from "react";
import type { Views } from "@/lib/content";

const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Views a day for 30 days. One series, so one colour and no legend. */
export function ViewsChart({ views: { days, paths }, titles }: { views: Views; titles: Record<string, string> }) {
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const total = days.reduce((a, d) => a + d.views, 0);
  const most = Math.max(...days.map((d) => d.views));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000].find((s) => most / s <= 4) ?? 10000;
  const top = Math.max(step, Math.ceil(most / step) * step);
  const W = 900, H = 240, left = 44, bw = (W - left) / days.length;
  const y = (v: number) => H - (v / top) * (H - 16);
  const name = (p: string) => titles[p] ?? ({ "/": "Home", "/work": "Work", "/writing": "Writing" } as Record<string, string>)[p] ?? p;
  const d = at === null ? null : days[at];
  if (!total) return <><h2>Views</h2><p className="quiet-text">No visits counted yet. Your own visits are left out while you are signed in.</p></>;
  return (
    <>
      <div className="title">
        <h2>{total.toLocaleString("en")} {total === 1 ? "view" : "views"} in 30 days</h2>
        <button className="btn quiet small" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</button>
      </div>
      {table ? (
        <div className="scroll"><table><thead><tr><th>Day</th><th>Views</th><th>People</th></tr></thead><tbody>{[...days].reverse().map((x) => <tr key={x.day}><td>{short(x.day)}</td><td>{x.views}</td><td>{x.people}</td></tr>)}</tbody></table></div>
      ) : (
        <div className="chart" ref={(el) => void (el && (el.scrollLeft = 9999))} onPointerLeave={() => setAt(null)}>
          <svg viewBox={`0 0 ${W} ${H + 26}`} role="img" aria-label={`Views a day for the last 30 days. The busiest day had ${most}.`}>
            {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => <g key={v}><line x1={left} x2={W} y1={y(v)} y2={y(v)} className="gridline" /><text x={left - 10} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
            {days.map((x, i) => {
              const h = H - y(x.views), w = Math.min(20, bw - 4), px = left + i * bw + (bw - w) / 2, r = Math.min(4, h);
              return (
                <g key={x.day}>
                  {h > 0 && <path d={`M${px} ${H}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} className="barmark" data-on={at === i || undefined} />}
                  <rect x={left + i * bw} y={0} width={bw} height={H} fill="transparent" tabIndex={0} aria-label={`${short(x.day)}: ${x.views} views, ${x.people} people`} onPointerMove={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} />
                  {i % 7 === 1 && <text x={left + i * bw + bw / 2} y={H + 20} textAnchor="middle">{short(x.day)}</text>}
                </g>
              );
            })}
          </svg>
          {d && <div className="tip" style={{ left: `${((left + (at! + 0.5) * bw) / W) * 100}%` }}><b>{d.views}</b> {d.views === 1 ? "view" : "views"}<br />{d.people} {d.people === 1 ? "person" : "people"}<br /><span>{short(d.day)}</span></div>}
        </div>
      )}
      {paths.length > 0 && <><h3>Most read</h3><ol className="most">{paths.map((p) => <li key={p.path}><a href={p.path} target="_blank" rel="noopener">{name(p.path)}</a><i style={{ width: `${(p.views / paths[0].views) * 100}%` }} /><span>{p.views}</span></li>)}</ol></>}
    </>
  );
}
