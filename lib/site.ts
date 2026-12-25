/** The site's own address: your domain if set, otherwise Vercel's. */
export const siteUrl = (() => {
  const raw = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || "http://localhost:3000";
  return (/^https?:\/\//.test(raw) ? raw : `https://${raw}`).replace(/\/$/, "");
})();
