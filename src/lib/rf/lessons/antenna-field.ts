/**
 * 一排天線的波紋，刻成橘色的線：線在波峰上，粗細就是那裡的振幅，兩道波互相抵消的地方線會細到斷掉。
 * 每個像素把每根天線送來的波真的加一遍（WebGL2）。天線和波長都放大了幾百倍才看得見，
 * 所以離天線遠一點之後改用「很遠處」的算法，看到的方向才和真的一樣。
 *
 *   const field = createField();              // 沒有 WebGL2 回傳 null
 *   field?.draw(ctx, 寬, 高, { … });           // 畫進地圖的電波層
 */
import type { Coverage } from '../map/coverage';
import { LORA_MHZ } from '../map/sight';
import { SIGNAL } from '../map/waves';
import { fsplDb } from '../radio';
import { pattern, seats, sinOf, weights, type Row } from './antenna';

const MOST = 12;

const VERTEX = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size; uniform float ratio; uniform vec2 home; uniform float wave;
uniform int n; uniform float seat[${MOST}]; uniform float loud[${MOST}];
uniform float turn; uniform float scale; uniform float clock; uniform float reach;
uniform vec3 ink; uniform sampler2D land; uniform float landReach;
out vec4 color;
const float TAU = 6.28318530718;
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio - home;
  float r = max(length(p), 0.001);
  float side = p.x / r;
  float span = abs(seat[n - 1] - seat[0]) + wave;
  float far = smoothstep(span * 0.9, span * 2.4, r);
  vec2 sum = vec2(0.);
  for (int i = 0; i < n; i++) {
    float near = max(length(p - vec2(seat[i], 0.)), 0.001);
    float path = mix(near - r, -seat[i] * side, far);
    float phase = (path + seat[i] * turn) / wave * TAU;
    sum += loud[i] * mix(min(3., sqrt(r / near)), 1., far) * vec2(cos(phase), sin(phase));
  }
  float strong = length(sum) * scale;
  // 山後面比較小聲，線就細一點。真的差更多，但全部畫沒了就看不出是一條路
  float bearing = atan(p.x, -p.y) / TAU;
  float shade = mix(0.62, 1., texture(land, vec2(r / landReach, bearing)).r);
  float wide = min(0.34, pow(strong, 1.3) * 0.088) * shade;
  float crest = abs(fract(r / wave + atan(sum.y, sum.x) / TAU - clock + 0.5) - 0.5);
  float edge = (crest - wide) * wave;
  float cover = smoothstep(0.6 / ratio + 0.2, -0.6 / ratio - 0.2, edge) * smoothstep(0.012, 0.03, wide);
  // 前緣、離天線太近的地方淡掉
  cover *= smoothstep(reach, reach - wave, r) * smoothstep(wave * 0.12, wave * 0.4, r);
  // 亮路底下墊一層薄薄的橘，一眼就看得出它是一條路
  float wash = 0.26 * smoothstep(1.1, 2.8, strong) * smoothstep(0.35, 0.8, shade) * smoothstep(reach, reach - wave, r) * smoothstep(span * 0.5, span * 1.3, r);
  float all = max(cover * 0.92, wash);
  color = vec4(ink * all, all);
}`;

export interface FieldLook {
  /** 天線中心在畫面上的位置、波長，px */
  x: number;
  y: number;
  wave: number;
  row: Row;
  /** 走了幾個週期 */
  clock: number;
  /** 波前走到多遠，px */
  reach?: number;
  /** 一公里幾 px */
  kmPx: number;
}

export function createField(from: Coverage) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const slots = Object.fromEntries(['size', 'ratio', 'home', 'wave', 'n', 'seat', 'loud', 'turn', 'scale', 'clock', 'reach', 'ink', 'landReach'].map((s) => [s, at(s)]));

  // 山的影子只看地形，不看天線，所以算一次就好
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, from.rings, from.rays, 0, gl.RED, gl.UNSIGNED_BYTE, shadeOf(from));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.uniform3f(slots.ink, ...([1, 3, 5].map((i) => parseInt(SIGNAL.slice(i, i + 2), 16) / 255) as [number, number, number]));

  return {
    draw(ctx: CanvasRenderingContext2D, width: number, height: number, look: FieldLook) {
      const ratio = ctx.canvas.width / width;
      const [w, h] = [ctx.canvas.width, ctx.canvas.height];
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      const { row, wave } = look;
      const loud = weights(row);
      const turn = sinOf(row.aim);
      gl.uniform2f(slots.size, width, height);
      gl.uniform1f(slots.ratio, ratio);
      gl.uniform2f(slots.home, look.x, look.y);
      gl.uniform1f(slots.wave, wave);
      gl.uniform1i(slots.n, row.n);
      gl.uniform1fv(slots.seat, seats(row).map((s) => s * wave));
      gl.uniform1fv(slots.loud, loud);
      gl.uniform1f(slots.turn, turn);
      // 總功率固定：根數多了，每根就分到比較少
      gl.uniform1f(slots.scale, pattern(row)(turn) / loud.reduce((a, b) => a + b));
      gl.uniform1f(slots.clock, look.clock % 1);
      gl.uniform1f(slots.reach, Math.min(1e5, look.reach ?? 1e5));
      gl.uniform1f(slots.landReach, from.rings * from.step * look.kmPx);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      ctx.drawImage(canvas, 0, 0, width, height);
    },
  };
}

/** 地形多吃掉幾 dB → 線還剩幾成粗，0～255 */
function shadeOf(c: Coverage): Uint8Array {
  /** 完全沒被地形擋到的地方剩多少（拿掉距離的影響） */
  let top = -Infinity;
  for (let a = 0; a < c.rays; a++) for (let r = 0; r < c.rings; r++) top = Math.max(top, c.margin[a * c.rings + r] + fsplDb((r + 1) * c.step, LORA_MHZ));
  // 隔壁兩個方位一起平均，山影的邊才不會一條一條
  const loss = (a: number, r: number) => top - fsplDb((r + 1) * c.step, LORA_MHZ) - c.margin[((a + c.rays) % c.rays) * c.rings + r];
  const out = new Uint8Array(c.rays * c.rings);
  for (let a = 0; a < c.rays; a++) {
    for (let r = 0; r < c.rings; r++) {
      const db = (loss(a - 1, r) + 2 * loss(a, r) + loss(a + 1, r)) / 4;
      out[a * c.rings + r] = 255 * Math.min(1, Math.max(0, 1 - (db - 8) / 30)) ** 0.8;
    }
  }
  return out;
}
