/**
 * 紅土和水，全部用一支 WebGL2 shader 畫：土面、切開的土壁、影子、沿著水道流的水。
 * 每塊地兩張小貼圖（一格一個像素）：挖到哪、離水源幾步。幾步是連續內插的，水才會真的順著路流。
 */
import type { Flow } from './maze';

type RGB = readonly [number, number, number];

export interface Soil {
  /** 土面、溝底、土壁 */
  top: RGB;
  floor: RGB;
  face: RGB;
  /** 還在名單上的格子，溝底的顏色 */
  fresh: RGB;
  /** 六個色階，由近到遠 */
  water: readonly [RGB, RGB, RGB, RGB, RGB, RGB];
  foam: RGB;
  /** 刻在土上的字：乾的時候、進水之後 */
  ink: RGB;
  letter: RGB;
  /** 土的粗糙程度 0～1 */
  grain: number;
}

export interface Camera {
  s: number;
  x: number;
  y: number;
}

/** 一塊地在畫面上需要的資料 */
export class Patch {
  /** 每格四個數：挖開的時間、東邊與南邊牆的開關時間（正開負關，0 沒開過）、名單標記 */
  cell = new Float32Array(0);
  /** 每格四個數：離水源幾步、水從哪來、（舊水的）幾步、從哪來 */
  flow = new Float32Array(0);
  w = 0;
  h = 0;
  /** 水頭走到第幾步 */
  front = 0;
  /** 舊的水還在不在（換地方倒水時，新水會蓋過舊水） */
  old = 0;
  /** 沒被牆圍住的坑也可能存在（遞迴分割挖到一半時） */
  pit = false;
  dirty = true;
  tex: [WebGLTexture, WebGLTexture] | null = null;

  reset(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.cell = new Float32Array(w * h * 4);
    this.flow = new Float32Array(w * h * 4).fill(-1);
    this.front = 0;
    this.old = 0;
    this.dirty = true;
  }

  setFlow(flow: Flow | null, keepOld = false) {
    const f = this.flow;
    for (let c = 0; c < this.w * this.h; c++) {
      const i = c * 4;
      f[i + 2] = keepOld ? f[i] : -1;
      f[i + 3] = keepOld ? f[i + 1] : 0;
      f[i] = flow ? flow.dist[c] : -1;
      f[i + 1] = flow ? flow.from[c] : 0;
    }
    this.old = keepOld ? 1 : 0;
    this.dirty = true;
  }
}

