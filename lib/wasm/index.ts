"use client";

type Desk = {
  memory: WebAssembly.Memory;
  take(len: number): number;
  give(ptr: number, len: number): void;
  score(q: number, ql: number, t: number, tl: number): number;
  cover(seed: number, w: number, h: number, out: number): void;
};

let loading: Promise<Desk> | null = null;
const load = () =>
  (loading ??= fetch(`/desk.wasm?v=${process.env.NEXT_PUBLIC_DESK}`)
    .then((r) => r.arrayBuffer())
    .then((b) => WebAssembly.instantiate(b))
    .then(({ instance }) => instance.exports as unknown as Desk)
    .catch((e) => {
      loading = null;
      throw e;
    }));

const enc = new TextEncoder();

function lend<T>(d: Desk, bytes: Uint8Array, use: (ptr: number, len: number) => T): T {
  const ptr = d.take(bytes.length);
  new Uint8Array(d.memory.buffer, ptr, bytes.length).set(bytes);
  try {
    return use(ptr, bytes.length);
  } finally {
    d.give(ptr, bytes.length);
  }
}

/** Orders entries by how well they match. Entries that do not match drop out. */
export async function rank<T>(query: string, entries: T[], text: (e: T) => string): Promise<T[]> {
  const d = await load();
  return lend(d, enc.encode(query), (q, ql) =>
    entries
      .map((e) => ({ e, s: lend(d, enc.encode(text(e)), (t, tl) => d.score(q, ql, t, tl)) }))
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((r) => r.e),
  );
}

export function seedOf(name: string) {
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
}

/** Prints the cover for a name onto a canvas. */
export async function printCover(canvas: HTMLCanvasElement, name: string) {
  const d = await load();
  const { width: w, height: h } = canvas;
  const len = w * h * 4;
  const ptr = d.take(len);
  d.cover(seedOf(name), w, h, ptr);
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(d.memory.buffer, ptr, len).slice(), w, h), 0, 0);
  d.give(ptr, len);
}
