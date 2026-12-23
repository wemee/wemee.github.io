/**
 * 讓那張油畫活起來：一張圖、一個 fragment shader，沒有用到 three。
 * 臉沒有重畫，所有表情都是把原圖的像素推來推去；只有眼珠、眼皮、齒輪換成 parts.webp 裡切出來的零件。
 */
import { ATLAS, CELLS, FIGURE, GEARS, PAD, STRINGS, VIOLIN } from './anatomy';

/** 四周多畫一圈，鼻子拉長、頭髮甩出去才不會被切掉 */
export const MARGIN = 44;

/** 這一格畫面他長什麼樣子。長度單位是原圖像素 */
export interface Pose {
  time: number;
  /** 兩顆眼珠離正中央多遠 */
  lookL: [number, number];
  lookR: [number, number];
  /** 眼皮：0 閉上、1 平常（他平常就半閉）、1.6 瞪大 */
  openL: number;
  openR: number;
  /** 鏡片放大幾倍 */
  zoomL: number;
  zoomR: number;
  /** 抓住哪裡、往哪拉、抓多大一塊 */
  grab: [number, number];
  pull: [number, number];
  grip: number;
  /** 戳哪裡、凹多深 */
  dent: [number, number];
  depth: number;
  /** 頭髮因為慣性落後多少 */
  hair: [number, number];
  frown: number;
  smile: number;
  puff: number;
  /** 臉紅的程度 0～1 */
  red: number;
  gear: number;
  strings: [number, number, number, number];
}

export const restPose = (): Pose => ({
  time: 0, lookL: [0, 0], lookR: [0, 0], openL: 1, openR: 1, zoomL: 1.25, zoomR: 1.25,
  grab: [0, 0], pull: [0, 0], grip: 60, dent: [0, 0], depth: 0, hair: [0, 0],
  frown: 0, smile: 0, puff: 0, red: 0, gear: 0, strings: [0, 0, 0, 0],
});

const VERTEX = `#version 300 es
in vec2 corner; out vec2 v;
void main() {
  v = corner * vec2(${(FIGURE.width + MARGIN * 2).toFixed(1)}, ${(FIGURE.height + MARGIN * 2).toFixed(1)}) - ${(MARGIN + PAD).toFixed(1)};
  gl_Position = vec4(corner.x * 2. - 1., 1. - corner.y * 2., 0., 1.);
}`;

const vec = (...n: number[]) => `vec${n.length}(${n.map((x) => x.toFixed(4)).join(',')})`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D figure, parts;
uniform float time, depth, grip, frown, smile, puff, red, gear;
uniform vec2 grab, pull, dent, hair;
uniform vec4 look, strings;
uniform vec2 open, zoom;

const vec4 GEAR[5] = vec4[5](${GEARS.map((g) => vec(g.cx, g.cy, g.size, g.turn)).join(',')});
const vec2 CORNER[5] = vec2[5](${GEARS.map((g) => vec(g.x, g.y)).join(',')});
const vec4 SPRITE[5] = vec4[5](${GEARS.map((g) => vec(...g.sprite)).join(',')});
const vec4 UNDER[5] = vec4[5](${GEARS.map((g) => vec(...g.under)).join(',')});
const vec4 MASK[5] = vec4[5](${GEARS.map((g) => vec(...g.mask)).join(',')});
const vec4 STRING = ${vec(...STRINGS.map((s) => s.bridge))};
const vec4 STRING2 = ${vec(...STRINGS.map((s) => s.nut))};

float bump(vec2 d, float r) { return exp(-dot(d, d) / (r * r)); }
vec4 cell(vec4 c, vec2 uv) {
  return texture(parts, (c.xy + clamp(uv * c.zw, vec2(.75), c.zw - .75)) / ${vec(ATLAS.width, ATLAS.height)});
}

