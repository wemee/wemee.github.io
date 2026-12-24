/**
 * 一張燒過的紙。顏色全部從逃逸時間 ν 和「離那張圖多遠」（距離估計）算出來，沒有另外貼粒子。
 *
 * 分兩步：
 *   measure：每一點跑 z² + c，量出四個數（貴，圖變了才跑）
 *   tint：四個數 → 紙焦掉多少、哪裡是炭、哪裡還有火（便宜，每一幀跑，火才會走）
 * 每一步各有一份 TypeScript（測試、封面、沒有 WebGL 的瀏覽器）和一份 GLSL，常數共用下面這一張表。
 * 改了其中一份的公式，另一份要跟著改：?debug 的 __work.compare() 會把兩邊畫出來逐點比。
 */
import { BAILOUT, type C } from './plane';

export const K = {
  bailout: BAILOUT,
  /** 吸進哪個半徑就算到家 */
  trap: 0.01,
  /** 導數大到一個像素裡塞了這麼多圈，就是貼在圖上了，不必再算 */
  crowded: 1e5,
  /** 距離的刻度：從 near（畫面高的比例）起跳，每加一倍算一格，共 span 格 */
  near: 0.0005,
  span: 10,
  /** 焦痕的長度，畫面高的比例 */
  scorch: 0.026,
  haze: 0.11,
  char: 0.012,
  /** 長回來的時候，還沒長到的地方當它離圖這麼遠：還是灰，還不是炭 */
  bare: 0.004,
  /** 火線多寬，CSS px */
  line: 1.5,
} as const;

type RGB = readonly [number, number, number];
/** 紙的顏色，和頁面的 --shell-bg 同一個 */
const PAPER: RGB = [0.898, 0.86, 0.788];
/** 遠處的紙黃一點、近處焦掉，各吃掉多少紅綠藍 */
const HAZE: RGB = [0.16, 0.27, 0.42];
const SCORCH: RGB = [0.6, 0.79, 0.9];
const COAL: RGB = [0.066, 0.053, 0.048];
const SHEEN: RGB = [0.15, 0.132, 0.122];
const ASH_DARK: RGB = [0.27, 0.25, 0.235];
const ASH_LIGHT: RGB = [0.8, 0.775, 0.735];
const EMBER: RGB = [0.96, 0.33, 0.07];
const FLAME: RGB = [1.0, 0.78, 0.36];
const GLOW: RGB = [0.75, 0.2, 0.03];
/** 光從左上來 */
const LIGHT = { x: -0.55, y: 0.835 };

/** 畫一張要知道的事。長度除了 line 都是「幾分之幾個畫面高」，所以放大縮小長得一樣 */
export interface Sheet {
  /** null 是 Mandelbrot：每一點自己當 c，從 0 出發 */
  c: C | null;
  /** 看著哪裡；high 是整張圖的高在平面上多長 */
  center: C;
  high: number;
  /** 這張圖在螢幕上多高，CSS px */
  tall: number;
  limit: number;
  /** ν 大過它的地方還是一整塊炭。Infinity：只有真的逃不掉的才是 */
  edge: number;
  /** 這張圖沒有裡面（碎的、只剩線的）：走到上限還沒逃的點不是炭，是貼在圖上 */
  hollow: boolean;
  /** 裡面的點最後繞著誰轉；沒有就 null */
  home: C | null;
  period: number;
  pull: number;
  /** 長回來：吸進家裡不超過這麼多步的地方才長好了 */
  grown: number;
}

/** measure 量出來的四個數，都是 0～1，剛好塞進一個 RGBA */
export type Mark = [
  /** 是不是炭（那一整塊） */
  body: number,
  /** 離邊緣多近，1 是貼著（取過對數） */
  near: number,
  /** 迎光多少，看起來才有厚度 */
  lit: number,
  /** 是不是火線 */
  line: number,
];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const FAR2 = K.bailout * K.bailout;
/** edge 大過這個就當作無限大（GLSL 沒有 Infinity 可以傳） */
export const SOLID = 1e6;
const LIFT = Math.log2(Math.log(K.bailout));

const encode = (d: number) => clamp(1 - Math.log2(1 + d / K.near) / K.span);
export const decode = (near: number) => (2 ** ((1 - near) * K.span) - 1) * K.near;

