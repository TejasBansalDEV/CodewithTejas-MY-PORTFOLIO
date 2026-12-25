/* All GLSL for the desk. Light arrives pre-baked in three maps (day, lamp,
   night) that are mixed here, so no shadows are computed in the browser. */

const common = /* glsl */ `
  vec3 toScreen(vec3 c) {
    c = mix(c, 0.72 + 0.34 * (1.0 - exp(-(c - 0.72) / 0.34)), step(0.72, c)); // soft shoulder, no clipping
    return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }
`;

export const solidVS = /* glsl */ `
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in float aPart;
  layout(location = 2) in vec4 aNor;
  layout(location = 3) in vec4 aCol;
  layout(location = 4) in vec2 aLight;
  layout(location = 5) in vec2 aOwn;
  uniform mat4 uView;
  uniform vec3 uLo, uHi, uNeck;
  uniform mat3 uHead;
  uniform vec4 uKeys[17];
  out vec3 vPos, vNor, vCol;
  out vec2 vLight, vOwn;
  out float vGloss;
  flat out int vPart;
  void main() {
    vec3 p = mix(uLo, uHi, aPos), n = aNor.xyz;
    int part = int(aPart + 0.5);
    if (part == 2) { p = uNeck + uHead * (p - uNeck); n = uHead * n; }
    if (part >= 10) { int k = part - 10; p.y -= uKeys[k >> 2][k & 3] * 0.075; }
    vPos = p; vNor = n; vCol = pow(aCol.rgb, vec3(2.2)); vGloss = aNor.w; vPart = part;
    vLight = vec2(aLight.x, 1.0 - aLight.y);
    vOwn = vec2(aOwn.x, 1.0 - aOwn.y);
    gl_Position = uView * vec4(p, 1.0);
  }`;

export const solidFS = /* glsl */ `
  ${common}
  in vec3 vPos, vNor, vCol;
  in vec2 vLight, vOwn;
  in float vGloss;
  flat in int vPart;
  uniform sampler2D uDay, uLampMap, uNightMap, uPage;
  uniform vec3 uRange;
  uniform vec3 uEye, uBulb;
  uniform float uNight, uLamp, uPaper;
  out vec4 o;
  void main() {
    vec3 N = normalize(vNor), V = normalize(uEye - vPos);
    vec3 day = texture(uDay, vLight).rgb, lamp = texture(uLampMap, vLight).rgb, night = texture(uNightMap, vLight).rgb;
    day *= day * uRange.x; lamp *= lamp * uRange.y; night *= night * uRange.z * 1.45;
    vec3 light = mix(day, night, uNight) + lamp * uLamp;
    vec3 base = vCol;
    if (vPart == 1) {
      // Birch: long soft bands with a few darker veins, cut along X.
      float warp = fbm(vec2(vPos.x * 0.16, vPos.z * 0.9)) * 2.4;
      float vein = fbm(vec2(vPos.x * 0.22 + warp, vPos.z * 5.5 + warp * 2.0));
      float fine = noise(vec2(vPos.x * 1.6, vPos.z * 46.0));
      base *= mix(vec3(0.80, 0.74, 0.66), vec3(1.08, 1.06, 1.02), smoothstep(0.25, 0.75, vein)) * (0.95 + 0.09 * fine);
    }
    if (uPaper > 0.5) base *= pow(texture(uPage, vOwn).rgb, vec3(2.2));
    if (vPart == 3) {
      vec3 off = base * (0.25 + 0.6 * light);
      o = vec4(toScreen(mix(off, vec3(1.0, 0.80, 0.50) * 1.7, uLamp)), 1.0);
      return;
    }
    vec3 c = base * light;
    // Baked light has no shine, so add a highlight for the window and the bulb.
    float seen = smoothstep(0.02, 0.5, dot(light, vec3(0.33)));
    float rough = mix(10.0, 120.0, vGloss * vGloss);
    vec3 H = normalize(normalize(vec3(-11.5, 9.2, 9.5)) + V);
    c += vec3(1.0, 0.92, 0.80) * pow(max(dot(N, H), 0.0), rough) * vGloss * 0.42 * (1.0 - uNight) * seen;
    vec3 L = normalize(uBulb - vPos);
    c += vec3(1.0, 0.72, 0.42) * pow(max(dot(N, normalize(L + V)), 0.0), rough) * vGloss * 0.6 * uLamp * seen;
    float rim = pow(1.0 - max(dot(N, V), 0.0), 4.0) * vGloss;
    c += rim * mix(vec3(0.30, 0.27, 0.22), vec3(0.020, 0.028, 0.060), uNight) * (0.4 + 0.6 * seen);
    c = toScreen(c) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
    o = vec4(c, 1.0);
  }`;

