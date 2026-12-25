import { marked } from "marked";
import sanitize from "sanitize-html";

const heading = (tag: string) => (_: string, attribs: sanitize.Attributes) => ({ tagName: tag, attribs });

/** The one gate all rich text goes through before it is stored. */
export function cleanHtml(dirty: string, base?: string): string {
  const absolute = (href: string, raw = false) => {
    if (!base || /^([a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) return href;
    const [owner, repo] = base.split("/");
    const file = href.replace(/^\.\//, "");
    return raw ? `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${file}` : `https://github.com/${owner}/${repo}/blob/HEAD/${file}`;
  };
  return sanitize(dirty, {
    allowedTags: ["h2", "h3", "h4", "p", "a", "ul", "ol", "li", "blockquote", "pre", "code", "strong", "em", "s", "u", "mark", "br", "hr", "img", "figure", "figcaption", "table", "thead", "tbody", "tr", "th", "td", "span", "kbd", "sub", "sup"],
    allowedAttributes: { a: ["href", "title", "rel", "target"], img: ["src", "alt", "title", "width", "height", "loading"], code: ["class"], span: ["class"], th: ["align"], td: ["align"] },
    allowedClasses: { code: ["language-*"], span: ["hljs-*"] },
    allowedSchemes: ["https", "http", "mailto"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    transformTags: {
      h1: heading("h2"), h5: heading("h4"), h6: heading("h4"), b: "strong", i: "em", del: "s",
      a: (tag, a) => ({ tagName: tag, attribs: { ...a, href: absolute(a.href ?? ""), ...(/^https?:/.test(a.href ?? "") ? { rel: "noopener", target: "_blank" } : {}) } }),
      img: (tag, a) => ({ tagName: tag, attribs: { ...a, src: absolute(a.src ?? "", true), alt: a.alt ?? "", loading: "lazy" } }),
    },
  }).trim();
}

export function markdownToHtml(md: string, repo?: string) {
  return cleanHtml(marked.parse(md, { async: false, gfm: true }).replace(/\n<\/code><\/pre>/g, "</code></pre>"), repo);
}

export const plainText = (html: string) =>
  sanitize(html.replace(/<\/(p|h\d|li|pre|blockquote|tr)>/g, " $&"), { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

export const minutesToRead = (html: string) => Math.max(1, Math.round(plainText(html).split(" ").length / 220));

export type Heading = { id: string; text: string; level: number };

/** Gives headings stable ids so they can be linked to, and lists them. */
export function withHeadings(html: string): { html: string; headings: Heading[] } {
  const headings: Heading[] = [];
  const seen = new Map<string, number>();
  const out = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (_, level: string, inner: string) => {
    const text = plainText(inner);
    const base = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section";
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const id = n ? `${base}-${n + 1}` : base;
    headings.push({ id, text, level: Number(level) });
    return `<h${level} id="${id}">${inner}</h${level}>`;
  });
  return { html: out, headings };
}
