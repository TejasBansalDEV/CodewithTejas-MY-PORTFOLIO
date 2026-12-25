import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PREFS_SCRIPT } from "@/lib/client/prefs-script";
import { getSettings } from "@/lib/content";
import { hand, mono, sans } from "@/lib/fonts";
import { siteUrl } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    metadataBase: new URL(siteUrl),
    title: { default: `${s.name}, ${s.role}`, template: `%s · ${s.name}` },
    description: s.description,
    alternates: { types: { "application/rss+xml": "/feed.xml" } },
    openGraph: { siteName: s.name, type: "website", locale: "en", images: ["/x/card"] },
    twitter: { card: "summary_large_image" },
  };
}
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: "#f3e8d2",
};

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${hand.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: PREFS_SCRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