const VERTEX = `#version 300 es
uniform vec4 uRect; uniform vec2 uView;
out vec2 vPix;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vPix = uRect.xy + q * uRect.zw;
  gl_Position = vec4(vPix / uView * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vPix; out vec4 outColor;
uniform sampler2D uCell, uFlow;
uniform vec4 uRect; uniform vec2 uGrid; uniform vec3 uCam; uniform vec2 uFade;
uniform float uNow, uDrift, uFront, uOld, uReach, uGrain, uDpr, uBury; uniform bool uPit;
uniform int uMode;  // 0 整片土、1 迷宮、2 刻在土上的字
uniform vec3 uTop, uFloor, uFace, uFresh, uFoam, uInk, uLetter, uWater[6];

const float BORE = .335;  // 水道半寬（一格是 1）
const float WALL = .22;   // 看得到的土壁有多高
const float LEVEL = .5;   // 水滿的時候淹到土壁的幾成

float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}

// 顆粒跟著鏡頭放大，但永遠保持差不多的細緻度，不會糊成一片
float grains(vec2 q, float freq) {
  float z = log2(max(uCam.x, .01)), k = floor(z);
  float f = freq * exp2(k);
  q = mat2(.8, .6, -.6, .8) * q;  // 轉個角度，格狀的雜訊才不會像布紋
  return mix(noise(q * f), noise(q * f * 2. + 7.), z - k);
}
vec3 earth(vec2 pix) {
  vec2 q = (pix / uDpr - uCam.yz) / uCam.x;
  float big = noise(q * .006) * .6 + noise(q * .017 + 3.) * .4;
  float mid = grains(q, .11), fine = grains(q + 50., .75);
  float stone = smoothstep(.93, .97, grains(q + 200., .21));
  vec3 c = uTop * (1. + uGrain * ((big - .5) * .13 + (mid - .5) * .05 + (fine - .5) * .13));
  c = mix(c, uTop * 1.16, stone * uGrain * .5);
  return mix(c, uTop, smoothstep(uFade.x, uFade.y, pix.y));
}

float grow(float t) { float k = clamp((uNow - t) / .22, 0., 1.); k = 1. - k; return 1. - k * k * k; }
float gate(float t) { return t == 0. ? 0. : t > 0. ? grow(t) : 1. - grow(-t); }
float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
vec4 at(ivec2 c) {
  return any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, ivec2(uGrid))) ? vec4(0) : texelFetch(uCell, c, 0);
}

// 離水道邊緣多遠：負的在水道裡，正的在土裡
float bank(vec2 p) {
  if (uMode == 2) return (.5 - texture(uCell, p / uGrid).r) * uReach;
  ivec2 c = ivec2(floor(p));
  vec4 me = at(c);
  if (me.x == 0.) return .3;
  vec2 f = fract(p) - .5;
  float a = BORE * grow(me.x);
  float e = gate(me.y), s = gate(me.z), w = gate(at(c - ivec2(1, 0)).y), n = gate(at(c - ivec2(0, 1)).z);
  float r = min(.15, a);
  float d = box(f, vec2(a - r)) - r;
  float L;
  L = mix(a, .62, e); d = min(d, box(f - vec2(L * .5, 0), vec2(L * .5, a)));
  L = mix(a, .62, w); d = min(d, box(f + vec2(L * .5, 0), vec2(L * .5, a)));
  L = mix(a, .62, s); d = min(d, box(f - vec2(0, L * .5), vec2(a, L * .5)));
  L = mix(a, .62, n); d = min(d, box(f + vec2(0, L * .5), vec2(a, L * .5)));
  if (uPit) {
    ivec2 q = ivec2(f.x > 0. ? 1 : -1, f.y > 0. ? 1 : -1);
    float h = gate(at(c + ivec2(min(q.x, 0), q.y)).y), v = gate(at(c + ivec2(q.x, min(q.y, 0))).z);
    float all = min(min(q.x > 0 ? e : w, q.y > 0 ? s : n), min(h, v));
    d = min(d, mix(.2, -BORE, all));
  }
  return d;
}

// 這個位置離水源幾步（沿著路、連續的）；x 步數，y 離水道中線多遠，z 是不是直的一段
vec3 along(vec2 f, float d, int from) {
  vec2 s = vec2(f.x > 0. ? (from == 2 ? -1. : 1.) : (from == 8 ? -1. : 1.), f.y > 0. ? (from == 4 ? -1. : 1.) : (from == 1 ? -1. : 1.));
  vec2 a = abs(f);
  float k = smoothstep(-.12, .12, a.x - a.y);
  return vec3(d + mix(s.y * a.y, s.x * a.x, k), mix(f.x, f.y, k), abs(2. * k - 1.));
}
// 這個位置的水往哪邊流（單位向量）。整格都要連續，不然光網會裂成菱形
vec2 stream(vec2 f, ivec2 c, vec4 me, int from) {
  vec2 up = from == 1 ? vec2(0, -1) : from == 2 ? vec2(1, 0) : from == 4 ? vec2(0, 1) : from == 8 ? vec2(-1, 0) : vec2(0);
  vec2 open = vec2(gate(f.x > 0. ? me.y : at(c - ivec2(1, 0)).y), gate(f.y > 0. ? me.z : at(c - ivec2(0, 1)).z));
  vec2 way = vec2(f.x * up.x > 0. ? -1. : 1., f.y * up.y > 0. ? -1. : 1.);
  vec2 go = f * way * open * (1. - smoothstep(.3, .5, abs(f.yx)));
  float heart = 1. - smoothstep(.3, .5, max(abs(f.x), abs(f.y)));  // 到格子邊緣就收掉，跟隔壁格才接得起來
  return normalize(go - up * .15 * heart + 1e-4);
}
// 把同一張光網沿著水流推，推遠了會拉花，所以兩張錯開半拍輪流淡入
float web(vec2 p) {
  p = mat2(.8, .6, -.6, .8) * p;
  float n = 1. - abs(2. * noise(p * 2.3) - 1.), m = 1. - abs(2. * noise(p * 4.1 + 9.) - 1.);
  return pow(n * .62 + m * .38, 7.);
}
float drift(vec2 p, vec2 dir) {
  float t = uDrift * .7, a = fract(t), b = fract(t + .5);
  return mix(web(p - dir * a * 1.1 + floor(t) * 3.7), web(p - dir * b * 1.1 + floor(t + .5) * 5.3 + 20.), abs(2. * a - 1.));
}
vec3 ramp(float d) {
  float t = sqrt(clamp(d / uReach, 0., 1.)) * 5.;
  int i = int(min(t, 4.));
  return mix(uWater[i], uWater[i + 1], smoothstep(0., 1., t - float(i)));
}

void main() {
  vec3 top = earth(vPix);
  if (uMode == 0) { outColor = vec4(top, 1); return; }

  float cs = uRect.z / uGrid.x;           // 一格幾個實際像素
  vec2 p = (vPix - uRect.xy) / cs;
  float px = .75 / cs;
  float fine = smoothstep(9., 30., cs);   // 格子太小就省略細節
  bool word = uMode == 2;

  float d0 = bank(p);
  ivec2 c = ivec2(clamp(floor(p), vec2(0), uGrid - 1.));
  vec4 me = word ? vec4(0) : texelFetch(uCell, c, 0);

  // 土面：靠水道的那一邊受光，邊緣亮一線；走過還沒挖的地方有踩過的痕跡
  vec3 bare = top;
  float lit = smoothstep(px, -px, bank(p - vec2(.05, .07)));
  top = mix(top, top * 1.12 + .04, lit * .85);
  if (me.w > 1.5) top *= mix(1., .84, smoothstep(.40 + px, .40 - px, max(abs(fract(p.x) - .5), abs(fract(p.y) - .5))));
  float solid = smoothstep(-px, px, d0);
  if (solid >= .999) {
    // 字的框會壓到旁邊的東西，沒刻到的地方不要畫
    if (word && lit < .01) discard;
    outColor = vec4(mix(top, bare, uBury), 1);
    return;
  }

  // 水頭到了沒
  vec2 f = fract(p) - .5;
  vec4 fl = word ? vec4(0) : texelFetch(uFlow, c, 0);
  vec3 a1 = word ? vec3(p.x + (noise(p * .8) - .5) * 2.4, p.y, 1) : along(f, fl.x, int(fl.y));
  vec3 a2 = word ? a1 : along(f, fl.z, int(fl.w));
  float lead = uFront - a1.x - (word ? 0. : a1.y * a1.y * 1.6);
  float fresh = fl.x < 0. ? 0. : smoothstep(0., .3, lead);
  float stale = uOld > 0. && fl.z >= 0. ? uOld : 0.;
  float rise = max(smoothstep(-.1, 2.2, lead) * fresh, stale);
  float wet = max(fresh, stale);

  // 溝底與土壁
  float dF = bank(p - vec2(0, WALL)), dW = bank(p - vec2(0, WALL * (1. - LEVEL * rise)));
  float shade = max(smoothstep(-px, px, bank(p - vec2(.18, WALL + .06))), smoothstep(-px, px, bank(p - vec2(.09, WALL))));
  vec2 grit2 = mat2(.8, .6, -.6, .8) * p;
  float grit = noise(grit2 * 11.) * .45 + noise(grit2 * 37.) * .55 - .5;
  vec3 ground = mix(word ? uInk : uFloor, uFresh, me.w > .5 && me.w < 1.5 ? .75 : 0.) * (1. + grit * .16 * uGrain * fine);
  ground *= mix(1., .64, shade);
  float k = clamp(1. - dF / WALL, 0., 1.);
  vec3 wall = uFace * mix(1.12, .7, k) * (1. + (noise(vec2(p.x * 5., k * 5. + floor(p.y) * 9.)) - .5) * .3 * uGrain * fine);
  vec3 col = mix(ground, wall, smoothstep(-px, px, dF));

  if (wet > 0.) {
    float under = wet * smoothstep(px, -px, dW);
    vec3 a = fresh > .5 ? a1 : a2;
    vec3 water = word ? uLetter : mix(ramp(max(a2.x, 0.)), ramp(max(a1.x, 0.)), stale > 0. ? fresh : 1.);
    float dark = smoothstep(-px * 1.5, px * 1.5, bank(p - vec2(.13, WALL * .5 + .08)));
    float edge = max(d0, dW);
    // 靠岸比較淺；水面的光網跟著水流往前漂；迎光的岸邊一線反光
    water = mix(water, uFoam, smoothstep(-.2, 0., edge) * .15 * fine);
    float web = word ? 0. : drift(p, stream(f, c, me, int(fresh > .5 ? fl.y : fl.w))) * smoothstep(0., -.16, edge);
    float rim = smoothstep(.024, .008, abs(edge + .05)) * (1. - dark);
    water = mix(water, uFoam, clamp(web * .5 + rim * .5, 0., 1.) * fine);
    water *= mix(1., .7, dark);
    float foam = fresh * smoothstep(word ? .8 : 1.6, 0., lead);
    water = mix(water, uFoam, foam * .9);
    col = mix(col, water, under);
  }
  outColor = vec4(mix(mix(col, top, solid), bare, uBury), 1);
}`;

