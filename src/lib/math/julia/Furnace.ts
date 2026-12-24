/**
 * 把兩張燒過的紙畫到一張透明的 canvas 上。先試 WebGL，不行就換 Slow（CPU，低解析度）。
 *
 * 每張圖是一層：形狀變了就重新 measure 一張粗的（動的時候解析度看幀率調），
 * 停下來再一條一條補成細的。tint 每一幀都跑，所以圖不動時火還是會走，而且很便宜。
 */
import { MEASURE_GLSL, SOLID, TINT_GLSL, VERTEX, type Mood, type Sheet } from './burn';
import { Slow } from './Slow';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Frame {
  /** CSS px */
  width: number;
  height: number;
  time: number;
  /** 0 是地圖，1 是 Julia，疊在上面 */
  sheets: { sheet: Sheet; box: Box; mood: Mood }[];
  spark: { x: number; y: number; glow: number };
}
export interface Painter {
  paint(frame: Frame): void;
  /** 兩層都補細了 */
  readonly sharp: boolean;
  destroy(): void;
}

interface Texture {
  id: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}
interface Layer {
  key: string;
  quick: Texture;
  fine: Texture;
  /** 補細補到第幾列；等於高度就是補完了 */
  row: number;
}

const coarse = () => matchMedia('(pointer: coarse)').matches;

export class Furnace implements Painter {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext;
  private measureProgram!: Program;
  private tintProgram!: Program;
  private layers: Layer[] = [];
  /** 動的時候畫幾成解析度，看幀率自己調 */
  quality = coarse() ? 0.5 : 0.8;
  private lost = false;
  private last = 0;
  private pace = 16;
  private moved = 0;
  private rest = false;

  constructor(host: HTMLElement, onGone: () => void) {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('沒有 WebGL');
    this.gl = gl;
    this.build();
    host.append(this.canvas);

    let giveUp = 0;
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
      // 通常馬上就還回來；等不到就換 CPU 畫
      giveUp = window.setTimeout(onGone, 2000);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      clearTimeout(giveUp);
      this.layers = [];
      this.build();
      this.lost = false;
    });
  }

  private build(): void {
    const { gl } = this;
    this.measureProgram = new Program(gl, MEASURE_GLSL);
    this.tintProgram = new Program(gl, TINT_GLSL);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
  }

  get sharp(): boolean {
    return this.layers.length > 0 && this.layers.every((l) => l.row >= l.fine.h);
  }

  paint(frame: Frame): void {
    if (this.lost) return;
    const { gl, canvas } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const [w, h] = [Math.round(frame.width * dpr), Math.round(frame.height * dpr)];
    const resized = canvas.width !== w || canvas.height !== h;
    if (resized) {
      canvas.width = w;
      canvas.height = h;
    }

    let moving = false;
    frame.sheets.forEach(({ sheet, box }, i) => {
      const layer = (this.layers[i] ??= { key: '', quick: this.texture(), fine: this.texture(), row: 0 });
      const key = JSON.stringify([sheet, box.w, box.h, dpr]);
      if (key !== layer.key) {
        layer.key = key;
        layer.row = 0;
        this.fit(layer.quick, box, dpr * this.quality);
        this.measure(layer.quick, sheet);
        // 像素比是 1 的螢幕補到兩倍，縮回來才沒有鋸齒
        this.fit(layer.fine, box, Math.min(Math.max(dpr * 1.25, 2), Math.sqrt((coarse() ? 2.6e6 : 5.5e6) / (box.w * box.h))));
        moving ||= i === 1;
      }
    });
    this.adapt(moving);
    if (!moving) {
      const layer = this.layers.find((l) => l.row < l.fine.h);
      if (layer) {
        const rows = Math.ceil((coarse() ? 1.6e5 : 4.5e5) * this.quality ** 2 / layer.fine.w);
        this.measure(layer.fine, frame.sheets[this.layers.indexOf(layer)].sheet, layer.row, rows);
        layer.row += rows;
      }
    }

    // 圖沒在動，只剩火在走：隔一幀畫一次就夠了，省電
    this.rest = !moving && !resized && this.sharp && !this.rest;
    if (this.rest) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    const p = this.tintProgram.use();
    p.set('screen', w, h);
    p.set('dpr', dpr);
    p.set('time', frame.time);
    p.set('spark', frame.spark.x, frame.spark.y, frame.spark.glow);
    frame.sheets.forEach(({ box, mood }, i) => {
      const layer = this.layers[i];
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, (layer.row >= layer.fine.h ? layer.fine : layer.quick).id);
      gl.uniform1i(p.at(`sheets[${i}]`), i);
      p.set(`boxes[${i}]`, box.x, box.y, box.w, box.h);
      p.set(`moods[${i}]`, mood.heat, mood.ash);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** 連續動的時候才量：慢了就畫粗一點，有餘裕再加回來 */
  private adapt(moving: boolean): void {
    const now = performance.now();
    const gap = now - this.last;
    this.last = now;
    this.moved = moving && gap < 200 ? this.moved + 1 : 0;
    if (this.moved < 6) {
      this.pace = 16;
      return;
    }
    this.pace += (gap - this.pace) * 0.12;
    if (this.pace > 23) {
      this.quality = Math.max(this.quality * 0.88, 0.25);
      this.pace = 17;
    } else if (this.pace < 17.6 && this.moved % 40 === 0) this.quality = Math.min(this.quality * 1.08, 1);
  }

  private measure(target: Texture, sheet: Sheet, row = 0, rows = target.h): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, row, target.w, rows);
    const p = this.measureProgram.use();
    p.set('size', target.w, target.h);
    gl.uniform1i(p.at('map'), sheet.c ? 0 : 1);
    p.set('seed', sheet.c?.x ?? 0, sheet.c?.y ?? 0);
    p.set('center', sheet.center.x, sheet.center.y);
    p.set('high', sheet.high);
    p.set('tall', sheet.tall);
    p.set('limit', sheet.limit);
    p.set('edge', Math.min(sheet.edge, SOLID * 10));
    gl.uniform1i(p.at('hollow'), sheet.hollow ? 1 : 0);
    p.set('home', sheet.home?.x ?? 0, sheet.home?.y ?? 0, sheet.home ? 1 : 0);
    p.set('period', sheet.period);
    p.set('pull', sheet.pull);
    p.set('grown', sheet.grown);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }

  private texture(): Texture {
    const { gl } = this;
    const id = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, id);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    return { id, fbo: gl.createFramebuffer()!, w: 0, h: 0 };
  }

  private fit(target: Texture, box: Box, scale: number): void {
    const { gl } = this;
    const w = Math.max(2, Math.min(Math.round(box.w * scale), 4096));
    const h = Math.max(2, Math.min(Math.round(box.h * scale), 4096));
    if (target.w === w && target.h === h) return;
    target.w = w;
    target.h = h;
    gl.bindTexture(gl.TEXTURE_2D, target.id);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.id, 0);
  }

  /** 驗收用：著色器量出來的四個數，由下往上一列一列 */
  probe(sheet: Sheet, w: number, h: number): Uint8Array {
    const { gl } = this;
    const target = this.texture();
    this.fit(target, { x: 0, y: 0, w, h }, 1);
    this.measure(target, sheet);
    const out = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  }

  destroy(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.remove();
  }
}

