/**
 * 石室的畫面（WebGL2，沒有用 three：整面牆是一張高度圖，自己寫比較小也比較準）。
 * 只負責畫：給它一份狀態就畫一幀，不知道擲筊的規則。
 */
import type { FaceParams } from '@/lib/face/emotions';
import { browShape, clamp, eyeShape, mouthShape, pupilOpacity, pupilPos, tearPath } from '@/lib/face/geometry';
import { BALLS, COM, rotate, surface, type Pose, type Vec3 } from './blocks';
import { FONT, type Target } from './glyphs';
import { headMesh } from './head';
import { faceToWall, type Cell, type Layout } from './layout';
import * as S from './shaders';

export interface Frame {
  time: number;
  lamp: Vec3;
  /** 0 熄了，1 平常 */
  flame: number;
  /** 火苗往哪邊倒 */
  lean: number;
  face: FaceParams;
  blocks: [Pose, Pose];
  /** 視差：眼睛偏移多少 */
  sway: [number, number];
  caret: Cell | null;
  seal: number;
  flash: number;
  /** 滑鼠在筊上 */
  pick: number;
  /** 石屑與沙：x, y, z, 大小, 透明度 */
  dust: Float32Array;
  dustCount: number;
}

type GL = WebGL2RenderingContext;
const TEAL: Vec3 = [0.13, 0.86, 0.7];
const EMBER: Vec3 = [1, 0.2, 0.05];
const MOTES = 110;
/** 同時最多幾粒石屑與沙 */
export const MAX_DUST = 1500;

class Program {
  readonly id: WebGLProgram;
  private places = new Map<string, WebGLUniformLocation | null>();

  constructor(private gl: GL, vs: string, fs: string, attributes: string[]) {
    const id = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(id, shader);
      gl.deleteShader(shader);
    }
    attributes.forEach((name, i) => gl.bindAttribLocation(id, i, name));
    gl.linkProgram(id);
    this.id = id;
  }

  /** 連結結果留到第一次使用才問，才不會卡住平行編譯 */
  check() {
    const { gl, id } = this;
    if (gl.getProgramParameter(id, gl.LINK_STATUS) || gl.isContextLost()) return;
    const logs = gl.getAttachedShaders(id)!.map((s) => gl.getShaderInfoLog(s)).join('\n');
    throw new Error(`shader 編譯失敗：${logs}${gl.getProgramInfoLog(id)}`);
  }

  at(name: string) {
    let place = this.places.get(name);
    if (place === undefined) this.places.set(name, (place = this.gl.getUniformLocation(this.id, name)));
    return place;
  }
}

interface Mesh {
  vao: WebGLVertexArrayObject;
  count: number;
}

export interface Scene {
  resize(layout: Layout, pixelRatio: number): Target;
  /** 刻字改過了 */
  touchText(): void;
  draw(frame: Frame): void;
  destroy(): void;
}