/** 刻在土上的一個詞：距離場（裡面大於 0.5）加上水位 */
export class Word {
  front = -1;
  tex: WebGLTexture | null = null;
  constructor(
    readonly field: Uint8Array,
    readonly w: number,
    readonly h: number,
    /** 距離場的 0～1 代表幾個像素 */
    readonly range: number,
    /** 一個單位是幾個像素：決定刻多深 */
    readonly unit: number,
  ) {}
}

const NAMES = [
  'uRect', 'uView', 'uCell', 'uFlow', 'uGrid', 'uCam', 'uFade', 'uNow', 'uDrift', 'uFront', 'uOld', 'uReach',
  'uGrain', 'uDpr', 'uPit', 'uMode', 'uBury', 'uWater',
  'uTop', 'uFloor', 'uFace', 'uFresh', 'uFoam', 'uInk', 'uLetter',
] as const;

export interface Ground {
  begin(soil: Soil, camera: Camera, now: number, fade: [number, number]): void;
  /** 位置與大小是畫面上的 CSS px；reach 是「顏色最深」代表幾步；bury 1 是整塊埋回土裡 */
  patch(patch: Patch, x: number, y: number, size: number, reach: number, bury?: number): void;
  word(word: Word, x: number, y: number, bury?: number): void;
}

