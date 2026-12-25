import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/content";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const s = await getSettings();
  return { name: s.name, short_name: s.name.split(" ")[0], description: s.description, start_url: "/", display: "standalone", background_color: "#f3e8d2", theme_color: "#f3e8d2", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }] };
}
