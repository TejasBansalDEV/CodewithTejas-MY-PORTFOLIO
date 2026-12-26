import { add, bitmap, clamp, fillTexture, mix, mix3, mul, norm, type Program, program, smooth, texture, type V3, view } from "./gl";
import { books, coverScreen, type Fonts, notebookPages, type Shelf, typingScreen } from "./paint";
import * as S from "./shaders";

export type DeskContent = {
  lines: string[];
  projects: { title: string; cover: string; seed: string }[];
  notes: string[];
  shelf: Shelf;
};
export type Thing = "lamp" | "screen" | "robot" | "notebook" | "envelope" | "books" | "mug" | "keyboard";
type Options = {
  fonts: Fonts;
  calm: boolean;
  dark: boolean;
  onReady(): void;
  onHover(t: Thing | null): void;
  onLamp(on: boolean): void;
  onKey(): void;
};
type MeshInfo = { verts: number; index: number; wide: boolean; vb: number; ib: number; lo: V3; hi: V3 };
type Meta = {
  range: Record<string, number>;
  wallRef: Record<string, number>;
  meshes: Record<"solid" | "bulb" | "pageLeft" | "pageRight" | "screen", MeshInfo>;
  lamp: { bulb: V3; mouth: V3; aim: V3 };
  robot: { neck: V3; face: V3; yaw: number };
  books: { at: V3; width: number; front: number; height: number };
  mug: V3;
  wall: { z: number; x: [number, number]; y: [number, number] };
};

/** Where the camera goes. w and h are how much of the scene must fit, in desk
    units, so every screen shape gets a composed picture instead of a crop. */
type Pose = { at: V3; from: V3; w: number; h: number; tall: { at: V3; w: number; h: number }; card: boolean; night: number; fill?: number };
const POSES: Record<string, Pose> = {
  hero: { at: [0, 5.45, 0], from: [0, 0.15, 1], w: 20.4, h: 12.4, tall: { at: [-0.35, 4.5, 0], w: 8.7, h: 9.4 }, card: false, night: 0 },
  screen: { at: [0, 4.7, -0.7], from: [-0.13, 0.035, 1], w: 7.6, h: 8.7, tall: { at: [0, 4.95, -0.7], w: 6.3, h: 7.2 }, card: true, night: 0 },
  notebook: { at: [6.3, 0.2, 1.4], from: [-0.1, 1.05, 0.8], w: 6.4, h: 4.6, tall: { at: [6.4, 0.2, 1.4], w: 5.0, h: 3.7 }, card: true, night: 1, fill: 1.3 },
  shelf: { at: [6.6, 2.7, -1.6], from: [0.12, 0.12, 1], w: 6.2, h: 6.6, tall: { at: [5.9, 2.4, -1.6], w: 6.6, h: 6.0 }, card: true, night: 1, fill: 2.3 },
  envelope: { at: [-4.9, 2.6, 0.6], from: [0.14, 0.34, 1], w: 9.4, h: 8.0, tall: { at: [-5.2, 2.8, 0.6], w: 6.6, h: 8.4 }, card: false, night: 1 },
};

const BOXES: [Thing, V3, V3][] = [
  ["robot", [0.9, 5.7, -2.2], [2.6, 8.5, -0.6]],
  ["lamp", [-6, 4, -2.4], [-3.1, 6.7, 0.4]],
  ["lamp", [-7.3, 0, -3.4], [-4.9, 3.6, -1]],
  ["screen", [-3.1, 0.9, -4], [3.1, 6.2, -0.6]],
  ["books", [4.4, 0, -3.5], [8.8, 2.5, -1.6]],
  ["notebook", [4, 0, 0], [8.7, 0.45, 3.2]],
  ["envelope", [-8, 0, 0.6], [-4.7, 0.3, 3]],
  ["mug", [-4.9, 0, -0.7], [-3.3, 1.3, 0.6]],
  ["keyboard", [-3, 0, 0.9], [3, 0.55, 3.4]],
];