export interface ReliefGround extends Ground {
  /** 不再用的字，把貼圖還給顯示卡 */
  drop(word: Word): void;
}

/** 瀏覽器不支援 WebGL2 就回 null；still 是減少動態時，水面的光網不漂 */
export function createGround(canvas: HTMLCanvasElement, still = false): ReliefGround | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  const u = Object.fromEntries(NAMES.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<(typeof NAMES)[number], WebGLUniformLocation>;
  gl.uniform1i(u.uCell, 0);
  gl.uniform1i(u.uFlow, 1);

  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const texture = (filter: number = gl.NEAREST) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  let dpr = 1;

  return {
    begin(soil, camera, now, fade) {
      dpr = canvas.width / canvas.clientWidth;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.uView, canvas.width, canvas.height);
      gl.uniform4f(u.uRect, 0, 0, canvas.width, canvas.height);
      gl.uniform3f(u.uCam, camera.s, camera.x, camera.y);
      gl.uniform2f(u.uFade, fade[0] * dpr, fade[1] * dpr);
      gl.uniform1f(u.uNow, now);
      gl.uniform1f(u.uDrift, still ? 0 : now);
      gl.uniform1f(u.uGrain, soil.grain);
      gl.uniform1f(u.uDpr, dpr);
      gl.uniform3f(u.uTop, ...soil.top);
      gl.uniform3f(u.uFloor, ...soil.floor);
      gl.uniform3f(u.uFace, ...soil.face);
      gl.uniform3f(u.uFresh, ...soil.fresh);
      gl.uniform3f(u.uFoam, ...soil.foam);
      gl.uniform3f(u.uInk, ...soil.ink);
      gl.uniform3f(u.uLetter, ...soil.letter);
      gl.uniform3fv(u.uWater, soil.water.flat());
      gl.uniform1i(u.uMode, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    patch(p, x, y, size, reach, bury = 0) {
      x *= dpr;
      y *= dpr;
      size *= dpr;
      if (!p.w || bury >= 1 || x > canvas.width || y > canvas.height || x + size < 0 || y + size < 0) return;
      p.tex ??= [texture(), texture()];
      for (const [i, data] of [p.cell, p.flow].entries()) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, p.tex[i]);
        if (p.dirty) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, p.w, p.h, 0, gl.RGBA, gl.FLOAT, data);
      }
      p.dirty = false;
      gl.uniform4f(u.uRect, x, y, size, size);
      gl.uniform2f(u.uGrid, p.w, p.h);
      gl.uniform1f(u.uFront, p.front);
      gl.uniform1f(u.uOld, p.old);
      gl.uniform1f(u.uReach, reach);
      gl.uniform1i(u.uPit, Number(p.pit));
      gl.uniform1i(u.uMode, 1);
      gl.uniform1f(u.uBury, bury);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    drop(t) {
      gl.deleteTexture(t.tex);
      t.tex = null;
    },
    word(t, x, y, bury = 0) {
      if (bury >= 1) return;
      gl.activeTexture(gl.TEXTURE0);
      if (t.tex) gl.bindTexture(gl.TEXTURE_2D, t.tex);
      else {
        t.tex = texture(gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, t.w, t.h, 0, gl.RED, gl.UNSIGNED_BYTE, t.field);
      }
      gl.uniform4f(u.uRect, Math.round(x * dpr), Math.round(y * dpr), t.w, t.h);
      gl.uniform2f(u.uGrid, t.w / t.unit, t.h / t.unit);
      gl.uniform1f(u.uFront, t.front);
      gl.uniform1f(u.uOld, 0);
      gl.uniform1f(u.uReach, t.range / t.unit);
      gl.uniform1i(u.uMode, 2);
      gl.uniform1f(u.uBury, bury);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}
