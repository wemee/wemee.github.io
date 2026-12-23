/**
 * 夜空的畫法（WebGL2）。順序：
 *   1. 光尾與星點，加法混色畫進半浮點的畫布——橘＋藍＝白、一百色＝白，都是真的加出來的
 *   2. 光暈：縮小、放大，疊回去
 *   3. 合成：天空的底色、銀河、赤道座標格線（被手的重力透鏡彎過）、色調映射
 *   4. 星表裡的每一顆星，用點透鏡公式算出兩個像
 *
 * 光尾不是殘影，是每一幀從 night.history 重畫，所以鏡頭怎麼動、時間往回倒都不會糊。
 */
import { COLUMNS, MAX_BODIES, type Night } from './Night';
import { spectrum } from './spectrum';
import { STAR_COUNT, decodeStars } from './starCatalog';

export interface Camera {
  /** 世界座標的 (x, y) 對到畫面的 (cx, cy)；scale 是一單位幾個 CSS px */
  x: number;
  y: number;
  cx: number;
  cy: number;
  scale: number;
  /** 直的螢幕把 8 字立起來 */
  upright: boolean;
}

export interface Frame {
  camera: Camera;
  /** 畫第幾格的樣子，可以是小數 */
  head: number;
  /** 光尾幾格長 */
  trail: number;
  /** 尾巴暗得多快。4 是拖著光尾，1 是一整張長時間曝光 */
  fade: number;
  /** 0 疊在一起 ～ 1 完全散開：一百個宇宙散開後，每一份要曝光久一點才看得到 */
  open: number;
  /** 天空轉到幾弧度 */
  sky: number;
  /** 天北極在畫面的哪裡（CSS px） */
  pole: [number, number];
  /** 手：畫面位置與愛因斯坦環半徑（CSS px） */
  lens: [number, number, number];
  /** 0～1，整體曝光（開場、倒帶時調暗） */
  light: number;
  time: number;
}

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/** 讀 history 與換成畫面座標，光尾和星點共用 */
const WORLD = `
uniform sampler2D uPos;
uniform float uHead, uOldest, uDpr;
uniform float uBirth[${MAX_BODIES}];
uniform float uGlow[${MAX_BODIES}];  // 重的亮，輕的暗
uniform vec2 uRes;
uniform vec4 uCam;   // x, y, scale, upright
uniform vec2 uCentre;
uniform vec3 uHue[100];
uniform int uBodies;
uniform ivec4 uStore;  // 一共幾次、每格幾次、每個宇宙幾列、幾個宇宙
vec2 fetch(int k, int row) {
  k %= uStore.x;
  return texelFetch(uPos, ivec2(k % ${COLUMNS}, (k / ${COLUMNS}) * uStore.z * uStore.w + row), 0).xy;
}
/** 畫面位置；dir 是當下往哪走，兩段光尾的接縫靠它對齊 */
vec2 screen(float t, int u, int i, out vec2 dir) {
  float grain = float(uStore.y), first = max(uOldest, uBirth[i]);
  t = clamp(t, first, uHead) * grain;
  int row = u * uStore.z + i, lo = int(first * grain), hi = int(ceil(uHead) * grain);
  int k = int(floor(t));
  float f = t - floor(t);
  // Catmull–Rom：靠近時轉彎很急，直線相連會看到折角
  vec2 a = fetch(max(k - 1, lo), row), b = fetch(k, row), c = fetch(min(k + 1, hi), row), d = fetch(min(k + 2, hi), row);
  vec2 k1 = c - a, k2 = 2.0 * a - 5.0 * b + 4.0 * c - d, k3 = 3.0 * b - a - 3.0 * c + d;
  vec2 p = 0.5 * (2.0 * b + f * (k1 + f * (k2 + f * k3))) - uCam.xy;
  dir = k1 + f * (2.0 * k2 + f * 3.0 * k3);
  if (uCam.w > 0.5) { p = vec2(-p.y, p.x); dir = vec2(-dir.y, dir.x); }
  dir.y = -dir.y;
  return uCentre + vec2(p.x, -p.y) * uCam.z;
}
vec4 clip(vec2 px) { return vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0) * vec4(1.0, -1.0, 1.0, 1.0); }
const vec2 QUAD[6] = vec2[6](vec2(0,-1), vec2(1,-1), vec2(0,1), vec2(0,1), vec2(1,-1), vec2(1,1));
`;