/* 一隻眼睛。d 是離鏡片中心多遠；corner 是內外眼角；lid 是上下眼皮平常張多開；ball 是虹膜平常在哪 */
vec3 eye(vec2 d, vec4 skin, vec4 corner, vec2 lid, vec2 ball, vec2 gaze, float open, float zoom) {
  float r = length(d) / 34.;
  // 鏡片像放大鏡：中間放大，靠近邊框回到原本大小
  vec2 q = d * mix(1. / zoom, 1., smoothstep(.15, 1., r * r));
  float t = clamp((q.x - corner.x) / (corner.z - corner.x), 0., 1.);
  float arc = pow(4. * t * (1. - t), .72);
  float base = mix(corner.y, corner.w, t);
  float up0 = base - lid.x * arc, low0 = base + lid.y * arc;
  float up = base - mix(-lid.y * .8, lid.x, open) * arc;
  float low = base + lid.y * (.8 + .2 * open) * arc;
  // 眼皮上下的皮膚跟著伸縮，摺痕才會一起動
  float y = q.y;
  if (y < up) y = -36. + (y + 36.) * (up0 + 36.) / (up + 36.);
  else if (y > low) y = 36. - (36. - y) * (36. - low0) / (36. - low);
  vec3 c = cell(skin, (vec2(q.x, y) + 40.) / 80.).rgb;

  float inside = smoothstep(-.5, .7, q.y - up) * smoothstep(-.5, .7, low - q.y) * step(.01, arc);
  vec2 side = vec2((t - .5) * 2., 0.);
  vec3 white = mix(vec3(.74, .66, .56), vec3(.36, .25, .20), pow(abs(side.x), 2.2));
  // 氣到充血，但只有眼角紅；整顆染紅會像眼睛被挖掉
  white = mix(white, vec3(.72, .24, .16), red * .6 * smoothstep(.25, .95, abs(side.x)));
  vec2 i = (q - ball - gaze) / 10.6;
  vec4 iris = cell(${vec(...CELLS.iris)}, i * .5 + .5);
  float ir = length(i);
  float pupil = 1. - smoothstep(.36, .46, ir);
  vec3 b = mix(white, iris.rgb * 1.25, smoothstep(1.02, .9, ir));
  b = mix(b, vec3(.03, .05, .07), pupil * .9);
  b *= 1. - .3 * smoothstep(1.35, 1., ir) * smoothstep(.85, 1.02, ir);
  // 上眼皮的影子
  b *= mix(.38, 1., smoothstep(0., 5.5, q.y - up));
  b = mix(b, vec3(.96, .98, .95), bump(q - ball - gaze * .8 + vec2(3., 3.6), 1.5) * 1.2);
  c = mix(c, b, inside);
  // 睫毛那一道黑線
  c *= 1. - .75 * bump(vec2((q.y - up) * 1., 0.), 1.5) * smoothstep(0., .25, arc);
  return c;
}