export function measure(px: number, py: number, s: Sheet, pixel: number): Mark {
  const map = s.c === null;
  const cx = map ? px : s.c!.x;
  const cy = map ? py : s.c!.y;
  let zx = map ? 0 : px;
  let zy = map ? 0 : py;
  let dx = map ? 0 : 1;
  let dy = 0;
  if (map) {
    const q = (cx - 0.25) ** 2 + cy * cy;
    if (q * (q + cx - 0.25) < 0.25 * cy * cy || (cx + 1) ** 2 + cy * cy < 0.0625) return [1, 1, 0.12, 0];
  }
  const fine = pixel * pixel;
  const wide = Math.max(K.line * (s.high / s.tall), pixel * 0.8);
  for (let n = 0; n < s.limit; n++) {
    const l = zx * zx + zy * zy;
    if (l > FAR2) {
      const log = Math.log(l) / 2;
      const nu = n - Math.log2(log) + LIFT;
      const slope = Math.sqrt(Math.max(dx * dx + dy * dy, 1e-30));
      const lit = facing(zx, zy, dx, dy);
      const over = 2 ** Math.min(nu - s.edge, 20);
      const reach = (Math.sqrt(l) * log) / slope;
      // 還沒裂開的那一塊：越裡面越暗，下一刀會切在哪裡已經看得出來
      if (over > 1) return [1, 1, lit * (0.12 + 0.6 * 2 ** (s.edge - nu)), 0];
      const d = reach * (1 - over);
      return [0, encode(d / s.high), lit, Math.exp(-((d / wide) ** 2))];
    }
    if (!map && s.home) {
      const ex = zx - s.home.x;
      const ey = zy - s.home.y;
      const e = ex * ex + ey * ey;
      if (e < K.trap * K.trap) {
        const steps = n + ((Math.log(Math.max(e, 1e-20)) / 2 - Math.log(K.trap)) / -Math.log(clamp(s.pull, 1e-3, 0.999))) * s.period;
        const ahead = (s.grown - steps) / (2 + s.grown * 0.12);
        if (ahead < 0) return [0, encode(K.bare), 0.4 + 0.35 * facing(ex, ey, dx, dy), Math.exp(-ahead * ahead * 6)];
        return [1, 1, facing(ex, ey, dx, dy) * (0.24 + 0.8 * Math.exp(-Math.max(steps, 0) / 24)), 0];
      }
    }
    const slope2 = dx * dx + dy * dy;
    // 一個像素裡擠了太多圈：還沒裂到這麼細就當它是炭，裂完了就是貼在圖上
    if (slope2 * fine > K.crowded * K.crowded) return s.edge < SOLID ? [1, 1, 0.12, 0] : [0, 1, 0.5, 1];
    const ndx = 2 * (zx * dx - zy * dy) + (map ? 1 : 0);
    dy = 2 * (zx * dy + zy * dx);
    dx = ndx;
    const next = zx * zx - zy * zy + cx;
    zy = 2 * zx * zy + cy;
    zx = next;
  }
  if (s.hollow && s.edge >= SOLID) return [0, 1, 0.5, 1];
  return [1, 1, 0.12, 0];
}

/** 等高線的法線朝不朝光：z ÷ z′ 的方向 */
function facing(zx: number, zy: number, dx: number, dy: number): number {
  const ux = zx * dx + zy * dy;
  const uy = zy * dx - zx * dy;
  return 0.5 + (0.5 * (ux * LIGHT.x + uy * LIGHT.y)) / Math.max(Math.hypot(ux, uy), 1e-20);
}

export interface Mood {
  /** 火還有多旺 0～1.2 */
  heat: number;
  /** 灰了多少 0～1 */
  ash: number;
}

/** 四個數 → 疊在紙上的一層（顏色已乘透明度）。flow 是火走到這裡的強弱，見 ember */
export function tint([body, near, lit, line]: Mark, { heat, ash }: Mood, flow: number, tall: number): [number, number, number, number] {
  const d = decode(near);
  const scorch = Math.exp(-d / K.scorch) * (1 - 0.45 * ash);
  const haze = Math.exp(-d / K.haze) * (1 - 0.3 * ash);
  const keep = [0, 1, 2].map((i) => (1 - haze * HAZE[i]) * (1 - scorch * SCORCH[i]));
  const out = keep.map((k, i) => PAPER[i] * (k - keep[2]));
  let alpha = 1 - keep[2];
  const over = (color: (i: number) => number, a: number) => {
    for (let i = 0; i < 3; i++) out[i] = out[i] * (1 - a) + color(i) * a;
    alpha = alpha * (1 - a) + a;
  };
  const crumb = smoothstep(K.char, K.char * 0.12, d) * (1 - body);
  over((i) => COAL[i] + (ASH_DARK[i] + (ASH_LIGHT[i] - ASH_DARK[i]) * smoothstep(0.3, 1, lit) - COAL[i]) * ash, crumb * (0.92 - 0.1 * ash));
  over((i) => COAL[i] + SHEEN[i] * lit, body);
  const hot = clamp(line * heat * flow);
  const warm = smoothstep(0.35, 1.25, heat * flow);
  over((i) => EMBER[i] + (FLAME[i] - EMBER[i]) * warm, hot);
  const glow = Math.exp((-d * tall) / 6) * heat * flow * 0.5 * (1 - body);
  for (let i = 0; i < 3; i++) out[i] = Math.min(out[i] + GLOW[i] * glow, 1);
  return [out[0], out[1], out[2], clamp(alpha)];
}