const TRAIL_VS = `${HEAD}${WORLD}
uniform float uTrail, uFade, uGain;
uniform int uSegments;
out vec3 vColor;
out float vAcross;
void main() {
  int body = gl_InstanceID / uSegments;
  int k = gl_InstanceID % uSegments;
  int u = body / uBodies, i = body % uBodies;
  vec2 q = QUAD[gl_VertexID];
  // 靠近星星的地方切細一點，尾巴暗，粗一點看不出來
  float n = float(uSegments), bend = 1.0 + uFade / 8.0;
  float t0 = uTrail * pow(float(k) / n, bend), t1 = uTrail * pow(float(k + 1) / n, bend);
  vec2 da, db;
  vec2 a = screen(uHead - t0, u, i, da), b = screen(uHead - t1, u, i, db);
  float len = length(b - a);
  float age = mix(t0, t1, q.x) / uTrail;
  // 跟底片一樣：走得慢的地方曝光久，比較亮
  float slow = clamp(pow(4.5 * (t1 - t0) / max(len, 0.001), 0.7), 0.4, 1.7);
  float width = mix(4.6, 1.6, sqrt(age));
  vec2 d = q.x < 0.5 ? da : db;
  vec2 side = dot(d, d) > 1e-12 && len > 1e-4 ? normalize(vec2(-d.y, d.x)) : vec2(0.0);
  vAcross = q.y * 2.4;
  vColor = uHue[u] * uGain * uGlow[i] * slow * (exp(-uFade * age) + 1.6 * exp(-22.0 * age)) * (1.0 - age);
  gl_Position = clip(mix(a, b, q.x) + side * q.y * width);
}`;

const TRAIL_FS = `${HEAD}
in vec3 vColor; in float vAcross; out vec4 o;
void main() { o = vec4(vColor * exp(-vAcross * vAcross), 1.0); }`;

const STAR_VS = `${HEAD}${WORLD}
uniform float uGain, uSize, uWhite;
uniform int uStep;
out vec3 vColor; out vec2 vPx;
void main() {
  int u = (gl_InstanceID / uBodies) * uStep, i = gl_InstanceID % uBodies;
  vec2 q = vec2(QUAD[gl_VertexID].x * 2.0 - 1.0, QUAD[gl_VertexID].y);
  vPx = q * uSize;
  float small = sqrt(min(uGlow[i], 1.0));
  float born = smoothstep(0.0, 12.0, uHead - uBirth[i] + (uBirth[i] < 0.5 ? 12.0 : 0.0));
  vColor = mix(uHue[u], vec3(1.0), uWhite) * uGain * uGlow[i] * born;
  vec2 dir;
  gl_Position = clip(screen(uHead, u, i, dir) + vPx * small);
}`;

/** 點擴散函數：核心、大氣散開的暈、副鏡支架的四道芒 */
const STAR_FS = `${HEAD}
uniform float uSize, uSpikes;
in vec3 vColor; in vec2 vPx; out vec4 o;
void main() {
  float r = length(vPx);
  float edge = smoothstep(uSize, uSize * 0.55, r);
  float light = 9.0 * exp(-r * r / 7.0) + 0.55 / (1.0 + r * r / 26.0) * edge;
  vec2 d = abs(vec2(vPx.x + vPx.y, vPx.x - vPx.y)) * 0.7071;
  float spike = exp(-d.x * 1.3) / (1.0 + d.y * d.y / 90.0) + exp(-d.y * 1.3) / (1.0 + d.x * d.x / 90.0);
  o = vec4(vColor * (light + spike * uSpikes * edge), 1.0);
}`;

const FULL_VS = `${HEAD}
out vec2 uv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const DOWN_FS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uTexel; in vec2 uv; out vec4 o;
void main() {
  vec4 s = texture(uTex, uv) * 4.0;
  s += texture(uTex, uv + uTexel * vec2(1, 1)) + texture(uTex, uv + uTexel * vec2(-1, 1));
  s += texture(uTex, uv + uTexel * vec2(1, -1)) + texture(uTex, uv + uTexel * vec2(-1, -1));
  o = min(s / 8.0, vec4(60.0));
}`;

