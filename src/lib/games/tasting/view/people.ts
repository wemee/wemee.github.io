/** 五個搪膠人：一個人一次 draw call，九個關節。走路的節奏跟著走過的距離，不跟時間，停住就真的停住。 */
import { Euler, Matrix4, Mesh, Quaternion, Vector2, Vector3, type BufferGeometry, type IUniform, type Scene as World, type ShaderMaterial } from 'three';
import type { Clerk, ClerkId, Shopper } from '../types';
import { BEAM, CLERK, lin } from './light';
import { bagShape, carton, jerkySlab, mochi, orangeHalf, orangeSlice } from './mall';
import { FACE, FLESH, faceTile, type Who } from './paint';
import { PARTS, type Stage, type Uniforms } from './shade';
import { Mold, at, ball, disc, lathe, roundBox, tube, v3, warp, type Geo, type Skin } from './shapes';

const BODY = 0, HEAD = 1, ARM = 2, LEG = 4, TRAY = 6, TORCH = 7, BAGS = 8;
const CREAM = '#fff4e2';
const R = [0.44, 0.4, 0.41] as const;

/** 頭上的一層殼：cover 回 1 的地方鼓出來，回 0 的地方縮到皮膚底下，交界自然就是髮際線或帽簷 */
const shell = (thick: number, cover: (x: number, y: number, z: number) => number, cols = 26, rows = 16): Geo =>
  warp(ball(R[0], R[1], R[2], cols, rows), (x, y, z) => { const c = Math.min(1, Math.max(0, cover(x / R[0], y / R[1], z / R[2]))), k = 0.9 + (0.1 + thick) * c; return [x * k, y * k, z * k]; });
/** 頭髮：同一層殼再刻一道一道的髮流 */
const mane = (cover: (x: number, y: number, z: number) => number, thick = 0.1): Geo =>
  warp(ball(R[0], R[1], R[2], 42, 16), (x, y, z) => {
    const u = x / R[0], v = y / R[1], w = z / R[2], c = Math.min(1, Math.max(0, cover(u, v, w))), a = Math.atan2(u, w), groove = Math.abs(Math.sin(a * 6.5 + Math.sin(v * 3) * 0.7)) ** 0.6 * (1 - v * v * 0.55);
    const k = 0.9 + (0.1 + thick * (0.45 + 0.75 * groove)) * c; return [x * k, y * k, z * k];
  });
