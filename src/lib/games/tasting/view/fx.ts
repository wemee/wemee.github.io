/**
 * 一次性的反應：咬一口的碎屑、整層炸開的震波、蓋下來的價格標、塞過來的那一份、彩帶。
 * 全部預先配好，播的時候只填數字；時間一律跟著畫面的 dt 走，慢動作與停格才對得上。
 */
import { Color, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Scene as World, type Vector4 } from 'three';
import type { ClerkId, GameEvent, Spot } from '../types';
import { carton, daifuku, jerkySlab, orangeWhole, plate, put } from './goods';
import { PRICE, TAGS, type Tile } from './paint';
import type { Stage } from './shade';
import { Mold, at, atDetail, ball, box as brick, roundBox, tube, v3, type Geo, type Skin } from './shapes';

const DOTS = 150, CHIPS = 190, RAIN = 120;
const TAU = Math.PI * 2, UP = new Vector3(0, 1, 0), gone = new Matrix4().makeScale(0, 0, 0);
/** 每家的碎屑長得不一樣：肉絲與芝麻、糯米粉、奶滴、果汁與果肉 */
const CRUMB: Record<ClerkId, { colors: string[]; size: [number, number, number]; n: number; up: number; out: number; fall: number }> = {
  jerky: { colors: ['#b5311a', '#fff0c8', '#e0531f', '#fff0c8'], size: [0.13, 0.05, 0.05], n: 7, up: 2.6, out: 1.5, fall: 10 },
  mochi: { colors: ['#ffffff', '#ffe3ea', '#ffffff'], size: [0.12, 0.12, 0.12], n: 8, up: 1.1, out: 1.2, fall: 1.6 },
  milk: { colors: ['#ffffff', '#ffffff', '#cfe4ff'], size: [0.075, 0.12, 0.075], n: 8, up: 3.3, out: 1, fall: 11 },
  orange: { colors: ['#ff8a14', '#ffc846', '#ff6d00'], size: [0.07, 0.11, 0.07], n: 9, up: 3, out: 1.7, fall: 11 },
};
const SPICE: [string[], string[]][] = [[['#8c3f12', '#d9822b', '#2b1712'], ['#ffd21f', '#8c3f12']], [['#ffd257', '#7a2c08', '#fffaf2'], ['#ffd257', '#ffffff']], [['#f0a03a', '#ffd88a', '#ff3a1c'], ['#ffb02e', '#ff3a1c']], [['#b7e07a', '#ffb35c', '#f1edc4'], ['#9cc255', '#ffd21f']]];
const SCALE = [1.7, 2, 2.35, 2.5];
const STAR: Record<ClerkId, string> = { jerky: '#e5281f', mochi: '#ff6f9f', milk: '#2f74f0', orange: '#ff8a14' };