const UP_FS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uTexel; in vec2 uv; out vec4 o;
void main() {
  vec4 s = vec4(0.0);
  s += texture(uTex, uv + uTexel * vec2(-2, 0)) + texture(uTex, uv + uTexel * vec2(2, 0));
  s += texture(uTex, uv + uTexel * vec2(0, -2)) + texture(uTex, uv + uTexel * vec2(0, 2));
  s += 2.0 * (texture(uTex, uv + uTexel * vec2(-1, 1)) + texture(uTex, uv + uTexel * vec2(1, 1)));
  s += 2.0 * (texture(uTex, uv + uTexel * vec2(-1, -1)) + texture(uTex, uv + uTexel * vec2(1, -1)));
  o = s / 12.0;
}`;

/** 銀河只算一次，存成一張以北極為中心的圖，合成時轉著貼 */
const MILKY_FS = `${HEAD}
in vec2 uv; out vec4 o;
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
void main() {
  vec2 p = (uv * 2.0 - 1.0) * radians(110.0);
  float polar = length(p), ra = atan(p.y, p.x);
  vec3 dir = vec3(sin(polar) * cos(ra), sin(polar) * sin(ra), cos(polar));
  // 銀河北極：赤經 192.86°、赤緯 27.13°（J2000）
  vec3 pole = vec3(cos(radians(27.13)) * cos(radians(192.86)), cos(radians(27.13)) * sin(radians(192.86)), sin(radians(27.13)));
  float b = dot(dir, pole);
  float cloud = fbm(dir * 5.0), dust = fbm(dir * 11.0 + 3.0);
  float band = exp(-b * b / 0.022) * (0.35 + 1.1 * cloud) + 0.35 * exp(-b * b / 0.12) * cloud;
  band *= 1.0 - 0.75 * smoothstep(0.42, 0.62, dust) * exp(-b * b / 0.006);
  o = vec4(vec3(band), 1.0);
}`;

const SKY_FS = `${HEAD}
uniform sampler2D uScene, uBloom, uMilky;
uniform vec2 uRes, uPole;
uniform vec3 uLens;
uniform float uSky, uLight, uTime, uDpr, uField;
in vec2 uv; out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float mesh(float r, float a, float dr, float da, float gauge) {
  float circle = abs(fract(r / dr + 0.5) - 0.5) * dr / gauge;
  float spoke = r * abs(sin((fract(a / da + 0.5) - 0.5) * da)) / gauge;
  return max(1.0 - smoothstep(0.3, 1.2, circle), 1.0 - smoothstep(0.3, 1.2, spoke));
}
void main() {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * uRes;
  // 點透鏡：這個方向的光，其實是從哪裡來的
  vec2 h = px - uLens.xy;
  float r2 = dot(h, h) + 1.0, ring = uLens.z;
  vec2 src = px - h * ring * ring / r2;
  float r = sqrt(r2);
  float hole = ring > 1.0 ? smoothstep(ring * 0.4, ring, r) : 1.0;

  float low = clamp(px.y / uRes.y, 0.0, 1.0);
  vec3 c = mix(vec3(0.0008, 0.0018, 0.0042), vec3(0.0018, 0.0068, 0.0092), low * low);
  c += vec3(0.0004, 0.0052, 0.0036) * smoothstep(0.4, 0.95, low);                   // 氣輝，偏綠
  c += vec3(0.085, 0.031, 0.007) * exp(-pow((1.0 - low) * 5.6, 1.2)) * (0.3 + 0.9 * smoothstep(0.1, 0.95, uv.x)); // 山下的光害

  vec2 d = src - uPole;
  float polar = length(d) / uField;                                                 // 離北極幾弧度
  float turn = atan(-d.y, d.x) - uSky;
  vec2 m = vec2(cos(turn), sin(turn)) * polar / radians(110.0);
  float milky = texture(uMilky, m * 0.5 + 0.5).r;
  c += milky * milky * vec3(0.0125, 0.0145, 0.0185) * hole * (1.0 - 0.45 * low);

  // 赤道座標格線：赤緯每 10°、赤經每 2 小時。線寬用畫面的 px 算，被透鏡拉開也不會變粗
  float gauge = max(max(length(dFdx(src)), length(dFdy(src))), 0.0001);
  float ten = radians(10.0) * uField, rp = length(d);
  float major = mesh(rp, turn, ten, radians(30.0), gauge) * step(ten * 0.5, rp) * step(ten * 0.99, rp + ten * 0.02);
  // 手的附近把格線加密，才看得出重力把它拉成什麼樣子
  float near = ring > 1.0 ? exp(-r2 / (ring * 190.0 + ring * ring * 3.0)) * smoothstep(0.0, 40.0, ring) : 0.0;
  float fine = near > 0.01 ? mesh(rp, turn, ten / 4.0, radians(30.0) / exp2(floor(log2(max(rp / ten, 0.5)) + 2.5)), gauge) : 0.0;
  c += (major * 0.62 + fine * near * 1.5) * vec3(0.0085, 0.0135, 0.0155) * hole;

  c *= mix(0.05, 1.0, hole);
  if (ring > 1.0) {
    float w = (r - ring) / 1.3;
    c += (exp(-w * w) * 0.42 + 0.07 * exp(-abs(r - ring) / (ring * 0.16))) * vec3(1.0, 0.88, 0.66);
  }

  c += texture(uScene, uv).rgb + texture(uBloom, uv).rgb * 0.085;
  c = 1.0 - exp(-c * 1.35);
  c = pow(c, vec3(1.0 / 2.2)) * uLight;
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.018;                 // 底片顆粒，順便蓋掉漸層的色階
  o = vec4(c, 1.0);
}`;

const CATALOG_VS = `${HEAD}
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aLook;
uniform vec2 uRes, uPole;
uniform vec3 uLens;
uniform float uSky, uDpr, uField, uTime, uLight, uImage;
out vec3 vColor; out float vCore;
void main() {
  float ra = radians(aPos.x * 360.0) + uSky;
  float dec = aPos.y * 180.0 - 90.0;
  float mag = aLook.x * 255.0 / 30.0 - 1.5, bv = aLook.y * 255.0 / 100.0 - 0.4;
  vec2 p = uPole + vec2(cos(ra), -sin(ra)) * radians(90.0 - dec) * uField;
  // 點透鏡有兩個像：θ± = (β ± √(β² + 4θ²)) / 2
  vec2 h = p - uLens.xy;
  float beta = max(length(h), 0.5), root = sqrt(beta * beta + 4.0 * uLens.z * uLens.z);
  float theta = 0.5 * (beta + uImage * root);
  float ratio = uLens.z / max(abs(theta), 0.5);
  float bright = min(1.0 / abs(1.0 - ratio * ratio * ratio * ratio), 6.0);
  p = uLens.xy + h / beta * theta;
  if (uImage < 0.0 && (uLens.z < 1.0 || bright < 0.02)) { gl_Position = vec4(2.0); return; }
  float flux = pow(10.0, -0.4 * (mag - 3.2)) * bright;
  float low = p.y / uRes.y;
  float twinkle = 1.0 + (0.12 + 0.35 * low * low) * sin(uTime * (3.0 + fract(aPos.x * 917.0) * 5.0) + aPos.y * 900.0);
  float size = clamp(1.5 + 1.15 * pow(flux, 0.42), 1.5, 7.0);
  vec3 tint = mix(vec3(0.66, 0.79, 1.0), vec3(1.0, 0.72, 0.46), clamp((bv + 0.1) / 1.7, 0.0, 1.0));
  tint = mix(tint, vec3(1.0, 0.97, 0.92), 0.35);
  vColor = tint * clamp(0.62 * pow(flux, 0.34), 0.14, 1.0) * twinkle * uLight * (1.0 - 0.55 * smoothstep(0.55, 1.0, low));
  gl_PointSize = size * uDpr * 2.0;
  vCore = size;
  gl_Position = vec4(p / uRes * 2.0 - 1.0, 0.0, 1.0) * vec4(1.0, -1.0, 1.0, 1.0);
}`;

const CATALOG_FS = `${HEAD}
in vec3 vColor; in float vCore; out vec4 o;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  o = vec4(vColor * exp(-r * r * 5.5) * smoothstep(1.0, 0.7, r), 1.0);
}`;

type Program = { use(): void; at(name: string): WebGLUniformLocation | null };
type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };

const BLOOM_LEVELS = 6;
/** 光尾越長切越多段，不然繞得緊的地方會變多邊形 */
const clampSegments = (trail: number) => Math.min(3600, Math.max(900, trail * 2.8));

export class Renderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly programs: Record<'trail' | 'star' | 'down' | 'up' | 'sky' | 'catalog', Program>;
  private readonly half: boolean;
  private readonly catalog: WebGLVertexArrayObject;
  private readonly empty: WebGLVertexArrayObject;
  private readonly milky: Target;
  private scene?: Target;
  private bloom: Target[] = [];
  private positions?: WebGLTexture;
  private night?: Night;
  private uploaded = 0;
  private hues = new Float32Array(300);

  /** 拿不到 WebGL2 就回 null，讓頁面改用簡單的畫法 */
  static create(canvas: HTMLCanvasElement): Renderer | null {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    return gl && new Renderer(gl);
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.half = !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));
    this.programs = {
      trail: this.program(TRAIL_VS, TRAIL_FS),
      star: this.program(STAR_VS, STAR_FS),
      down: this.program(FULL_VS, DOWN_FS),
      up: this.program(FULL_VS, UP_FS),
      sky: this.program(FULL_VS, SKY_FS),
      catalog: this.program(CATALOG_VS, CATALOG_FS),
    };
    this.empty = gl.createVertexArray()!;
    this.catalog = gl.createVertexArray()!;
    gl.bindVertexArray(this.catalog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, decodeStars(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, true, 6, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, true, 6, 4);

    this.milky = this.target(768, 768);
    gl.bindVertexArray(this.empty);
    this.into(this.milky);
    this.program(FULL_VS, MILKY_FS).use();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  resize(): void {
    const { width, height } = this.gl.canvas;
    this.free([this.scene, ...this.bloom]);
    this.scene = this.target(width, height);
    this.bloom = Array.from({ length: BLOOM_LEVELS }, (_, i) =>
      this.target(Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))),
    );
  }

  /** 換一個晚上：重新配置位置的貼圖 */
  load(night: Night): void {
    const { gl } = this;
    if (this.positions) gl.deleteTexture(this.positions);
    this.positions = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.positions);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, COLUMNS, night.copies * night.slots * (night.samples / COLUMNS));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.night = night;
    this.uploaded = night.oldest - 1;
    this.hues.set(spectrum(night.copies).flat());
  }

  private sync(night: Night): void {
    const { gl } = this;
    const { grain, samples, history } = night;
    const rows = night.copies * night.slots;
    gl.bindTexture(gl.TEXTURE_2D, this.positions!);
    // 丟星星會改寫目前這一格，所以每次都從上一格重傳
    for (let k = Math.max(this.uploaded, night.oldest) * grain; k <= night.tick * grain; k++) {
      const at = k % samples;
      const block = Math.floor(at / COLUMNS);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, at % COLUMNS, block * rows, 1, rows, gl.RG, gl.FLOAT, history, at * rows * 2);
    }
    this.uploaded = night.tick;
  }

  draw(frame: Frame): void {
    const { gl, night, scene, programs: p } = this;
    if (!night || !scene) return;
    const canvas = gl.canvas as HTMLCanvasElement;
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    const dpr = canvas.width / width;
    gl.activeTexture(gl.TEXTURE0);
    this.sync(night);

    // 1. 光
    gl.bindVertexArray(this.empty);
    this.into(scene);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const { camera: cam } = frame;
    const { m } = night.universes[0];
    const glow = Array.from({ length: MAX_BODIES }, (_, i) => Math.min(Math.max((m[i] ?? 1) ** 0.3, 0.2), 1.35));
    const world = (program: Program) => {
      program.use();
      gl.uniform1i(program.at('uPos'), 0);
      gl.uniform1f(program.at('uHead'), frame.head);
      gl.uniform1f(program.at('uOldest'), night.oldest);
      gl.uniform1fv(program.at('uBirth'), Array.from({ length: MAX_BODIES }, (_, i) => night.births[i] ?? 0));
      gl.uniform1fv(program.at('uGlow'), glow);
      gl.uniform2f(program.at('uRes'), width, height);
      gl.uniform4f(program.at('uCam'), cam.x, cam.y, cam.scale, cam.upright ? 1 : 0);
      gl.uniform2f(program.at('uCentre'), cam.cx, cam.cy);
      gl.uniform3fv(program.at('uHue'), this.hues);
      gl.uniform1i(program.at('uBodies'), night.count);
      gl.uniform4i(program.at('uStore'), night.samples, night.grain, night.slots, night.copies);
    };
    const { copies, count } = night;
    // 疊在一起時總亮度固定；散開之後每一份各自要看得見
    const each = copies <= 2 ? 1 : (1 / copies) * (1 - frame.open) + 0.07 * frame.open;
    const segments = copies <= 2 ? Math.round(clampSegments(frame.trail)) : Math.round(Math.min(520, (width < 900 ? 96000 : 160000) / (copies * count)));
    world(p.trail);
    gl.uniform1f(p.trail.at('uTrail'), frame.trail);
    gl.uniform1f(p.trail.at('uFade'), frame.fade);
    gl.uniform1f(p.trail.at('uGain'), 1.5 * each);
    gl.uniform1i(p.trail.at('uSegments'), segments);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, copies * count * segments);

    world(p.star);
    const stars = (universes: number, step: number, size: number, gain: number, spikes: number, white = 0) => {
      gl.uniform1i(p.star.at('uStep'), step);
      gl.uniform1f(p.star.at('uSize'), size);
      gl.uniform1f(p.star.at('uGain'), gain);
      gl.uniform1f(p.star.at('uSpikes'), spikes);
      gl.uniform1f(p.star.at('uWhite'), white);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, universes * count);
    };
    if (copies <= 2) stars(copies, 1, 78, 1, 0.9);
    else {
      stars(copies, 1, 13, each * 1.3, 0);
      // 芒刺只畫頭尾兩個宇宙，散開就收掉，不然三百顆都有刺會糊成一團
      if (frame.open < 1) stars(2, copies - 1, 78, 0.55 * (1 - frame.open) ** 2, 0.9, 1);
    }
    gl.disable(gl.BLEND);

    // 2. 光暈
    p.down.use();
    gl.uniform1i(p.down.at('uTex'), 0);
    let from = scene;
    for (const level of this.bloom) {
      this.into(level);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      gl.uniform2f(p.down.at('uTexel'), 1 / from.w, 1 / from.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      from = level;
    }
    p.up.use();
    gl.uniform1i(p.up.at('uTex'), 0);
    gl.enable(gl.BLEND);
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      this.into(this.bloom[i - 1]);
      gl.bindTexture(gl.TEXTURE_2D, this.bloom[i].tex);
      gl.uniform2f(p.up.at('uTexel'), 1 / this.bloom[i].w, 1 / this.bloom[i].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);

    // 3. 天空
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    // 從北極到最遠的角落是 80°
    const [poleX, poleY] = frame.pole;
    const reach = Math.hypot(Math.max(poleX, width - poleX), Math.max(poleY, height - poleY));
    const sky = (program: Program) => {
      program.use();
      gl.uniform2f(program.at('uRes'), width, height);
      gl.uniform2f(program.at('uPole'), poleX, poleY);
      gl.uniform3f(program.at('uLens'), ...frame.lens);
      gl.uniform1f(program.at('uSky'), frame.sky);
      gl.uniform1f(program.at('uLight'), frame.light);
      gl.uniform1f(program.at('uTime'), frame.time);
      gl.uniform1f(program.at('uDpr'), dpr);
      gl.uniform1f(program.at('uField'), reach / ((80 * Math.PI) / 180));
    };
    sky(p.sky);
    const units: [string, WebGLTexture][] = [
      ['uScene', scene.tex],
      ['uBloom', this.bloom[0].tex],
      ['uMilky', this.milky.tex],
    ];
    units.forEach(([name, tex], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(p.sky.at(name), unit);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 4. 星表
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    gl.bindVertexArray(this.catalog);
    sky(p.catalog);
    for (const image of frame.lens[2] > 1 ? [1, -1] : [1]) {
      gl.uniform1f(p.catalog.at('uImage'), image);
      gl.drawArrays(gl.POINTS, 0, STAR_COUNT);
    }
    gl.disable(gl.BLEND);
  }

  private program(vertex: string, fragment: string): Program {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s));
      throw new Error(`著色器編不過：${gl.getProgramInfoLog(program)}\n${logs.join('\n')}`);
    }
    const found = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(program),
      at: (name) => {
        if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name));
        return found.get(name)!;
      },
    };
  }

  private target(w: number, h: number): Target {
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.half ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }

  private into(target: Target): void {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, target.fbo);
    this.gl.viewport(0, 0, target.w, target.h);
  }

  private free(targets: (Target | undefined)[]): void {
    for (const t of targets) {
      if (!t) continue;
      this.gl.deleteTexture(t.tex);
      this.gl.deleteFramebuffer(t.fbo);
    }
  }
}
