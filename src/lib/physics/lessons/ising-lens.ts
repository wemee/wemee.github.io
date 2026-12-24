/**
 * 顯微鏡的目鏡：把 128×128 根小磁針畫成一片染了色的組織。
 * 低倍時看到兩種顏色的磁區與中間那層膜，高倍時每一格就是一根真的磁針。
 * 用 WebGL 只是因為要每一幀平滑整片格子；資料就是一張 128×128 的灰階圖。
 * 沒有 WebGL 的瀏覽器退回最樸素的兩色格子，玩法一樣。
 */
import { SIDE } from './ising';

const VERTEX = 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}';

const FRAGMENT = `
precision highp float;
varying vec2 v;
uniform sampler2D spins;
uniform float cells;   // 直徑看得到幾格
uniform vec2 center;   // 看著哪一格
uniform vec4 heat;     // 手指：x、y（格）、半徑、按得多深 0～1
uniform float pole;    // 0 是熱的；1、-1 是磁鐵，要底下朝上、朝下
uniform float time;
uniform float pixel;   // 一個像素是多少格

const float N = ${SIDE}.;

float spin(vec2 c) { return texture2D(spins, c / N).r * 2. - 1.; }

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

/* 低倍：染色切片 */
vec3 tissue(vec2 c) {
  // 兩圈模糊：近的決定邊界在哪，遠的決定離邊界多深
  float near = spin(c) * 2.;
  float far = 0.;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.0472;
    vec2 d = vec2(cos(a), sin(a));
    near += spin(c + d * .85);
    far += spin(c + d * 2.6) + spin(c + d.yx * vec2(4.6, -4.6));
  }
  near /= 8.;
  far = far / 12. * .6 + near * .4;

  float grain = noise(c * 1.7) * .6 + noise(c * vec2(.45, .9) + 9.) * .4 - .5;
  float side = smoothstep(-.2, .2, near + grain * .1);
  float deep = clamp(abs(far) * 1.25, 0., 1.);
  vec3 cream = mix(vec3(.93, .66, .62), vec3(.985, .885, .815), deep) + grain * .055;
  vec3 plum = mix(vec3(.69, .27, .47), vec3(.39, .10, .285), deep) + grain * .05;
  vec3 col = mix(plum, cream, side);
  // 兩派中間那層膜
  float wall = 1. - smoothstep(.0, .42, abs(near));
  col = mix(col, vec3(.25, .045, .19), wall * wall * .62 * smoothstep(.12, .55, abs(far) + .25));
  return col;
}

/* 高倍：一格一根磁針，v 從 1 走到 -1 就是轉半圈 */
vec3 needles(vec2 c) {
  vec2 id = floor(c);
  vec2 u = c - id - .5;
  float s = spin(id + .5);
  vec3 col = mix(vec3(.45, .13, .33), vec3(.975, .87, .80), smoothstep(-.6, .6, s));
  // 每一格是一個淺淺的軸承座
  float r = length(u);
  float aa = pixel * 1.4;
  col *= 1. - .16 * smoothstep(.47 - aa, .47, max(abs(u.x), abs(u.y)));
  col = mix(col, col * 1.07 + .02, 1. - smoothstep(.43 - aa, .43, r));
  col *= 1. - .22 * (1. - smoothstep(0., .035, abs(r - .43)));
  float a = (1. - s) * 1.5708;
  // 有的從左邊轉、有的從右邊轉，才不會整排一起倒
  if (hash(id) > .5) a = -a;
  mat2 turn = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec2 shade = turn * (u + vec2(-.028, .045));
  vec2 q = turn * u;
  float body = abs(q.x) / .115 + abs(q.y) / .4;
  float under = abs(shade.x) / .115 + abs(shade.y) / .4;
  float e = aa * 9.;
  col = mix(col, col * .62, 1. - smoothstep(1. - e, 1. + e, under));
  // 奶油色是紅尖朝上，和頁面上的圖例、「站同一邊」的說法一致
  vec3 metal = q.y < 0. ? vec3(.83, .17, .10) : vec3(.97, .95, .89);
  metal *= q.x > 0. ? .84 : 1.06;
  col = mix(col, vec3(.13, .10, .09), 1. - smoothstep(1.16 - e, 1.16 + e, body));
  col = mix(col, metal, 1. - smoothstep(1. - e, 1. + e, body));
  col = mix(col, vec3(.16, .14, .12), 1. - smoothstep(.052 - aa, .052 + aa, r));
  col = mix(col, vec3(.86, .74, .42), 1. - smoothstep(.034 - aa, .034 + aa, r));
  return col;
}

void main() {
  float r = length(v);
  if (r > 1.) { gl_FragColor = vec4(0.); return; }
  // 鏡片邊緣微微變形
  vec2 q = v * (1. + .045 * r * r);
  vec2 c = center + q * vec2(1., -1.) * cells * .5;

  // 格子頭尾相接，手指按在邊上時另一頭也算
  vec2 h = mod(c - heat.xy + N * .5, N) - N * .5;
  float warm = heat.w * exp(-dot(h, h) / (heat.z * heat.z * 1.1));
  bool magnet = pole != 0.;
  // 熱氣讓底下的影像晃
  if (!magnet) c += warm * vec2(sin(c.y * 1.9 + time * 13.), cos(c.x * 1.7 - time * 11.)) * .4;

  float close = smoothstep(.055, .025, pixel);
  vec3 col = close < 1. ? tissue(c) : vec3(0.);
  if (close > 0.) col = mix(col, needles(c), close);

  if (magnet) {
    // 磁鐵：一圈一圈往外推的力線，邊上一道亮的
    float d = length(h) / heat.z;
    float lines = pow(.5 + .5 * sin(d * 20. - time * 9.), 5.) * smoothstep(1.02, .75, d) * smoothstep(.0, .25, d);
    float rim = smoothstep(.07, .0, abs(d - 1.));
    vec3 field = pole > 0. ? vec3(.62, .20, .30) : vec3(.86, .66, .92);
    col = mix(col, field, (lines * .5 + rim * .9) * heat.w);
  } else {
    // 手指底下燒成橘色
    col = mix(col, col * vec3(1.12, .86, .62) + vec3(.34, .13, .0), warm * .85);
  }

  // 透射光：中間亮、邊緣暗，最外圈有一點點色差
  col *= 1.05 - .14 * r * r;
  col *= 1. - .82 * smoothstep(.80, 1.02, r);
  col += vec3(.10, .03, -.05) * smoothstep(.90, .955, r) * (1. - smoothstep(.955, .985, r));
  col += vec3(-.02, .03, .11) * smoothstep(.955, .985, r) * (1. - smoothstep(.985, 1., r));
  float edge = 1. - smoothstep(.996, 1., r);
  gl_FragColor = vec4(col * edge, edge);
}`;