/** 帽舌用的厚半圓片 */
const sheetDisc = (r: number, h: number): Geo => { const g = ball(r, h, r, 22, 8, 0, 1); return warp(g, (x, y, z) => [x, Math.max(-h / 2, Math.min(h / 2, y)), Math.max(z, -0.12)]); };
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function figure(who: Who): BufferGeometry {
  const mold = new Mold(), flesh: Skin = { color: FLESH[who], gloss: 0.5, sss: 0.9 };
  const shirt = who === 'shopper' ? '#ffe208' : CLERK[who], cloth: Skin = { color: shirt, gloss: 0.55, sss: 0.55 };
  const pants: Skin = { color: who === 'shopper' ? '#2f3fae' : '#4a2a3c', gloss: 0.45, sss: 0.3 };

  // 頭：臉是印上去的，像玩具的移印
  const t = faceTile(who), head = ball(R[0], R[1], R[2], 24, 16), base = mold.count;
  for (let i = 0; i < head.pos.length; i += 3) { const [x, y, z] = head.pos.slice(i, i + 3), u = z > -0.05 ? 0.5 + x / (2 * R[0]) : 0.01, v = z > -0.05 ? 0.5 - y / (2 * R[1]) : 0.02; head.uv[(i / 3) * 2] = u; head.uv[(i / 3) * 2 + 1] = v; }
  mold.add(head, { color: '#ffffff', gloss: 0.5, sss: 0.9, tile: t }, at(), HEAD);
  for (let i = base; i < mold.count; i++) mold.col[i * 4 + 3] = 0;
  mold.add(ball(0.05, 0.045, 0.05, 10, 8), { ...flesh, gloss: 0.7 }, at(0, -0.045, R[2] * 1.0), HEAD);

  const hair = { shopper: '#3a2230', jerky: '#2a1a22', mochi: '#8a4a3c', milk: '#23284a', orange: '#6b3517' }[who], strand: Skin = { color: hair, gloss: 0.8, sss: 0.25 };
  if (who !== 'shopper') for (const s of [-1, 1]) mold.add(ball(0.07, 0.085, 0.05, 10, 8), flesh, at(s * R[0] * 0.985, -0.04, 0.02), HEAD);

  if (who === 'shopper') {
    // 棒球帽＋連帽衣的帽子垂在背後：帽舌就是他要去的方向，從背後看也是一個人，不是一顆球
    mold.add(mane((x, y, z) => Math.max(step(-0.12, 0.05, -z - 0.12 + y * 0.1) * step(-0.75, -0.5, y), step(0.24, 0.36, y)), 0.07), strand, at(), HEAD);
    const cap: Skin = { color: '#ffe208', gloss: 0.62, sss: 0.55 };
    mold.add(shell(0.16, (_x, y, z) => step(0.2, 0.25, y - z * 0.1)), cap, at(), HEAD);
    for (let i = 0; i < 3; i++) mold.add(tube(Array.from({ length: 11 }, (_, k) => { const t = -1.15 + (k / 10) * 2.3, r = (i * Math.PI) / 3; return v3(Math.sin(t) * Math.cos(r) * 0.512, Math.cos(t) * 0.467, Math.sin(t) * Math.sin(r) * 0.478); }), 0.011, 5), { color: '#f2b400', gloss: 0.6 }, at(), HEAD);
    mold.add(ball(0.055, 0.035, 0.055, 12, 8), { color: '#6a36d6', gloss: 0.9 }, at(0, 0.465, 0), HEAD);
    mold.add(warp(sheetDisc(0.36, 0.05), (x, y, z) => [x * 1.02, y - x * x * 0.75 + z * 0.16, z * 0.92 + 0.34]), { color: '#6a36d6', gloss: 0.85, sss: 0.45 }, at(0, 0.155, 0, -4), HEAD);
  }
  if (who === 'jerky') {
    mold.add(mane((x, y, z) => Math.max(step(-0.05, 0.15, -z - 0.1 + y * 0.2), step(0.2, 0.34, y - Math.abs(x) * 0.25))), strand, at(), HEAD);
    mold.add(ball(0.15, 0.14, 0.14, 14, 10), strand, at(0, 0.1, -0.5), HEAD);
    mold.add(shell(0.13, (_x, y, z) => step(0.4, 0.47, y + z * 0.1)), { color: CLERK.jerky, gloss: 0.6, sss: 0.5 }, at(), HEAD);
    for (const s of [-1, 1]) mold.add(warp(ball(0.13, 0.06, 0.09, 10, 8), (x, y, z) => [x + s * 0.1, y * (1 + Math.abs(x + s * 0.1) * 3), z]), { color: CLERK.jerky, gloss: 0.6, sss: 0.5 }, at(s * 0.03, 0.26, 0.42, -30, 0, s * 18), HEAD);
    jerkySlab(mold, at(0.02, 0.5, -0.06, 16, -16, 6), 0.78, 0.62, 2.2, 2, HEAD);
  }
  if (who === 'mochi') {
    mold.add(mane((x, y, z) => Math.max(step(0.0, 0.2, -z + y * 0.3), step(0.16, 0.3, y - Math.abs(x) * 0.12 + Math.cos(x * 7) * 0.05))), strand, at(), HEAD);
    for (const s of [-1, 1]) { mold.add(ball(0.15, 0.17, 0.15, 14, 10), strand, at(s * 0.47, -0.2, -0.05), HEAD); mold.add(ball(0.06, 0.06, 0.06, 8, 6), { color: CLERK.mochi, gloss: 0.9 }, at(s * 0.43, -0.07, 0), HEAD); }
    mold.add(lathe([[0.28, 0.0], [0.34, 0.02], [0.34, 0.07], [0.26, 0.1]], 20), { color: CLERK.mochi, gloss: 0.6, sss: 0.5 }, at(0, 0.32, -0.02, -4), HEAD);
    mochi(mold, at(0, 0.37, -0.02, -4), 0.335, '#ffe9ee', 1.3, HEAD);
  }
  if (who === 'milk') {
    mold.add(mane((x, y, z) => Math.max(step(-0.05, 0.12, -z - 0.12 + y * 0.35), step(0.3, 0.42, y + x * 0.22)) * step(-0.6, -0.35, y)), strand, at(), HEAD);
    carton(mold, at(0, 0.3, -0.02, -3, 14), 0.47, 0.26, 2, HEAD);
    for (const s of [-1, 1]) mold.add(tube(Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return v3(s * 0.172 + Math.cos(a) * 0.115, -0.025 + Math.sin(a) * 0.112, 0.405 - Math.abs(s * 0.172 + Math.cos(a) * 0.115) * 0.3); }), 0.02, 7, false), { color: '#1b2f7a', gloss: 1 }, at(), HEAD);
    mold.add(tube([v3(-0.06, -0.02, 0.415), v3(0.06, -0.02, 0.415)], 0.018, 6), { color: '#1b2f7a', gloss: 1 }, at(), HEAD);
  }
  if (who === 'orange') {
    mold.add(shell(0.06, (x, y, z) => Math.max(step(-0.05, 0.12, -z - 0.1 + y * 0.3), step(0.34, 0.44, y + Math.sin(x * 8) * 0.06))), strand, at(), HEAD);
    for (let i = 0; i < 15; i++) { const a = (i / 15) * Math.PI * 2, front = Math.cos(a) > 0.45, r = front ? 0.085 : 0.13; mold.add(ball(r, r * 0.94, r, 8, 6), strand, at(Math.sin(a) * 0.4, (front ? 0.235 : 0.16) + Math.cos(i * 5) * 0.03, Math.cos(a) * 0.355), HEAD); }
    for (let i = 0; i < 9; i++) { const a = Math.PI * (0.5 + (i + 0.5) / 9); mold.add(ball(0.13, 0.12, 0.13, 8, 6), strand, at(Math.sin(a) * -0.4 * (i % 2 ? 1 : 0.9), -0.02 - (i % 2) * 0.13, Math.cos(a) * 0.36), HEAD); }
    orangeHalf(mold, at(0, 0.52, 0, 20, 10, -7), 0.44, 1.4, HEAD);
  }

  // 身體：梨形，店員前面一片圍裙
  const pear: [number, number][] = [[0, 0], [0.17, 0.005], [0.25, 0.06], [0.285, 0.16], [0.275, 0.3], [0.22, 0.46], [0.14, 0.57], [0, 0.6]];
  mold.add(lathe(pear, 22, 70), cloth, at(), BODY);
  if (who === 'shopper') {
    mold.add(roundBox(0.34, 0.16, 0.1, 0.05), { ...cloth, color: '#f2b705' }, at(0, 0.18, 0.25, -6), BODY);
    mold.add(warp(ball(0.29, 0.13, 0.24, 20, 12), (x, y, z) => [x, y - Math.max(0, -z) * 0.25, z]), { ...cloth, color: '#ffd808' }, at(0, 0.59, -0.13, -14), BODY);
    mold.add(lathe([[0.19, 0.44], [0.27, 0.5], [0.285, 0.56], [0.25, 0.61], [0.17, 0.6]], 22), cloth, at(0, 0, 0.01), BODY);
    for (const s of [-1, 1]) mold.add(tube([v3(s * 0.07, 0.5, 0.19), v3(s * 0.08, 0.4, 0.265), v3(s * 0.075, 0.33, 0.285)], 0.016, 6), { color: CREAM, gloss: 0.5 }, at(), BODY);
    const pack: Skin = { color: '#6a36d6', gloss: 0.75, sss: 0.45 };
    mold.add(roundBox(0.52, 0.5, 0.28, 0.12, 3), pack, at(0, 0.25, -0.38, 4), BODY);
    mold.add(roundBox(0.38, 0.24, 0.1, 0.05, 3), { ...pack, color: '#ff5d98' }, at(0, 0.15, -0.53, 4), BODY);
    for (const s of [-1, 1]) mold.add(tube([v3(s * 0.17, 0.52, -0.16), v3(s * 0.19, 0.55, 0.02), v3(s * 0.195, 0.42, 0.18), v3(s * 0.215, 0.2, 0.2), v3(s * 0.22, 0.12, 0.02)], 0.035, 7), pack, at(), BODY);
  } else {
    mold.add(lathe(pear.slice(1, 6).map(([r, y]) => [r * 1.05 + 0.006, y] as const), 16, 70, [-1.15, 1.15]), { color: CREAM, gloss: 0.5, sss: 0.45 }, at(), BODY);
    mold.add(tube([v3(-0.13, 0.5, 0.17), v3(-0.1, 0.58, 0.05), v3(0.1, 0.58, 0.05), v3(0.13, 0.5, 0.17)], 0.022, 6), { color: CREAM, gloss: 0.5 }, at(), BODY);
    mold.add(ball(0.05, 0.05, 0.025, 10, 6), { color: shirt, gloss: 0.9 }, at(0.12, 0.38, 0.24, -18, 22), BODY);
  }

  for (const i of [0, 1]) {
    mold.add(tube([v3(0, 0, 0), v3(0, -0.13, 0.015), v3(0, -0.25, 0.045)], (k) => 0.082 - k * 0.012, 10), cloth, at(), ARM + i);
    mold.add(ball(0.078, 0.078, 0.078, 12, 9), flesh, at(0, -0.325, 0.06), ARM + i);
    mold.add(tube([v3(0, 0, 0), v3(0, -0.2, 0)], 0.1, 10), pants, at(), LEG + i);
    mold.add(warp(roundBox(0.2, 0.15, 0.31, 0.07, 2), (x, y, z) => [x, y - (z > 0 ? z * 0.16 : 0), z]), { color: who === 'shopper' ? '#ffffff' : CREAM, gloss: 0.8, sss: 0.3 }, at(0, -0.285, 0.05), LEG + i);
    mold.add(roundBox(0.215, 0.05, 0.325, 0.024, 1), { color: who === 'shopper' ? '#ff4f5e' : shirt, gloss: 0.6 }, at(0, -0.345, 0.05), LEG + i);
  }

  if (who !== 'shopper') {
    mold.add(lathe([[0, 0], [0.26, 0], [0.3, 0.03], [0.305, 0.06], [0.285, 0.06], [0.265, 0.025], [0, 0.02]], 24), { color: who === 'milk' ? '#ffcf3a' : WOOD, gloss: 0.6, sss: 0.3 }, at(), TRAY);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + 0.5, x = Math.sin(a) * 0.145, z = Math.cos(a) * 0.145, m = at(x, 0.03, z, 0, i * 50);
      if (who === 'jerky') jerkySlab(mold, at(x, 0.065, z, 0, i * 40), 0.19, 0.2, i, 1, TRAY);
      if (who === 'mochi') mochi(mold, m, 0.1, i % 2 ? '#ffc3d2' : '#fff4ef', 0.6, TRAY);
      if (who === 'milk') { mold.add(lathe([[0, 0], [0.065, 0], [0.085, 0.14], [0.075, 0.14]], 12), { color: '#2f74f0', gloss: 0.8 }, m, TRAY); mold.add(disc(0.076, 12), { color: '#ffffff', gloss: 0.9 }, at(x, 0.15, z), TRAY); }
      if (who === 'orange') orangeSlice(mold, at(x, 0.055, z, 8, i * 50), 0.12, 0.3, 0.6, TRAY);
      if (who !== 'milk') { mold.add(tube([v3(x, 0.08, z), v3(x + 0.02, 0.24, z)], 0.01, 5, false), { color: CREAM, gloss: 0.5 }, at(), TRAY); mold.add(ball(0.027, 0.027, 0.027, 7, 5), { color: '#ffcf3a', gloss: 0.9 }, at(x + 0.02, 0.255, z), TRAY); }
    }
    mold.add(lathe([[0, -0.14], [0.05, -0.14], [0.05, 0.06], [0.08, 0.13], [0.085, 0.17], [0.07, 0.17]], 14), { color: '#3b3a66', gloss: 0.9 }, at(0, 0, 0, 90), TORCH);
    mold.add(disc(0.075, 14, 0.02), { color: '#fff2c0', gloss: 0.5, glow: 1 }, at(0, 0, 0.165, 90), TORCH);
  } else for (let i = 0; i < 3; i++) bagShape(mold, at((i - 1) * 0.06, 0, (i - 1) * 0.1, 0, 12 * (i - 1)), BAGS, 1);
  return mold.build();
}
const WOOD = '#e9a75c';

