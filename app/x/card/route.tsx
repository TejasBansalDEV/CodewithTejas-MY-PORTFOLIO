import { ImageResponse } from "next/og";
import { getSettings } from "@/lib/content";

/** Share images for pages without a picture of their own. */
export async function GET(req: Request) {
  const title = (new URL(req.url).searchParams.get("title") ?? "").slice(0, 110);
  const s = await getSettings();
  const inks = ["#2440c8", "#f3b13c", "#e4573d"];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#f3e8d2", color: "#1d2030", padding: 72 }}>
        <div style={{ display: "flex", gap: 16 }}>{inks.map((c) => <div key={c} style={{ width: 34, height: 58, background: c }} />)}</div>
        <div style={{ display: "flex", fontSize: title.length > 44 ? 74 : 104, fontWeight: 700, letterSpacing: -3, lineHeight: 1.02 }}>{title || s.name}</div>
        <div style={{ display: "flex", fontSize: 34 }}>{title ? s.name : s.role}</div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800" } },
  );
}