export const screenFS = /* glsl */ `
  ${common}
  in vec3 vPos, vNor, vCol;
  in vec2 vLight, vOwn;
  in float vGloss;
  flat in int vPart;
  uniform sampler2D uA, uB;
  uniform float uSwap, uNight, uTime, uCalm;
  uniform vec3 uEye;
  out vec4 o;
  void main() {
    vec2 uv = vOwn;
    // A bright line rolls down the tube, leaving the next picture behind it.
    float line = uSwap * 1.25 - 0.12, d = uv.y - line;
    float near = exp(-d * d * 180.0) * step(0.001, uSwap) * step(uSwap, 0.999);
    vec2 bent = uv + vec2(near * 0.035 * sin(uv.y * 90.0 + uTime * 30.0), 0.0);
    vec3 c = d > 0.0 ? texture(uA, bent).rgb : texture(uB, bent).rgb;
    c = pow(c, vec3(2.2));
    c *= 1.02 + near * 2.5;
    c += near * vec3(0.10, 0.16, 0.30);
    c *= 0.93 + 0.07 * sin(uv.y * 768.0 * 1.6) * uCalm + 0.07 * (1.0 - uCalm);
    vec2 q = uv * 2.0 - 1.0;
    c *= 1.0 - 0.34 * pow(max(abs(q.x), abs(q.y)), 5.0);
    c += vec3(0.010, 0.012, 0.020);
    // The window, faintly mirrored in the glass by day.
    vec3 R = reflect(normalize(vPos - uEye), normalize(vNor));
    vec2 w = vec2(R.x + 0.42, R.y - 0.22);
    float pane = smoothstep(0.17, 0.13, abs(w.x)) * smoothstep(0.17, 0.13, abs(w.y)) * smoothstep(0.004, 0.012, abs(w.x)) * smoothstep(0.004, 0.012, abs(w.y));
    c += pane * vec3(0.22, 0.20, 0.17) * (1.0 - uNight);
    o = vec4(toScreen(c), 1.0);
  }`;

export const wallVS = /* glsl */ `
  uniform mat4 uView; uniform vec4 uBox; uniform float uZ;
  out vec2 vUv;
  void main() {
    vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    vUv = vec2(c.x, 1.0 - c.y);
    gl_Position = uView * vec4(mix(uBox.xz, uBox.yw, c), uZ, 1.0);
  }`;

/* The wall itself is the page's own background. This only adds light and
   shadow on top, which is how the page heading can sit behind the desk. */
