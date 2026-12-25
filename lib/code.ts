import { common, createLowlight } from "lowlight";
type Node = { type: string; value?: string; properties?: { className?: string[] }; children?: Node[] };

const low = createLowlight(common);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const write = (n: Node): string =>
  n.type === "text" ? esc(n.value ?? "") : n.type === "element" ? `<span class="${(n.properties?.className ?? []).join(" ")}">${(n.children ?? []).map(write).join("")}</span>` : (n.children ?? []).map(write).join("");

/** Colours code blocks on the server, so no highlighter is sent to readers. */
export function paintCode(html: string) {
  return html
    .replace(/<pre><code(?: class="language-([\w+#-]+)")?>([\s\S]*?)<\/code><\/pre>/g, (_, lang: string | undefined, body: string) => {
      const text = unesc(body.replace(/<[^>]+>/g, "")).replace(/\n$/, "");
      const inner = lang && low.registered(lang) ? write(low.highlight(lang, text) as Node) : esc(text);
      return `<pre tabindex="0"><code>${inner}</code></pre>`;
    })
    .replace(/<table>/g, '<div class="scroll"><table>').replace(/<\/table>/g, "</table></div>");
}
