/** The little bit of WebGL and matrix plumbing the desk needs. Column-major. */

export type Mat4 = Float32Array;
export type V3 = [number, number, number];

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x: number) => x * x * (3 - 2 * x);

/** Projection with a lens shift, so the subject can sit off-centre without distortion. */
export function view(eye: V3, target: V3, tanHalf: number, aspect: number, shiftX: number, shiftY: number) {
  const z = norm(sub(eye, target));
  const x = norm(cross([0, 1, 0], z));
  const y = cross(z, x);
  const near = Math.max(1, Math.hypot(...sub(eye, target)) * 0.18), far = 140;
  const py = 1 / tanHalf, px = py / aspect;
  const c = (far + near) / (near - far), d = (2 * far * near) / (near - far);
  const m = new Float32Array(16);
  const t: V3 = [-dot(x, eye), -dot(y, eye), -dot(z, eye)];
  const cols: V3[] = [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]], t];
  cols.forEach(([vx, vy, vz], i) => {
    m[i * 4] = px * vx - shiftX * vz;
    m[i * 4 + 1] = py * vy - shiftY * vz;
    m[i * 4 + 2] = c * vz + (i === 3 ? d : 0);
    m[i * 4 + 3] = -vz;
  });
  return { m, x, y, z, px, py };
}

export type Program = { p: WebGLProgram; u: Record<string, WebGLUniformLocation> };

export function program(gl: WebGL2RenderingContext, vs: string, fs: string): Program {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${src}`);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  const u: Program["u"] = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i)!.name.replace("[0]", "");
    u[name] = gl.getUniformLocation(p, name)!;
  }
  return { p, u };
}

export function texture(gl: WebGL2RenderingContext, src: TexImageSource | null, mips = 0) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (mips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, mips);
  if (src) fillTexture(gl, t, src, mips > 0);
  return t;
}

export function fillTexture(gl: WebGL2RenderingContext, t: WebGLTexture, src: TexImageSource, mips = false) {
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
}

export async function bitmap(url: string) {
  const blob = await (await fetch(url)).blob();
  return createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}