void main() {
  vec2 q = v, s = v;

  /* ---- 推像素：要找的是「這一點本來在哪」，所以全部是減的 ---- */
  float neck = (q.x - 965.) + (q.y - 297.) * 1.41;             // 琴頸左邊為負
  float loose = smoothstep(165., 330., distance(q, vec2(508., 380.))) * smoothstep(545., 420., q.y)
              * smoothstep(-20., -90., neck);
  s -= loose * (hair + vec2(sin(time * 1.1 + q.y * .013) * 2.4, sin(time * .9 + q.x * .012) * 1.8));
  s.y -= sin(time * 1.5) * 1.3 * smoothstep(600., 760., q.y) * smoothstep(860., 800., q.y);

  float hold = grip + length(pull) * .55;
  s -= pull * bump(q - grab - pull, hold);
  s += (q - dent) * depth * bump(q - dent, 46.);

  s -= vec2(7., 7.) * frown * bump(q - vec2(468., 326.), 36.);
  s -= vec2(-7., 7.) * frown * bump(q - vec2(548., 322.), 36.);
  s.y -= 5. * frown * bump((q - vec2(508., 392.)) * vec2(.55, 1.), 78.);
  s.y -= 5. * -max(frown, 0.) * bump((q - vec2(511., 548.)) * vec2(.8, 1.), 34.);

  s -= vec2(-5., -11.) * smile * bump(q - vec2(456., 538.), 27.);
  s -= vec2(5., -11.) * smile * bump(q - vec2(566., 537.), 27.);
  s.y -= 3. * smile * bump(q - vec2(511., 546.), 30.);
  s += (q - vec2(428., 492.)) * puff * bump(q - vec2(428., 492.), 52.);
  s += (q - vec2(598., 492.)) * puff * bump(q - vec2(598., 492.), 52.);

  /* ---- 弦 ---- */
  vec2 along = ${vec(VIOLIN.ux, VIOLIN.uy)}, across = vec2(-along.y, along.x);
  vec2 k = vec2(dot(s - ${vec(VIOLIN.ax, VIOLIN.ay)}, along), dot(s - ${vec(VIOLIN.ax, VIOLIN.ay)}, across));
  float f = (k.x - ${VIOLIN.bridge.toFixed(1)}) / ${(VIOLIN.nut - VIOLIN.bridge).toFixed(1)};
  float glow = 0.;
  if (f > 0. && f < 1.) {
    vec4 d = k.y - mix(STRING, STRING2, f);
    vec4 swing = strings * sin(3.1416 * f);
    vec4 move = swing * sin(time * vec4(61., 73., 89., 107.));
    vec4 near = exp(-d * d / 9.);
    s -= across * dot(move, near);
    // 晃太快看不清楚的弦，會變成一片半透明的紡錘
    vec4 blur = step(abs(d), swing) * step(.15, swing) * .28 + exp(-pow(abs(d) - swing, vec4(2.)) * 1.2) * min(swing, 1.) * .5;
    glow = min(dot(blur, vec4(1.)), .8);
  }

  vec4 c = texture(figure, (s + ${PAD.toFixed(1)}) / ${vec(FIGURE.width, FIGURE.height)}, -.6);
  vec3 rgb = c.a > 0. ? c.rgb / c.a : c.rgb;

  /* ---- 齒輪 ---- */
  for (int i = 0; i < 5; i++) {
    vec2 at = (s - CORNER[i]) / GEAR[i].z;
    if (at.x <= 0. || at.y <= 0. || at.x >= 1. || at.y >= 1.) continue;
    float a = gear * GEAR[i].w;
    vec2 d = s - GEAR[i].xy;
    vec2 turned = vec2(cos(a) * d.x + sin(a) * d.y, cos(a) * d.y - sin(a) * d.x) / GEAR[i].z + .5;
    vec4 wheel = cell(SPRITE[i], turned);
    vec3 there = cell(UNDER[i], at).rgb;
    wheel.rgb = wheel.a > 0. ? wheel.rgb / wheel.a : wheel.rgb;
    rgb = mix(rgb, mix(there, wheel.rgb, wheel.a), cell(MASK[i], at).r);
  }

  /* ---- 眼睛 ---- */
  vec2 dl = s - vec2(432., 398.), dr = s - vec2(585., 398.);
  if (length(dl) < 36.) {
    vec3 e = eye(dl, ${vec(...CELLS.eyeL)}, vec4(-16., -3.5, 31., -1.5), vec2(10.3, 6.7), vec2(6.6, -5.), look.xy, open.x, zoom.x);
    vec4 g = cell(${vec(...CELLS.glareL)}, (dl + 40.) / 80.);
    e = e * (1. - g.a) + g.rgb;
    rgb = mix(rgb, e, smoothstep(34.5, 33., length(dl)));
  }
  if (length(dr) < 36.) {
    vec3 e = eye(dr, ${vec(...CELLS.eyeR)}, vec4(-28., -1.5, 20., -2.), vec2(11.5, 6.), vec2(-6., -5.), look.zw, open.y, zoom.y);
    vec4 g = cell(${vec(...CELLS.glareR)}, (dr + 40.) / 80.);
    e = e * (1. - g.a) + g.rgb;
    rgb = mix(rgb, e, smoothstep(34.5, 33., length(dr)));
  }

  /* ---- 臉紅：只染膚色，銅跟鬍子不染 ---- */
  float face = bump((s - vec2(508., 440.)) * vec2(1., .72), 120.);
  float skin = smoothstep(.10, .30, rgb.r - rgb.b) * smoothstep(.28, .55, rgb.r)
             * smoothstep(31., 36., length(dl)) * smoothstep(31., 36., length(dr));
  rgb = mix(rgb, rgb * vec3(1.18, .62, .55), red * face * skin);
  rgb += glow * vec3(1., .93, .78) * (1. - rgb * .5);

  o = vec4(clamp(rgb, 0., 1.) * c.a, c.a);
}`;

const load = async (src: string) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
};

export interface Portrait {
  draw(pose: Pose): void;
}

/** 不支援 WebGL2 就回 null，頁面上那張靜態圖照樣在 */
export async function createPortrait(canvas: HTMLCanvasElement, figureUrl: string, partsUrl: string): Promise<Portrait | null> {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const images = await Promise.all([load(figureUrl), load(partsUrl)]);

  let uniforms: Record<string, WebGLUniformLocation | null> = {};
  const setup = () => {
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

    images.forEach((img, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i === 0 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      if (i === 0) gl.generateMipmap(gl.TEXTURE_2D);
    });
    uniforms = Object.fromEntries(
      ['figure', 'parts', 'time', 'depth', 'grip', 'frown', 'smile', 'puff', 'red', 'gear', 'grab', 'pull', 'dent', 'hair', 'look', 'strings', 'open', 'zoom']
        .map((name) => [name, gl.getUniformLocation(program, name)]),
    );
    gl.uniform1i(uniforms.parts, 1);
  };
  setup();
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', setup);

  return {
    draw(p) {
      const width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2));
      const height = Math.round(width * ((FIGURE.height + MARGIN * 2) / (FIGURE.width + MARGIN * 2)));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      // 正弦的相位不能無限變大，手機的 highp 撐不住
      gl.uniform1f(uniforms.time, p.time % 1000);
      for (const name of ['depth', 'grip', 'frown', 'smile', 'puff', 'red', 'gear'] as const) gl.uniform1f(uniforms[name], p[name]);
      for (const name of ['grab', 'pull', 'dent', 'hair'] as const) gl.uniform2fv(uniforms[name], p[name]);
      gl.uniform4f(uniforms.look, ...p.lookL, ...p.lookR);
      gl.uniform4fv(uniforms.strings, p.strings);
      gl.uniform2f(uniforms.open, p.openL, p.openR);
      gl.uniform2f(uniforms.zoom, p.zoomL, p.zoomR);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}
