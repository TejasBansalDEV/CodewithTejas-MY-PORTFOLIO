import type { Share } from "@/lib/model";
const INKS = ["#2440c8", "#f3b13c", "#e4573d", "#4f7f4a", "#8a6fd1", "#8c8574"];

export function Languages({ list }: { list: Share[] }) {
  if (!list.length) return null;
  return (
    <div>
      <div className="bar" aria-hidden>{list.map((l, i) => <i key={l.name} style={{ flex: l.share, background: INKS[i % 6] }} />)}</div>
      <ul className="legend">
        {list.map((l, i) => <li key={l.name}><i style={{ background: INKS[i % 6] }} />{l.name} <span>{l.share < 0.01 ? "<1" : Math.round(l.share * 100)}%</span></li>)}
      </ul>
    </div>
  );
}
