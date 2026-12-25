import { printCover } from "@/lib/wasm";

/** Everything drawn in 2D and then placed in the scene: the computer's screen,
    the notebook's pages and the lettering on the books. */

export const INKS = ["#2440c8", "#f3b13c", "#e4573d", "#4f7f4a", "#23262f", "#f0e5cf"];

export type Fonts = { mono: string; hand: string; sans: string };

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, x: c.getContext("2d")! };
}

function wrap(x: CanvasRenderingContext2D, text: string, width: number, max = 99) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (x.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  if (lines.length > max) lines.splice(max - 1, lines.length, `${lines[max - 1].slice(0, -1)}…`);
  return lines;
}

// ----------------------------------------------------------------- the screen

const SW = 1024, SH = 752;

/** The idle screen: a line of text being typed, under a clock that tells the real time. */
export function typingScreen(fonts: Fonts) {
  const { c, x } = canvas(SW, SH);
  return {
    c,
    draw(full: string, count: number, cursor: boolean, clock = true) {
      x.fillStyle = "#11141f";
      x.fillRect(0, 0, SW, SH);
      x.font = `400 26px ${fonts.mono}`;
      x.fillStyle = "#8f95ad";
      x.textBaseline = "alphabetic";
      const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (clock) x.fillText(now, SW - 72 - x.measureText(now).width, 96);
      ["#4f68ea", "#f3b13c", "#e4573d"].forEach((ink, i) => {
        x.fillStyle = ink;
        x.fillRect(72 + i * 26, 74, 16, 26);
      });
      x.font = `500 62px ${fonts.mono}`;
      x.fillStyle = "#f7eedb";
      // Wrap the whole line first, so words never jump while being typed.
      let left = count, cx = 72, cy = 300;
      wrap(x, full, SW - 150).forEach((line, i) => {
        const shown = line.slice(0, Math.max(0, left));
        const y = 300 + i * 92;
        x.fillText(shown, 72, y);
        if (left >= 0) {
          cx = 72 + x.measureText(shown).width;
          cy = y;
        }
        left -= line.length + 1;
      });
      if (cursor) {
        x.fillStyle = "#f3b13c";
        x.fillRect(cx + 6, cy - 50, 30, 62);
      }
    },
  };
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });

/** A project's picture filling the screen, or printed cover art if it has none. */
export async function coverScreen(p: { title: string; cover: string; seed: string }, fonts: Fonts) {
  const { c, x } = canvas(SW, SH);
  let img: CanvasImageSource | null = null, w = 0, h = 0;
  if (p.cover) {
    const i = await loadImage(p.cover).catch(() => null);
    if (i) [img, w, h] = [i, i.naturalWidth, i.naturalHeight];
  }
  if (!img) {
    const art = canvas(880, 550).c;
    await printCover(art, p.seed);
    [img, w, h] = [art, 880, 550];
  }
  const s = Math.max(SW / w, SH / h);
  // Screenshots usually say the most at the top.
  x.drawImage(img, (SW - w * s) / 2, p.cover ? 0 : (SH - h * s) / 2, w * s, h * s);
  if (!p.cover) {
    x.font = `800 74px ${fonts.sans}`;
    const lines = wrap(x, p.title, SW - 230, 3);
    const tall = lines.length * 80 + 44;
    const wide = Math.max(...lines.map((l) => x.measureText(l).width)) + 72;
    x.fillStyle = "#f8efdd";
    x.fillRect(64, SH - 64 - tall, wide, tall);
    x.fillStyle = "#1d2030";
    lines.forEach((l, i) => x.fillText(l, 100, SH - 64 - tall + 92 + i * 80));
  }
  return c;
}

// --------------------------------------------------------------- the notebook

const PW = 700, PH = 960;

function page() {
  const p = canvas(PW, PH);
  p.x.fillStyle = "#ffffff";
  p.x.fillRect(0, 0, PW, PH);
  p.x.strokeStyle = "rgba(70,110,200,.34)";
  p.x.lineWidth = 2;
  for (let y = 150; y < PH - 30; y += 54) {
    p.x.beginPath();
    p.x.moveTo(0, y);
    p.x.lineTo(PW, y);
    p.x.stroke();
  }
  return p;
}

