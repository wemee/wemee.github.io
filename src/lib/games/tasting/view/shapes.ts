/**
 * 捏玩具用的幾何：每個形狀都是純陣列，最後倒進同一個 Mold 變成一次 draw call。
 * 圓角的法線全部用算的，不用 computeVertexNormals：柔光箱的反光只要法線差一點就會碎掉。
 */
import { BufferAttribute, BufferGeometry, Color, Matrix3, Matrix4, ShapeUtils, Vector2, Vector3 } from 'three';
import { WHITE, type Tile } from './paint';

export interface Geo { pos: number[]; nor: number[]; uv: number[]; idx: number[] }

/** 材質全寫在頂點上。gloss 亮漆、sss 透光、glow 自己發光（跟著櫥櫃燈走）、bump 貼圖明暗當凹凸 */
export interface Skin { color: string; gloss?: number; sss?: number; glow?: number; bump?: number; tile?: Tile }

const geo = (): Geo => ({ pos: [], nor: [], uv: [], idx: [] });
/** 同一個形狀捏粗的還是細的：平常的遠景用粗的，推近才換細的 */
let fineness = 1;
export function atDetail<T>(k: number, make: () => T): T { const old = fineness; fineness = k; try { return make(); } finally { fineness = old; } }
export const detail = () => fineness;
const seg = (n: number, least: number) => Math.max(Math.min(n, least), Math.round(n * fineness));
const TAU = Math.PI * 2;
const cache = new Map<string, Color>();
const rgb = (hex: string) => {
  let c = cache.get(hex);
  // 頂點色存 sRGB：8 bit 的線性色在暗處會斷階，到 shader 再轉
  if (!c) cache.set(hex, (c = new Color().setStyle(hex).convertLinearToSRGB()));
  return c;
};

export class Mold {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; mat: number[] = []; part: number[] = []; idx: number[] = [];
  get count() { return this.pos.length / 3; }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, skin: Skin, u = 0.5, v = 0.5, part = 0) {
    const c = rgb(skin.color), t = skin.tile ?? WHITE;
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz);
    this.uv.push(t.x + u * t.w, t.y + v * t.h);
    this.col.push(c.r * 255, c.g * 255, c.b * 255, 255);
    this.mat.push((skin.gloss ?? 0.6) * 255, (skin.sss ?? 0.3) * 255, (skin.glow ?? 0) * 255, (skin.bump ?? 0) * 255);
    this.part.push(part);
    return this.count - 1;
  }

  add(g: Geo, skin: Skin, m: Matrix4 = IDENTITY, part = 0) {
    const base = this.count, n = g.pos.length / 3;
    const nm = N3.getNormalMatrix(m);
    for (let i = 0; i < n; i++) {
      P.fromArray(g.pos, i * 3).applyMatrix4(m);
      N.fromArray(g.nor, i * 3).applyMatrix3(nm).normalize();
      this.vertex(P.x, P.y, P.z, N.x, N.y, N.z, skin, g.uv[i * 2], g.uv[i * 2 + 1], part);
    }
    for (const i of g.idx) this.idx.push(base + i);
    return this;
  }

  /** 把另一坨接進來（貼圖座標已經換算過，照抄） */
  append(other: Mold, m: Matrix4 = IDENTITY) {
    const base = this.count;
    for (let i = 0; i < other.pos.length; i += 3) { P.fromArray(other.pos, i).applyMatrix4(m); N.fromArray(other.nor, i).transformDirection(m); this.pos.push(P.x, P.y, P.z); this.nor.push(N.x, N.y, N.z); }
    for (const k of ['uv', 'col', 'mat', 'part'] as const) for (const v of other[k]) this[k].push(v);
    for (const i of other.idx) this.idx.push(base + i);
    return this;
  }

  build(): BufferGeometry {
    // 三角形朝向直接照法線翻正，捏形狀時就不必管繞的方向
    for (let i = 0; i < this.idx.length; i += 3) {
      const [a, b, c] = [this.idx[i] * 3, this.idx[i + 1] * 3, this.idx[i + 2] * 3], p = this.pos, n = this.nor;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const d = (uy * vz - uz * vy) * (n[a] + n[b] + n[c]) + (uz * vx - ux * vz) * (n[a + 1] + n[b + 1] + n[c + 1]) + (ux * vy - uy * vx) * (n[a + 2] + n[b + 2] + n[c + 2]);
      if (d < 0) { const t = this.idx[i + 1]; this.idx[i + 1] = this.idx[i + 2]; this.idx[i + 2] = t; }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('tint', new BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('mat', new BufferAttribute(new Uint8Array(this.mat), 4, true));
    g.setAttribute('part', new BufferAttribute(new Float32Array(this.part), 1));
    g.setIndex(new BufferAttribute(new Uint32Array(this.idx), 1));
    return g;
  }
}
const IDENTITY = new Matrix4(), N3 = new Matrix3(), P = new Vector3(), N = new Vector3();

/** 位置、轉角（度，先 x 再 y 再 z）、縮放 → 矩陣 */
export function at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1): Matrix4 {
  const d = Math.PI / 180, k = typeof s === 'number' ? [s, s, s] : s;
  return new Matrix4().makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationY(ry * d)).multiply(new Matrix4().makeRotationX(rx * d)).multiply(new Matrix4().makeRotationZ(rz * d))
    .multiply(new Matrix4().makeScale(k[0], k[1], k[2]));
}

