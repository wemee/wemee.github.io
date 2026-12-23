/**
 * 把一局畫在紙上。advance() 每一步餵狀態與事件，draw() 只管畫。
 * 畫面永遠站在 side 0（你）這邊：看不到的敵人不畫，看不到的地方是沒畫的紙。
 */
import { createParticles, clamp, ease, lerp } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { BEACONS, BEATS, BRIDGE, DEFS, DUSK, FIRE, KEEP, NIGHT, ROAD, SIGHT, WarCore, type Body, type Event, type Side, type Smoke, type Squad } from '../core';
import { NAME } from '../talk';
import { HIT, WALK, makeFigures, type Figures } from './figures';
import { CINNABAR, EMBER, INK, PAPER, blot, brush, curve, paper, pen, sheet, smooth, tex, texAt, type G, type Pt } from './ink';
import { smokeHead, type Layout } from './layout';
import { archLift, paintScenery, type Scenery } from './scenery';

export const FONT = "'Warfront Brush', 'Yuji Boku', 'Kaiti TC', 'BiauKai', 'DFKai-SB', serif";

/** 一隊人的站位：沿路前後（人高為單位）、上下 */
const FORM: Record<Body, [number, number][]> = {
  shield: [[0.42, 0.24], [0.46, -0.06], [-0.04, 0.3], [-0.02, 0], [-0.5, 0.24], [-0.48, -0.06]],
  bow: [[0.4, 0.26], [0.36, -0.08], [-0.1, 0.32], [-0.12, 0], [-0.6, 0.24], [-0.58, -0.08]],
  horse: [[0.75, 0.08], [0.1, 0.3], [0.05, -0.12], [-0.7, 0.26], [-0.72, -0.06]],
  general: [[0, 0.12]],
};

/** 規則裡的位置是接敵的那一點，整隊人往後站，兩軍才是頂著打，不是疊在一起 */
const BACK: Record<Body, number> = { shield: 0.42, bow: 0.4, horse: 0.72, general: 0.35 };

interface Actor { alive: number; shown: number; phase: number; hit: number; seen: number; bump: number; x: number; level: number; lift: number }
interface Ghost { kind: Body; side: Side; x: number; y: number; size: number; dir: number; age: number; spin: number }
interface Wet { x: number; y: number; r: number; age: number; life: number; tone: number; k: number }
interface Drip { x0: number; y0: number; x1: number; y1: number; age: number }
interface Ring { x: number; y: number; r: number; age: number; life: number; red: boolean }

/** 墨滴飛回墨池要幾秒 */
export const DRIP = 0.62;
const CELL = 6;
/** 潑墨的邊要看得出毛邊，格子細一點 */
const FLOOD_CELL = 2.5;
/** 城有幾個人高 */
const CASTLE = (l: Layout) => (l.tall ? 1.85 : 2.1);

function boxBlur(a: Float32Array, w: number, h: number, r: number): void {
  const pass = (n: number, m: number, at: (i: number, j: number) => number) => {
    const row = new Float32Array(n);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += a[at(clamp(i + k, 0, n - 1), j)];
        row[i] = sum / (2 * r + 1);
      }
      for (let i = 0; i < n; i++) a[at(i, j)] = row[i];
    }
  };
  pass(w, h, (i, j) => j * w + i);
  pass(h, w, (i, j) => i * w + j);
}

export interface Ending { winner: Side; age: number }

export class Stage {
  /** 正在畫的朱筆 */
  stroke: Pt[] = [];
  strokeNote = '';
  strokeOk = true;
  ending: Ending | null = null;
  shake = 0;

  private art: Scenery;
  private figures: Figures;
  private sheetPaper: HTMLCanvasElement;
  /** 紙＋已經畫出來的山水＋戰場留下的痕跡，霧沒變就不重畫 */
  private scene: HTMLCanvasElement;
  private work: HTMLCanvasElement;
  private marks: HTMLCanvasElement;
  private mask: HTMLCanvasElement;
  private maskData: ImageData;
  /** 每一小格屬於路上第幾里（加了雜訊，暈開的邊才會不規則） */
  private field: Float32Array;
  private shown: Float32Array;
  private dirty = true;
  private fogWait = 0;
  private blots = [1, 2, 3, 4, 5].map((i) => blot(64, i));
  private puffs = [6, 7, 8, 9].map((i) => blot(96, i, [26, 28, 34], 0.35));
  private cloud = [21, 24, 27, 33].map((i) => blot(112, i, [24, 25, 29], -1));
  private actors = new Map<number, Actor>();
  private ghosts: Ghost[] = [];
  private wet: Wet[] = [];
  private rings: Ring[] = [];
  private splash = createParticles(260);
  private sparks = createParticles(160);
  private time = 0;
  private rng = createRng(9);
  private starving = [0, 0];
  private keepShake = [0, 0];
  /** read 是識破了多久，null 是還沒回 */
  private lit: ({ smoke: Smoke; age: number; out: number; read: number | null } | null)[] = BEACONS.map(() => null);
  /** 已經識破的隊伍，牠再往前點亮的烽火一樣劃掉 */
  private known = new Set<number>();
  private drips: Drip[] = [];