export function notebookPages(titles: string[], fonts: Fonts) {
  const ink = "#1f3bb8";
  const left = page(), right = page();
  for (const [p, m] of [[left, PW - 80], [right, 90]] as const) {
    p.x.strokeStyle = "rgba(228,87,61,.55)";
    p.x.beginPath();
    p.x.moveTo(m, 0);
    p.x.lineTo(m, PH);
    p.x.stroke();
  }
  // Left: a small network, sketched while thinking.
  const x = left.x;
  x.strokeStyle = x.fillStyle = ink;
  x.lineWidth = 4;
  x.lineCap = "round";
  let r = 5;
  const wob = (n: number) => ((r = (r * 16807) % 2147483647), (r / 2147483647 - 0.5) * n);
  const cols = [3, 4, 4, 2].map((n, i) => Array.from({ length: n }, (_, j) => [110 + i * 145 + wob(12), 420 + (j - (n - 1) / 2) * 112 + wob(12)]));
  cols.slice(1).forEach((col, i) =>
    col.forEach(([bx, by]) =>
      cols[i].forEach(([ax, ay]) => {
        x.globalAlpha = 0.45 + wob(0.5);
        x.lineWidth = 2.5;
        x.beginPath();
        x.moveTo(ax + 24, ay);
        x.quadraticCurveTo((ax + bx) / 2 + wob(14), (ay + by) / 2 + wob(14), bx - 24, by);
        x.stroke();
      }),
    ),
  );
  x.globalAlpha = 1;
  x.lineWidth = 4;
  cols.flat().forEach(([cx, cy], i) => {
    x.beginPath();
    x.ellipse(cx, cy, 24 + wob(3), 24 + wob(3), 0, 0.2, 6.6);
    if (i % 4 === 1) x.fill();
    x.stroke();
  });
  x.font = `500 46px ${fonts.hand}`;
  x.fillText("does it learn?", 120, 750);
  x.beginPath();
  x.moveTo(118, 772);
  x.bezierCurveTo(200, 762, 330, 784, 420, 768);
  x.stroke();

  const t = right.x;
  t.fillStyle = ink;
  t.font = `700 64px ${fonts.hand}`;
  t.fillText("Notes", 120, 138);
  t.font = `500 42px ${fonts.hand}`;
  let y = 245;
  for (const title of titles.length ? titles.slice(0, 6) : ["The first one goes here."]) {
    const lines = wrap(t, title, PW - 200, 2);
    if (y + lines.length * 54 > PH - 40) break;
    t.fillRect(120, y - 17, 12, 5);
    for (const l of lines) {
      t.fillText(l, 150, y);
      y += 54;
    }
    y += 54;
  }
  return { left: left.c, right: right.c };
}

// ------------------------------------------------------------------ the books

export type Shelf = { name: string; share: number }[];

/** Works out one book per language. Wider means more code in that language. */
export function books(shelf: Shelf, at: number[], width: number, front: number, height: number, fonts: Fonts) {
  const list = shelf.length ? shelf : [0.24, 0.13, 0.2, 0.12, 0.17, 0.14].map((share) => ({ name: "", share }));
  const thin = 0.36, spare = width - thin * list.length;
  const sum = list.reduce((s, l) => s + l.share, 0);
  const scale = 300;
  const { c, x } = canvas(Math.round(width * scale), Math.round(height * scale));
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const x0 = at[0] - width / 2;
  let px = x0;
  list.forEach((b, i) => {
    const w = thin + (b.share / sum) * spare;
    const h = height * [0.97, 0.86, 1, 0.9, 0.95, 0.83][i % 6];
    const ink = INKS[i % INKS.length];
    const rgb = [1, 3, 5].map((k) => parseInt(ink.slice(k, k + 2), 16) / 255);
    const [l, r, z1, z0] = [px + 0.012, px + w - 0.012, front - (i % 3) * 0.05, front - 1.7];
    const e = 0.035; // rounded spine
    const quad = (p: number[][], n: number[]) => {
      const s = pos.length / 3;
      p.forEach((v) => {
        pos.push(...v);
        nor.push(...n);
        col.push(...rgb);
      });
      idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
    };
    quad([[l + e, 0.02, z1], [r - e, 0.02, z1], [r - e, h, z1], [l + e, h, z1]], [0, 0, 1]);
    quad([[l, 0.02, z1 - e], [l + e, 0.02, z1], [l + e, h, z1], [l, h, z1 - e]], [-0.6, 0, 0.45]);
    quad([[r - e, 0.02, z1], [r, 0.02, z1 - e], [r, h, z1 - e], [r - e, h, z1]], [0.6, 0, 0.45]);
    quad([[l, 0.02, z0], [l, 0.02, z1 - e], [l, h, z1 - e], [l, h, z0]], [-1, 0, 0]);
    quad([[r, 0.02, z1 - e], [r, 0.02, z0], [r, h, z0], [r, h, z1 - e]], [1, 0, 0]);
    quad([[l, h, z1 - e], [r, h, z1 - e], [r, h, z0], [l, h, z0]], [0, 1, 0]);
    // Lettering runs up the spine.
    const mid = (px - x0 + w / 2) * scale, top = c.height - h * scale, pw = w * scale;
    x.fillStyle = x.strokeStyle = ["#f8efdd", "#1d2030", "#f8efdd", "#f8efdd", "#f8efdd", "#1d2030"][i % 6];
    x.fillRect(mid - pw / 2 + 8, top + 40, pw - 16, 5);
    x.fillRect(mid - pw / 2 + 8, c.height - 46, pw - 16, 5);
    if (b.name) {
      x.save();
      x.translate(mid, c.height - 74);
      x.rotate(-Math.PI / 2);
      const room = h * scale - 150;
      let size = Math.min(92, pw * 0.62);
      do x.font = `750 ${size}px ${fonts.sans}`;
      while (x.measureText(b.name).width > room && (size -= 3) > 20);
      x.textBaseline = "middle";
      x.fillText(b.name, 0, 4);
      x.restore();
    }
    px += w;
  });
  return { labels: c, pos: new Float32Array(pos), nor: new Float32Array(nor), col: new Float32Array(col), idx: new Uint16Array(idx) };
}