export const wallFS = /* glsl */ `
  ${common}
  in vec2 vUv;
  uniform sampler2D uWall;
  uniform vec3 uRange, uRef;
  uniform float uNight, uLamp;
  out vec4 o;
  void main() {
    vec3 s = texture(uWall, vUv).rgb; s *= s * uRange;
    float day = s.r / uRef.x, night = s.b / uRef.z;
    float level = mix(day, mix(1.0, night, 0.6), uNight);
    float dark = clamp((1.0 - level) * mix(0.60, 0.75, uNight), 0.0, 0.8);
    vec3 glow = vec3(1.0, 0.90, 0.70) * clamp(day - 1.0, 0.0, 2.0) * 0.085 * (1.0 - uNight);
    float l = s.g * uLamp;
    vec3 warm = vec3(1.0, 0.60, 0.27) * (1.0 - exp(-l * 1.35)) * 0.62;
    vec2 e = smoothstep(vec2(0.0), vec2(0.10, 0.12), vUv) * smoothstep(vec2(0.0), vec2(0.10, 0.12), 1.0 - vUv);
    float fade = e.x * e.y, n = (hash(gl_FragCoord.xy) - 0.5) / 180.0;
    vec3 tint = mix(vec3(0.23, 0.17, 0.12), vec3(0.03, 0.03, 0.07), uNight);
    o = vec4((tint * dark + glow + warm + n) * fade, dark * fade);
  }`;

export const bookVS = /* glsl */ `
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNor;
  layout(location = 2) in vec3 aCol;
  uniform mat4 uView; uniform vec4 uAt; // x, front z, width, height
  out vec3 vCol, vNor, vPos; out vec2 vUv;
  void main() {
    vCol = pow(aCol, vec3(2.2)); vNor = aNor; vPos = aPos;
    vUv = vec2((aPos.x - uAt.x) / uAt.z + 0.5, 1.0 - aPos.y / uAt.w);
    gl_Position = uView * vec4(aPos, 1.0);
  }`;

export const bookFS = /* glsl */ `
  ${common}
  in vec3 vCol, vNor, vPos; in vec2 vUv;
  uniform sampler2D uMap, uLabels;
  uniform vec3 uRange; uniform float uNight, uLamp;
  out vec4 o;
  void main() {
    vec3 s = texture(uMap, clamp(vUv, 0.01, 0.99)).rgb; s *= s * uRange;
    vec3 N = normalize(vNor);
    float up = max(N.y, 0.0), side = abs(N.x);
    vec3 light = mix(s.r * vec3(1.03, 0.98, 0.90), s.b * vec3(0.62, 0.74, 1.25), uNight) + s.g * vec3(1.2, 0.84, 0.52) * uLamp;
    light *= 1.0 + up * 0.25 - side * 0.38;
    vec3 c = vCol;
    if (N.z > 0.5) { vec4 t = texture(uLabels, vUv); c = mix(c, pow(t.rgb / max(t.a, 0.001), vec3(2.2)), t.a); }
    if (N.y > 0.7) c = vec3(0.80, 0.73, 0.60);
    o = vec4(toScreen(c * light), 1.0);
  }`;

export const eyesVS = /* glsl */ `
  uniform mat4 uView; uniform vec3 uNeck, uFace; uniform mat3 uHead; uniform float uYaw;
  out vec2 vP;
  void main() {
    vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
    vP = c * vec2(0.46, 0.26);
    float s = sin(uYaw), k = cos(uYaw);
    vec3 off = vec3(vP.x * k + 0.015 * s, vP.y, -vP.x * s + 0.015 * k);
    gl_Position = uView * vec4(uNeck + uHead * (uFace - uNeck + off), 1.0);
  }`;

export const eyesFS = /* glsl */ `
  in vec2 vP;
  uniform vec2 uLook; uniform float uBlink, uSmile;
  out vec4 o;
  float eye(vec2 p) {
    vec2 b = vec2(0.030, 0.062 * uBlink);
    vec2 q = abs(p) - b;
    float open = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.030;
    vec2 a = p + vec2(0.0, 0.045);
    float arc = max(abs(length(a) - 0.075) - 0.022, -a.y);
    return mix(open, arc, step(0.5, uSmile));
  }
  void main() {
    vec2 p = vP - uLook * vec2(0.075, 0.045);
    float d = min(eye(p - vec2(-0.155, 0.0)), eye(p - vec2(0.155, 0.0)));
    float core = smoothstep(0.006, -0.006, d), halo = exp(-max(d, 0.0) * 26.0) * 0.34;
    float inside = smoothstep(0.26, 0.20, abs(vP.y)) * smoothstep(0.46, 0.38, abs(vP.x));
    vec3 c = vec3(0.80, 0.97, 0.93) * core + vec3(0.30, 0.80, 0.78) * halo;
    o = vec4(c * inside, core * inside);
  }`;