function grid(g: Geo, cols: number, rows: number, base: number) {
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = base + j * (cols + 1) + i, b = a + cols + 1;
    g.idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
}

/** 橢球。from～to 是緯度範圍（0 頂、1 底） */
export function ball(rx: number, ry = rx, rz = rx, cols = 14, rows = 10, from = 0, to = 1): Geo {
  const g = geo(); cols = seg(cols, 6); rows = seg(rows, to - from > 0.6 ? 4 : 2);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const a = (i / cols) * TAU, b = (from + (to - from) * (j / rows)) * Math.PI;
    const x = Math.sin(a) * Math.sin(b), y = Math.cos(b), z = Math.cos(a) * Math.sin(b);
    g.pos.push(x * rx, y * ry, z * rz);
    const l = Math.hypot(x / rx, y / ry, z / rz);
    g.nor.push(x / rx / l, y / ry / l, z / rz / l);
    g.uv.push(i / cols, j / rows);
  }
  grid(g, cols, rows, 0);
  return g;
}

/** 車床：profile 由下往上的 [半徑, 高]。轉折超過 sharp 度就做成硬邊 */
export function lathe(profile: readonly (readonly [number, number])[], cols = 20, sharp = 50, arc: readonly [number, number] = [0, TAU]): Geo {
  const g = geo(); cols = seg(cols, 8);
  const dirs = profile.slice(1).map((p, i) => { const dx = p[0] - profile[i][0], dy = p[1] - profile[i][1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; });
  const cos = Math.cos((sharp * Math.PI) / 180);
  const smooth = (i: number, seg: number) => {
    const a = dirs[seg], b = dirs[i === seg ? seg - 1 : seg + 1];
    if (!b || a[0] * b[0] + a[1] * b[1] < cos) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  for (let s = 0; s < dirs.length; s++) {
    const base = g.pos.length / 3;
    for (const i of [s + 1, s]) {
      const [nr, ny] = smooth(i, s), [r, y] = profile[i];
      for (let c = 0; c <= cols; c++) {
        const a = arc[0] + (c / cols) * (arc[1] - arc[0]);
        g.pos.push(Math.sin(a) * r, y, Math.cos(a) * r); g.nor.push(Math.sin(a) * nr, ny, Math.cos(a) * nr);
        g.uv.push(c / cols, 1 - i / dirs.length);
      }
    }
    grid(g, cols, 1, base);
  }
  return g;
}

/** 圓盤，貼圖正放（從上面往下看）；rise 是中間鼓起的高度 */
export function disc(r: number, cols = 28, rise = 0, rings = 3): Geo {
  const g = geo(); cols = seg(cols, 8); rings = seg(rings, 1);
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= cols; i++) {
    const k = j / rings, a = (i / cols) * TAU, x = Math.sin(a) * k, z = Math.cos(a) * k;
    g.pos.push(x * r, rise * (1 - k * k), z * r);
    const s = (2 * rise * k) / r, l = Math.hypot(s, 1);
    g.nor.push((Math.sin(a) * s) / l, 1 / l, (Math.cos(a) * s) / l);
    g.uv.push(0.5 + x / 2, 0.5 + z / 2);
  }
  grid(g, cols, rings, 0);
  return g;
}

export function roundBox(w: number, h: number, d: number, r: number, s = 3): Geo {
  s = seg(s, 1);
  const g = geo(), half = [w / 2, h / 2, d / 2];
  r = Math.min(r, ...half);
  const step = (i: number) => (i <= s ? [-1 + i / s, -1] : [(i - s - 1) / s, 1]);
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, base = g.pos.length / 3, n = 2 * s + 1;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const [qu, su] = step(i), [qv, sv] = step(j), q = [0, 0, 0], p = [0, 0, 0];
      q[u] = qu; q[v] = qv; q[axis] = sign;
      const l = Math.hypot(...q);
      p[u] = su * (half[u] - r) + (qu / l) * r; p[v] = sv * (half[v] - r) + (qv / l) * r; p[axis] = sign * (half[axis] - r) + (sign / l) * r;
      g.pos.push(...p); g.nor.push(q[0] / l, q[1] / l, q[2] / l);
      // 貼圖朝向：上面那片照俯視、四周照站著看
      g.uv.push(axis === 0 ? 0.5 - (sign * p[2]) / d : 0.5 + p[0] / w, axis === 1 ? 0.5 + p[2] / d : 0.5 - p[1] / h);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, e = c + 1;
      if (sign > 0) g.idx.push(a, b, e, a, e, c); else g.idx.push(a, e, b, a, c, e);
    }
  }
  return g;
}

