/**
 * 蓋機台用的積木：一種共用材質、幾個幾何小工具、把文字與圖案畫成貼圖。
 *
 * 光只來自螢幕：每台機器是一盞方向朝外的燈，shader 自己加總（不用 three 的 Light），
 * 所以地板、隔壁機台、椅子都會被遊戲畫面染色，全部機器也只編譯一份 shader。
 */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Group,
  LatheGeometry, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Shape, SphereGeometry, SRGBColorSpace, Texture, TubeGeometry,
  Vector2, Vector3, Euler, Quaternion, DoubleSide, FrontSide, AdditiveBlending, type IUniform,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const LAMPS = 10;

/** 整間店共用的 uniform，改一次全部機台都跟著變 */
export const room = {
  uLp: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
  uLn: { value: Array.from({ length: LAMPS }, () => new Vector3(0, 0, 1)) },
  uLc: { value: Array.from({ length: LAMPS }, () => new Vector3()) },
  /** 日光燈 0–1 */
  uTube: { value: 0 },
  uTime: { value: 0 },
  uHaze: { value: 0.0085 },
  /** 站在哪台前面，哪台頭頂的投射燈就開：位置與亮度 */
  uSpot: { value: new Vector3(0, 2.95, 1.75) },
  uSpotOn: { value: 0 },
} satisfies Record<string, IUniform>;

export const LIGHTING = /* glsl */ `
  uniform vec3 uLp[LAMPS]; uniform vec3 uLn[LAMPS]; uniform vec3 uLc[LAMPS];
  uniform float uTube; uniform float uTime; uniform float uHaze; uniform vec3 uSpot; uniform float uSpotOn;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  /* 門口漏進來的路燈、另一頭逃生燈的綠光：沒有它們，沒開的機台會整個消失 */
  vec3 night(vec3 x, vec3 n) {
    vec3 street = vec3(.055, .042, .036) * exp(-max(x.x + 1.5, 0.) * .28) * (.6 + .4 * clamp(-n.x, 0., 1.));
    vec3 moon = vec3(.0075, .010, .019) * (.75 + .5 * n.y + .35 * n.z);
    return street + moon;
  }

  vec3 lamps(vec3 x, vec3 n, vec3 v, float gloss, out vec3 spec) {
    vec3 sum = vec3(0); spec = vec3(0);
    for (int i = 0; i < LAMPS; i++) {
      vec3 d = uLp[i] - x; float r2 = dot(d, d); vec3 l = d * inversesqrt(r2);
      float e = smoothstep(-.12, 1., dot(-l, uLn[i]));
      sum += uLc[i] * e * clamp(dot(n, l) * .86 + .14, 0., 1.) / (r2 + .16);
      spec += uLc[i] * e * gloss * pow(max(dot(n, normalize(l + v)), 0.), mix(10., 120., gloss)) / (r2 + .5);
    }
    vec3 d = uSpot - x; float r2 = dot(d, d); vec3 l = d * inversesqrt(r2);
    float cone = smoothstep(.80, .96, dot(l, normalize(vec3(0., 1.95, 1.75)))) * smoothstep(-.47, -.2, x.z);
    vec3 warm = vec3(1., .86, .68) * uSpotOn * 3.1 * cone / (r2 * .45 + 1.5);
    sum += warm * max(dot(n, l), 0.);
    spec += warm * gloss * pow(max(dot(n, normalize(l + v)), 0.), mix(8., 70., gloss)) * .9;
    return sum;
  }
  vec3 tubes(vec3 x, vec3 n) {
    float low = smoothstep(-.1, 1.4, x.y);
    return uTube * vec3(.93, 1., .95) * (.34 + .34 * max(n.y, 0.) + .3 * max(n.z, 0.) + .1 * abs(n.x)) * mix(.55, 1., low);
  }
  /* 空氣裡的光：點光源沿著視線積分（解析解），螢幕前面會有一團光霧 */
  vec3 haze(vec3 x) {
    vec3 d = x - cameraPosition; float len = length(d); d /= len; vec3 sum = vec3(0);
    for (int i = 0; i < LAMPS; i++) {
      vec3 q = cameraPosition - uLp[i]; float b = dot(d, q), c = sqrt(max(dot(q, q) - b * b, 0.) + .1);
      sum += uLc[i] * (atan((len + b) / c) - atan(b / c)) / c;
    }
    return sum * uHaze * (1. - .8 * uTube);
  }
  vec3 film(vec3 c) { c *= .92; return clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.); }
  vec3 ink(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
`;

