/**
 * 夜間空拍的畫面，WebGL2。路面本身是黑的，看得到的都是被車燈照亮的地方：
 * 每盞燈的光照在同一份柏油材質上再加起來，所以標線、草地、前車的影子不用另外畫。
 */
import { DRIVER, RING } from './RingCore';
import { TINT, type Film } from './Film';
import { HALF_ROAD, type View } from './View';

/** 一台車要畫的東西，單位公尺；位置與方向是畫面 px */
export interface CarLight {
  x: number;
  y: number;
  dx: number;
  dy: number;
  gapAhead: number;
  gapBehind: number;
  /** 煞車燈 0～1 */
  brake: number;
  steady: number;
  culprit: number;
  /** 圈起來（滑鼠指到、鍵盤選到、提示） */
  mark: number;
  seed: number;
}

const FLOATS = 12;

const vec = (c: readonly number[]) => `vec3(${c.map((n) => n.toFixed(4)).join(',')})`;

const COMMON = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes, uAnchor;
uniform float uPpm, uKappa, uDpr;
const float RING = ${RING.toFixed(1)}, CAR = ${DRIVER.length.toFixed(2)}, HALF_ROAD = ${HALF_ROAD.toFixed(2)};

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
/** 8 位元的暗部漸層會出現一圈一圈的色帶，加不到一階的雜訊打散 */
float dither(vec2 p) { return (hash(p + .37) - .5) / 255.; }

/** 畫面 px → (沿路, 往內) px */
vec2 road(vec2 p) {
  vec2 q = p - uAnchor;
  if (uKappa < 1e-6) return vec2(q.x, -q.y);
  float rho = 1. / uKappa;
  float r = length(vec2(q.x, q.y + rho));
  return vec2(atan(q.x, q.y + rho) * rho, -(dot(q, q) + 2. * rho * q.y) / (r + rho));
}