/** 沒有倒角的盒子，十二個三角形；遠看的牛奶盒用 */
export function box(w: number, h: number, d: number): Geo {
  const g = geo(), half = [w / 2, h / 2, d / 2];
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, base = g.pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const p = [0, 0, 0], n = [0, 0, 0]; p[u] = a * half[u]; p[v] = b * half[v]; p[axis] = sign * half[axis]; n[axis] = sign;
      g.pos.push(...p); g.nor.push(...n); g.uv.push(0.5 + p[0] / w, axis === 1 ? 0.5 + p[2] / d : 0.5 - p[1] / h);
    }
    g.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
  return g;
}

/** 沿著折線的圓管，兩頭收圓。半徑可以一路變 */
export function tube(points: readonly Vector3[], radius: number | ((t: number) => number), cols = 10, cap = true): Geo {
  cols = seg(cols, 4); cap &&= cols > 4;
  const g = geo(), rad = typeof radius === 'number' ? () => radius : radius;
  const rings: { p: Vector3; t: Vector3; r: number; lean: number }[] = [];
  const n = points.length, tan = points.map((_, i) => points[Math.min(i + 1, n - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize());
  const r0 = rad(0), r1 = rad(1);
  if (cap) for (const a of [1, 0.75, 0.45]) rings.push({ p: points[0].clone().addScaledVector(tan[0], -r0 * Math.sin((a * Math.PI) / 2)), t: tan[0], r: r0 * Math.cos((a * Math.PI) / 2), lean: -a });
  points.forEach((p, i) => rings.push({ p, t: tan[i], r: rad(i / (n - 1)), lean: 0 }));
  if (cap) for (const a of [0.45, 0.75, 1]) rings.push({ p: points[n - 1].clone().addScaledVector(tan[n - 1], r1 * Math.sin((a * Math.PI) / 2)), t: tan[n - 1], r: r1 * Math.cos((a * Math.PI) / 2), lean: a });
  const side = Math.abs(tan[0].y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = new Vector3(), v = new Vector3(), d = new Vector3();
  u.crossVectors(side, tan[0]).normalize();
  rings.forEach((ring, j) => {
    u.addScaledVector(ring.t, -u.dot(ring.t)).normalize(); v.crossVectors(ring.t, u);
    for (let i = 0; i <= cols; i++) {
      const a = (i / cols) * TAU, k = (ring.lean * Math.PI) / 2;
      d.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      g.pos.push(ring.p.x + d.x * ring.r, ring.p.y + d.y * ring.r, ring.p.z + d.z * ring.r);
      d.multiplyScalar(Math.cos(k)).addScaledVector(ring.t, Math.sin(k));
      g.nor.push(d.x, d.y, d.z); g.uv.push(i / cols, j / (rings.length - 1));
    }
  });
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    g.idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  return g;
}
export const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** 揉一下：移動頂點後重算法線（同位置的頂點一起算，接縫才不會裂） */
export function warp(g: Geo, fn: (x: number, y: number, z: number) => [number, number, number]): Geo {
  const pos: number[] = [], sum = new Map<string, Vector3>(), key = (i: number) => `${Math.round(pos[i * 3] * 4e3)},${Math.round(pos[i * 3 + 1] * 4e3)},${Math.round(pos[i * 3 + 2] * 4e3)}`;
  for (let i = 0; i < g.pos.length; i += 3) pos.push(...fn(g.pos[i], g.pos[i + 1], g.pos[i + 2]));
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let t = 0; t < g.idx.length; t += 3) {
    const [i, j, k] = [g.idx[t], g.idx[t + 1], g.idx[t + 2]];
    a.fromArray(pos, i * 3); b.fromArray(pos, j * 3).sub(a); c.fromArray(pos, k * 3).sub(a); b.cross(c);
    for (const q of [i, j, k]) { const s = sum.get(key(q)); if (s) s.add(b); else sum.set(key(q), b.clone()); }
  }
  const nor: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) { a.copy(sum.get(key(i))!); if (a.length() < 1e-9) a.fromArray(g.nor, i * 3); a.normalize(); nor.push(a.x, a.y, a.z); }
  return { pos, nor, uv: g.uv, idx: g.idx };
}

/* ---------- 牆的外框 ---------- */

export interface Rim { x: number; y: number; nx: number; ny: number }

/** 把一堆格子描成圓角外框（內縮 gap）。回傳每一塊的外圈與洞，點上帶著朝外的法線 */
export function outlines(solid: (x: number, y: number) => boolean, w: number, h: number, gap: number, round: number, fillet: number): Rim[][][] {
  const id = new Int32Array(w * h).fill(-1), islands: Rim[][][] = [];
  for (let s = 0; s < w * h; s++) {
    if (id[s] >= 0 || !solid(s % w, (s / w) | 0)) continue;
    const todo = [s], n = islands.length; id[s] = n;
    while (todo.length) {
      const c = todo.pop()!, x = c % w, y = (c / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (X >= 0 && Y >= 0 && X < w && Y < h && id[Y * w + X] < 0 && solid(X, Y)) { id[Y * w + X] = n; todo.push(Y * w + X); }
      }
    }
    islands.push([]);
  }
  const inside = (x: number, y: number, n: number) => x >= 0 && y >= 0 && x < w && y < h && id[y * w + x] === n;
  islands.forEach((loops, n) => {
    // 實心在右手邊的有向邊
    const edges = new Map<string, [number, number][]>();
    const push = (x: number, y: number, dx: number, dy: number) => { const k = `${x},${y}`; (edges.get(k) ?? edges.set(k, []).get(k)!).push([dx, dy]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y, n)) {
      if (!inside(x, y - 1, n)) push(x, y, 1, 0);
      if (!inside(x + 1, y, n)) push(x + 1, y, 0, 1);
      if (!inside(x, y + 1, n)) push(x + 1, y + 1, -1, 0);
      if (!inside(x - 1, y, n)) push(x, y + 1, 0, -1);
    }
    for (;;) {
      const start = [...edges].find(([, list]) => list.length);
      if (!start) break;
      let [x, y] = start[0].split(',').map(Number), dir = start[1][0];
      const path: { x: number; y: number; d: [number, number] }[] = [];
      for (;;) {
        const list = edges.get(`${x},${y}`);
        if (!list?.length) break;
        const right: [number, number] = [-dir[1], dir[0]];
        const k = Math.max(0, list.findIndex((e) => e[0] === right[0] && e[1] === right[1]));
        dir = list.splice(path.length ? k : 0, 1)[0];
        path.push({ x, y, d: dir }); x += dir[0]; y += dir[1];
      }
      const loop: Rim[] = [];
      path.forEach((p, i) => {
        const a = path[(i + path.length - 1) % path.length].d, b = p.d;
        const na = [a[1], -a[0]], nb = [b[1], -b[0]], X = p.x - 0.5, Y = p.y - 0.5;
        const turn = a[0] * b[1] - a[1] * b[0];
        if (!turn) { loop.push({ x: X - nb[0] * gap, y: Y - nb[1] * gap, nx: nb[0], ny: nb[1] }); return; }
        const cx = X - (na[0] + nb[0]) * gap, cy = Y - (na[1] + nb[1]) * gap, r = turn > 0 ? round : fillet, s = turn > 0 ? -1 : 1;
        const ox = cx + s * (na[0] + nb[0]) * r, oy = cy + s * (na[1] + nb[1]) * r;
        for (let k = 0; k <= 5; k++) {
          const t = (k / 5) * (Math.PI / 2), nx = na[0] * Math.cos(t) + nb[0] * Math.sin(t), ny = na[1] * Math.cos(t) + nb[1] * Math.sin(t);
          loop.push({ x: ox - s * nx * r, y: oy - s * ny * r, nx, ny });
        }
      });
      loops.push(loop);
    }
  });
  return islands;
}

/** 沿外框拉一圈剖面。profile：[往內縮多少, 高]；paint 決定每一小段的材質 */
export function skirt(mold: Mold, loop: Rim[], profile: readonly (readonly [number, number])[], paint: (ring: number, x: number, y: number) => Skin, part = 0) {
  const dirs = profile.slice(1).map((p, i) => { const o = p[0] - profile[i][0], y = p[1] - profile[i][1], l = Math.hypot(o, y) || 1; return [y / l, o / l]; });
  const normal = (i: number, s: number) => {
    const a = dirs[s], b = dirs[i === s ? s - 1 : s + 1];
    if (!b || a[0] * b[0] + a[1] * b[1] < 0.5) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-5) continue;
    for (let s = 0; s < dirs.length; s++) {
      const skin = paint(s, (a.x + b.x) / 2 - a.nx * 0.3, (a.y + b.y) / 2 - a.ny * 0.3);
      const v = [a, b].flatMap((p) => [s, s + 1].map((k) => {
        const [no, ny] = normal(k, s), [o, y] = profile[k];
        return mold.vertex(p.x - p.nx * o, y, p.y - p.ny * o, p.nx * no, ny, p.ny * no, skin, 0.5, 0.5, part);
      }));
      mold.idx.push(v[0], v[1], v[2], v[2], v[1], v[3]);
    }
  }
}