class Program {
  private readonly id: WebGLProgram;
  private readonly places = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: WebGLRenderingContext,
    fragment: string,
  ) {
    const id = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`著色器編不過：${gl.getShaderInfoLog(shader)}`);
      gl.attachShader(id, shader);
    }
    gl.bindAttribLocation(id, 0, 'p');
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`著色器接不起來：${gl.getProgramInfoLog(id)}`);
    this.id = id;
  }

  use(): this {
    this.gl.useProgram(this.id);
    return this;
  }
  at(name: string): WebGLUniformLocation | null {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.id, name));
    return this.places.get(name)!;
  }
  set(name: string, ...v: number[]): void {
    const at = this.at(name);
    if (v.length === 1) this.gl.uniform1f(at, v[0]);
    else if (v.length === 2) this.gl.uniform2f(at, v[0], v[1]);
    else if (v.length === 3) this.gl.uniform3f(at, v[0], v[1], v[2]);
    else this.gl.uniform4f(at, v[0], v[1], v[2], v[3]);
  }
}

export function createPainter(host: HTMLElement, plain = false): Painter & { readonly canvas: HTMLCanvasElement } {
  if (plain) return new Slow(host);
  let painter: Painter & { readonly canvas: HTMLCanvasElement };
  const shell = {
    get canvas() {
      return painter.canvas;
    },
    get sharp() {
      return painter.sharp;
    },
    paint: (frame: Frame) => painter.paint(frame),
    destroy: () => painter.destroy(),
  };
  const swap = () => {
    painter?.canvas.remove();
    painter = new Slow(host);
  };
  try {
    painter = new Furnace(host, swap);
  } catch (error) {
    console.info('沒有 WebGL，改用 CPU 慢慢畫', error);
    swap();
  }
  return shell;
}