  constructor(readonly l: Layout, private dpr: number) {
    this.art = paintScenery(l, dpr);
    this.figures = makeFigures(l.man, dpr);
    this.sheetPaper = paper(l.width, l.height, dpr);
    this.scene = sheet(l.width * dpr, l.height * dpr);
    this.work = sheet(l.width * dpr, l.height * dpr);
    this.marks = sheet(l.width * dpr, l.height * dpr);
    pen(this.marks).scale(dpr, dpr);
    const w = Math.ceil(l.width / CELL);
    const h = Math.ceil(l.height / CELL);
    this.mask = sheet(w, h);
    this.maskData = pen(this.mask).createImageData(w, h);
    this.shown = new Float32Array(w * h);
    this.field = new Float32Array(w * h);
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const px = x * CELL;
        const py = y * CELL;
        // 立軸的路會折回來：先把座標揉皺再量，兩段路交界才不會是一條直線
        const fold = l.tall ? l.man * 3.2 : 0;
        this.field[i] = l.nearest(px + (texAt(px * 2, py * 2 + 300) - 0.5) * fold, (l.tall ? py + l.man * 0.6 : py) + (texAt(px * 2 + 500, py * 2) - 0.5) * fold).s;
      }
    }
    // 兩段路中間的里程會跳一大格，再抹平它
    if (l.tall) for (let k = 0; k < 3; k++) boxBlur(this.field, w, h, 6);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) this.field[i] += (texAt(x * CELL * 1.6, y * CELL * 1.6) - 0.5) * 150 + (texAt(x * CELL * 7, y * CELL * 7 + 99) - 0.5) * 60;
  }

  reset(): void {
    this.actors.clear();
    this.ghosts = [];
    this.wet = [];
    this.rings = [];
    this.splash.clear();
    this.sparks.clear();
    this.ending = null;
    this.lit = BEACONS.map(() => null);
    this.known.clear();
    this.drips = [];
    const g = pen(this.marks);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.marks.width, this.marks.height);
    g.restore();
    this.shown.fill(0);
    this.dirty = true;
  }

  /** 視窗改大小會換一座新的舞台，把還燒著的煙接過來 */
  adopt(core: WarCore): void {
    core.armies[0].smokes.forEach((m, i) => {
      if (m && core.t < m.until) this.lit[i] = { smoke: m, age: 1, out: 0, read: null };
    });
    for (const c of core.armies[0].calls) if (c.answer && BEATS[c.answer] === c.kind) this.cross(c.by, 9);
  }

  // ── 事件：規則說發生了什麼，這裡決定看起來怎樣 ──

  on(e: Event, core: WarCore): void {
    const { l } = this;
    const see = (at: number) => this.ending !== null || core.canSee(0, at);
    switch (e.type) {
      case 'stamp':
        if (e.side === 0) this.puddle(l.at(40), 1.1);
        break;
      case 'smoke':
        if (e.viewer !== 0) break;
        if (e.fresh || !this.lit[e.beacon]) this.lit[e.beacon] = { smoke: e.smoke, age: 0, out: 0, read: this.known.has(e.smoke.by) ? 0 : null };
        else this.lit[e.beacon]!.smoke = e.smoke;
        break;
      case 'read':
        if (e.side === 0 && e.ok) this.cross(e.by, 0);
        break;
      case 'hit': {
        const a = this.actors.get(e.id);
        if (a) a.bump = 1;
        const by = this.actors.get(e.by);
        if (by) by.hit = 0.34;
        if (see(e.at)) this.spatter(e.at, e.strong ? 9 : 4, e.strong ? 1.25 : 0.8);
        break;
      }
      case 'charge':
        if (see(e.at)) {
          this.spatter(e.at, e.blocked ? 10 : 22, 1.6);
          this.shake = Math.max(this.shake, e.blocked ? 2 : 4);
        }
        break;
      case 'shoot':
        for (const s of core.squads) if (s.side === e.side && s.kind === 'bow' && Math.abs(WarCore.at(s) - e.at) < 1) { const a = this.actors.get(s.id); if (a) a.hit = 0.34; }
        break;
      case 'fall':
        if (see(e.at)) this.stain(e.at, e.kind === 'general' ? 1.8 : 0.9);
        this.actors.delete(e.id);
        break;
      case 'back':
        this.actors.delete(e.id);
        break;
      case 'ram': {
        this.keepShake[e.side] = 1;
        this.shake = Math.max(this.shake, e.side === 0 ? 7 : 4);
        this.spatter(e.side === 0 ? 95 : ROAD - 95, 26, 1.8);
        this.stain(e.side === 0 ? 95 : ROAD - 95, 1.2);
        break;
      }
      case 'fire':
        this.scorch(e.at);
        break;
      case 'drum': {
        if (e.side === 1 && !see(e.at)) break;
        const p = l.at(e.at);
        for (let i = 0; i < 4; i++) this.rings.push({ x: p.x, y: p.y, r: l.man * 3.4, age: -i * 0.22, life: 1.1, red: false });
        break;
      }
      case 'general':
        if (e.side === 0) {
          const p = l.at(60);
          for (let i = 0; i < 3; i++) this.rings.push({ x: p.x, y: p.y, r: l.man * 4, age: -i * 0.16, life: 1, red: true });
        }
        break;
      case 'over':
        this.ending = { winner: e.winner, age: 0 };
        this.shake = 10;
        break;
      default:
        break;
    }
  }

  /** 識破：那一隊點的每一股煙都劃掉。沒劃掉的就是還沒回的 */
  private cross(by: number, read: number): void {
    this.known.add(by);
    for (const b of this.lit) if (b && b.smoke.by === by && b.read === null) b.read = read;
  }

  /** 省下來的那滴墨從煙裡飛回墨池，(x, y) 是墨池在畫布上的位置 */
  drip(by: number, x: number, y: number): void {
    const i = this.lit.findLastIndex((b) => b?.smoke.by === by);
    if (i < 0) return;
    const from = smokeHead(this.l, i, this.lit[i]!.smoke.kind);
    this.drips.push({ x0: from.x, y0: from.y, x1: x, y1: y, age: 0 });
  }

  private spatter(at: number, count: number, power: number): void {
    const p = this.l.at(at);
    const u = this.l.man;
    this.splash.burst({ x: p.x, y: p.y - u * 0.45, count, speed: [u * 1.2, u * 4.6 * power], angle: -Math.PI / 2, spread: 3.4, life: [0.25, 0.6], size: [u * 0.02, u * 0.055 * power], gravity: u * 16, drag: 1.5, color: INK });
  }

  /** 倒下的地方留一塊墨漬，一直留到最後落款 */
  private stain(at: number, size: number): void {
    const p = this.l.at(at);
    const g = pen(this.marks);
    const u = this.l.man * p.size;
    const { rng } = this;
    for (let i = 0; i < 3; i++) {
      const w = u * rng.range(0.3, 0.85) * size;
      g.globalAlpha = rng.range(0.25, 0.6);
      g.drawImage(rng.pick(i ? this.cloud : this.blots), p.x + rng.range(-0.8, 0.8) * u - w / 2, p.y + rng.range(-0.05, 0.4) * u - w * 0.2, w, w * 0.42);
    }
    if (rng.chance(0.55)) {
      const x = p.x + rng.range(-0.7, 0.7) * u;
      const y = p.y + rng.range(0, 0.35) * u;
      const a = rng.range(-1.1, -0.2) * (rng.chance(0.5) ? 1 : -1);
      brush(g, curve([[x, y], [x + Math.sin(a) * u * 0.42, y - Math.cos(a) * u * 0.42], [x + Math.sin(a) * u * 0.8, y - Math.cos(a) * u * 0.8]], 3), { width: u * 0.05, dry: 0.3, taper: 0, rng, alpha: 0.8 });
    }
    g.globalAlpha = 1;
    this.dirty = true;
  }

  private scorch(at: number): void {
    const g = pen(this.marks);
    const { rng, l } = this;
    for (let i = 0; i < 9; i++) {
      const p = l.at(at + rng.range(-1, 1) * FIRE.half);
      const w = l.man * rng.range(0.6, 1.5) * p.size;
      g.globalAlpha = rng.range(0.15, 0.4);
      g.drawImage(rng.pick(this.cloud), p.x - w / 2, p.y + l.man * 0.12 - w * 0.16, w, w * 0.34);
    }
    g.globalAlpha = 1;
    this.dirty = true;
  }

  private puddle(p: { x: number; y: number }, size: number): void {
    for (let i = 0; i < 5; i++) this.wet.push({ x: p.x + this.rng.range(-0.8, 0.8) * this.l.man, y: p.y + this.rng.range(0, 0.35) * this.l.man, r: this.l.man * this.rng.range(0.4, 0.9) * size, age: 0, life: 1.2, tone: 0.26, k: this.rng.int(0, 4) });
  }

  // ── 每一步 ──

  advance(core: WarCore, dt: number): void {
    this.time += dt;
    const u = this.l.man;
    this.shake *= Math.exp(-dt * 7);
    for (const s of [0, 1]) this.keepShake[s] *= Math.exp(-dt * 6);
    this.starving = [core.front(1) > BRIDGE ? 1 : 0, core.front(0) > BRIDGE ? 1 : 0];
    this.splash.update(dt);
    this.sparks.update(dt);
    if (this.ending) this.ending.age += dt;

    for (const s of core.squads) {
      const def = DEFS[s.kind];
      const alive = Math.max(1, Math.ceil((s.hp / def.hp) * def.men));
      let a = this.actors.get(s.id);
      if (!a) this.actors.set(s.id, (a = { alive, shown: 0, phase: this.rng.next(), hit: 0, seen: 0, bump: 0, x: 0, level: 0, lift: 0 }));
      const at = WarCore.at(s);
      const visible = s.side === 0 || this.ending !== null || core.canSee(0, at);
      a.x = this.l.at(at).x;
      a.seen = clamp(a.seen + (visible ? dt * 3.2 : -dt * 2.2), 0, 1);
      a.shown = Math.min(1, a.shown + dt * 3);
      a.hit = Math.max(0, a.hit - dt);
      a.bump = Math.max(0, a.bump - dt * 6);
      // 少了一個人：那個人往後倒
      for (; a.alive > alive; a.alive--) if (visible) {
        const [ox, oy] = FORM[s.kind][(a.alive - 1) % FORM[s.kind].length];
        const p = this.spot(s, at, ox, oy);
        this.ghosts.push({ kind: s.kind, side: s.side, ...p, age: 0, spin: this.rng.range(0.8, 1.3) });
      }
      a.alive = Math.min(a.alive, alive);
      if (!s.fighting) {
        a.phase += dt * (s.kind === 'horse' ? 2.5 : s.kind === 'general' ? 1.9 : (def.speed / 34) * 1.05) * (s.drum > 0 ? 1.4 : 1);
        // 走過的地方墨會暈開
        if (visible && this.rng.chance(dt * (s.kind === 'horse' ? 13 : 7))) {
          const p = this.spot(s, at, this.rng.range(-0.7, 0.3), this.rng.range(0, 0.4));
          this.wet.push({ x: p.x, y: p.y + u * 0.02, r: u * this.rng.range(0.16, s.kind === 'horse' ? 0.6 : 0.36), age: 0, life: this.rng.range(0.9, 2), tone: s.side === 0 ? 0.42 : 0.26, k: this.rng.int(0, 4) });
        }
      }
      if (s.burning && visible && this.rng.chance(dt * 9)) {
        const p = this.spot(s, at, this.rng.range(-0.6, 0.6), 0);
        this.ember(p.x, p.y - u * 0.6);
      }
    }
    this.stackFlags(dt);
    if (this.ending) {
      const k = this.l.keeps[this.ending.winner === 0 ? 1 : 0];
      if (this.rng.chance(dt * 20)) this.ember(k.x + this.rng.range(-1, 1) * u, k.y - u * this.rng.range(1.4, 3));
    }
    for (const f of core.fires) if (core.t > f.from && this.rng.chance(dt * 26)) {
      const p = this.l.at(f.at + this.rng.range(-1, 1) * FIRE.half);
      this.ember(p.x, p.y - u * 0.3);
    }
    this.lit.forEach((b, i) => {
      if (!b) return;
      b.age += dt;
      if (b.read !== null && b.age > 0.6) b.read += dt;
      if (core.t >= b.smoke.until || this.ending) b.out += dt * (this.ending ? 2.5 : 1.1);
      if (b.out >= 1) this.lit[i] = null;
      else if (this.rng.chance(dt * 5 * (1 - b.out))) this.ember(this.l.beacons[i].x, this.l.beacons[i].top - u * 0.2);
    });
    const live = <T extends { age: number; life?: number }>(list: T[], life: number) => list.filter((x) => (x.age += dt) < (x.life ?? life));
    this.wet = live(this.wet, 1);
    this.rings = live(this.rings, 1);
    this.drips = live(this.drips, DRIP);
    this.ghosts = live(this.ghosts, 0.7);
    this.fog(core, dt);
  }

  /** 擠在一起的隊伍，旗子往上錯開，字才看得到 */
  private stackFlags(dt: number): void {
    const w = Math.max(17, this.l.man * 0.5);
    const placed: Actor[] = [];
    for (const a of [...this.actors.values()].filter((v) => v.seen > 0.3).sort((p, q) => p.x - q.x)) {
      a.level = 0;
      while (a.level < 3 && placed.some((b) => b.level === a.level && Math.abs(b.x - a.x) < w * 1.2)) a.level++;
      placed.push(a);
      a.lift += (a.level - a.lift) * (1 - Math.exp(-dt * 6));
    }
  }

  private ember(x: number, y: number): void {
    const u = this.l.man;
    this.sparks.burst({ x, y, count: 1, angle: -Math.PI / 2, spread: 1.1, speed: [u * 0.6, u * 2], life: [0.5, 1.2], size: [u * 0.025, u * 0.06], gravity: -u * 0.7, drag: 0.6, color: [CINNABAR, EMBER] });
  }

  /** 勝負已分時，整張畫從贏的那邊一路顯現出來 */
  private endReach(): number {
    return this.ending ? ease.inOutQuad(clamp((this.ending.age - 0.5) / 4.2, 0, 1)) * (ROAD + 260) : 0;
  }

  private fog(core: WarCore, dt: number): void {
    this.fogWait -= dt;
    if (this.fogWait > 0) return;
    const step = 1 / 20;
    this.fogWait = step;
    const sight = core.sight(0);
    const army = core.armies[0];
    const scout = core.t < army.scoutUntil ? army.scoutAt : -999;
    const reach = this.endReach();
    const won = this.ending?.winner === 0;
    const up = 1 - Math.exp(-step * 3.4);
    const down = 1 - Math.exp(-step * 0.9);
    const d = this.maskData.data;
    let moved = 0;
    for (let i = 0; i < this.field.length; i++) {
      const s = this.field[i];
      let want = smooth(-26, 44, sight - s);
      if (scout > -900) want = Math.max(want, 1 - smooth(SIGHT.scout - 45, SIGHT.scout + 25, Math.abs(s - scout)));
      if (reach) want = won ? Math.max(want, smooth(-40, 60, reach - s)) : Math.max(want, smooth(-40, 60, reach - (ROAD - s)));
      const now = this.shown[i];
      const next = now + (want - now) * (want > now ? up : down);
      if (Math.abs(next - now) > 0.004) moved++;
      this.shown[i] = next;
      d[i * 4 + 3] = next * 255;
    }
    if (!moved && !this.dirty) return;
    this.dirty = false;
    pen(this.mask).putImageData(this.maskData, 0, 0);
    this.compose();
  }

  private compose(): void {
    const { width: w, height: h } = this.scene;
    const q = pen(this.work);
    q.globalCompositeOperation = 'copy';
    q.drawImage(this.art.painted, 0, 0);
    q.globalCompositeOperation = 'destination-in';
    q.imageSmoothingEnabled = true;
    // 遮罩是小圖，放大時從格子中心對齊
    q.drawImage(this.mask, 0, 0, this.mask.width * CELL * this.dpr, this.mask.height * CELL * this.dpr);
    const g = pen(this.scene);
    g.globalCompositeOperation = 'copy';
    g.drawImage(this.sheetPaper, 0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(this.art.ghost, 0, 0);
    g.drawImage(this.work, 0, 0);
    g.drawImage(this.marks, 0, 0);
  }

  private spot(s: { side: Side; kind: Body }, at: number, ox: number, oy: number) {
    const { l } = this;
    const forward = s.side === 0 ? 1 : -1;
    const along = at + forward * (ox - BACK[s.kind]) * l.man * (ROAD / l.road.length / 3);
    const p = l.at(along);
    return { x: p.x, y: p.y + oy * l.man * p.size - archLift(along, l.man * p.size), size: p.size, dir: p.dir * forward };
  }

  // ── 畫 ──

  draw(g: G, core: WarCore, alpha: number): void {
    const { l } = this;
    const u = l.man;
    if (this.dirty) { this.dirty = false; pen(this.mask).putImageData(this.maskData, 0, 0); this.compose(); }
    g.save();
    g.drawImage(this.scene, 0, 0, l.width, l.height);
    if (this.shake > 0.3) g.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);

    const night = this.ending ? this.lastNight * clamp(1 - this.ending.age / 3, 0, 1) : (this.lastNight = this.nightAt(core.t));
    this.drawSky(g, core, night);

    for (const w of this.wet) {
      const t = w.age / w.life;
      const r = w.r * (0.5 + 0.8 * ease.outQuad(t));
      g.globalAlpha = w.tone * (1 - t);
      g.drawImage(this.blots[w.k], w.x - r, w.y - r * 0.32, r * 2, r * 0.64);
    }
    g.globalAlpha = 1;

    if (!this.ending) for (const side of [0, 1] as const) this.drawKeep(g, core, side);
    this.lit.forEach((b, i) => b && this.drawBeacon(g, i, b, night));
    if (this.ending) {
      this.drawRelay(g, night);
      this.drawFall(g);
    }
    this.drawRings(g);

    for (const f of core.fires) this.drawFire(g, f.at, core.t - f.from, f.until - core.t, night, core.canSee(0, f.at));

    const crowd: { y: number; go: () => void }[] = [];
    for (const s of core.squads) this.queue(g, s, alpha, crowd, night);
    if (core.armies[0].general === 'home' && !(this.ending?.winner === 1 && this.ending.age > 0.5)) {
      const k = l.keeps[0];
      const h = u * k.size * CASTLE(l);
      const p = { x: k.x + 0.2 * h * k.dir, y: k.y + u * 0.12 - 0.66 * h, size: k.size * 0.95, dir: k.dir };
      this.man(g, 'waiting', 0, p, Math.floor(this.time * 5) % WALK, 1);
    }
    for (const x of this.ghosts) {
      const t = x.age / 0.7;
      crowd.push({ y: x.y - 1, go: () => {
        g.save();
        g.globalAlpha = 1 - t * t;
        g.translate(x.x, x.y);
        g.rotate(-x.dir * ease.outQuad(Math.min(1, t * 1.6)) * 1.45 * x.spin);
        g.translate(-x.x, -x.y);
        this.man(g, x.kind, x.side, x, 1, 1);
        g.restore();
      } });
    }
    crowd.sort((a, b) => a.y - b.y).forEach((c) => c.go());

    this.drawArrows(g, core, alpha);
    this.splash.each((p, t) => {
      g.globalAlpha = 1 - t * t;
      g.fillStyle = p.color;
      g.beginPath();
      const v = Math.atan2(p.vy, p.vx);
      g.ellipse(p.x, p.y, p.size * 1.7, p.size * 0.7, v, 0, Math.PI * 2);
      g.fill();
    });
    this.sparks.each((p, t) => {
      g.globalAlpha = 1 - t;
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.size * (1 - t * 0.5), 0, Math.PI * 2);
      g.fill();
    });
    g.globalAlpha = 1;
    if (this.ending?.winner === 1) this.drawFlood(g);
    this.drawDrips(g);
    this.drawStroke(g, u);
    g.restore();
  }

  private lastNight = 0;
  /** 0 白天，1 全黑 */
  nightAt(t: number): number {
    return smooth(NIGHT - 14, NIGHT + 4, t);
  }

  /** 天色是一層從上往下染的水墨，染到路面以下就淡掉，蓋印的地方永遠是亮的紙 */
  private drawSky(g: G, core: WarCore, night: number): void {
    const { width: W, floor: F, man: u } = this.l;
    const warm = smooth(DUSK * 0.6, NIGHT - 30, core.t) * (1 - night);
    if (warm > 0.01 || night > 0.01) {
      const c = (a: number) => {
        const r = lerp(lerp(255, 246, warm), 92, night);
        const gg = lerp(lerp(255, 230, warm), 99, night);
        const b = lerp(lerp(255, 206, warm), 124, night);
        return `rgba(${r | 0},${gg | 0},${b | 0},${a})`;
      };
      const grad = g.createLinearGradient(0, 0, 0, F + u * 0.9);
      grad.addColorStop(0, c(1));
      grad.addColorStop(0.72, c(0.92));
      grad.addColorStop(0.9, c(0.7));
      grad.addColorStop(1, c(0));
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = grad;
      g.fillRect(-20, -20, W + 40, F + u * 0.9 + 20);
      g.restore();
    }
    if (night > 0.02) {
      // 烘雲托月：月亮是沒染到的紙
      const r = u * (this.l.tall ? 0.62 : 0.85);
      const x = W * (this.l.tall ? 0.5 : 0.47);
      const y = this.l.tall ? this.l.sky + r * 1.2 : F * 0.24;
      const halo = g.createRadialGradient(x, y, r, x, y, r * 5);
      halo.addColorStop(0, `rgba(239,232,218,${0.4 * night})`);
      halo.addColorStop(1, 'rgba(239,232,218,0)');
      g.fillStyle = halo;
      g.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
      g.globalAlpha = night;
      g.fillStyle = PAPER;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
  }

  private queue(g: G, s: Squad, alpha: number, crowd: { y: number; go: () => void }[], night: number): void {
    const a = this.actors.get(s.id);
    if (!a || a.seen <= 0.01) return;
    const at = WarCore.at({ side: s.side, p: lerp(s.was, s.p, alpha) });
    const { l } = this;
    const form = FORM[s.kind];
    const strike = a.hit > 0 && !this.ending ? WALK + Math.min(HIT - 1, Math.floor((1 - a.hit / 0.34) * HIT)) : -1;
    // 分出勝負：贏的跳起來，輸的丟下旗子往回跑
    const age = this.ending ? this.ending.age - 0.4 - (s.id % 5) * 0.12 : 0;
    const routed = this.ending !== null && s.side !== this.ending.winner && age > 0;
    const cheer = this.ending !== null && s.side === this.ending.winner && age > 0;
    const fled = routed ? age * (s.kind === 'horse' || s.kind === 'general' ? 170 : 105) : 0;
    const fade = a.seen * a.shown * (routed ? 1 - smooth(1.4, 3.2, age) : 1);
    if (fade <= 0.01) return;
    for (let i = 0; i < a.alive; i++) {
      const [ox, oy] = form[i % form.length];
      const p = this.spot(s, at - fled * (s.side === 0 ? 1 : -1), ox - a.bump * 0.12, oy);
      // 主將退回來的時候是撥馬回頭，不是倒著走
      if (routed || (s.kind === 'general' && s.p < s.was)) p.dir = -p.dir as 1 | -1;
      if (cheer) p.y -= Math.abs(Math.sin(this.time * 7 + i * 1.3 + s.id)) * l.man * p.size * 0.17;
      const walk = Math.floor((((a.phase + i * 0.37) % 1) + 1) * WALK) % WALK;
      const frame = strike >= 0 && (i % 2 === 0 || s.kind === 'bow') ? strike : s.fighting || cheer ? WALK : walk;
      crowd.push({ y: p.y, go: () => {
        this.man(g, s.kind, s.side, p, frame, fade);
        if (s.drum > 0 && s.side === 0 && i === 0) this.spirit(g, p);
      } });
    }
    const tail = this.spot(s, at, form[a.alive - 1][0] - 0.35, -0.02);
    crowd.push({ y: tail.y - 0.5, go: () => this.flag(g, s, tail, routed ? 0 : fade, night) });
  }

  private man(g: G, kind: Body | 'waiting', side: Side, p: { x: number; y: number; size: number; dir: number }, frame: number, fade: number): void {
    const sh = this.figures[kind][side];
    g.save();
    g.globalAlpha *= fade;
    g.translate(p.x, p.y);
    g.scale(p.dir * p.size, p.size);
    g.drawImage(sh.frames[frame], -sh.footX, -sh.footY, sh.w, sh.h);
    g.restore();
  }

  /** 旗：遠遠就認得出是哪一種兵。你的是墨旗白字，對面是白旗墨字、開衩 */
  private flag(g: G, s: Squad, p: { x: number; y: number; size: number; dir: number }, fade: number, night: number): void {
    const u = this.l.man * p.size;
    const tall = s.kind === 'horse' ? 2.0 : s.kind === 'general' ? 2.5 : 1.75;
    const w = Math.max(17, u * 0.5);
    const h = w * 1.12;
    const top = p.y - u * tall - (this.actors.get(s.id)?.lift ?? 0) * h * 1.06;
    const wave = Math.sin(this.time * 6 + s.id) * w * 0.07;
    const back = -p.dir;
    g.save();
    g.globalAlpha = fade;
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1.3, u * 0.04);
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(p.x, top - 2);
    g.stroke();
    const x = p.x;
    const x2 = p.x + back * w;
    g.beginPath();
    g.moveTo(x, top);
    g.quadraticCurveTo((x + x2) / 2, top - wave, x2, top + wave);
    if (s.side === 1) g.lineTo(x2 - back * w * 0.2, top + h / 2 + wave);
    g.lineTo(x2, top + h + wave);
    g.quadraticCurveTo((x + x2) / 2, top + h - wave, x, top + h);
    g.closePath();
    g.fillStyle = s.side === 0 ? (s.kind === 'general' ? CINNABAR : INK) : PAPER;
    g.fill();
    g.lineWidth = 1.2;
    g.strokeStyle = s.side === 0 ? `rgba(239,232,218,${0.35 + 0.4 * night})` : INK;
    g.stroke();
    g.fillStyle = s.side === 0 ? PAPER : INK;
    g.font = `${Math.round(w * 0.86)}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(NAME[s.kind], (x + x2) / 2 - (s.side === 1 ? back * w * 0.07 : 0), top + h * 0.54);
    g.restore();
  }

  /** 擂鼓中的隊伍：頭上幾道往上衝的短筆 */
  private spirit(g: G, p: { x: number; y: number; size: number }): void {
    const u = this.l.man * p.size;
    g.save();
    g.strokeStyle = INK;
    g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const t = (this.time * 2.2 + i * 0.27) % 1;
      const x = p.x + (i - 1.5) * u * 0.42;
      g.globalAlpha = 0.7 * (1 - t);
      g.lineWidth = u * 0.07 * (1 - t) + 0.6;
      g.beginPath();
      g.moveTo(x, p.y - u * (1.25 + t * 0.5));
      g.lineTo(x, p.y - u * (1.5 + t * 0.7));
      g.stroke();
    }
    g.restore();
  }

  private drawArrows(g: G, core: WarCore, alpha: number): void {
    const u = this.l.man;
    g.save();
    g.strokeStyle = INK;
    g.lineCap = 'round';
    for (const a of core.arrows) {
      const t = clamp((core.t + alpha / 30 - a.leave) / (a.land - a.leave), 0, 1);
      const p = this.l.at(a.from);
      const q = this.l.at(a.to);
      const high = Math.hypot(q.x - p.x, q.y - p.y) * 0.3 + u * 0.4;
      const fan = 5;
      const at = (k: number, i: number): Pt => [lerp(p.x, q.x, k) + (i - 2) * u * 0.13 * k, lerp(p.y - u * 0.75, q.y - u * 0.4, k) - Math.sin(k * Math.PI) * high * (0.85 + i * 0.08)];
      g.globalAlpha = core.canSee(0, a.side === 0 ? a.to : a.from) || a.side === 0 ? 0.9 : 0.35;
      g.lineWidth = Math.max(1.1, u * 0.035);
      g.beginPath();
      for (let i = 0; i < fan; i++) {
        const k = clamp(t - i * 0.03, 0, 1);
        const [x0, y0] = at(Math.max(0, k - 0.09), i);
        const [x1, y1] = at(k, i);
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
      }
      g.stroke();
    }
    g.restore();
  }

  private glow(g: G, x: number, y: number, r: number, strength: number): void {
    if (strength <= 0.01) return;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,170,90,${0.55 * strength})`);
    grad.addColorStop(0.4, `rgba(240,110,50,${0.22 * strength})`);
    grad.addColorStop(1, 'rgba(240,110,50,0)');
    g.save();
    g.globalCompositeOperation = 'screen';
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  }

  /** 一把火：幾撮往上舔的朱筆，外紅內橘 */
  private flame(g: G, x: number, y: number, size: number, seed: number, strength = 1): void {
    const t = this.time * 5 + seed * 3.7;
    for (const [color, k, n] of [[CINNABAR, 1, 5], [EMBER, 0.62, 3], ['#ffd489', 0.36, 1]] as const) {
      g.fillStyle = color;
      for (let i = 0; i < n; i++) {
        const off = n === 1 ? 0 : i / (n - 1) - 0.5;
        const h = size * k * strength * (1.15 - Math.abs(off) * 0.9) * (0.72 + 0.5 * texAt(t * 9 + i * 71 + seed * 13, seed * 29 + 7));
        const w = size * 0.23 * k;
        const bx = x + off * size * 0.62 * k;
        const sway = (texAt(t * 7 + i * 37, seed * 53 + 200) - 0.5) * size * 0.5 * k;
        g.beginPath();
        g.moveTo(bx - w, y);
        g.quadraticCurveTo(bx - w * 1.25, y - h * 0.42, bx + sway, y - h);
        g.quadraticCurveTo(bx + w * 0.35 + sway * 0.2, y - h * 0.5, bx + w * 1.1, y - h * 0.3);
        g.quadraticCurveTo(bx + w * 1.2, y - h * 0.1, bx + w, y);
        g.quadraticCurveTo(bx, y + w * 0.5, bx - w, y);
        g.fill();
      }
    }
  }

  /**
   * 一座烽火。煙的樣子就是情報：
   *   騎：煙被扯斜、斷成一團一團；盾：又粗又慢的一大柱；弓：一條又細又直的線。
   *   煙越濃，後面跟著的越多。字從煙頭浮出來。
   */
  private drawBeacon(g: G, i: number, b: { smoke: Smoke; age: number; out: number; read: number | null }, night: number): void {
    const p = this.l.beacons[i];
    const u = this.l.man * p.size;
    const on = ease.outCubic(clamp(b.age / 0.5, 0, 1)) * (1 - b.out);
    const { kind, count } = b.smoke;
    this.glow(g, p.x, p.top, u * (3 + Math.sin(this.time * 9 + i) * 0.2), on * (0.35 + night * 0.9));
    const head = smokeHead(this.l, i, kind, count);
    const root = p.top - u * 0.25;
    const dense = clamp(0.32 + 0.2 * count, 0, 1);
    const dir = p.lean;
    const grow = ease.outCubic(clamp(b.age / 0.9, 0, 1));
    const speed = kind === 'horse' ? 0.85 : kind === 'shield' ? 0.3 : 0.55;
    const n = kind === 'bow' ? 22 : kind === 'shield' ? 13 : 9;
    const path = (t: number): Pt => {
      const drift = (texAt(this.time * 22 + i * 90, t * 130) - 0.5) * u * (kind === 'bow' ? 0.12 : 0.7) * t;
      return [p.x + (head.x - p.x) * t ** (kind === 'horse' ? 1.25 : 1) + drift, root + (head.y - root) * t * grow];
    };
    g.save();
    for (let k = 0; k < n; k++) {
      const t = (this.time * speed + k / n) % 1;
      if (t > grow) continue;
      const [x, y] = path(t);
      const wide = kind === 'shield' ? 0.5 + t * 0.95 : kind === 'horse' ? 0.3 + t * 0.62 : 0.13 + t * 0.13;
      const r = u * wide * (1 + 0.1 * (count - 1));
      g.globalAlpha = on * dense * (kind === 'horse' ? 1 : kind === 'shield' ? 0.6 : 0.85) * Math.min(1, t * 7) * (1 - t * 0.42);
      g.save();
      g.translate(x, y);
      g.rotate(k * 2.1 + this.time * 0.3);
      g.drawImage(this.puffs[k % 4], -r, -r, r * 2, r * 2);
      g.restore();
    }
    // 煙頭與字
    const tip = path(1);
    const pop = ease.outBack(clamp((b.age - 0.35) / 0.45, 0, 1));
    if (pop > 0) {
      const r = head.r * pop;
      const done = b.read === null ? 0 : ease.outCubic(clamp(b.read / 0.28, 0, 1));
      const wob = Math.sin(this.time * 1.7 + i) * u * 0.05;
      // 煙頭：幾團化開的濃墨互相疊，拖著一條往來處飄的尾巴
      for (let k = 0; k < 8; k++) {
        const a = k * 0.82 + i * 1.3;
        const off = k === 0 ? 0 : 0.55 + 0.25 * tex(k * 41, i * 67);
        const q = r * (k === 0 ? 1.75 : 0.85 + 0.5 * tex(k * 77, i * 31));
        g.save();
        g.globalAlpha = on * (k === 0 ? 1 : 0.72) * (1 - 0.6 * done);
        g.translate(tip[0] + Math.cos(a) * r * off * 1.25, tip[1] + wob + Math.sin(a) * r * off * 0.75);
        g.rotate(a * 2 + Math.sin(this.time * 0.6 + k) * 0.2);
        g.drawImage(this.cloud[(k + i) % 4], -q, -q, q * 2, q * 2);
        g.restore();
      }
      for (let k = 0; k < 4; k++) {
        const t = (this.time * 0.35 + k / 4) % 1;
        const q = r * (0.7 - t * 0.35);
        g.globalAlpha = on * 0.4 * (1 - t);
        g.drawImage(this.puffs[k], tip[0] - dir * r * (0.6 + t * 1.9) - q, tip[1] + wob - r * 0.2 * t - q * 0.6, q * 2, q * 1.2);
      }
      g.globalAlpha = on;
      g.fillStyle = PAPER;
      g.font = `${Math.round(r * 1.16)}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(NAME[kind], tip[0], tip[1] + wob + r * 0.06);
      if (done) {
        const [x, y] = [tip[0], tip[1] + wob];
        brush(g, curve([[x + r * 1.3, y - r * 0.95], [x + r * 0.15, y - r * 0.05], [x - r * 1.25, y + r * 0.85]], 3), { width: r * 0.26, color: night > 0.5 ? PAPER : INK, alpha: on, dry: 0.2, taper: 0.14, until: done, rng: createRng(b.smoke.by) });
      }
      // 後面還跟著幾隊：煙頭旁邊的小點，靠紙邊時改往裡面排
      const side = tip[0] - dir * r * 3.4 < 0 || tip[0] - dir * r * 3.4 > this.l.width ? dir : -dir;
      for (let k = 1; k < Math.min(count, 5); k++) {
        g.globalAlpha = on * 0.9;
        const q = r * (0.42 - k * 0.03);
        g.drawImage(this.cloud[k % 4], tip[0] + r * (0.75 + k * 0.62) * side - q, tip[1] + wob + r * (0.95 + 0.12 * Math.sin(k * 2.4)) - q, q * 2, q * 2);
      }
    }
    g.restore();
    this.flame(g, p.x, p.top + u * 0.06, u * 0.78 * on, i + 1, 1);
  }

  /** 贏了：烽火改由你這邊點，一座接一座傳到對面 */
  private drawRelay(g: G, night: number): void {
    const { age, winner } = this.ending!;
    this.l.beacons.forEach((p, i) => {
      const order = winner === 0 ? i : BEACONS.length - 1 - i;
      const t = age - 0.9 - order * 0.55;
      if (t <= 0) return;
      const u = this.l.man * p.size;
      const on = ease.outBack(clamp(t / 0.4, 0, 1));
      this.glow(g, p.x, p.top, u * 3.2, 0.5 + night * 0.5);
      g.save();
      for (let k = 0; k < 13; k++) {
        const q = (this.time * 0.34 + k / 13) % 1;
        if (q > t / 1.6) continue;
        const r = u * (0.22 + q * 0.6);
        g.globalAlpha = 0.5 * Math.min(1, q * 6) * (1 - q);
        g.drawImage(this.puffs[k % 4], p.x + (texAt(this.time * 16 + i * 70, q * 160) - 0.5) * u * 1.3 * q - r, p.top - u * 0.3 - u * 3.4 * q - r, r * 2, r * 2);
      }
      g.restore();
      this.flame(g, p.x, p.top + u * 0.06, u * 1.0 * on, i + 3, 1);
    });
  }

  /** 守不住的那座城燒起來 */
  private drawFall(g: G): void {
    const t = this.ending!.age - 0.25;
    if (t <= 0) return;
    const k = this.l.keeps[this.ending!.winner === 0 ? 1 : 0];
    const u = this.l.man * k.size;
    const on = ease.outBack(clamp(t / 0.6, 0, 1));
    const scale = CASTLE(this.l) / 2.1;
    this.glow(g, k.x, k.y - u * 1.6, u * 4.5, 0.8);
    g.save();
    for (let i = 0; i < 16; i++) {
      const q = (this.time * 0.26 + i / 16) % 1;
      if (q > t / 1.4) continue;
      const r = u * (0.45 + q * 1.1);
      g.globalAlpha = 0.55 * Math.min(1, q * 6) * (1 - q);
      g.drawImage(this.puffs[i % 4], k.x - k.dir * u * 1.6 * q + (texAt(this.time * 14, q * 150 + i * 9) - 0.5) * u * 1.6 * q - r, k.y - u * (2.4 + 3.2 * q) * scale - r, r * 2, r * 2);
    }
    g.restore();
    [[0, 3.05, 1.35], [-0.95, 1.5, 0.95], [0.9, 1.5, 1.05], [-0.3, 2.3, 0.9]].forEach(([x, y, size], i) => this.flame(g, k.x + x * u * scale, k.y - y * u * scale, u * size * on, i + 11, 1));
  }

  private flood: { mask: HTMLCanvasElement; data: ImageData; when: Float32Array; tone: Float32Array; drops: { x: number; y: number; r: number; when: number; k: number; a: number }[] } | null = null;

  /** 每一格墨什麼時候會到：離對面多遠，加上幾層雜訊，邊緣才會有指頭和毛邊 */
  private makeFlood(): NonNullable<Stage['flood']> {
    const { width: W, floor: F, tall } = this.l;
    const w = Math.ceil(W / FLOOD_CELL);
    const h = Math.ceil((F + this.l.man) / FLOOD_CELL);
    const mask = sheet(w, h);
    const data = pen(mask).createImageData(w, h);
    const when = new Float32Array(w * h);
    const tone = new Float32Array(w * h);
    const [wide, thin] = tall ? [0.26, 0.17] : [0.42, 0.24];
    const at = (x: number, y: number) => {
      const near = tall ? y / F : 1 - x / W;
      const finger = tall ? texAt(x * 3.4, y * 0.5 + 60) : texAt(x * 0.5 + 60, y * 3.4);
      return near + (texAt(x * 0.9 + 400, y * 0.9) - 0.5) * wide + (finger - 0.5) * thin + (texAt(x * 2.3 + 60, y * 2.3 + 700) - 0.5) * 0.1 + (texAt(x * 6, y * 6 + 900) - 0.5) * 0.03;
    };
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const px = x * FLOOD_CELL;
        const py = y * FLOOD_CELL;
        when[i] = at(px, py) + 1.4 * smooth(F * 0.8, F + this.l.man * 0.7, py + (texAt(px * 1.6, 33) - 0.5) * this.l.man * 2.6);
        tone[i] = 0.7 + 0.42 * texAt(px * 1.3 + 77, py * 1.3) * (0.7 + 0.6 * texAt(px * 6, py * 6));
        data.data[i * 4] = 23;
        data.data[i * 4 + 1] = 24;
        data.data[i * 4 + 2] = 28;
      }
    }
    const rng = createRng(31);
    const drops = Array.from({ length: 46 }, () => {
      const x = rng.range(0, W);
      const y = rng.range(0, F * 0.95);
      return { x, y, r: this.l.man * (rng.chance(0.2) ? rng.range(0.3, 0.6) : rng.range(0.06, 0.22)), when: at(x, y), k: rng.int(0, 3), a: rng.range(0, 6) };
    });
    return { mask, data, when, tone, drops };
  }

  /** 輸了：墨從對面潑過來 */
  private drawFlood(g: G): void {
    const f = (this.flood ??= this.makeFlood());
    const reach = ease.outCubic(clamp((this.ending!.age - 0.5) / 2.6, 0, 1)) * (this.l.tall ? 0.74 : 0.42) - 0.12;
    const px = f.data.data;
    for (let i = 0; i < f.when.length; i++) {
      const wet = reach - f.when[i];
      // 墨的邊緣積得最濃，裡面淡一點，看得到底下的山
      px[i * 4 + 3] = wet <= 0 ? 0 : 255 * smooth(0, 0.016, wet) * Math.min(0.97, f.tone[i] + 0.3 * smooth(0.05, 0.008, wet));
    }
    pen(f.mask).putImageData(f.data, 0, 0);
    g.save();
    g.imageSmoothingEnabled = true;
    g.drawImage(f.mask, 0, 0, f.mask.width * FLOOD_CELL, f.mask.height * FLOOD_CELL);
    for (const p of f.drops) {
      // 只濺在墨邊外面一點點
      const ahead = p.when - reach;
      if (ahead > 0.16 || ahead < -0.02) continue;
      const r = p.r * ease.outBack(clamp((0.16 - ahead) / 0.05, 0, 1));
      g.globalAlpha = 0.95;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.a);
      g.drawImage(this.cloud[p.k], -r, -r, r * 2, r * 2);
      g.restore();
    }
    g.restore();
  }

  private drawKeep(g: G, core: WarCore, side: Side): void {
    const p = this.l.keeps[side];
    const u = this.l.man * p.size;
    const hp = clamp(core.armies[side].keep / KEEP.hp, 0, 1);
    const bricks = KEEP.hp / KEEP.ram;
    const w = u * 0.2;
    const total = bricks * w * 1.45;
    const x0 = clamp(p.x - total / 2, 10, this.l.width - total - (this.l.tall ? 58 : 10));
    const y = p.y - u * (this.l.tall ? 2.95 : 3.35);
    const jolt = this.keepShake[side];
    const night = this.lastNight;
    g.save();
    g.translate((Math.random() - 0.5) * jolt * 7, (Math.random() - 0.5) * jolt * 5);
    // 十筆，一筆是一隊滿編的人撞一次門
    const ink = night > 0.5 ? PAPER : side === 0 ? INK : '#4b505b';
    for (let i = 0; i < bricks; i++) {
      const fill = clamp(hp * bricks - i, 0, 1);
      const x = x0 + (i + 0.5) * w * 1.45;
      const h = u * 0.42;
      const tick = (from: number, alpha: number, width: number) =>
        brush(g, curve([[x + w * 0.2, y - h * from], [x, y - h * from * 0.5], [x - w * 0.12, y]], 2), { width, color: ink, alpha, dry: 0.12, taper: 0.03, rng: createRng(i + 3) });
      tick(1, 0.26, w * 0.35);
      if (fill > 0.04) tick(fill, 1, w * 0.78);
    }
    if (this.starving[side]) {
      const blink = 0.75 + 0.25 * Math.sin(this.time * 6);
      g.globalAlpha = blink;
      g.fillStyle = night > 0.5 ? PAPER : INK;
      g.font = `${Math.max(14, Math.round(u * 0.4))}px ${FONT}`;
      g.textBaseline = 'alphabetic';
      // 立軸的右上角有靜音鈕，字改放旁邊
      const aside = this.l.tall && side === 1;
      g.textAlign = aside ? 'right' : 'center';
      g.fillText('斷糧', aside ? x0 - 8 : x0 + total / 2, aside ? y : y - u * 0.5);
    }
    g.restore();
  }

  private drawFire(g: G, at: number, age: number, left: number, night: number, seen: boolean): void {
    const u = this.l.man;
    if (age < 0) {
      // 引燃前：一條燒過去的紅線，給走得快的人一點時間
      const t = 1 + age / FIRE.delay;
      const pts: Pt[] = [];
      for (let i = 0; i <= 10; i++) { const p = this.l.at(at - FIRE.half + (FIRE.half * 2 * i) / 10); pts.push([p.x, p.y + u * 0.14]); }
      brush(g, curve(pts, 4), { width: u * 0.18, color: CINNABAR, dry: 0.4, until: t, rng: createRng(Math.round(at)) });
      return;
    }
    const on = clamp(age / 0.3, 0, 1) * clamp(left / 0.7, 0, 1);
    const n = 9;
    const mid = this.l.at(at);
    this.glow(g, mid.x, mid.y - u * 0.3, u * 3.4, on * (0.4 + night * 0.8));
    g.save();
    g.globalAlpha = seen ? 1 : 0.6;
    for (let k = 0; k < 8; k++) {
      const t = (this.time * 0.6 + k / 8) % 1;
      const p = this.l.at(at + (tex(k * 91, 7) - 0.5) * 2.4 * FIRE.half);
      const r = u * (0.25 + t * 0.6);
      g.globalAlpha = on * 0.4 * (1 - t);
      g.drawImage(this.puffs[k % 4], p.x - r + t * u * 0.5, p.y - u * (0.8 + t * 2.1) - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    for (let i = 0; i < n; i++) {
      const v = (i / (n - 1)) * 2 - 1;
      const p = this.l.at(at + v * FIRE.half);
      const size = u * (0.75 + 0.5 * (1 - v * v)) * on * p.size;
      this.flame(g, p.x, p.y + u * (i % 2 ? 0.3 : 0.02) * p.size, size, i + Math.round(at), 1);
    }
    g.restore();
  }

  private drawDrips(g: G): void {
    const u = this.l.man;
    for (const d of this.drips) {
      const t = ease.inOutQuad(clamp(d.age / DRIP, 0, 1));
      const at = (k: number): Pt => [lerp(d.x0, d.x1, k), lerp(d.y0, d.y1, k) - Math.sin(k * Math.PI) * u * 1.6];
      const [x, y] = at(t);
      const [px, py] = at(Math.max(0, t - 0.05));
      const r = clamp(u * 0.2, 6, 11);
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(y - py, x - px) - Math.PI / 2);
      g.beginPath();
      g.moveTo(0, -r * 2.5);
      g.bezierCurveTo(r * 0.3, -r * 1.3, r, -r * 0.6, r, 0);
      g.arc(0, 0, r, 0, Math.PI);
      g.bezierCurveTo(-r, -r * 0.6, -r * 0.3, -r * 1.3, 0, -r * 2.5);
      g.lineWidth = 2.5;
      g.strokeStyle = PAPER;
      g.stroke();
      g.fillStyle = INK;
      g.fill();
      g.restore();
    }
  }

  private drawRings(g: G): void {
    g.save();
    for (const r of this.rings) {
      if (r.age < 0) continue;
      const t = r.age / r.life;
      const pts: Pt[] = [];
      const rad = r.r * ease.outQuad(t);
      for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2 + 0.6; pts.push([r.x + Math.cos(a) * rad, r.y + Math.sin(a) * rad * 0.3]); }
      brush(g, pts, { width: this.l.man * 0.16 * (1 - t) + 1, color: r.red ? CINNABAR : INK, dry: 0.55, taper: 0.1, alpha: 0.8 * (1 - t), rng: createRng(5) });
    }
    g.restore();
  }

  /** 朱筆的筆跡，加上它會落在路上哪一段 */
  private drawStroke(g: G, u: number): void {
    if (this.stroke.length < 2) return;
    const width = u * 0.26;
    brush(g, curve(this.stroke, 3), { width, color: CINNABAR, dry: this.strokeOk ? 0.25 : 0.85, alpha: this.strokeOk ? 0.92 : 0.5, taper: 0.1, rng: createRng(4) });
    const [x, y] = this.stroke[this.stroke.length - 1];
    if (!this.strokeNote) return;
    g.save();
    g.font = `${Math.round(clamp(u * 0.5, 20, 30))}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const ty = y - u * 0.9;
    const tx = clamp(x, 40, this.l.width - 40);
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.strokeStyle = PAPER;
    g.strokeText(this.strokeNote, tx, ty);
    g.fillStyle = CINNABAR;
    g.fillText(this.strokeNote, tx, ty);
    g.restore();
  }
}