export interface LensFrame {
  /** 每一格 0～1：1 朝上、0 朝下，中間是正在翻 */
  field: Uint8Array;
  cells: number;
  center: { x: number; y: number };
  /** 手指。side 是 0 就是熱的，1、-1 是磁鐵 */
  heat: { x: number; y: number; r: number; glow: number; side: number };
  time: number;
}

export class Lens {
  readonly canvas = document.createElement('canvas');
  private paint: (frame: LensFrame) => void;

  constructor(host: HTMLElement) {
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    host.append(this.canvas);
    // preserveDrawingBuffer：減少動態時不是每一幀都重畫，少了它畫面會被清掉
    const gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    this.paint = gl ? this.withGL(gl) : this.plain();
  }

  private fit() {
    const size = Math.round(this.canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (size > 0 && this.canvas.width !== size) this.canvas.width = this.canvas.height = size;
    return this.canvas.width;
  }

  draw(frame: LensFrame) {
    this.paint(frame);
  }

  /** 畫面上的一點 → 哪一格；在圓外面回 null */
  cellAt(event: { clientX: number; clientY: number }, cells: number, center: { x: number; y: number }): { x: number; y: number } | null {
    const box = this.canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = ((event.clientY - box.top) / box.height) * 2 - 1;
    const r2 = x * x + y * y;
    if (r2 > 1) return null;
    const bend = (1 + 0.045 * r2) * cells * 0.5;
    return { x: center.x + x * bend, y: center.y + y * bend };
  }

  private withGL(gl: WebGLRenderingContext) {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? '著色器編譯失敗');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      // 格子頭尾相接，貼圖也照樣接起來
      [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT],
    ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const [cells, center, heat, pole, time, pixel] = ['cells', 'center', 'heat', 'pole', 'time', 'pixel'].map(u);
    return (f: LensFrame) => {
      const size = this.fit();
      gl.viewport(0, 0, size, size);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, SIDE, SIDE, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, f.field);
      gl.uniform1f(cells, f.cells);
      gl.uniform2f(center, f.center.x, f.center.y);
      gl.uniform4f(heat, f.heat.x, f.heat.y, f.heat.r, f.heat.glow);
      gl.uniform1f(pole, f.heat.side);
      gl.uniform1f(time, f.time % 1000);
      gl.uniform1f(pixel, f.cells / size);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  private plain() {
    const g = this.canvas.getContext('2d')!;
    const small = document.createElement('canvas');
    small.width = small.height = SIDE;
    const sg = small.getContext('2d')!;
    const image = sg.createImageData(SIDE, SIDE);
    return (f: LensFrame) => {
      const size = this.fit();
      for (let i = 0; i < f.field.length; i++) {
        const t = f.field[i] / 255;
        image.data.set([110 + 138 * t, 28 + 196 * t, 78 + 128 * t, 255], i * 4);
      }
      sg.putImageData(image, 0, 0);
      const scale = size / f.cells;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, size, size);
      g.save();
      g.beginPath();
      g.arc(size / 2, size / 2, size / 2, 0, 7);
      g.clip();
      g.imageSmoothingEnabled = false;
      g.setTransform(scale, 0, 0, scale, size / 2 - f.center.x * scale, size / 2 - f.center.y * scale);
      g.drawImage(small, 0, 0);
      if (f.heat.glow > 0) {
        g.fillStyle = `rgb(${f.heat.side ? '220 170 240' : '255 150 40'} / ${f.heat.glow * 0.5})`;
        g.beginPath();
        g.arc(f.heat.x, f.heat.y, f.heat.r, 0, 7);
        g.fill();
      }
      g.restore();
    };
  }
}