/** 開不起來（沒有 WebGL2 或不能畫進浮點貼圖）就回 null，頁面改放一張圖 */
export function createScene(canvas: HTMLCanvasElement): Scene | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'))) return null;

  const P = {
    noise: new Program(gl, S.QUAD_VS, S.NOISE_FS, ['aAt']),
    base: new Program(gl, S.QUAD_VS, S.STATIC_FS, ['aAt']),
    facet: new Program(gl, S.FACET_VS, S.FACET_FS, ['aVertex']),
    dynamic: new Program(gl, S.QUAD_VS, S.DYNAMIC_FS, ['aAt']),
    wall: new Program(gl, S.WALL_VS, S.WALL_FS, ['aAt']),
    floor: new Program(gl, S.FLOOR_VS, S.FLOOR_FS, ['aAt']),
    block: new Program(gl, S.BLOCK_VS, S.BLOCK_FS, ['aAt', 'aNormal', 'aKind']),
    lamp: new Program(gl, S.LAMP_VS, S.LAMP_FS, ['aAt']),
    dust: new Program(gl, S.DUST_VS, S.DUST_FS, ['aAt', 'aAlpha']),
  };
  Object.values(P).forEach((p) => p.check());

  // 上傳的都是一兩個位元組一格的圖，寬度不會是 4 的倍數
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  // ── 模型 ──

  const mesh = (data: Float32Array, sizes: number[], indices?: Uint32Array): Mesh => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = sizes.reduce((a, b) => a + b, 0) * 4;
    let offset = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
      offset += size * 4;
    });
    if (indices) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }
    return { vao, count: indices ? indices.length : data.length / (stride / 4) };
  };
  const grid = (cols: number, rows: number) => {
    const data = new Float32Array((cols + 1) * (rows + 1) * 2);
    for (let y = 0, i = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) (data[i++] = x / cols), (data[i++] = y / rows);
    return mesh(data, [2], strip(cols, rows, 0));
  };
  const quad = grid(1, 1);
  const coarse = grid(120, 72);
  const fine = grid(150, 250);
  const head = headMesh();
  const facets = mesh(head.data, [4]);
  const block = blockMesh();
  const blocks = mesh(block.data, [3, 3, 3], block.indices);

  // 飄浮的灰塵固定不變，石屑每幀更新，放在同一個 buffer 的後段
  const dustData = new Float32Array((MOTES + MAX_DUST) * 5);
  for (let i = 0; i < MOTES; i++) {
    const r = (n: number) => (Math.sin(i * n + 1.3) * 43758.5453) % 1;
    dustData.set([Math.abs(r(12.9)) * 12, Math.abs(r(78.2)) * 8, 0.6 + Math.abs(r(37.7)) * 3.6, 1.6 + Math.abs(r(9.1)) * 3.4, -(i + 1) / MOTES], i * 5);
  }
  const dustVao = gl.createVertexArray()!;
  gl.bindVertexArray(dustVao);
  const dustBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, dustBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, dustData, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);

  // ── 貼圖 ──

  const texture = (filter: number, wrap: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };
  const buffer = gl.createFramebuffer();
  /** 畫進貼圖 */
  const into = (t: WebGLTexture, w: number, h: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
  };

  const grain = texture(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA8, 512, 512);
  into(grain, 512, 512);
  gl.useProgram(P.noise.id);
  gl.uniform4f(P.noise.at('uRect'), 0, 0, 1, 1);
  gl.bindVertexArray(quad.vao);
  gl.drawElements(gl.TRIANGLES, quad.count, gl.UNSIGNED_INT, 0);
  gl.bindTexture(gl.TEXTURE_2D, grain);
  gl.generateMipmap(gl.TEXTURE_2D);

  const sealTexture = texture(gl.LINEAR, gl.CLAMP_TO_EDGE);
  const drawSeal = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    // 紅色通道是印泥蓋到的地方，綠色通道是留白的「允」和框
    g.fillStyle = '#f00';
    g.beginPath();
    g.roundRect(12, 10, 232, 236, 16);
    g.fill();
    g.strokeStyle = g.fillStyle = '#ff0';
    g.lineWidth = 7;
    g.strokeRect(27, 26, 202, 204);
    g.font = `700 186px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('允', 128, 194);
    g.lineWidth = 5;
    g.strokeText('允', 128, 194);
    gl.bindTexture(gl.TEXTURE_2D, sealTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  };
  drawSeal();

  // ── 版面 ──

  let L: Layout;
  let rect: [number, number, number, number] = [0, 0, 1, 1];
  let patch: [number, number, number, number] = [0, 0, 1, 1];
  let texW = 1;
  let texH = 1;
  let baseTexture: WebGLTexture | null = null;
  let heightTexture: WebGLTexture | null = null;
  let textTexture: WebGLTexture | null = null;
  let stale = true;
  let faceKey = '';

  const bind = (unit: number, t: WebGLTexture | null, place: WebGLUniformLocation | null) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(place, unit);
  };

  const resize = (layout: Layout, pixelRatio: number): Target => {
    L = layout;
    canvas.width = Math.round(layout.width * pixelRatio);
    canvas.height = Math.round(layout.height * pixelRatio);
    const margin = 0.6;
    rect = [layout.view.x0 - margin, -0.3, layout.view.x1 - layout.view.x0 + margin * 2, layout.view.y1 + 0.3 + margin];
    const density = Math.min(clamp(layout.unit * pixelRatio * 1.1, 130, 230), Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 2048) / rect[2]);
    texW = Math.ceil(rect[2] * density);
    texH = Math.ceil(rect[3] * density);
    patch = [-layout.niche.half, -0.12, layout.niche.half * 2, layout.headTop - 0.5 * layout.headScale + 0.12];

    for (const t of [baseTexture, heightTexture, textTexture]) gl.deleteTexture(t);
    const levels = Math.floor(Math.log2(Math.max(texW, texH))) + 1;
    baseTexture = texture(gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, texW, texH);
    heightTexture = texture(gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, texW, texH);
    textTexture = texture(gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, texW, texH, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(texW * texH * 2));

    into(baseTexture, texW, texH);
    gl.useProgram(P.base.id);
    gl.uniform4fv(P.base.at('uRect'), rect);
    const box = (b: { x0: number; y0: number; x1: number; y1: number }) => [b.x0, b.y0, b.x1, b.y1];
    gl.uniform4fv(P.base.at('uQ'), box(layout.question));
    gl.uniform4fv(P.base.at('uA'), box(layout.answers));
    gl.uniform4fv(P.base.at('uL'), box(layout.lintel));
    gl.uniform2f(P.base.at('uNiche'), layout.niche.half, layout.niche.top);
    gl.uniform1f(P.base.at('uPortrait'), Number(layout.portrait));
    gl.bindVertexArray(quad.vao);
    gl.drawElements(gl.TRIANGLES, quad.count, gl.UNSIGNED_INT, 0);
    gl.useProgram(P.facet.id);
    gl.uniform4fv(P.facet.at('uRect'), rect);
    gl.uniform2f(P.facet.at('uHead'), layout.headScale, layout.headTop);
    gl.bindVertexArray(facets.vao);
    gl.drawArrays(gl.TRIANGLES, 0, facets.count);
    stale = true;

    return {
      width: texW,
      height: texH,
      x0: rect[0],
      y1: rect[1] + rect[3],
      density,
      upload(x, y, size, data) {
        // 超出牆外的字（視窗小得離譜時）就不畫，不要讓整張圖壞掉
        if (x < 0 || y < 0 || x + size > texW || y + size > texH) return;
        gl.bindTexture(gl.TEXTURE_2D, textTexture);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, size, size, gl.RG, gl.UNSIGNED_BYTE, data);
        stale = true;
      },
    };
  };

  /** 五官的數字，牆的烘焙和上色都要用 */
  const faceUniforms = (p: Program, f: FaceParams) => {
    const eyes = [eyeShape('left', f), eyeShape('right', f)];
    gl.uniform4fv(p.at('uEyeA'), eyes.flatMap((e) => [e.cx, e.halfW, e.leftY, e.rightY]));
    gl.uniform3fv(p.at('uEyeB'), eyes.flatMap((e) => [e.topY, e.bottomY, 0]));
    gl.uniform3f(p.at('uTear'), 126, 246 + f.tear * 46, clamp(f.tear, 0, 1));
    gl.uniform2f(p.at('uHead'), L.headScale, L.headTop);
  };

  const bakeHeight = (f: FaceParams) => {
    // 視線不影響高度，其他參數沒變就不用重烘
    const { gazeX, gazeY, glow, ...shape } = f;
    const key = Object.values(shape).map((v) => v.toFixed(4)).join();
    if (!stale && key === faceKey) return;
    faceKey = key;
    stale = false;
    into(heightTexture!, texW, texH);
    const p = P.dynamic;
    gl.useProgram(p.id);
    gl.uniform4fv(p.at('uRect'), rect);
    bind(0, baseTexture, p.at('uBase'));
    bind(1, textTexture, p.at('uText'));
    faceUniforms(p, f);
    const brows = [browShape('left', f), browShape('right', f)];
    gl.uniform4fv(p.at('uBrowA'), brows.flatMap((b) => [b.outerX, b.outerY, b.innerX, b.innerY]));
    gl.uniform1fv(p.at('uBrowM'), brows.map((b) => b.midY));
    const m = mouthShape(f);
    gl.uniform4f(p.at('uMouthA'), m.cx, m.halfW, m.leftY, m.rightY);
    gl.uniform4f(p.at('uMouthB'), m.topY, m.bottomY, clamp(f.grit, 0, 1), f.mouthCurve);
    gl.bindVertexArray(quad.vao);
    gl.drawElements(gl.TRIANGLES, quad.count, gl.UNSIGNED_INT, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, heightTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
  };

  // ── 一幀 ──

  const draw = (s: Frame) => {
    if (gl.isContextLost()) return;
    bakeHeight(s.face);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0.01, 0.014, 0.018, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const eye: Vec3 = [L.eye[0] + s.sway[0], L.eye[1] + s.sway[1], L.eye[2]];
    const matrix = windowMatrix(eye, L.view);
    const pupils = [pupilPos('left', s.face), pupilPos('right', s.face)];
    const shine = pupilOpacity(s.face) * (0.35 + s.face.glow * 0.8);
    const hot = clamp((s.face.grit - 0.1) * 1.6, 0, 1);
    const color = TEAL.map((c, i) => c + (EMBER[i] - c) * hot);
    const gaze = pupils.flatMap((p) => {
      const w = faceToWall(L, p.cx, p.cy);
      return [w.x, w.y, 0.78 * L.headScale, shine];
    });
    const balls = s.blocks.flatMap((pose) =>
      BALLS.flatMap((b) => {
        const r = rotate(pose.q, b.at);
        return [pose.p[0] + r[0], pose.p[1] + r[1], pose.p[2] + r[2], b.r];
      }),
    );
    const pool: [number, number, number, number] = [0, 0, (L.area.z0 + L.area.z1) / 2, L.portrait ? 1.7 : 2.5];

    const use = (p: Program) => {
      gl.useProgram(p.id);
      gl.uniformMatrix4fv(p.at('uVP'), false, matrix);
      gl.uniform3fv(p.at('uEye'), eye);
      gl.uniform3fv(p.at('uLamp'), s.lamp);
      gl.uniform1f(p.at('uFlame'), s.flame);
      gl.uniform1f(p.at('uTime'), s.time);
      gl.uniform1f(p.at('uFlash'), s.flash);
      gl.uniform2f(p.at('uScreen'), canvas.width, canvas.height);
      gl.uniform4fv(p.at('uBalls'), balls);
      gl.uniform4fv(p.at('uGaze'), gaze);
      gl.uniform3fv(p.at('uGazeColor'), color);
      gl.uniform4fv(p.at('uPool'), pool);
      return p;
    };
    const show = (m: Mesh) => {
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
    };

    let p = use(P.block);
    bind(1, grain, p.at('uGrain'));
    gl.uniform1f(p.at('uPick'), s.pick);
    for (const pose of s.blocks) {
      gl.uniform3fv(p.at('uAt'), pose.p);
      gl.uniform4fv(p.at('uTurn'), pose.q);
      show(blocks);
    }

    p = use(P.wall);
    bind(0, heightTexture, p.at('uH'));
    bind(1, grain, p.at('uGrain'));
    bind(2, sealTexture, p.at('uSealTex'));
    gl.uniform4fv(p.at('uRect'), rect);
    faceUniforms(p, s.face);
    gl.uniform4fv(p.at('uPupil'), pupils.flatMap((u) => [u.cx, u.cy, u.r, shine]));
    if (s.caret) gl.uniform3f(p.at('uCaret'), s.caret.x + s.caret.size / 2, s.caret.y - s.caret.size * 0.12, s.caret.size);
    else gl.uniform3f(p.at('uCaret'), 0, 0, 0);
    // 蓋在下聯的落款處
    const q = L.answers;
    const stamp = Math.min((q.x1 - q.x0) * 0.72, 0.8);
    gl.uniform1f(p.at('uSeal'), s.seal);
    gl.uniform3f(p.at('uSealAt'), (q.x0 + q.x1) / 2, q.y0 + stamp * 0.78, stamp * (1 + (1 - Math.min(s.seal, 1)) * 0.7));
    gl.uniform4fv(p.at('uPatch'), patch);
    gl.uniform4f(p.at('uSkip'), 0, 0, 0, 0);
    show(fine);
    gl.uniform4fv(p.at('uPatch'), rect);
    gl.uniform4f(p.at('uSkip'), patch[0], patch[1], patch[0] + patch[2], patch[1] + patch[3]);
    show(coarse);

    p = use(P.floor);
    bind(1, grain, p.at('uGrain'));
    gl.uniform4f(p.at('uPatch'), rect[0], -0.5, rect[2], 6);
    gl.uniform2f(p.at('uHead'), L.headScale, L.headTop);
    show(quad);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    p = use(P.dust);
    dustData.set(s.dust.subarray(0, s.dustCount * 5), MOTES * 5);
    gl.bindBuffer(gl.ARRAY_BUFFER, dustBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dustData.subarray(0, (MOTES + s.dustCount) * 5));
    gl.uniform1f(p.at('uDpr'), (canvas.width / L.width) * (L.portrait ? 0.8 : 1));
    gl.uniform4f(p.at('uBoxD'), L.view.x0 - 0.5, 0, L.view.x1 - L.view.x0 + 1, L.view.y1 + 0.5);
    gl.bindVertexArray(dustVao);
    gl.drawArrays(gl.POINTS, 0, MOTES + s.dustCount);

    // 燈拿在手上，不會被牆擋住
    gl.disable(gl.DEPTH_TEST);
    p = use(P.lamp);
    gl.uniform1f(p.at('uLean'), s.lean);
    gl.uniform3fv(p.at('uCenter'), s.lamp);
    gl.uniform1i(p.at('uKind'), 0);
    gl.uniform2f(p.at('uSize'), 2.1, 2.1);
    show(quad);
    gl.uniform1i(p.at('uKind'), 1);
    const k = L.portrait ? 0.42 : 0.46;
    gl.uniform2f(p.at('uSize'), k, k);
    show(quad);
    gl.depthMask(true);
  };

  return {
    resize,
    touchText() {
      drawSeal();
      stale = true;
    },
    draw,
    destroy: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

/** 螢幕是一扇窗：牆面永遠和窗框對齊，眼睛動的時候只有凸出來的東西會移位 */
function windowMatrix(eye: Vec3, view: Layout['view']): Float32Array {
  const near = 0.5;
  const far = 24;
  const k = near / eye[2];
  const l = (view.x0 - eye[0]) * k, r = (view.x1 - eye[0]) * k;
  const b = (view.y0 - eye[1]) * k, t = (view.y1 - eye[1]) * k;
  const sx = (2 * near) / (r - l), sy = (2 * near) / (t - b);
  const ox = (r + l) / (r - l), oy = (t + b) / (t - b);
  const za = -(far + near) / (far - near), zb = (-2 * far * near) / (far - near);
  const [x, y, z] = eye;
  // 投影 × 平移，直接乘開
  return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, ox, oy, za, -1, -sx * x - ox * z, -sy * y - oy * z, -za * z + zb, z]);
}

const strip = (cols: number, rows: number, from: number) => {
  const out = new Uint32Array(cols * rows * 6);
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = from + y * (cols + 1) + x;
      const c = a + cols + 1;
      out.set([a, a + 1, c, a + 1, c + 1, c], i);
      i += 6;
    }
  }
  return out;
};

/** 一片筊：凸面和平面各一張網格，接縫處法線分開，邊緣才會銳利 */
function blockMesh() {
  const U = 44;
  const V = 18;
  const data: number[] = [];
  const at = (u: number, v: number, dome: boolean): Vec3 => {
    const s = surface(u, v);
    return [s.x, (dome ? -s.depth : 0) - COM.y, s.z - COM.z];
  };
  for (const dome of [true, false]) {
    for (let j = 0; j <= V; j++) {
      // 靠近邊緣的地方彎得急，格子排密一點
      const v = Math.sin(((j / V) * 2 - 1) * Math.PI * 0.5);
      for (let i = 0; i <= U; i++) {
        const u = Math.sin(((i / U) * 2 - 1) * Math.PI * 0.5);
        const p = at(u, v, dome);
        let n: Vec3 = [0, 1, 0];
        if (dome) {
          const e = 0.012;
          const [cu, cv] = [clamp(u, -0.985, 0.985), clamp(v, -0.96, 0.96)];
          const a = at(cu + e, cv, true), b = at(cu - e, cv, true), c = at(cu, cv + e, true), d = at(cu, cv - e, true);
          const x = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], y = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
          n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
          const size = Math.hypot(...n) * (n[1] > 0 ? -1 : 1);
          n = [n[0] / size, n[1] / size, n[2] / size];
        }
        data.push(...p, ...n, u, v, dome ? 1 : 0);
      }
    }
  }
  const size = (U + 1) * (V + 1);
  const a = strip(U, V, 0);
  const b = strip(U, V, size);
  const indices = new Uint32Array(a.length + b.length);
  indices.set(a);
  indices.set(b, a.length);
  return { data: new Float32Array(data), indices };
}
