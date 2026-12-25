import type { Share } from "@/lib/model";

export function Languages({ list }: { list: Share[] }) {
  if (!list.length) return null;
  return (
    <div>
      <div className="bar" aria-hidden>{list.map((l, i) => <i key={l.name} style={{ flex: l.share, background: `var(--lang-${i + 1})` }} />)}</div>
      <ul className="legend">
        {list.map((l, i) => <li key={l.name}><i style={{ background: `var(--lang-${i + 1})` }} />{l.name} <span>{l.share < 0.01 ? "<1" : Math.round(l.share * 100)}%</span></li>)}
      </ul>
    </div>
  );
}