/** 外框往內縮 inset 之後封口 */
export function lid(mold: Mold, loops: Rim[][], inset: number, y: number, skin: Skin) {
  const flat = loops.map((loop) => loop.map((p) => new Vector2(p.x - p.nx * inset, p.y - p.ny * inset)));
  flat.sort((a, b) => Math.abs(ShapeUtils.area(b)) - Math.abs(ShapeUtils.area(a)));
  const base = mold.count;
  for (const loop of flat) for (const p of loop) mold.vertex(p.x, y, p.y, 0, 1, 0, skin);
  const all = flat.flat();
  for (const [a, b, c] of ShapeUtils.triangulateShape(flat[0], flat.slice(1))) {
    const up = (all[b].x - all[a].x) * (all[c].y - all[a].y) - (all[b].y - all[a].y) * (all[c].x - all[a].x) < 0;
    mold.idx.push(base + a, base + (up ? b : c), base + (up ? c : b));
  }
}

/* ---------- 立體字 ---------- */

/** 一維距離轉換（Felzenszwalb），字的厚邊要靠它 */
function edt(d: Float64Array, size: number) {
  const f = new Float64Array(size), v = new Int32Array(size), z = new Float64Array(size + 1);
  const line = (at: (i: number) => number) => {
    for (let q = 0; q < size; q++) f[q] = d[at(q)];
    let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < size; q++) {
      let s = 0;
      do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < size; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[at(q)] = f[r] + (q - r) ** 2; }
  };
  for (let x = 0; x < size; x++) line((i) => i * size + x);
  for (let y = 0; y < size; y++) line((i) => y * size + i);
}

