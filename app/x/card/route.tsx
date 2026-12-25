import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getIndex } from "@/lib/content";

/** Share images: the page's title on the wall above the real desk. */
export async function GET(req: Request) {
  const asked = new URL(req.url).searchParams.get("title") ?? "";
  const { settings: s, projects, posts } = await getIndex();
  // Only titles that are on the site, so nobody can put their own words here.
  const title = [...projects, ...posts].find((x) => x.status === "live" && x.title === asked)?.title.slice(0, 90) ?? "";
  const [font, desk] = await Promise.all([
    readFile(path.join(process.cwd(), "app/x/card/display.ttf")),
    readFile(path.join(process.cwd(), "app/x/card/desk.jpg")),
  ]);
  const words = title || s.name;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", color: "#1d2030", fontFamily: "Desk" }}>
        <img src={`data:image/jpeg;base64,${desk.toString("base64")}`} width={1200} height={630} style={{ position: "absolute", inset: 0 }} alt="" />
        <div style={{ display: "flex", flexDirection: "column", padding: "34px 56px", width: "100%" }}>
          <div style={{ display: "flex", fontSize: 26 }}>{title ? s.name : s.role}</div>
          <div style={{ display: "flex", marginTop: 8, fontSize: words.length > 40 ? 48 : words.length > 22 ? 62 : words.length > 12 ? 92 : 136, letterSpacing: "-0.035em", lineHeight: 1.02 }}>{words}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: [{ name: "Desk", data: font, weight: 700 }], headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800" } },
  );
}