/* ---------- 會動 ---------- */

const YAW = [Math.PI, -1.12, 0, 1.12]; // 左右走時臉往鏡頭偏一點，看得到表情
const q = new Quaternion(), e = new Euler(), p = new Vector3(), s3 = new Vector3(), lean = new Matrix4();
const set = (m: Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s3.set(sx, sy, sz));
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export class Person {
  readonly mesh: Mesh; readonly ghostly: Mesh; readonly shade: Mesh; readonly edge: Mesh;
  readonly uniforms: Uniforms;
  readonly parts = Array.from({ length: PARTS }, () => new Matrix4());
  x = 0; z = 0; yaw = 0; stride = 0; speed = 0; pale = 0; bags = 0; hop = 0;
  private lastX = NaN; private lastZ = NaN; private squash = 0; private squashV = 0; private blink: number; private time = 0;

  constructor(readonly who: Who, stage: Stage, world: World, shadows: World, index: number, px: IUniform) {
    const geometry = figure(who), color = who === 'shopper' ? lin('#fff0a0', 1.5) : lin(BEAM[who], 1.5);
    this.uniforms = { uParts: { value: this.parts }, uChew: { value: 0 }, uFace: { value: new Vector2() }, uPale: { value: 0 }, uSelf: { value: who === 'shopper' ? 0.95 : 0.34 }, uCast: { value: who === 'shopper' ? 0.15 : 0.45 }, uRim: { value: color } };
    this.blink = index * 1.7;
    this.mesh = new Mesh(geometry, stage.toy('rig', this.uniforms)); this.mesh.renderOrder = 5;
    this.ghostly = new Mesh(geometry, stage.toy('rig', this.uniforms, true)); this.ghostly.renderOrder = 0;
    this.shade = new Mesh(geometry, stage.depth(this.uniforms));
    this.edge = new Mesh(geometry, stage.outline(this.uniforms, who === 'shopper' ? lin('#ffffff', 1.15) : lin(CLERK[who], 0.16), px)); this.edge.renderOrder = 5;
    for (const m of [this.mesh, this.ghostly, this.shade, this.edge]) m.frustumCulled = false;
    world.add(this.ghostly, this.edge, this.mesh); shadows.add(this.shade);
  }
  get geometry() { return this.mesh.geometry; }
  pop(power: number) { this.squashV += power; }

  /** 步伐照實際走過的距離算，腳才不會在地上打滑；一次跳超過一格半（過電梯、重來）不算走路 */
  private move(x: number, z: number, dir: number, dt: number) {
    const jump = Number.isNaN(this.lastX) || Math.hypot(x - this.lastX, z - this.lastZ) > 1.5, d = jump ? 0 : Math.hypot(x - this.lastX, z - this.lastZ);
    this.lastX = x; this.lastZ = z; this.x = x; this.z = z; this.stride += d; this.time += dt;
    this.speed += ((dt > 0 ? d / dt : 0) - this.speed) * ease(12, dt);
    const turn = Math.atan2(Math.sin(YAW[dir] - this.yaw), Math.cos(YAW[dir] - this.yaw));
    this.yaw += jump ? turn : turn * ease(13, dt);
    this.squashV += (-this.squash * 260 - this.squashV * 15) * Math.min(dt, 0.033); this.squash += this.squashV * Math.min(dt, 0.033);
    this.blink += dt;
    return turn;
  }

  shopper(s: Shopper, x: number, z: number, dt: number, caught: number, happy: boolean) {
    const turn = this.move(x, z, s.dir, dt), walk = Math.min(1, this.speed / 2.5), a = this.stride * 5.2, round = 1 + s.full * 0.62;
    this.pose(x, z, walk, a, turn, 0.17);
    const reach = Math.min(1, s.chew * 1.6), fat = s.full * 0.11;
    set(this.parts[BODY], 0, 0.27, 0, walk * 0.07, Math.sin(a) * 0.1 * walk, 0, round, 1 + s.full * 0.1, 1 + s.full * 0.75);
    this.arms([-Math.sin(a) * 0.9 * walk - caught * 2.4, Math.sin(a) * 0.9 * walk * (1 - reach) - reach * 2.3 - caught * 2.4], [0.24 + fat, 0.24 + fat], [-0.38 - s.full * 0.35, 0.38 + s.full * 0.35 - reach * 0.75]);
    this.legs(a, walk, 0.125 + s.full * 0.05);
    for (const i of [TRAY, TORCH]) set(this.parts[i], 0, -9, 0, 0, 0, 0, 0);
    // 紙袋：數量用縮放藏起來（一個袋子一份幾何，全部同一個關節，所以一次只能一起出現）
    if (this.bags > 0) set(this.parts[BAGS], -0.4 - fat, 0.45, 0.12, Math.sin(a) * 0.35 * walk, 0.5, 0, 0.72 + this.bags * 0.14); else set(this.parts[BAGS], 0, -9, 0, 0, 0, 0, 0);
    this.uniforms.uChew.value = s.chew * (0.55 + 0.45 * Math.abs(Math.sin(this.time * 17))) + s.full * 0.35;
    const winking = this.blink % 3.1 < 0.1;
    this.face(caught > 0.3 ? FACE.scared : s.chew > 0.15 ? FACE.yum : happy ? FACE.shout : winking ? FACE.blink : FACE.look);
  }

  clerk(c: Clerk, x: number, z: number, dt: number, closing: boolean, haggle: number, caught: boolean) {
    const scared = c.mood === 'scared', ask = c.mood === 'ask', turn = this.move(x, z, c.dir, dt), walk = Math.min(1, this.speed / 2.2), a = this.stride * 5.4;
    const want = scared ? (haggle < 2 && haggle > 0 ? 0.55 + 0.45 * Math.sin(this.time * 18) : 1) : 0;
    this.pale += (want - this.pale) * ease(14, dt); this.uniforms.uPale.value = this.pale;
    this.pose(x, z, walk, a, turn, this.who === 'orange' ? 0.21 : 0.17, scared ? Math.sin(this.time * 46) * 0.018 : 0);
    set(this.parts[BODY], 0, 0.27, 0, scared ? -0.12 : 0.1 * walk + (ask ? 0.2 : 0), Math.sin(a) * 0.09 * walk, 0);
    const shake = Math.sin(this.time * 30) * 0.16, hold = -1.28 + Math.sin(a * 2) * 0.05 * walk, out = 0.25;
    if (scared) this.arms([-2.75 + shake, -2.75 - shake], [out, out], [-0.42, 0.42]);
    else if (ask) this.arms([-2.5, -0.5 + Math.sin(a) * 0.9], [out, out], [-0.1, 0.3]);
    else this.arms([hold, closing ? -1.5 : hold], [out, out], [0.3, closing ? 0 : -0.3]);
    this.legs(a, walk, 0.125);
    if (scared || ask) set(this.parts[TRAY], 0, -9, 0, 0, 0, 0, 0); else set(this.parts[TRAY], closing ? -0.2 : 0, 0.64 + Math.sin(a * 2) * 0.014 * walk, 0.44, -0.06, 0, Math.sin(a) * 0.05 * walk, closing ? 0.85 : 1.08);
    if (closing && !scared && !ask) set(this.parts[TORCH], 0.25, 0.72, 0.42, 0.28 + Math.sin(this.time * 2.1) * 0.05, Math.sin(this.time * 1.3) * 0.2, 0, 1.25); else set(this.parts[TORCH], 0, -9, 0, 0, 0, 0, 0);
    set(this.parts[BAGS], 0, -9, 0, 0, 0, 0, 0);
    this.uniforms.uChew.value = 0;
    this.face(scared ? FACE.scared : ask ? FACE.sorry : caught ? FACE.shout : this.blink % 3.7 < 0.1 ? FACE.blink : c.mood === 'work' && this.blink % 5 > 3.2 ? FACE.shout : FACE.look);
  }

  private face(i: number) { this.uniforms.uFace.value.set(i / 6, 0); }
  private pose(x: number, z: number, walk: number, a: number, turn: number, tilt: number, jitter = 0) {
    const bounce = Math.abs(Math.sin(a)) * 0.085 * walk, idle = (1 - walk) * Math.sin(this.time * 2.6) * 0.012, k = this.squash + (Math.abs(Math.sin(a)) - 0.5) * 0.05 * walk;
    // 整個人往後仰一點：鏡頭在上面，仰著才看得到臉
    lean.makeRotationX(-tilt - 0.2);
    for (const m of [this.mesh, this.ghostly, this.shade, this.edge]) {
      m.matrixAutoUpdate = false;
      m.matrix.makeTranslation(x + jitter, bounce + this.hop + 0.015, z + 0.1).multiply(lean);
      m.matrix.multiply(new Matrix4().compose(p.set(0, 0, 0), q.setFromEuler(e.set(0, this.yaw, Math.sin(a) * 0.075 * walk - turn * 0.13, 'YXZ')), s3.set(SIZE * (1 - k * 0.6), SIZE * (1 + k), SIZE * (1 - k * 0.6))));
    }
    set(this.parts[HEAD], 0, 1.17 + Math.sin(a * 2 - 0.9) * 0.018 * walk + idle, 0.015, -0.03 + Math.sin(a * 2) * 0.035 * walk, turn * 0.25 + Math.sin(this.time * 0.9 + this.blink) * 0.06 * (1 - walk), -Math.sin(a) * 0.05 * walk, 0.95);
  }
  private arms(pitch: [number, number], out: [number, number], roll: [number, number]) {
    for (const i of [0, 1]) set(this.parts[ARM + i], (i ? 1 : -1) * out[i], 0.735, 0.02, pitch[i], 0, roll[i]);
  }
  private legs(a: number, walk: number, apart: number) {
    for (const i of [0, 1]) { const s = i ? 1 : -1, k = Math.sin(a) * s; set(this.parts[LEG + i], s * apart, 0.37 + Math.max(0, -Math.cos(a) * s) * 0.06 * walk, 0, k * 0.85 * walk, s * 0.14, 0); }
  }
  /** 店員的細黑邊只有推近時看得出來，平常省下來；客人的白邊永遠在 */
  show(reflection: boolean, close: boolean) { this.ghostly.visible = reflection; this.edge.visible = close || this.who === 'shopper'; }
}
/** 比例：站直連頭上的東西大約 2.2 格，仰著看起來是 1.8 */
export const SIZE = 1.24;

export type Crew = { shopper: Person } & Record<ClerkId, Person>;
export const disposePerson = (x: Person) => { x.geometry.dispose(); for (const m of [x.mesh, x.ghostly, x.shade, x.edge]) (m.material as ShaderMaterial).dispose(); };