const letters = new Map<string, Geo>();
/** 一個胖胖的立體字：平躺、字面朝上、寬約 1，底在 y=0。puff 是圓角半徑、high 是厚度（都以字高為 1） */
export function letter(char: string, font: string, high = 0.2, puff = 0.05, cells = 72): Geo {
  cells = seg(cells, 30);
  const key = char + high + puff + cells, old = letters.get(key);
  if (old) return old;
  const S = 192, canvas = document.createElement('canvas'); canvas.width = canvas.height = S;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.font = `${S * 0.9}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const box = c.measureText(char);
  c.fillText(char, S / 2, S / 2 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
  const alpha = c.getImageData(0, 0, S, S).data, out = new Float64Array(S * S), inn = new Float64Array(S * S);
  for (let i = 0; i < S * S; i++) {
    const a = alpha[i * 4 + 3] / 255;
    out[i] = a <= 0 ? 1e20 : a >= 1 ? 0 : Math.max(0, 0.5 - a) ** 2; inn[i] = a >= 1 ? 1e20 : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2;
  }
  edt(out, S); edt(inn, S);
  let sdf = Float64Array.from(out, (v, i) => (Math.sqrt(inn[i]) - Math.sqrt(v)) / S);
  // 筆畫中線的稜線磨圓一點，看起來才像灌出來的
  for (let pass = 0; pass < 2; pass++) { const s = sdf; sdf = s.map((v, i) => { const x = i % S, y = (i / S) | 0; return x && y && x < S - 1 && y < S - 1 ? (v * 2 + s[i - 1] + s[i + 1] + s[i - S] + s[i + S]) / 6 : v; }); }
  const sample = (x: number, y: number) => {
    const X = Math.min(S - 1.001, Math.max(0, x * S - 0.5)), Y = Math.min(S - 1.001, Math.max(0, y * S - 0.5)), i = X | 0, j = Y | 0, u = X - i, v = Y - j, k = j * S + i;
    return (sdf[k] * (1 - u) + sdf[k + 1] * u) * (1 - v) + (sdf[k + S] * (1 - u) + sdf[k + S + 1] * u) * v;
  };
  const g = geo(), seen = new Map<number, number>(), M = cells + 1;
  const put = (id: number, x: number, y: number) => {
    const had = seen.get(id); if (had !== undefined) return had;
    const s = sample(x, y), e = 1.5 / S, gx = sample(x + e, y) - sample(x - e, y), gy = sample(x, y + e) - sample(x, y - e), l = Math.hypot(gx, gy) || 1;
    const k = 1 - Math.min(1, Math.max(0, s / puff)), up = Math.sqrt(1 - k * k), flat = Math.min(1, l / (1.2 * e));
    g.pos.push(x - 0.5, high - puff * (1 - up), y - 0.5);
    const nx = (-gx / l) * k * flat, nz = (-gy / l) * k * flat, n = Math.hypot(nx, up + 1e-3, nz);
    g.nor.push(nx / n, (up + 1e-3) / n, nz / n); g.uv.push(x, y);
    const i = g.pos.length / 3 - 1; seen.set(id, i); return i;
  };
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const c4 = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], s4 = c4.map(([x, y]) => sample(x / cells, y / cells));
    const ring: number[] = [], rim: number[] = [];
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = c4[k], [bx, by] = c4[(k + 1) % 4], a = s4[k], b = s4[(k + 1) % 4];
      if (a > 0) ring.push(put(ay * M + ax, ax / cells, ay / cells));
      if (a > 0 !== b > 0) {
        const t = a / (a - b), low = Math.min(ay * M + ax, by * M + bx), id = M * M * (ay === by ? 1 : 2) + low;
        const v = put(id, (ax + (bx - ax) * t) / cells, (ay + (by - ay) * t) / cells);
        ring.push(v); rim.push(a > 0 ? v : -v - 1);
      }
    }
    for (let k = 1; k < ring.length - 1; k++) g.idx.push(ring[0], ring[k + 1], ring[k]);
    // 側邊：這一格切到輪廓的那一段往下拉
    if (rim.length === 2) {
      const from = rim.find((v) => v >= 0)!, to = -rim.find((v) => v < 0)! - 1, base = g.pos.length / 3;
      for (const v of [from, to]) for (const y of [g.pos[v * 3 + 1], 0]) {
        const nx = g.nor[v * 3], nz = g.nor[v * 3 + 2], l = Math.hypot(nx, nz) || 1;
        g.pos.push(g.pos[v * 3], y, g.pos[v * 3 + 2]); g.nor.push(nx / l, 0, nz / l); g.uv.push(0.5, 0.5);
      }
      g.idx.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
    }
  }
  letters.set(key, g);
  return g;
}