/** 紙邊淡掉，不然看得出是一塊方的。rim 是離這張圖的外框多遠，CSS px */
export const edgeFade = (rim: number) => smoothstep(0, 60, rim);

const fract = (v: number) => v - Math.floor(v);
function hash(x: number, y: number): number {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.1031);
  let c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}
export function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  let u = x - i;
  let v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
  const low = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return top + (low - top) * v;
}
/** 紙的邊緣在悶燒：亮的地方慢慢換位置。x、y 是 CSS px */
export function ember(x: number, y: number, time: number): number {
  const slow = noise(x * 0.021 + time * 0.23, y * 0.021 - time * 0.17);
  const fast = noise(x * 0.083 - time * 0.5, y * 0.083 + time * 0.9);
  return 0.3 + 1.15 * smoothstep(0.22, 0.8, slow) * (0.62 + 0.55 * fast);
}

/* ── 同樣的公式，GLSL ── */

const f = (v: number) => {
  const text = String(v);
  return /[.e]/.test(text) ? text : `${text}.0`;
};
const v3 = (c: RGB) => `vec3(${c.map(f).join(', ')})`;
/** 迴圈上限要寫死在著色器裡 */
export const MOST = 700;

export const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';

export const MEASURE_GLSL = `
precision highp float;
uniform vec2 size;      // 這張圖幾個像素
uniform bool map;
uniform vec2 seed;      // c
uniform vec2 center;
uniform float high;
uniform float tall;
uniform float limit;
uniform float edge;
uniform bool hollow;
uniform vec3 home;      // xy：家在哪，z：有沒有
uniform float period;
uniform float pull;
uniform float grown;

float encode(float d) { return clamp(1.0 - log2(1.0 + d / ${f(K.near)}) / ${f(K.span)}, 0.0, 1.0); }
float facing(vec2 z, vec2 d) {
  // 先縮到差不多大，不然手機上平方會爆掉
  vec2 e = d / max(max(abs(d.x), abs(d.y)), 1e-18);
  vec2 q = z / max(max(abs(z.x), abs(z.y)), 1e-18);
  vec2 u = vec2(dot(q, e), q.y * e.x - q.x * e.y);
  return 0.5 + 0.5 * dot(u, vec2(${f(LIGHT.x)}, ${f(LIGHT.y)})) / max(length(u), 1e-9);
}

vec4 measure(vec2 p, float pixel) {
  vec2 c = map ? p : seed;
  vec2 z = map ? vec2(0.0) : p;
  vec2 d = map ? vec2(0.0) : vec2(1.0, 0.0);
  float one = map ? 1.0 : 0.0;
  if (map) {
    float q = (c.x - 0.25) * (c.x - 0.25) + c.y * c.y;
    if (q * (q + c.x - 0.25) < 0.25 * c.y * c.y || (c.x + 1.0) * (c.x + 1.0) + c.y * c.y < 0.0625) return vec4(1.0, 1.0, 0.12, 0.0);
  }
  float wide = max(${f(K.line)} * (high / tall), pixel * 0.8);
  float most = ${f(K.crowded)} / pixel;
  for (int i = 0; i < ${MOST}; i++) {
    float n = float(i);
    if (n >= limit) break;
    float l = dot(z, z);
    if (l > ${f(FAR2)}) {
      float lg = log(l) * 0.5;
      float nu = n - log2(lg) + ${f(LIFT)};
      float lit = facing(z, d);
      float over = exp2(min(nu - edge, 20.0));
      if (over > 1.0) return vec4(1.0, 1.0, lit * (0.12 + 0.6 * exp2(edge - nu)), 0.0);
      float far = sqrt(l) * lg / max(length(d), 1e-15) * (1.0 - over);
      return vec4(0.0, encode(far / high), lit, exp(-(far / wide) * (far / wide)));
    }
    vec2 g = z - home.xy;
    float e = dot(g, g);
    if (home.z > 0.5 && e < ${f(K.trap * K.trap)}) {
      float steps = n + (log(max(e, 1e-20)) * 0.5 - ${f(Math.log(K.trap))}) / -log(clamp(pull, 1e-3, 0.999)) * period;
      float ahead = (grown - steps) / (2.0 + grown * 0.12);
      if (ahead < 0.0) return vec4(0.0, encode(${f(K.bare)}), 0.4 + 0.35 * facing(g, d), exp(-ahead * ahead * 6.0));
      return vec4(1.0, 1.0, facing(g, d) * (0.24 + 0.8 * exp(-max(steps, 0.0) / 24.0)), 0.0);
    }
    if (max(abs(d.x), abs(d.y)) > most) return edge < ${f(SOLID)} ? vec4(1.0, 1.0, 0.12, 0.0) : vec4(0.0, 1.0, 0.5, 1.0);
    d = 2.0 * vec2(z.x * d.x - z.y * d.y, z.x * d.y + z.y * d.x) + vec2(one, 0.0);
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
  }
  if (hollow && edge >= ${f(SOLID)}) return vec4(0.0, 1.0, 0.5, 1.0);
  return vec4(1.0, 1.0, 0.12, 0.0);
}

void main() {
  float pixel = high / size.y;
  gl_FragColor = measure(center + (gl_FragCoord.xy - size * 0.5) * pixel, pixel);
}`;