/** 爆炸框形狀的厚貼紙 */
function starburst(tile: Tile, edge: string, points: number): Geo & { skin: Skin; mold: Mold } {
  const mold = new Mold(), skin: Skin = { color: '#ffffff', gloss: 0.55, sss: 0.3, glow: 0.5, tile }, n = points * 2;
  const face: Geo = { pos: [0, 0, 0.06], nor: [0, 0, 1], uv: [0.5, 0.5], idx: [] }, rim: Geo = { pos: [], nor: [], uv: [], idx: [] }, back: Geo = { pos: [0, 0, 0], nor: [0, 0, 1], uv: [0.5, 0.5], idx: [] };
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, r = i % 2 ? 0.43 : 0.52, x = Math.sin(a), y = Math.cos(a);
    face.pos.push(x * r * 0.94, y * r * 0.94, 0.06); face.nor.push(0, 0, 1); face.uv.push(0.5 + x * r * 0.94, 0.5 - y * r * 0.94); if (i) face.idx.push(0, i, i + 1);
    back.pos.push(x * r * 1.1, y * r * 1.1, 0); back.nor.push(0, 0, 1); back.uv.push(0.5, 0.5); if (i) back.idx.push(0, i, i + 1);
    rim.pos.push(x * r * 0.94, y * r * 0.94, 0.06, x * r * 1.02, y * r * 1.02, -0.05); rim.nor.push(x, y, 0.4, x, y, 0.1); rim.uv.push(0.5, 0.5, 0.5, 0.5);
    if (i) { const k = i * 2; rim.idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
  }
  mold.add(back, { color: '#ffffff', gloss: 0.3, glow: 0.5 }, at(0, 0, -0.05)); mold.add(rim, { color: edge, gloss: 0.7, glow: 0.4 }); mold.add(face, skin);
  return { ...face, skin, mold };
}
/** 塞過來的那一份，綁了緞帶 */
function parcel(who: ClerkId): BufferGeometry {
  const d = new Mold(), m = at();
  if (who === 'jerky') { d.add(roundBox(0.8, 0.2, 0.62, 0.05, 2), { color: '#8f1510', gloss: 0.7 }, at(0, 0.1, 0)); for (let i = 0; i < 3; i++) jerkySlab(d, at(-0.2 + i * 0.2, 0.25 + i * 0.03, 0, 0, i * 9 - 9, 14), 0.5, 0.56, i * 1.7, 2); }
  if (who === 'mochi') { d.add(roundBox(0.84, 0.18, 0.62, 0.06, 2), { color: '#ff5f95', gloss: 0.7 }, at(0, 0.09, 0)); for (const [x, c] of [[-0.2, '#ffc2d0'], [0.2, '#fff4ef']] as const) daifuku(d, at(x, 0.36, 0, 24), 0.24, c, 1); }
  if (who === 'milk') carton(d, m, 0.56, 0.62, 2);
  if (who === 'orange') { for (const [x, y, z] of [[-0.2, 0, 0.08], [0.2, 0, 0.08], [0, 0, -0.2], [0, 0.3, 0]]) orangeWhole(d, at(x, y, z), 0.21, 0.9); }
  d.add(plate(0.62, 0.38), { color: '#ffffff', gloss: 0.3, tile: PRICE, glow: 0.5 }, put(m, 0.34, 0.5, 0.34, -28, 0, -10));
  return d.build();
}