const VERTEX = /* glsl */ `
  attribute vec3 tint; attribute vec2 finish;
  varying vec3 vX, vN, vTint; varying vec2 vUv, vFinish;
  void main() {
    vec4 x = modelMatrix * vec4(position, 1.);
    vX = x.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; vTint = tint; vFinish = finish;
    gl_Position = projectionMatrix * viewMatrix * x;
  }`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap; uniform float uPower;
  varying vec3 vX, vN, vTint; varying vec2 vUv, vFinish;
  ${LIGHTING}
  void main() {
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(cameraPosition - vX);
    vec4 base = vec4(vTint, 1.);
    #ifdef MAPPED
      base *= texture2D(uMap, vUv); if (base.a < .35) discard;
    #endif
    float gloss = vFinish.x, glow = vFinish.y;
    /* 摸過幾萬次的塑膠：一點點髒，靠近地板更髒 */
    float dirt = noise(vX.xy * 9. + vX.z * 7.) * .5 + noise(vX.xy * 41. + vX.z * 31.) * .5;
    vec3 skin = base.rgb * (.86 + .2 * dirt) * mix(.62, 1., smoothstep(0., .32, vX.y));
    vec3 spec; vec3 lit = lamps(vX, n, v, gloss, spec);
    vec3 c = skin * (lit + night(vX, n) + tubes(vX, n)) + spec * .5;
    float rim = pow(1. - max(dot(n, v), 0.), 4.) * gloss;
    c += rim * (lit * .12 + uTube * .06);
    /* 自己會亮的部分：沒電時只剩一點餘光 */
    c += base.rgb * base.rgb * glow * mix(.02, 1., uPower);
    c += haze(vX);
    gl_FragColor = vec4(ink(film(c)), 1.);
  }`;

let blank: Texture | undefined;

export interface Power { value: number }

/** 貼了圖就是 MAPPED，否則吃頂點顏色 */
export function surface(power: Power, map?: Texture, double = false): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines: { LAMPS, ...(map ? { MAPPED: '' } : {}) },
    uniforms: { ...room, uMap: { value: map ?? (blank ??= new Texture()) }, uPower: power },
    side: double ? DoubleSide : FrontSide,
  });
}

/* ================= 貼圖 ================= */

export type Pen = CanvasRenderingContext2D;

export function paint(w: number, h: number, draw: (g: Pen, w: number, h: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!, w, h);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export interface Lettering {
  font: string;
  weight?: number;
  fill: string;
  /** 描邊：[顏色, 粗細比例]，由外到內 */
  outline?: [string, number][];
  /** 立體字：往右下疊幾層 */
  shadow?: [string, number];
  /** 0–1，字佔框的比例 */
  fit?: number;
  slant?: number;
  vertical?: boolean;
  track?: number;
}

/** 把字塞滿一個框。字數會變（標題來自 works.ts），所以大小一律用量的。 */
export function letters(g: Pen, text: string, x: number, y: number, w: number, h: number, o: Lettering): void {
  const chars = [...text];
  const fit = o.fit ?? 0.9;
  g.save();
  g.translate(x + w / 2, y + h / 2);
  if (o.slant) g.transform(1, 0, o.slant, 1, 0, 0);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const css = (size: number) => `${o.weight ?? 900} ${size}px ${o.font}, "Noto Sans TC", "PingFang TC", sans-serif`;
  const track = o.track ?? 0;
  const stamp = (paintOne: (c: string, px: number, py: number) => void) => {
    if (o.vertical) {
      const size = Math.min(w * fit, (h * fit) / (chars.length * (1 + track)));
      g.font = css(size);
      chars.forEach((c, i) => paintOne(c, 0, (i - (chars.length - 1) / 2) * size * (1 + track) + size * 0.04));
      return size;
    }
    g.font = css(100);
    const wide = g.measureText(text).width / 100 + (chars.length - 1) * track;
    const size = Math.min(h * fit, (w * fit) / wide);
    g.font = css(size);
    if (!track) paintOne(text, 0, size * 0.05);
    else {
      let at = (-wide * size) / 2;
      for (const c of chars) {
        const cw = g.measureText(c).width;
        paintOne(c, at + cw / 2, size * 0.05);
        at += cw + track * size;
      }
    }
    return size;
  };
  const size = stamp(() => {});
  if (o.shadow) {
    g.fillStyle = o.shadow[0];
    const depth = Math.max(1, Math.round(o.shadow[1] * size));
    for (let i = depth; i > 0; i--) stamp((c, px, py) => g.fillText(c, px + i, py + i));
  }
  for (const [color, width] of o.outline ?? []) {
    g.strokeStyle = color;
    g.lineWidth = width * size;
    stamp((c, px, py) => g.strokeText(c, px, py));
  }
  g.fillStyle = o.fill;
  stamp((c, px, py) => g.fillText(c, px, py));
  g.restore();
}

/** 固定的小亂數，貼圖與雜物每次進來都擺在同一個地方 */
export function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ================= 幾何 ================= */

export interface Look {
  /** 0 霧面 ～ 1 鏡面 */
  gloss?: number;
  /** 自己發光的程度，跟著機台的電源走 */
  glow?: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

const tmp = new Color();
const linear = (hex: string): [number, number, number] => tmp.set(hex).toArray() as [number, number, number];

export interface Screen { mesh: Mesh; w: number; h: number; center: Vector3; normal: Vector3; round: boolean }

/** 一台機器。單位公尺，y 是「底部」的高度，正面朝 +z，走道在 z > 0.5。 */
export class Model {
  readonly group = new Group();
  screen!: Screen;
  private solids: BufferGeometry[] = [];

  /** power：這台的電源，會亮的地方都跟著它 */
  constructor(readonly power: Power = { value: 0 }) {}

  /** 把幾何塞進「吃頂點顏色」的那一整塊 */
  add(geometry: BufferGeometry, color: string, look: Look = {}, x = 0, y = 0, z = 0): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(look.rx ?? 0, look.ry ?? 0, look.rz ?? 0)), new Vector3(1, 1, 1)));
    this.solids.push(dress(g, color, look));
    return this;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, look: Look = {}): this {
    // 轉動以底部中心為軸，跟其他積木一致
    return this.add(new BoxGeometry(w, h, d).translate(0, h / 2, 0), color, look, x, y, z);
  }

  cyl(top: number, bottom: number, h: number, x: number, y: number, z: number, color: string, look: Look = {}, sides = 20): this {
    return this.add(new CylinderGeometry(top, bottom, h, sides).translate(0, h / 2, 0), color, look, x, y, z);
  }

  /** 橫躺的棍子（沿 x 或任意兩點） */
  rod(from: [number, number, number], to: [number, number, number], r: number, color: string, look: Look = {}, sides = 10): this {
    const a = new Vector3(...from), b = new Vector3(...to), d = b.clone().sub(a);
    const g = new CylinderGeometry(r, r, d.length(), sides).toNonIndexed();
    g.applyMatrix4(new Matrix4().compose(a.add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()), new Vector3(1, 1, 1)));
    this.solids.push(dress(g, color, look));
    return this;
  }

  ball(r: number, x: number, y: number, z: number, color: string, look: Look = {}, scale: [number, number, number] = [1, 1, 1], detail = 14): this {
    return this.add(new SphereGeometry(r, detail, Math.ceil(detail * 0.7)).scale(...scale), color, look, x, y, z);
  }

  lathe(points: [number, number][], x: number, y: number, z: number, color: string, look: Look = {}, sides = 28): this {
    return this.add(new LatheGeometry(points.map(([r, py]) => new Vector2(r, py)), sides), color, look, x, y, z);
  }

  tube(points: [number, number, number][], r: number | ((t: number) => number), color: string | ((t: number, a: number) => string), look: Look = {}, steps = 160, sides = 12): this {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    const g = new TubeGeometry(curve, steps, 1, sides);
    const pos = g.getAttribute('position') as BufferAttribute;
    const tint = new Float32Array(pos.count * 3);
    const center = new Vector3(), p = new Vector3();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      curve.getPointAt(t, center);
      const radius = typeof r === 'number' ? r : r(t);
      for (let j = 0; j <= sides; j++) {
        const k = i * (sides + 1) + j;
        p.fromBufferAttribute(pos, k).sub(center).multiplyScalar(radius).add(center);
        pos.setXYZ(k, p.x, p.y, p.z);
        tint.set(linear(typeof color === 'string' ? color : color(t, j / sides)), k * 3);
      }
    }
    g.setAttribute('tint', new BufferAttribute(tint, 3));
    const flat = g.toNonIndexed();
    flat.setAttribute('finish', finish(flat, look));
    this.solids.push(keep(flat));
    return this;
  }

  /** 側面輪廓往 x 方向拉出寬度。點是 [z, y]。街機的樣子全靠這條線。 */
  side(profile: [number, number][], width: number, color: string, look: Look = {}, x = 0): this {
    const shape = new Shape(profile.map(([z, y]) => new Vector2(-z, y)));
    const g = new ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    g.rotateY(Math.PI / 2).translate(x - width / 2, 0, 0);
    return this.add(g, color, look);
  }

  /** 正面輪廓往 z 方向拉出厚度。點是 [x, y]。 */
  front(outline: [number, number][], depth: number, z: number, color: string, look: Look = {}, bevel = 0): this {
    const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
    const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 10 });
    return this.add(g.translate(0, 0, z), color, look);
  }

  /** 貼圖平面，預設面向走道。x、y 是中心。 */
  sign(w: number, h: number, x: number, y: number, z: number, map: Texture, look: Look & { double?: boolean } = {}): this {
    return this.skin(new PlaneGeometry(w, h), map, look, x, y, z);
  }

  /** 任意有 uv 的幾何貼圖 */
  skin(geometry: BufferGeometry, map: Texture, look: Look & { double?: boolean } = {}, x = 0, y = 0, z = 0): this {
    const g = dress(geometry.index ? geometry.toNonIndexed() : geometry, '#ffffff', look);
    const mesh = new Mesh(g, surface(this.power, map, look.double));
    mesh.position.set(x, y, z);
    mesh.rotation.set(look.rx ?? 0, look.ry ?? 0, look.rz ?? 0);
    this.group.add(mesh);
    return this;
  }

  /** 側板的圖：把 [z, y] 輪廓變成有 uv 的面，兩側都貼。圖以輪廓的外框為範圍。 */
  sideArt(profile: [number, number][], width: number, map: Texture, look: Look = {}): this {
    const zs = profile.map((p) => p[0]), ys = profile.map((p) => p[1]);
    const [z0, z1, y0, y1] = [Math.min(...zs), Math.max(...zs), Math.min(...ys), Math.max(...ys)];
    for (const flip of [1, -1]) {
      const shape = new Shape(profile.map(([z, y]) => new Vector2(z * -flip, y)));
      const g = new ExtrudeGeometry(shape, { depth: 0.001, bevelEnabled: false });
      const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) * -flip - z0) / (z1 - z0), (pos.getY(i) - y0) / (y1 - y0));
      g.rotateY((flip * Math.PI) / 2).translate(flip * (width / 2 + 0.001), 0, 0);
      this.skin(g, map, look);
    }
    return this;
  }

  /** 螢幕的位置。每台一定要有一個，實際的畫面由 stage.ts 放進去。 */
  place(w: number, h: number, x: number, y: number, z: number, o: { tilt?: number; round?: boolean; bulge?: number } = {}): this {
    const g = new PlaneGeometry(w, h, 12, 12);
    const bulge = o.bulge ?? 0.012;
    const pos = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getX(i) / w) * 2, v = (pos.getY(i) / h) * 2;
      pos.setZ(i, bulge * (1 - u * u) * (1 - v * v));
    }
    const mesh = new Mesh(g);
    mesh.position.set(x, y, z);
    mesh.rotation.x = -(o.tilt ?? 0);
    this.group.add(mesh);
    this.screen = { mesh, w, h, center: mesh.position.clone(), normal: new Vector3(0, 0, 1).applyEuler(mesh.rotation), round: o.round ?? false };
    return this;
  }

  /** 台灣到處都是的紅色塑膠椅 */
  stool(x: number, z: number, color = '#c8201c', turn = 0): this {
    const look = { gloss: 0.55 };
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const c = Math.cos(turn), s = Math.sin(turn);
      const at = (k: number): [number, number] => [x + (dx * c - dz * s) * k, z + (dx * s + dz * c) * k];
      const [fx, fz] = at(0.155), [tx, tz] = at(0.105);
      this.rod([fx, 0, fz], [tx, 0.42, tz], 0.021, color, look, 8);
    }
    this.cyl(0.165, 0.178, 0.035, x, 0.415, z, color, look, 24);
    this.lathe([[0.03, 0.4501], [0.032, 0.4502]], x, 0, z, '#3c0806', {}, 12);
    this.cyl(0.128, 0.135, 0.018, x, 0.17, z, color, look, 16);
    return this;
  }

  build(): this {
    if (this.solids.length) {
      const g = mergeGeometries(this.solids)!;
      this.solids.length = 0;
      this.group.add(new Mesh(g, surface(this.power)));
    }
    return this;
  }
}

const finish = (g: BufferGeometry, look: Look) => {
  const n = g.getAttribute('position').count;
  const f = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) f.set([look.gloss ?? 0.25, look.glow ?? 0], i * 2);
  return new BufferAttribute(f, 2);
};

function keep(g: BufferGeometry): BufferGeometry {
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'tint', 'finish'].includes(name)) g.deleteAttribute(name);
  return g;
}

function dress(g: BufferGeometry, color: string, look: Look): BufferGeometry {
  const n = g.getAttribute('position').count;
  const tint = new Float32Array(n * 3);
  const c = linear(color);
  for (let i = 0; i < n; i++) tint.set(c, i * 3);
  g.setAttribute('tint', new BufferAttribute(tint, 3));
  g.setAttribute('finish', finish(g, look));
  return keep(g);
}

/* ================= 火、煙、光暈：永遠面向鏡頭的加亮小片 ================= */

const PUFF_VERTEX = /* glsl */ `
  uniform vec2 uSize; varying vec2 vUv;
  void main() {
    vUv = uv; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.);
    c.xy += (position.xy) * uSize; gl_Position = projectionMatrix * c;
  }`;

const PUFFS = {
  halo: /* glsl */ `float r = length(vUv - .5) * 2.; float a = pow(max(1. - r, 0.), 2.4); gl_FragColor = vec4(uColor * a * uPower * .55, 1.);`,
  flame: /* glsl */ `
    vec2 p = vUv; float sway = (noise(vec2(p.y * 3. - uTime * 2.4, uSeed)) - .5) * .5 * p.y;
    p.x += sway; float w = .30 * pow(1. - p.y, .7) * smoothstep(0., .16, p.y);
    float d = abs(p.x - .5) / max(w, .001); float a = smoothstep(1., .1, d) * smoothstep(1., .55, p.y + .25 * noise(vec2(uTime * 5., uSeed)));
    vec3 c = mix(vec3(1., .32, .05), vec3(1., .86, .45), smoothstep(.8, .1, d) * (1. - p.y));
    gl_FragColor = vec4(c * uColor * a * uPower * 1.5, 1.);`,
  water: /* glsl */ `
    float x = abs(vUv.x - .5) * 2.; float wob = noise(vec2(vUv.x * 6., vUv.y * 5. + uTime * 7.));
    float a = smoothstep(1., .35, x + wob * .3); gl_FragColor = vec4(uColor * a * (.45 + .75 * wob) * mix(.25, 1., uPower), 1.);`,
} as const;

export function puff(kind: keyof typeof PUFFS, power: Power, color: string, w: number, h: number, x: number, y: number, z: number): Mesh {
  const mesh = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
    vertexShader: PUFF_VERTEX,
    fragmentShader: `uniform vec3 uColor; uniform float uPower, uSeed; varying vec2 vUv; ${LIGHTING} void main() { ${PUFFS[kind]} }`,
    defines: { LAMPS },
    uniforms: { ...room, uSize: { value: new Vector2(w, h) }, uColor: { value: new Color(color) }, uPower: power, uSeed: { value: x * 7.3 + z } },
    blending: AdditiveBlending, transparent: true, depthWrite: false,
  }));
  mesh.position.set(x, y, z);
  mesh.renderOrder = 2;
  return mesh;
}