/** 這個地方反射多少光。m 是公尺 */
vec3 albedo(vec2 m) {
  float aa = .6 / uPpm;
  float grain = noise(m * vec2(5., 9.)) * .55 + noise(m * vec2(1.1, .35)) * .45;
  vec3 tar = vec3(.30, .30, .315) * (.62 + .7 * grain);
  tar *= 1. - .22 * exp(-pow((abs(m.y) - .8) / .34, 2.));
  float line = 1. - smoothstep(.09, .09 + aa * 1.6, abs(abs(m.y) - 1.95));
  tar = mix(tar, vec3(.95, .93, .86), line * .85);
  vec3 grass = vec3(.115, .125, .06) * (.35 + 1.3 * noise(m * vec2(2.3, 2.3)) * noise(m * vec2(.7, .5) + 7.));
  vec3 c = mix(tar, grass, smoothstep(HALF_ROAD - .35, HALF_ROAD + .15, -m.y));
  // 內側是護欄，光到這裡為止，裡面留給底片
  float rail = 1. - smoothstep(.07, .07 + aa, abs(m.y - HALF_ROAD));
  c = mix(c, vec3(.8), rail * .8);
  c *= 1. - smoothstep(HALF_ROAD + .05, HALF_ROAD + .05 + aa * 2., m.y);
  // 攤平之後，剪開的兩端
  return c * step(abs(m.x), RING * .5);
}
`;

const SCREEN_VERTEX = /* glsl */ `
out vec2 vP;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vP = vec2(c.x, 1. - c.y) * uRes;
  gl_Position = vec4(c * 2. - 1., 0, 1);
}`;

const GROUND = /* glsl */ `
in vec2 vP; out vec4 o;
uniform sampler2D uFilm;
uniform float uFilmStart, uFilmDepth, uFilmSeconds, uCursor, uRows, uSecondsPerRow, uUnroll;
void main() {
  vec2 sd = road(vP);
  vec2 m = sd / uPpm;
  float mist = noise(vP * .004 + 3.) * .6 + noise(vP * .011) * .4;
  vec3 c = vec3(.0215, .0225, .0235) * (.55 + .65 * mist);
  float onRoad = smoothstep(HALF_ROAD + .3, HALF_ROAD - .1, abs(m.y));
  c = mix(c, vec3(.012), smoothstep(-HALF_ROAD, HALF_ROAD, m.y));
  c += albedo(m) * mix(.045, .085, onRoad) * step(-9., m.y);

  float age = (sd.y - uFilmStart) / uFilmDepth;
  if (age > 0. && age < 1. && abs(m.x) <= RING * .5) {
    float row = uCursor - age * uFilmSeconds / uSecondsPerRow;
    vec4 f = texture(uFilm, vec2(m.x / RING + .5, row / uRows));
    vec3 light = f.r * ${vec(TINT.brake)} + f.g * ${vec(TINT.lamp)} + f.b * ${vec(TINT.steady)};
    light = mix(light, ${vec(TINT.culprit)}, f.a);
    // 越久以前越暗，最裡面化掉
    float fade = mix(pow(1. - age, .55), 1. - .35 * age, uUnroll) * smoothstep(1., .9, age) * smoothstep(0., .012, age);
    c += light * fade * .92;
    float minute = abs(fract(age * uFilmSeconds / 30. + .5) - .5) * 30. / uFilmSeconds * uFilmDepth;
    c += vec3(.05, .048, .042) * (1. - smoothstep(.3, 1.1, minute)) * smoothstep(1., .9, age) * step(.02, age);
  }
  o = vec4(c + dither(vP), 1);
}`;

/** 每台車三個方塊：車頭燈照亮的地面、車尾、車身。a 是沿車頭方向，b 是往右，單位公尺 */
const CAR_VERTEX = (from: string, to: string) => /* glsl */ `
layout(location = 0) in vec4 iPlace;
layout(location = 1) in vec4 iLight;
layout(location = 2) in vec4 iKind;
out vec2 vP, vCar; flat out vec4 vLight, vKind;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vCar = mix(${from}, ${to}, c);
  vP = iPlace.xy + (iPlace.zw * vCar.x + vec2(-iPlace.w, iPlace.z) * vCar.y) * uPpm;
  vLight = iLight; vKind = iKind;
  gl_Position = vec4(vP / uRes * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;
const CAR_IN = /* glsl */ `
in vec2 vP, vCar; flat in vec4 vLight, vKind; out vec4 o;
// vLight：前方淨距、煞車燈、後車淨距、亂數；vKind：自駕、記號、圈選、（空）
/** 攤平之後，開到右邊盡頭的車被剪開的地方切掉 */
float onPaper() { return step(abs(road(vP).x), RING * .5 * uPpm + .5); }
`;

const BEAM = /* glsl */ `${CAR_IN}
void main() {
  float x = vCar.x, y = vCar.y;
  if (x < 0.) discard;
  // 兩道往外張開的光錐，離車頭一小段才落地
  float w = .3 + .17 * x;
  float beam = exp(-pow((y - .66 - .03 * x) / w, 2.)) + exp(-pow((y + .66 + .03 * x) / w, 2.));
  float I = beam / (.42 + .75 * w) * smoothstep(.1, 2.2, x) * exp(-x / 7.5) * smoothstep(34., 18., x);
  // 前車擋住的地方是影子，兩側還是會漏過去
  float past = x - vLight.x;
  float shadow = smoothstep(-.1, .9, past) * (1. - smoothstep(.85, 1.25 + max(past, 0.) * .1, abs(y)));
  I *= 1. - .96 * shadow;
  vec3 tone = mix(vec3(1., .87, .64), vec3(.9, .94, 1.), step(.72, vLight.w) * .75);
  vec3 c = albedo(road(vP) / uPpm) * tone * I * 2.7;
  o = vec4(max(c + dither(vP), 0.), 0);
}`;

const TAIL = /* glsl */ `${CAR_IN}
void main() {
  vec2 d = vec2(vCar.x + CAR + .2, vCar.y);
  float back = max(-d.x, 0.);
  // 光往後灑，車底只漏一點
  float I = exp(-(d.x * d.x / (d.x < 0. ? 26. : 3.) + d.y * d.y / (5.5 + back * 1.6)));
  float shadow = smoothstep(vLight.z, vLight.z + .4, back) * (1. - smoothstep(.9, 1.3, abs(d.y)));
  float power = mix(.05, 1., vLight.y);
  vec3 ground = albedo(road(vP) / uPpm);
  vec3 c = (ground * 2.6 + .035) * vec3(1., .075, .035) * I * power * (1. - .8 * shadow);
  c += ground * ${vec(TINT.steady)} * vKind.x * 1.1 * exp(-dot(vCar + vec2(CAR * .5, 0.), vCar + vec2(CAR * .5, 0.)) / 14.);
  o = vec4(max(c + dither(vP), 0.), 0);
}`;

const BODY = /* glsl */ `${CAR_IN}
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main() {
  vec2 p = vCar + vec2(CAR * .5, 0.);
  float aa = .7 / uPpm;
  // 車頭稍微收窄
  float d = box(p, vec2(CAR * .5, .9 - .05 * smoothstep(.8, 2.2, p.x)), .42);
  float a = (1. - smoothstep(-aa, aa, d)) * onPaper();
  float s = vLight.w;
  vec3 paint = s < .3 ? vec3(.62, .63, .65) : s < .5 ? vec3(.10, .10, .115) : s < .68 ? vec3(.33, .34, .36) : s < .84 ? vec3(.86, .85, .82) : vec3(.12, .17, .27);
  paint = mix(paint, vec3(.86), vKind.x);
  float glass = 1. - smoothstep(-aa, aa, box(p - vec2(-.15, 0.), vec2(1.28, .74), .3));
  float roof = 1. - smoothstep(-aa, aa, box(p - vec2(-.32, 0.), vec2(.78, .66), .22));
  vec3 skin = mix(paint * (1. - .12 * roof), vec3(.045, .055, .07), glass * (1. - roof));
  // 後車的車頭燈照在屁股上；整體有一點點夜空的光
  float lit = .3 + .75 * exp(-(p.x + CAR * .5) / 1.2) / (1. + vLight.z * vLight.z * .03);
  float edge = smoothstep(-.32, 0., d) * .06;
  vec3 c = skin * lit + edge * paint;
  c += vec3(.5, .02, .01) * vLight.y * smoothstep(-1.2, -2.3, p.x);
  o = vec4(c * a, a);
}`;

const LENS = /* glsl */ `${CAR_IN}
float spot(vec2 p, vec2 at, vec2 r) { vec2 q = (p - at) / r; return exp(-dot(q, q)); }
void main() {
  // 手機上車很小，燈至少要有一點幾個 px 才看得到
  float k = max(1., 1.5 / (uPpm * .2));
  vec2 p = vec2(vCar.x, abs(vCar.y));
  vec3 tone = mix(vec3(1., .9, .72), vec3(.92, .95, 1.), step(.72, vLight.w) * .75);
  float b = vLight.y;
  vec3 c = tone * (spot(p, vec2(-.12, .6), vec2(.2, .24) * k) * 1.5 + spot(p, vec2(.1, .6), vec2(.85, .8)) * .3);
  vec3 red = vec3(1., .13, .07);
  c += red * (spot(p, vec2(-CAR + .1, .62), vec2(.15, .25) * k) * mix(.5, 1.9, b)
     + b * spot(p, vec2(-CAR + .1, 0.), vec2(.13, .6) * k) * .75
     + b * spot(p, vec2(-CAR - .1, .5), vec2(1.3, 1.25)) * .62
     + b * spot(p, vec2(-CAR - .2, 0.), vec2(3.6, 3.2)) * .13);
  vec3 teal = ${vec(TINT.steady)};
  c += teal * vKind.x * (spot(p, vec2(-CAR * .54, 0.), vec2(.24, .55) * k) * 1.8 + spot(p, vec2(-CAR * .5, 0.), vec2(2.6, 1.7)) * .55
     + spot(p, vec2(-.35, .86), vec2(.3, .14) * k) + spot(p, vec2(-CAR + .5, .86), vec2(.3, .14) * k));
  vec3 yellow = ${vec(TINT.culprit)};
  c += yellow * vKind.y * (spot(p, vec2(-CAR * .54, 0.), vec2(.42, .42) * k) * 2.2 + spot(p, vec2(-CAR * .54, 0.), vec2(1.7, 1.7)) * .4);
  c *= onPaper();
  o = vec4(max(c + dither(vP), 0.), 0);
}`;

const MARK = /* glsl */ `${CAR_IN}
void main() {
  // 圈選環固定用畫面 px，手機上才夠大
  vec2 p = (vCar + vec2(CAR * .5, 0.)) * uPpm;
  float r = 27. + (1. - vKind.z) * 16.;
  float ring = 1. - smoothstep(.7, 1.9, abs(length(p) - r));
  o = vec4(vec3(1., .8, .16) * ring * vKind.z, 0);
}`;

export interface Lights {
  draw(view: View, cars: CarLight[], film: Film): void;
  resize(width: number, height: number, dpr: number): void;
}

export function createLights(canvas: HTMLCanvasElement): Lights | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const program = (vertex: string, fragment: string) => {
    const build = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, COMMON + source);
      gl.compileShader(shader);
      return shader;
    };
    const p = gl.createProgram()!;
    const v = build(gl.VERTEX_SHADER, vertex);
    const f = build(gl.FRAGMENT_SHADER, fragment);
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`shader 編譯失敗：${gl.getShaderInfoLog(v)}${gl.getShaderInfoLog(f)}${gl.getProgramInfoLog(p)}`);
    }
    const names = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(p),
      set(name: string, ...values: number[]) {
        if (!names.has(name)) names.set(name, gl.getUniformLocation(p, name));
        const at = names.get(name)!;
        if (values.length === 2) gl.uniform2f(at, values[0], values[1]);
        else gl.uniform1f(at, values[0]);
      },
    };
  };

  let ground: ReturnType<typeof program>;
  let cars: ReturnType<typeof program>[];
  let empty: WebGLVertexArrayObject;
  let vao: WebGLVertexArrayObject;
  let buffer: WebGLBuffer;
  let texture: WebGLTexture;
  let uploaded = -1;

  const build = () => {
    const around = (r: string) => CAR_VERTEX(`vec2(-CAR - ${r}, -${r})`, `vec2(${r}, ${r})`);
    ground = program(SCREEN_VERTEX, GROUND);
    cars = [
      program(CAR_VERTEX('vec2(0., -9.)', 'vec2(34., 9.)'), BEAM),
      program(CAR_VERTEX('vec2(-CAR - 13., -8.)', 'vec2(3., 8.)'), TAIL),
      program(CAR_VERTEX('vec2(-CAR - .3, -1.3)', 'vec2(.3, 1.3)'), BODY),
      program(around('7.'), LENS),
      program(around('(48. / uPpm)'), MARK),
    ];
    empty = gl.createVertexArray()!;
    vao = gl.createVertexArray()!;
    buffer = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    uploaded = -1;
  };
  build();

  let lost = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    build();
    lost = false;
  });

  /** 只上傳新曝光的那幾列 */
  const upload = (film: Film) => {
    film.develop();
    const { width, height, data, row } = film;
    const line = (at: number, from: number) => {
      const y = at % height;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, data, (from % height) * width * 4);
    };
    if (uploaded < 0 || row - uploaded >= height || row < uploaded) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    } else {
      for (let r = uploaded; r <= row; r++) line(r, r);
    }
    uploaded = row;
    // 線性內插會碰到下一列（還是很久以前的底片），先拿這一列墊著
    line(row + 1, row);
  };

  let width = 1;
  let height = 1;
  let dpr = 1;

  return {
    resize(w, h, ratio) {
      width = w;
      height = h;
      dpr = ratio;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    },
    draw(view, list, film) {
      if (lost) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      upload(film);

      const shared = (p: ReturnType<typeof program>) => {
        p.use();
        p.set('uRes', width, height);
        p.set('uAnchor', view.anchorX, view.anchorY);
        p.set('uPpm', view.ppm);
        p.set('uKappa', view.kappa);
        p.set('uDpr', dpr);
      };
      gl.disable(gl.BLEND);
      gl.bindVertexArray(empty);
      shared(ground);
      ground.set('uFilmStart', view.filmStart);
      ground.set('uFilmDepth', view.filmDepth);
      ground.set('uFilmSeconds', view.filmSeconds);
      ground.set('uUnroll', view.unroll);
      ground.set('uCursor', film.cursor % film.height);
      ground.set('uRows', film.height);
      ground.set('uSecondsPerRow', film.secondsPerRow);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const values = new Float32Array(list.length * FLOATS);
      list.forEach((c, i) => {
        values.set(
          [c.x, c.y, c.dx, c.dy, c.gapAhead, c.brake, c.gapBehind, c.seed, c.steady, c.culprit, c.mark, 0],
          i * FLOATS,
        );
      });
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      cars.forEach((p, i) => {
        // 車身蓋住地面，其他都是光，直接相加
        gl.blendFunc(gl.ONE, i === 2 ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
        shared(p);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length);
      });
    },
  };
}