export function createFx(stage: Stage, world: World, calm: boolean) {
  const dotShape = new Mold(); dotShape.add(ball(1, 1, 1, 6, 4), { color: '#ffffff', gloss: 0.5, sss: 0.7, glow: 0.3 });
  const chipShape = new Mold(); chipShape.add(brick(0.34, 0.03, 0.2), { color: '#ffffff', gloss: 0.9, sss: 0.4, glow: 0.3 });
  const material = stage.toy('loose'), make = (shape: Mold, n: number) => { const m = new InstancedMesh(shape.build(), material, n); m.frustumCulled = false; m.renderOrder = 6.8; for (let i = 0; i < n; i++) { m.setMatrixAt(i, gone); m.setColorAt(i, new Color(1, 1, 1)); } world.add(m); return m; };
  const dots = make(dotShape, DOTS), chips = make(chipShape, CHIPS), rain = make(chipShape, RAIN);
  const bit = () => ({ p: new Vector3(0, -9, 0), v: new Vector3(), s: new Vector3(), a: 0, w: 0, life: 0, age: 1, fall: 9, flat: false });
  const dotBits = Array.from({ length: DOTS }, bit), chipBits = Array.from({ length: CHIPS }, bit); let nextDot = 0, nextChip = 0, seed = 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, span = (a: number, b: number) => a + (b - a) * rnd();
  const paint = new Color(), turn = new Quaternion(), axis = new Vector3(), scale = new Vector3(), place = new Matrix4(), p = new Vector3();
  const raw = (c: string) => paint.setStyle(c).convertLinearToSRGB();
  for (let i = 0; i < RAIN; i++) rain.setColorAt(i, raw(['#ffcf2e', '#ffffff', '#ff6f9f', '#ffcf2e', '#1fae9c'][i % 5]));

  const plain = stage.toy('loose'), top = stage.toy('loose', {}, false, { depthTest: false });
  const tags = TAGS.map((t, i) => { const m = new Mesh(starburst(t, ['#ff9d00', '#d8420a', '#c4185c', '#8f0510'][i], [12, 14, 16, 18][i]).mold.build(), top); return m; });
  tags.push(new Mesh(tags[3].geometry, top)); // 買一送一：真的送一張
  const label = tags.map((m) => { m.visible = false; m.frustumCulled = false; m.renderOrder = 20; world.add(m); return { m, x: 0, z: 0, age: 9, k: 1, late: 0, dx: 0 }; });
  const parcels = Object.fromEntries((['jerky', 'mochi', 'milk', 'orange'] as const).map((id) => [id, atDetail(0.8, () => parcel(id))])) as Record<ClerkId, BufferGeometry>;
  const box = new Mesh(parcels.jerky, plain); box.visible = false; box.frustumCulled = false; box.renderOrder = 7.5; world.add(box);

  const wave = stage.u.uWave.value as Vector4, shock = { age: 9, life: 1, far: 30, high: 0 };
  const ring = (x: number, z: number, far: number, high: number, life: number) => { wave.x = x; wave.y = z; shock.age = 0; shock.far = far; shock.high = calm ? high * 0.25 : high; shock.life = life; };
  const count = (n: number) => (calm ? Math.ceil(n / 3) : n);
  function spray(x: number, y: number, z: number, colors: readonly string[], n: number, size: readonly [number, number, number], up: number, out: number, fall: number, life = 0.6) {
    for (let i = 0; i < count(n); i++) {
      const k = nextDot++ % DOTS, b = dotBits[k], a = (i / n) * TAU + rnd(), f = span(0.45, 1);
      b.p.set(x, y, z); b.v.set(Math.cos(a) * out * f, up * span(0.5, 1.1), Math.sin(a) * out * f); b.s.set(size[0], size[1], size[2]).multiplyScalar(span(0.6, 1.15)); b.a = a; b.w = span(-9, 9); b.life = life * span(0.7, 1.2); b.age = 0; b.fall = fall; dots.setColorAt(k, raw(colors[i % colors.length]));
    }
    dots.instanceColor!.needsUpdate = true;
  }
  function toss(x: number, y: number, z: number, colors: readonly string[], n: number, up: number, out: number, life: number, size = 1) {
    for (let i = 0; i < count(n); i++) {
      const k = nextChip++ % CHIPS, b = chipBits[k], a = (i / n) * TAU + rnd() * 0.5, f = span(0.25, 1);
      b.p.set(x, y, z); b.v.set(Math.cos(a) * out * f, up * span(0.55, 1.1), Math.sin(a) * out * f); b.s.setScalar(size * span(0.7, 1.25)); b.a = a; b.w = span(-11, 11); b.life = life * span(0.75, 1.2); b.age = 0; b.fall = 9; b.flat = true; chips.setColorAt(k, raw(colors[i % colors.length]));
    }
    chips.instanceColor!.needsUpdate = true;
  }
  const move = (b: ReturnType<typeof bit>, i: number, mesh: InstancedMesh, dt: number) => {
    if (b.age >= b.life) return false;
    b.age += dt; if (b.age >= b.life) { mesh.setMatrixAt(i, gone); return true; }
    b.v.y -= b.fall * dt; if (b.flat && b.v.y < -1.5) b.v.y = -1.5; // 紙片有空氣阻力，是飄下來的
    const drag = 1 - dt * 1.7; b.v.x *= drag; b.v.z *= drag; b.p.addScaledVector(b.v, dt);
    if (b.p.y < 0.05) { b.p.y = 0.05; b.v.multiplyScalar(0.2); b.w *= 0.4; }
    b.a += b.w * dt; const k = Math.min(1, (b.life - b.age) * 5);
    mesh.setMatrixAt(i, place.compose(b.p, turn.setFromAxisAngle(axis.set(1, 0.4, b.flat ? 0.9 : 0.3).normalize(), b.a), scale.copy(b.s).multiplyScalar(k))); return true;
  };

  const fx = {
    rain: false,
    /** 被攔下那一份從哪飛到哪；t 小於 0 就是沒有 */
    parcel: { who: 'jerky' as ClerkId, t: -1, x: 0, z: 0, X: 0, Z: 0 },
    eat(at: Spot, who: ClerkId, m: Spot) { const c = CRUMB[who]; spray(m.x, 1.15, m.y + 0.35, c.colors, c.n, c.size, c.up, c.out, c.fall); if (who === 'mochi') spray(at.x, 0.1, at.y, ['#ffffff'], 5, [0.16, 0.1, 0.16], 0.5, 1.1, 0.8, 0.45); },
    coupon(at: Spot) {
      ring(at.x, at.y, 30, 0.62, 1.05); toss(at.x, 1, at.y, ['#ffd21f', '#e5281f', '#ffffff', '#ffd21f'], 64, 8.5, 9, 1.9, 1.35); spray(at.x, 0.8, at.y, ['#fff6c8', '#ffd21f'], 22, [0.13, 0.13, 0.13], 5, 7, 7, 0.7);
    },
    deal(at: Spot, who: ClerkId, n: number) {
      const i = Math.min(4, Math.max(1, n)) - 1, one = (l: (typeof label)[number], late: number, dx: number) => { l.x = at.x; l.z = at.y; l.age = -late; l.k = SCALE[i]; l.dx = dx; l.late = late; };
      if (i === 3) { one(label[3], 0, -1.25); one(label[4], 0.16, 1.25); } else one(label[i], 0, 0);
      ring(at.x, at.y, [5, 7, 10, 30][i], [0.22, 0.3, 0.4, 0.62][i], [0.45, 0.5, 0.6, 1][i]); toss(at.x, 1.4, at.y, [STAR[who], '#ffd21f', '#ffffff'], [16, 26, 40, 90][i], [5, 6, 7, 10][i], [3, 4, 5.5, 9][i], [1.1, 1.3, 1.5, 2.3][i], 1 + i * 0.12);
    },
    caught(at: Spot) { ring(at.x, at.y, 4, 0.2, 0.4); },
    landed(at: Spot) { toss(at.x, 0.9, at.y, ['#e0a45e', '#ffe9c6', '#e2231f'], 12, 3, 2.2, 0.8, 0.7); },
    special(at: Spot, kind: number) { ring(at.x, at.y, 9, 0.35, 0.6); spray(at.x, 1.1, at.y, SPICE[kind][0], 26, [0.12, 0.12, 0.12], 5, 3, 10, 0.8); toss(at.x, 1.2, at.y, SPICE[kind][1], 22, 6, 4, 1.3); },
    arrive(at: Spot) { ring(at.x, at.y, 6, 0.24, 0.5); toss(at.x, 0.4, at.y, ['#ffd21f', '#ffffff'], 14, 4, 3, 1); },
    cleared(at: Spot, w: number, h: number) { ring(at.x, at.y, 34, 0.7, 1.3); for (const [x, z] of [[w * 0.2, h * 0.3], [w * 0.8, h * 0.3], [w * 0.5, h * 0.65]]) toss(x, 1, z, ['#ffd21f', '#ff6f9f', '#ffffff', '#1fae9c', '#e5281f'], 60, 12, 6, 3, 1.4); },
    nudge(at: Spot) { ring(at.x, at.y, 3, 0.16, 0.35); },
    /** 換場就全部收掉 */
    clear() { for (const [list, mesh] of [[dotBits, dots], [chipBits, chips]] as const) { list.forEach((b, i) => { b.age = b.life; mesh.setMatrixAt(i, gone); }); mesh.instanceMatrix.needsUpdate = true; } for (const l of label) { l.age = 9; l.m.visible = false; } box.visible = false; shock.age = 9; wave.w = 0; fx.parcel.t = -1; },
    update(dt: number, time: number, tilt: number, quiet: number) {
      let a = false, b = false; for (let i = 0; i < DOTS; i++) a = move(dotBits[i], i, dots, dt) || a; for (let i = 0; i < CHIPS; i++) b = move(chipBits[i], i, chips, dt) || b;
      dots.visible = a; chips.visible = b; if (a) dots.instanceMatrix.needsUpdate = true; if (b) chips.instanceMatrix.needsUpdate = true;
      shock.age += dt; const t = Math.min(1, shock.age / shock.life); wave.z = shock.far * (1 - (1 - t) ** 1.7); wave.w = shock.high * (1 - t) ** 1.4;
      rain.visible = fx.rain && quiet < 0.4;
      if (rain.visible) {
        for (let i = 0; i < RAIN; i++) { const s = (calm ? 3 : time) * (0.55 + (i % 7) * 0.06) + i * 1.37, r = i * 12.9898; rain.setMatrixAt(i, place.compose(p.set(((r * 7.13) % 40) - 11 + Math.sin(s * 1.9) * 0.4, 9 - (s % 9), ((r * 3.77) % 30) - 5), turn.setFromAxisAngle(axis.set(Math.sin(i), 0.5, Math.cos(i)).normalize(), s * 3.1), scale.setScalar(1))); }
        rain.instanceMatrix.needsUpdate = true;
      }
      for (const l of label) {
        l.age += dt; l.m.visible = l.age >= 0 && l.age < 1.5; if (!l.m.visible) continue;
        // 蓋章：又大又高地砸下來，壓扁、彈回、抖兩下，最後往上飛走
        const hit = Math.min(1, l.age / 0.11), after = Math.max(0, l.age - 0.11), squash = Math.exp(-after * 11) * Math.cos(after * 34) * 0.32 * (hit >= 1 ? 1 : 0), leave = Math.max(0, l.age - 1.22) / 0.28, k = l.k * (1 + (1 - hit) * 1.6) * (1 - leave * leave);
        l.m.position.set(l.x + l.dx * l.k * 0.42, 2.5 + (1 - hit) * 2.5 + leave * 2, l.z - 1.1); l.m.rotation.set(-tilt, 0, -0.13 + l.dx * -0.07 + Math.sin(after * 30) * 0.16 * Math.exp(-after * 6)); l.m.scale.set(k * (1 + squash), k * (1 - squash), k);
      }
      const c = fx.parcel; box.visible = c.t >= 0.04 && c.t < 0.46;
      if (box.visible) { const k = (c.t - 0.04) / 0.42, s = k * k * (3 - 2 * k); box.geometry = parcels[c.who]; box.position.set(c.x + (c.X - c.x) * s, 0.95 + Math.sin(k * Math.PI) * 1.15, c.z + (c.Z - c.z) * s + 0.35); box.rotation.set(-0.35, Math.sin(k * 6) * 0.3, (1 - k) * 0.5); box.scale.setScalar(Math.min(1, k * 5) * (1.15 + Math.sin(k * Math.PI) * 0.45) * (k > 0.86 ? (1 - k) / 0.14 : 1)); }
    },
    dispose() { for (const m of [dots, chips, rain]) { m.geometry.dispose(); m.dispose(); } for (const m of tags) m.geometry.dispose(); for (const g of Object.values(parcels)) g.dispose(); material.dispose(); plain.dispose(); top.dispose(); },
  };
  return fx;
}
export type Fx = ReturnType<typeof createFx>;