const KEYS = new Map<string, number>();
["`1234567890-", " qwertyuiop[\\", " asdfghjkl;", " zxcvbnm,."].forEach((row, r) =>
  [...row].forEach((c, i) => c !== " " && KEYS.set(c, [0, 13, 26, 38][r] + i)),
);
KEYS.set(" ", 52).set("'", 36);
const BACKSPACE = 12;

export async function createDesk(canvas: HTMLCanvasElement, root: HTMLElement, opt: Options) {
  const ctx = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
  if (!ctx) throw new Error("no webgl2");
  const gl = ctx;
  const still = new URLSearchParams(location.search).has("still");
  const small = Math.min(innerWidth, innerHeight) < 700 || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096;
  const sm = small && !still ? "-sm" : "";

  const v = `?v=${process.env.NEXT_PUBLIC_DESK}`;
  const [meta, blob, day, lampMap, nightMap, wallMap, bookMap] = await Promise.all([
    fetch(`/desk/desk.json${v}`).then((r) => r.json() as Promise<Meta>),
    fetch(`/desk/desk.bin${v}`).then((r) => new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()),
    bitmap(`/desk/light-day${sm}.webp${v}`),
    bitmap(`/desk/light-lamp${sm}.webp${v}`),
    bitmap(`/desk/light-night${sm}.webp${v}`),
    bitmap(`/desk/wall.webp${v}`),
    bitmap(`/desk/books.webp${v}`),
    ...[`800 40px ${opt.fonts.sans}`, `500 40px ${opt.fonts.mono}`, `500 40px ${opt.fonts.hand}`].map((f) => document.fonts.load(f).catch(() => [])),
  ]);

  // -------------------------------------------------------------- uploading

  const prog = {
    solid: program(gl, S.solidVS, S.solidFS),
    screen: program(gl, S.solidVS, S.screenFS),
    wall: program(gl, S.wallVS, S.wallFS),
    book: program(gl, S.bookVS, S.bookFS),
    eyes: program(gl, S.eyesVS, S.eyesFS),
    steam: program(gl, S.billboardVS, S.steamFS),
    halo: program(gl, S.billboardVS, S.haloFS),
    dust: program(gl, S.dustVS, S.dustFS),
  };
  const buffer = (target: number, data: ArrayBufferView<ArrayBuffer>) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  };
  const empty = gl.createVertexArray();
  const meshes = Object.fromEntries(
    Object.entries(meta.meshes).map(([name, m]) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      buffer(gl.ARRAY_BUFFER, new Uint8Array(blob, m.vb, m.verts * 24));
      const at = (i: number, n: number, type: number, normalised: boolean, offset: number) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, type, normalised, 24, offset);
      };
      at(0, 3, gl.UNSIGNED_SHORT, true, 0);
      at(1, 1, gl.UNSIGNED_SHORT, false, 6);
      at(2, 4, gl.BYTE, true, 8);
      at(3, 4, gl.UNSIGNED_BYTE, true, 12);
      at(4, 2, gl.UNSIGNED_SHORT, true, 16);
      at(5, 2, gl.UNSIGNED_SHORT, true, 20);
      buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(blob, m.ib, m.index * (m.wide ? 4 : 2)));
      return [name, { ...m, vao, type: m.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT }];
    }),
  ) as Record<keyof Meta["meshes"], MeshInfo & { vao: WebGLVertexArrayObject; type: number }>;

  const tex = {
    day: texture(gl, day, 2), lamp: texture(gl, lampMap, 2), night: texture(gl, nightMap, 2),
    wall: texture(gl, wallMap), books: texture(gl, bookMap),
    typing: texture(gl, null), pageL: texture(gl, null, 3), pageR: texture(gl, null, 3), labels: texture(gl, null, 3),
  };
  for (const t of [tex.pageL, tex.pageR]) {
    const ext = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }

  // ---------------------------------------------------------------- content

  let content: DeskContent = { lines: [], projects: [], notes: [], shelf: [] };
  let covers: (WebGLTexture | null)[] = [];
  let shelf: { vao: WebGLVertexArrayObject; count: number } | null = null;
  const typing = typingScreen(opt.fonts);
  let gone = false;

  function setContent(next: DeskContent) {
    content = next;
    const pages = notebookPages(next.notes, opt.fonts);
    fillTexture(gl, tex.pageL, pages.left, true);
    fillTexture(gl, tex.pageR, pages.right, true);
    const b = books(next.shelf, meta.books.at, meta.books.width, meta.books.front, meta.books.height, opt.fonts);
    fillTexture(gl, tex.labels, b.labels, true);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    [b.pos, b.nor, b.col].forEach((d, i) => {
      buffer(gl.ARRAY_BUFFER, d);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
    });
    buffer(gl.ELEMENT_ARRAY_BUFFER, b.idx);
    shelf = { vao, count: b.idx.length };
    covers = next.projects.map(() => null);
    next.projects.forEach(async (p, i) => {
      const c = await coverScreen(p, opt.fonts).catch(() => null);
      if (c && !gone && content === next) covers[i] = texture(gl, c);
    });
    type.line = 0;
    type.at = 0;
    type.full = "";
  }

  // ------------------------------------------------------------ typing away

  const keys = new Float32Array(68);
  const type = { line: 0, at: 0, full: "", next: 0, erasing: false, drawn: "" };
  function press(k: number | undefined) {
    if (k === undefined) return;
    keys[k] = 1;
    opt.onKey();
  }
  function typeOn(t: number) {
    const lines = content.lines;
    const line = lines[type.line % Math.max(1, lines.length)] ?? "";
    if (opt.calm || still) {
      type.full = lines[0] ?? "";
      type.at = type.full.length;
    } else if (t > type.next) {
      type.full = line;
      if (type.erasing) {
        type.at = Math.max(0, type.at - 2);
        press(BACKSPACE);
        type.next = t + 34;
        if (!type.at) {
          type.erasing = false;
          type.line++;
          type.next = t + 420;
        }
      } else if (type.at < line.length) {
        const c = line[type.at++];
        press(KEYS.get(c.toLowerCase()) ?? 30);
        type.next = t + 46 + Math.random() * 70 + (/[.,]/.test(c) ? 260 : 0);
      } else if (lines.length > 1) {
        type.erasing = true;
        type.next = t + 2600;
      }
    }
    const blink = opt.calm || Math.floor(t / 530) % 2 === 0 || type.next - t < 200;
    const state = cam?.show === REST ? "rest" : `${type.full}|${type.at}|${blink}|${new Date().getMinutes()}`;
    if (state !== type.drawn) {
      type.drawn = state;
      typing.draw(cam?.show === REST || still ? "" : type.full, type.at, still || (blink && cam?.show !== REST), !still);
      fillTexture(gl, tex.typing, typing.c);
    }
  }

  // ----------------------------------------------------------------- scroll

  const REST = -2; // the screen goes quiet where a card would cover its words
  type Stop = { pose: Pose; show: number; a: number; b: number; end: number };
  let stops: Stop[] = [];
  let W = 1, H = 1, scale = 1, tallness = 0;
  function measure() {
    W = canvas.clientWidth || 1;
    H = canvas.clientHeight || 1;
    tallness = W / H;
    const top = root.getBoundingClientRect().top;
    stops = [...root.querySelectorAll<HTMLElement>("[data-pose]")].map((el) => {
      const r = el.getBoundingClientRect();
      const a = r.top - top, b = Math.max(a, a + r.height - H);
      return { pose: POSES[el.dataset.pose!], show: Number(el.dataset.show ?? -1), a, b, end: a + r.height };
    });
    const dpr = Math.min(devicePixelRatio || 1, still ? 3 : small ? 2 : 1.75) * scale;
    const [w, h] = [Math.round(W * dpr), Math.round(H * dpr)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    awake = 30;
  }

  function solve(p: Pose) {
    const portrait = tallness < 0.95;
    const tan = Math.tan((portrait ? 30 : 26) * (Math.PI / 360));
    let { at, w, h } = p;
    let fx = 1, fy = 1, sx = 0, sy = 0;
    if (portrait) {
      ({ at, w, h } = p.tall);
      if (p.card) [fy, sy] = [0.5, 0.42];
      else {
        [fy, sy] = [0.62, -0.36];
        w = mix(w, 15, clamp((tallness - 0.5) / 0.45));
      }
    } else if (p.card) {
      fx = clamp(1 - (Math.min(460, W * 0.36) + Math.min(W * 0.06, 90) * 1.4) / W, 0.52, 0.8);
      sx = 1 - fx;
    }
    const far = Math.max(h / (2 * tan * fy), w / (2 * tan * tallness * fx));
    return { eye: add(at, mul(norm(p.from), far)), at, tan, sx, sy, night: p.night, fill: p.fill ?? 0 };
  }

  function goal() {
    const s = -root.getBoundingClientRect().top;
    let show = -1;
    for (const k of stops) if (s + H * 0.5 >= k.a && s + H * 0.5 < k.end) show = k.show;
    let i = 0;
    while (i < stops.length - 1 && s > stops[i].b) {
      if (s < stops[i + 1].a) {
        const A = solve(stops[i].pose), B = solve(stops[i + 1].pose);
        const raw = (s - stops[i].b) / (stops[i + 1].a - stops[i].b || 1);
        const t = opt.calm ? Math.round(raw) : smooth(raw);
        // Lift off slightly between two spots, the way a head would move.
        const lift = stops[i].pose === stops[i + 1].pose ? 0 : Math.sin(Math.PI * t) * 1.1;
        return {
          eye: add(mix3(A.eye, B.eye, t), [0, lift * 0.5, lift * 1.6]) as V3, at: mix3(A.at, B.at, t), tan: mix(A.tan, B.tan, t),
          sx: mix(A.sx, B.sx, t), sy: mix(A.sy, B.sy, t), night: mix(A.night, B.night, t), fill: mix(A.fill, B.fill, t), show, s,
        };
      }
      i++;
    }
    return { ...solve((stops[i] ?? { pose: POSES.hero }).pose), show, s };
  }

  // ---------------------------------------------------------------- drawing

  let dark = opt.dark, awake = 30, visible = true;
  let cam: ReturnType<typeof goal> | null = null;
  let night = dark ? 1 : 0, lampOn = dark, lamp = dark ? 1 : 0, lampAt = -1e9;
  let front = -1, back = -1, swap = 1;
  let sentNight = -1;
  const mouse = { x: 0, y: 0, lx: 0, ly: 0, over: null as Thing | null, inside: false };
  const head = { yaw: 0, pitch: 0, tilt: 0, blink: 1, nextBlink: 2000, smile: 0 };
  let eyeNow: ReturnType<typeof view> & { eye: V3; sx: number; sy: number } | null = null;

  const put = (p: Program, name: string, v: number | number[] | Float32Array, kind?: "m3" | "m4" | "v4") => {
    const at = p.u[name];
    if (!at) return;
    if (typeof v === "number") gl.uniform1f(at, v);
    else if (kind === "m4") gl.uniformMatrix4fv(at, false, v);
    else if (kind === "m3") gl.uniformMatrix3fv(at, false, v);
    else if (kind === "v4") gl.uniform4fv(at, v);
    else if (v.length === 2) gl.uniform2fv(at, v);
    else if (v.length === 3) gl.uniform3fv(at, v);
    else gl.uniform4fv(at, v);
  };
  const bind = (p: Program, name: string, unit: number, t: WebGLTexture) => {
    if (!p.u[name]) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(p.u[name], unit);
  };

  function draw(t: number, dt: number) {
    const g = goal();
    if (!cam || opt.calm || still) cam = g;
    else {
      const k = 1 - Math.exp(-dt * 0.0085);
      cam = { ...g, eye: mix3(cam.eye, g.eye, k), at: mix3(cam.at, g.at, k), tan: mix(cam.tan, g.tan, k), sx: mix(cam.sx, g.sx, k), sy: mix(cam.sy, g.sy, k), night: mix(cam.night, g.night, k), fill: mix(cam.fill, g.fill, k) };
    }
    const wantNight = dark ? 1 : cam.night;
    night = opt.calm || still ? wantNight : mix(night, wantNight, 1 - Math.exp(-dt * 0.006));
    if (Math.abs(night - sentNight) > 0.004) {
      sentNight = Math.abs(night - wantNight) < 0.004 ? wantNight : night;
      document.documentElement.style.setProperty("--night", sentNight.toFixed(3));
    }
    // The lamp clicks on once it is properly dark, with a tiny flicker.
    const on = night > 0.55;
    if (on !== lampOn) {
      lampOn = on;
      lampAt = t;
      opt.onLamp(on);
    }
    const since = t - lampAt;
    lamp = lampOn ? (since < 60 ? 0.6 : since < 150 ? 0.15 : 1 - Math.exp(-(since - 150) / 110)) : Math.exp(-since / 70);
    if (still) lamp = lampOn ? 1 : 0;

    // Screen: typing by default, or whichever project is being read about.
    const want = cam.show >= 0 && covers[cam.show] ? cam.show : -1;
    if (want !== front && swap >= 1) [back, front, swap] = [front, want, opt.calm || still ? 1 : 0];
    if (swap < 1) swap = Math.min(1, swap + dt / 620);
    typeOn(t);
    for (let i = 0; i < keys.length; i++) keys[i] *= Math.exp(-dt / 65);

    mouse.lx = mix(mouse.lx, mouse.x, 1 - Math.exp(-dt * 0.005));
    mouse.ly = mix(mouse.ly, mouse.y, 1 - Math.exp(-dt * 0.005));
    const sway = opt.calm || still ? 0 : 0.35;
    const eye = add(cam.eye, [mouse.lx * sway, mouse.ly * sway * 0.6, 0]) as V3;
    const v = view(eye, cam.at, cam.tan, W / H, cam.sx, cam.sy);
    eyeNow = { ...v, eye, sx: cam.sx, sy: cam.sy };

    // The robot looks where you point, blinks now and then, and likes attention.
    const like = mouse.over === "robot" ? 1 : 0;
    const e = 1 - Math.exp(-dt * 0.007);
    head.yaw = mix(head.yaw, clamp(mouse.x * 0.75 - 0.05, -0.7, 0.7), e);
    head.pitch = mix(head.pitch, clamp(-mouse.y * 0.3 + 0.06, -0.28, 0.34), e);
    head.tilt = mix(head.tilt, like ? Math.sin(t / 190) * 0.13 : Math.sin(t / 2600) * 0.035, e);
    head.smile = like;
    if (t > head.nextBlink) head.nextBlink = t + 1800 + Math.random() * 3600;
    const toBlink = head.nextBlink - t;
    head.blink = opt.calm ? 1 : toBlink < 140 ? Math.abs(toBlink / 70 - 1) * 0.94 + 0.06 : 1;
    const [sy, cy, sp, cp, sr, cr] = [Math.sin(head.yaw), Math.cos(head.yaw), Math.sin(head.pitch), Math.cos(head.pitch), Math.sin(head.tilt), Math.cos(head.tilt)];
    const R = new Float32Array([cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr, -cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr, sy * cp, -sp, cy * cp]);

    const { range, wallRef } = meta;
    const time = still ? 4 : t / 1000;
    gl.viewport(0, 0, canvas.width, canvas.height);
    // Depth writing has to be on before clearing, or the last frame's depth stays
    // behind and hides things whenever the browser has not wiped the canvas itself.
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    // Wall light first: it blends straight onto the page behind the canvas.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    let p = prog.wall;
    gl.useProgram(p.p);
    gl.bindVertexArray(empty);
    put(p, "uView", v.m, "m4");
    put(p, "uBox", [...meta.wall.x, ...meta.wall.y]);
    put(p, "uZ", meta.wall.z);
    put(p, "uRange", [range["wall-day"], range["wall-lamp"], range["wall-night"]]);
    put(p, "uRef", [wallRef.day, wallRef.lamp, wallRef.night]);
    put(p, "uNight", night);
    put(p, "uLamp", lamp);
    bind(p, "uWall", 0, tex.wall);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    const mesh = (p: Program, m: (typeof meshes)["solid"]) => {
      put(p, "uLo", m.lo);
      put(p, "uHi", m.hi);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.index, m.type, 0);
    };
    for (p of [prog.solid, prog.screen]) {
      gl.useProgram(p.p);
      put(p, "uView", v.m, "m4");
      put(p, "uNeck", meta.robot.neck);
      put(p, "uHead", R, "m3");
      put(p, "uKeys", keys, "v4");
      put(p, "uEye", eye);
      put(p, "uNight", night);
      put(p, "uLamp", lamp);
      put(p, "uTime", time);
    }
    p = prog.solid;
    gl.useProgram(p.p);
    put(p, "uRange", [range.day, range.lamp, range.night * (1.45 + cam.fill)]);
    put(p, "uBulb", meta.lamp.bulb);
    bind(p, "uDay", 0, tex.day);
    bind(p, "uLampMap", 1, tex.lamp);
    bind(p, "uNightMap", 2, tex.night);
    bind(p, "uPage", 3, tex.pageL);
    put(p, "uPaper", 0);
    mesh(p, meshes.solid);
    mesh(p, meshes.bulb);
    put(p, "uPaper", 1);
    mesh(p, meshes.pageLeft);
    bind(p, "uPage", 3, tex.pageR);
    mesh(p, meshes.pageRight);

    p = prog.screen;
    gl.useProgram(p.p);
    bind(p, "uA", 0, (back >= 0 && covers[back]) || tex.typing);
    bind(p, "uB", 1, (front >= 0 && covers[front]) || tex.typing);
    put(p, "uSwap", swap);
    put(p, "uCalm", H > 500 ? 1 : 0);
    mesh(p, meshes.screen);

    if (shelf) {
      p = prog.book;
      gl.useProgram(p.p);
      put(p, "uView", v.m, "m4");
      put(p, "uAt", [meta.books.at[0], meta.books.front, meta.books.width, meta.books.height]);
      put(p, "uRange", [range["books-day"], range["books-lamp"], range["books-night"] * (1.45 + cam.fill)]);
      put(p, "uNight", night);
      put(p, "uLamp", lamp);
      bind(p, "uMap", 0, tex.books);
      bind(p, "uLabels", 1, tex.labels);
      gl.bindVertexArray(shelf.vao);
      gl.drawElements(gl.TRIANGLES, shelf.count, gl.UNSIGNED_SHORT, 0);
    }

    // Glows, steam and dust.
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.bindVertexArray(empty);
    p = prog.eyes;
    gl.useProgram(p.p);
    put(p, "uView", v.m, "m4");
    put(p, "uNeck", meta.robot.neck);
    put(p, "uFace", meta.robot.face);
    put(p, "uHead", R, "m3");
    put(p, "uYaw", meta.robot.yaw);
    put(p, "uLook", [clamp(mouse.x * 1.2, -1, 1), clamp(mouse.y, -1, 1)]);
    put(p, "uBlink", head.blink);
    put(p, "uSmile", head.smile);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!opt.calm) {
      p = prog.steam;
      gl.useProgram(p.p);
      put(p, "uView", v.m, "m4");
      put(p, "uAt", add(meta.mug, [0, 1.25, 0]));
      put(p, "uX", v.x);
      put(p, "uY", [0, 1, 0]);
      put(p, "uSize", [0.75, 1.3]);
      put(p, "uTime", time);
      put(p, "uNight", night);
      put(p, "uLamp", lamp);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (lamp > 0.01) {
      p = prog.halo;
      gl.useProgram(p.p);
      put(p, "uView", v.m, "m4");
      put(p, "uAt", add(meta.lamp.mouth, mul(v.z, 0.6)));
      put(p, "uX", v.x);
      put(p, "uY", v.y);
      put(p, "uSize", [3.6, 3.6]);
      put(p, "uLamp", lamp);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (!opt.calm && !still) {
      p = prog.dust;
      gl.useProgram(p.p);
      put(p, "uView", v.m, "m4");
      put(p, "uTime", time);
      put(p, "uNight", night);
      put(p, "uLamp", lamp);
      put(p, "uBulb", meta.lamp.bulb);
      put(p, "uAim", meta.lamp.aim);
      put(p, "uPx", (canvas.height * v.py) / 2);
      gl.drawArrays(gl.POINTS, 0, small ? 90 : 170);
    }
  }

  // ------------------------------------------------------------------- loop

  let raf = 0, last = 0, slow = 0, frames = 0, drops = 0, first = 0;
  function tick(t: number) {
    raf = 0;
    if (gone || !visible || document.hidden) return;
    raf = requestAnimationFrame(tick);
    // A frame can be stamped earlier than the moment that asked for it, so never step backwards.
    const dt = clamp(t - last, 1, 64);
    // With motion turned down there is nothing to animate, so rest between changes.
    if (opt.calm && awake-- < 0 && swap >= 1 && t - lampAt > 900 && Math.floor(t / 1000) === Math.floor(last / 1000)) return;
    last = t;
    draw(t, dt);
    // If this device cannot keep up, trade sharpness for smoothness.
    if (!still && drops >= 0 && ++frames > 20) {
      slow = mix(slow || dt, dt, 0.06);
      if (slow > 23 && frames > 60) {
        first ||= slow;
        if (drops === 2 && slow > first * 0.9) {
          // Fewer pixels changed nothing, so something else sets the pace (a phone
          // saving battery runs at 30 frames a second). Go back to sharp and stay there.
          scale = 1;
          drops = -1;
        } else if (scale > 0.55) {
          scale *= 0.82;
          drops++;
        } else drops = -1;
        slow = 0;
        frames = 0;
        measure();
      }
    }
  }
  const wake = () => {
    awake = 30;
    if (!raf && !gone) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  };

  // ---------------------------------------------------------------- pointer

  function pick(nx: number, ny: number): Thing | null {
    if (!eyeNow) return null;
    const { x, y, z, px, py, eye, sx, sy } = eyeNow;
    const d = norm(add(add(mul(z, -1), mul(x, (nx - sx) / px)), mul(y, (ny - sy) / py)));
    let best: Thing | null = null, near = Infinity;
    for (const [name, lo, hi] of BOXES) {
      let a = 0, b = Infinity;
      for (let i = 0; i < 3; i++) {
        const u = (lo[i] - eye[i]) / d[i], w = (hi[i] - eye[i]) / d[i];
        a = Math.max(a, Math.min(u, w));
        b = Math.min(b, Math.max(u, w));
      }
      if (a < b && a < near) [near, best] = [a, name];
    }
    return best;
  }
  function onMove(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouse.y = 1 - ((e.clientY - r.top) / r.height) * 2;
    const free = e.target instanceof Element && root.contains(e.target) && !e.target.closest("a,button,[data-solid]");
    const over = free ? pick(mouse.x, mouse.y) : null;
    if (over !== mouse.over) opt.onHover((mouse.over = over));
    awake = 30;
  }
  const onScroll = () => (awake = 30);
  const seen = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) wake();
  });
  seen.observe(canvas);
  const sized = new ResizeObserver(() => {
    measure();
    wake();
  });
  sized.observe(canvas);
  sized.observe(root);
  addEventListener("pointermove", onMove, { passive: true });
  addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", wake);
  canvas.addEventListener("webglcontextlost", stop);

  function stop() {
    gone = true;
    cancelAnimationFrame(raf);
    seen.disconnect();
    sized.disconnect();
    removeEventListener("pointermove", onMove);
    removeEventListener("scroll", onScroll);
    document.removeEventListener("visibilitychange", wake);
  }

  measure();
  return {
    start(c: DeskContent) {
      setContent(c);
      const go = () => {
        wake();
        requestAnimationFrame(() => requestAnimationFrame(opt.onReady));
      };
      go();
    },
    setContent,
    setDark(d: boolean) {
      dark = d;
      wake();
    },
    at: (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      return pick(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    },
    dispose() {
      stop();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
export type Desk = Awaited<ReturnType<typeof createDesk>>;