export const billboardVS = /* glsl */ `
  uniform mat4 uView; uniform vec3 uAt, uX, uY; uniform vec2 uSize;
  out vec2 vP;
  void main() {
    vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
    gl_Position = uView * vec4(uAt + uX * vP.x * uSize.x + uY * vP.y * uSize.y, 1.0);
  }`;

export const steamFS = /* glsl */ `
  ${common}
  in vec2 vP; uniform float uTime, uNight, uLamp; out vec4 o;
  void main() {
    float h = vP.y * 0.5 + 0.5;
    float sway = (fbm(vec2(h * 1.6 - uTime * 0.16, 3.0)) - 0.5) * 1.3 * h;
    float n = fbm(vec2((vP.x + sway) * 2.2, h * 2.6 - uTime * 0.34));
    float width = mix(0.22, 0.62, h);
    float a = smoothstep(width, 0.0, abs(vP.x + sway)) * smoothstep(0.34, 0.78, n) * smoothstep(0.0, 0.14, h) * smoothstep(1.0, 0.35, h);
    vec3 c = mix(vec3(1.0, 0.97, 0.92), vec3(0.75, 0.62, 0.50), uNight) * (0.75 + 0.5 * uLamp);
    a *= mix(0.50, 0.30, uNight);
    o = vec4(c * a, a * 0.7);
  }`;

export const haloFS = /* glsl */ `
  in vec2 vP; uniform float uLamp; out vec4 o;
  void main() {
    float r = length(vP), g = pow(max(1.0 - r, 0.0), 2.6);
    o = vec4(vec3(1.0, 0.66, 0.33) * g * 0.42 * uLamp, 0.0);
  }`;

export const dustVS = /* glsl */ `
  uniform mat4 uView; uniform float uTime, uNight, uLamp, uPx; uniform vec3 uBulb, uAim;
  out float vA; out vec3 vC;
  float h(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    float i = float(gl_VertexID);
    vec3 s = vec3(h(i * 1.31), h(i * 2.17), h(i * 3.73));
    vec3 p = vec3(mix(-8.5, 7.5, s.x), mix(0.3, 8.5, fract(s.y - uTime * 0.004 * (0.5 + s.z))), mix(-3.0, 5.0, s.z));
    p += vec3(sin(uTime * 0.23 + i), sin(uTime * 0.17 + i * 1.7) * 0.6, cos(uTime * 0.19 + i * 0.7)) * 0.45;
    vec3 d = p - uBulb; float along = dot(d, uAim), off = length(d - uAim * along);
    float cone = smoothstep(0.0, 0.6, along) * smoothstep(0.95 * along + 0.7, 0.35 * along, off) * smoothstep(9.0, 2.0, along);
    float beam = smoothstep(1.6, 0.2, abs(p.x * 0.62 + p.y * 0.78 - 4.4 - s.z));
    vA = mix(beam * 0.55, cone * uLamp, uNight) * (0.35 + 0.65 * h(i * 5.1)) * (0.6 + 0.4 * sin(uTime * 0.7 + i * 2.0));
    vC = mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.78, 0.48), uNight);
    gl_Position = uView * vec4(p, 1.0);
    gl_PointSize = clamp((0.020 + 0.030 * h(i * 7.7)) * uPx / gl_Position.w, 1.0, 9.0);
  }`;

export const dustFS = /* glsl */ `
  in float vA; in vec3 vC; out vec4 o;
  void main() {
    float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)) * vA;
    o = vec4(vC * a * 0.8, a * 0.25);
  }`;