export const TINT_GLSL = `
precision highp float;
uniform vec2 screen;    // canvas 幾個像素
uniform float dpr;
uniform float time;
uniform sampler2D sheets[2];
uniform vec4 boxes[2];  // 每張圖在 canvas 上的位置，CSS px：左、上、寬、高
uniform vec2 moods[2];  // heat、ash
uniform vec3 spark;     // 火柴頭：x、y（CSS px）、多亮

float smooth3(float a, float b, float v) { float t = clamp((v - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float decode(float near) { return (exp2((1.0 - near) * ${f(K.span)}) - 1.0) * ${f(K.near)}; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float ember(vec2 p) {
  float slow = noise(p * 0.021 + vec2(0.23, -0.17) * time);
  float fast = noise(p * 0.083 + vec2(-0.5, 0.9) * time);
  return 0.3 + 1.15 * smooth3(0.22, 0.8, slow) * (0.62 + 0.55 * fast);
}

vec4 tint(vec4 m, vec2 mood, float flow, float tall) {
  float heat = mood.x, ash = mood.y, body = m.x, lit = m.z;
  float d = decode(m.y);
  float scorch = exp(-d / ${f(K.scorch)}) * (1.0 - 0.45 * ash);
  float haze = exp(-d / ${f(K.haze)}) * (1.0 - 0.3 * ash);
  vec3 keep = (1.0 - haze * ${v3(HAZE)}) * (1.0 - scorch * ${v3(SCORCH)});
  vec4 o = vec4(${v3(PAPER)} * (keep - keep.b), 1.0 - keep.b);
  float crumb = smooth3(${f(K.char)}, ${f(K.char * 0.12)}, d) * (1.0 - body) * (0.92 - 0.1 * ash);
  vec3 flake = mix(${v3(COAL)}, mix(${v3(ASH_DARK)}, ${v3(ASH_LIGHT)}, smooth3(0.3, 1.0, lit)), ash);
  o = mix(o, vec4(flake, 1.0), crumb);
  o = mix(o, vec4(${v3(COAL)} + ${v3(SHEEN)} * lit, 1.0), body);
  float hot = clamp(m.w * heat * flow, 0.0, 1.0);
  o = mix(o, vec4(mix(${v3(EMBER)}, ${v3(FLAME)}, smooth3(0.35, 1.25, heat * flow)), 1.0), hot);
  o.rgb += ${v3(GLOW)} * exp(-d * tall / 6.0) * heat * flow * 0.5 * (1.0 - body);
  return clamp(o, 0.0, 1.0);
}

vec4 lay(sampler2D sheet, vec4 box, vec2 mood, vec2 at) {
  vec2 uv = (at - box.xy) / box.zw;
  // 鋪到紙邊要淡掉，不然看得出是一塊方的
  vec2 rim = min(uv, 1.0 - uv) * box.zw;
  float inside = smooth3(0.0, 60.0, min(rim.x, rim.y));
  if (inside <= 0.0) return vec4(0.0);
  vec4 m = texture2D(sheet, vec2(uv.x, 1.0 - uv.y));
  float near = spark.z * exp(-dot(at - spark.xy, at - spark.xy) / 5200.0);
  return tint(m, vec2(max(mood.x, near), mood.y * (1.0 - min(near, 1.0))), ember(at), box.w) * inside;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, screen.y - gl_FragCoord.y) / dpr;
  vec4 a = lay(sheets[0], boxes[0], moods[0], at);
  vec4 b = lay(sheets[1], boxes[1], moods[1], at);
  gl_FragColor = b + a * (1.0 - b.a);
}`;
