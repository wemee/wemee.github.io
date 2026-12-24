/**
 * 規則之外、只為了好看的東西：碎片、瓦礫、飛進來砌牆的磚、水平儀裡的氣泡、印在牆上的字。
 * 沒有 DOM，所以 node 也能把任何一瞬間畫成圖（反覆調美術用）。
 */
import { clamp, damp, ease, lerp } from '@/lib/kit/juice';
import type { Plan } from './ai';
import type { BreakoutCore, GameEvent } from './core';

export type LookId = 'day' | 'night' | 'holiday';

export interface Look {
  bg: string;
  /** 磚被敲掉之後，牆上留下的印子 */
  mark: string;
  shade: string;
  brick: string;
  nail: string;
  /** 釘頭、磚上的刮痕 */
  nailHead: string;
  gift: string;
  ball: string;
  /** 貼紙上的字，底下是 gift 那個顏色。球的紅放在白底上不夠深 */
  note: string;
  /** 加班時球旁邊那圈光 */
  lamp: string;
}

/** 平日是黃底墨字；加班天黑，墨和黃對調；週末是日曆上的紅字那一頁 */
export const LOOKS: Record<LookId, Look> = {
  day: { bg: '#ffc61a', mark: '#ffda66', shade: '#eaa800', brick: '#1c1a2b', nail: '#e2321f', nailHead: '#ffc61a', gift: '#ffffff', ball: '#e2321f', note: '#d42a18', lamp: '#ffd34d' },
  night: { bg: '#1c1a2b', mark: '#35314d', shade: '#100e1b', brick: '#ffc61a', nail: '#f2452f', nailHead: '#1c1a2b', gift: '#ffffff', ball: '#f2452f', note: '#d42a18', lamp: 'rgba(214, 200, 255, .055)' },
  holiday: { bg: '#fffaf0', mark: '#fbe0d8', shade: '#ecdccb', brick: '#e2321f', nail: '#1c1a2b', nailHead: '#fffaf0', gift: '#ffc61a', ball: '#1c1a2b', note: '#1c1a2b', lamp: '#fff3d6' },
};

export interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  turn: number;
  spin: number;
  color: string;
  /** 落地後變成瓦礫，還是縮小消失 */
  keep: boolean;
  age: number;
}

export interface Note {
  text: string;
  x: number;
  /** 貼在牆上，牆往下壓時跟著走，所以不含 core.drop */
  y: number;
  size: number;
  /** 半張貼紙有多寬 */
  half: number;
  turn: number;
  age: number;
  life: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  age: number;
}

/** 地上每 9 px 記一個堆高，堆到這麼高就不再長 */
const BIN = 9;
const PILE = 24;
/** 貼紙歪的角度、彈出來時最大幾倍、離螢幕邊多遠 */
export const NOTE_TURN = -0.07;
export const NOTE_GROW = 1.06;
const NOTE_EDGE = 8;
export const noteBorder = (size: number): number => Math.max(6, size * 0.26);

export class Scene {
  core: BreakoutCore;
  look: Look;
  shards: Shard[] = [];
  rubble: Shard[] = [];
  notes: Note[] = [];
  rings: Ring[] = [];
  /** 每塊磚進場到哪了，1 是就定位 */
  arrive: Float32Array;
  from: { x: number; y: number; turn: number; wait: number }[] = [];
  /** 電腦代打時的預想路線 */
  plan: Plan | null = null;
  /** 水平儀的氣泡，-1～1 */
  bubble = 0;
  private bubbleV = 0;
  private lastPaddle = 0;
  /** 板子被打到往下沉一下 */
  dip = 0;
  /** 發球瞄準的角度，null 是不用瞄 */
  aim: number | null = null;
  time = 0;
  /** 球後面的影子，最新的在最後 */
  trails = new Map<object, { x: number; y: number }[]>();
  /** 板子收走了多少，1 是整個沉到地板下面 */
  tuck = 0;
  /** 一行字有多寬。瀏覽器裡換成真的去量，這裡只是估 */
  measure = (text: string, size: number): number => [...text].reduce((n, c) => n + (c === ' ' ? 0.35 : c < '\u2e80' ? 0.62 : 1), 0) * size;
  private heap: Float32Array;

  constructor(core: BreakoutCore, look: Look) {
    this.core = core;
    this.look = look;
    this.arrive = new Float32Array(core.wall.bricks.length).fill(1);
    this.heap = new Float32Array(Math.ceil(core.field.w / BIN) + 1);
  }

  /** 換一面牆。磚從瓦礫堆和舊的牆飛過來：煩惱都是同一批磚砌的 */
  rebuild(core: BreakoutCore, look: Look, { quick = false, still = false } = {}) {
    const old = this.core;
    const spots: { x: number; y: number; turn: number }[] = [];
    old.wall.bricks.forEach((b, i) => {
      if (old.alive[i]) spots.push({ x: old.brickX(i) + (b.w * old.field.cell) / 2, y: old.brickY(i) + old.field.cell / 2, turn: 0 });
    });
    for (const l of old.loose) spots.push({ x: l.x, y: l.y, turn: l.turn });
    if (!quick) for (const s of this.rubble) spots.push({ x: s.x, y: s.y, turn: s.turn });
    if (!quick) {
      this.rubble = [];
      this.shards = [];
      this.heap.fill(0);
    }
    this.core = core;
    this.look = look;
    this.trails.clear();
    this.plan = null;
    const { bricks, cols } = core.wall;
    this.arrive = new Float32Array(bricks.length).fill(still ? 1 : 0);
    const { w, h } = core.field;
    this.from = bricks.map((b, i) => {
      // 舊磚照順序配給新位置，打字時磚才會就近挪過去，不會整面亂飛
      const spot = spots.length ? spots[Math.floor((i / bricks.length) * spots.length)] : { x: ((i * 97) % 100) / 100 * w, y: h + 30, turn: 1 };
      return { ...spot, turn: quick ? 0 : spot.turn + ((i * 53) % 7) - 3, wait: quick ? 0 : 0.04 + (b.x / cols) * 0.34 + (1 - b.y / core.wall.rows) * 0.22 };
    });
    this.quick = quick;
  }
  private quick = false;

  /** 牆砌好了沒 */
  get built(): boolean {
    return this.arrive[this.arrive.length - 1] >= 1 && this.arrive[0] >= 1 && this.arrive.every((a) => a >= 1);
  }

  /** 這塊磚現在該畫在哪裡 */
  brickSpot(i: number): { x: number; y: number; turn: number; scale: number } {
    const { core } = this;
    const x = core.brickX(i) + (core.wall.bricks[i].w * core.field.cell) / 2;
    const y = core.brickY(i) + core.field.cell / 2;
    const t = this.arrive[i];
    if (t >= 1) return { x, y, turn: 0, scale: 1 };
    const from = this.from[i];
    if (!from) return { x, y, turn: 0, scale: ease.outBack(Math.max(0, t)) };
    const p = ease.outCubic(Math.max(0, t));
    // 走一道弧線飛上去
    return { x: lerp(from.x, x, p), y: lerp(from.y, y, p) - (this.quick ? 0 : Math.sin(p * Math.PI) * 60), turn: from.turn * (1 - p), scale: 1 };
  }

  update(dt: number) {
    const { core } = this;
    this.time += dt;
    for (let i = 0; i < this.arrive.length; i++) {
      if (this.arrive[i] >= 1) continue;
      const from = this.from[i];
      if (from && from.wait > 0) from.wait -= dt;
      else this.arrive[i] = Math.min(1, this.arrive[i] + dt / (this.quick ? 0.2 : 0.42));
    }

    // 氣泡往板子移動的反方向跑，再彈回來
    const v = (core.paddle.x - this.lastPaddle) / dt;
    this.lastPaddle = core.paddle.x;
    const want = Math.max(-1, Math.min(1, -v / (core.field.w * 1.1)));
    this.bubbleV += ((want - this.bubble) * 90 - this.bubbleV * 9) * dt;
    this.bubble = Math.max(-1, Math.min(1, this.bubble + this.bubbleV * dt));
    this.dip *= Math.exp(-dt * 16);
    this.tuck = damp(this.tuck, core.closed ? 1 : 0, 11, dt);

    const floor = core.field.h;
    this.shards = this.shards.filter((s) => {
      s.age += dt;
      s.vy += 1500 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.turn += s.spin * dt;
      if (s.x < 0 || s.x > core.field.w) s.vx *= -0.6;
      const bin = this.settle(s.x);
      const ground = floor - this.heap[bin] - s.h / 2;
      if (!s.keep) return s.age < 0.7 && s.y < floor;
      if (s.y < ground) return true;
      s.y = ground;
      s.turn = Math.round(s.turn / Math.PI) * Math.PI + ((s.x * 7) % 1 - 0.5) * 0.5;
      // 堆滿的地方就不再收。不能拿掉最舊的來換位子：最舊的墊在最底下，抽掉整堆就浮在半空中
      if (this.heap[bin] >= PILE) return false;
      s.x = clamp(s.x, bin * BIN, (bin + 1) * BIN);
      this.heap[bin] = Math.min(PILE, this.heap[bin] + s.h * 0.42);
      this.rubble.push(s);
      return false;
    });
    this.notes = this.notes.filter((n) => (n.age += dt) < n.life);
    this.rings = this.rings.filter((r) => (r.age += dt) < 0.3);

    for (const ball of this.trails.keys()) if (!core.balls.includes(ball as never)) this.trails.delete(ball);
    for (const ball of core.balls) {
      const trail = this.trails.get(ball) ?? [];
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 9) trail.shift();
      this.trails.set(ball, trail);
    }
  }

  /** 會停在哪一格：太尖的地方站不住，往低的那邊滾一點 */
  private settle(x: number): number {
    const { heap } = this;
    let bin = clamp(Math.floor(x / BIN), 0, heap.length - 1);
    for (let k = 0; k < 2; k++) {
      const low = (heap[bin - 1] ?? Infinity) < (heap[bin + 1] ?? Infinity) ? bin - 1 : bin + 1;
      if (!(heap[bin] - heap[low] > 4)) break;
      bin = low;
    }
    return bin;
  }

  /** 照著規則發生的事，撒出該有的碎片與字 */
  react(events: GameEvent[]) {
    const { core } = this;
    const { cell } = core.field;
    for (const e of events) {
      if (e.type === 'brick') this.crumble(e.i, e.by === 'ball' ? 1 : 0.7);
      else if (e.type === 'land') this.crash(e.x, core.field.paddleY + 40, core.wall.bricks[e.i].w * cell, e.i);
      else if (e.type === 'paddle') this.dip = Math.min(1.4, this.dip + (e.sweet ? 1.2 : 0.8));
      else if (e.type === 'header') {
        this.dip = Math.min(1.4, this.dip + 0.4);
        this.rings.push({ x: e.x, y: e.y, r: 16, age: 0 });
      } else if (e.type === 'heavy') this.rings.push({ x: e.x, y: e.y, r: cell * 4.5, age: 0 });
      else if (e.type === 'collapse' && e.count >= 8) this.say(`垮了 ${e.count} 塊`, e.x, e.y, Math.min(24 + e.count * 1.1, Math.max(26, e.w * 0.27), 68), true);
      else if (e.type === 'caught') this.say({ pearl: '珍珠四顆', bento: '吃飽了', hammer: '鐵鎚，打穿' }[e.kind], e.x, e.y - 60, 30);
      else if (e.type === 'regrow' || e.type === 'extend') {
        for (const i of e.bricks) {
          this.arrive[i] = 0.01;
          this.from[i] = undefined as never;
        }
      } else if (e.type === 'miss') this.rings.push({ x: e.x, y: core.field.h, r: 90, age: 0 });
    }
  }

  /** onWall：整張都留在牆上，不要蓋到牆下面那行字 */
  say(text: string, x: number, y: number, size: number, onWall = false) {
    const { core } = this;
    const { w, oy, cell } = core.field;
    // 歪著、又放大到最大的那一瞬間，整張貼紙連白邊都要在畫面裡
    const wide = (at: number) => (this.measure(text, at) + noteBorder(at) + at * -NOTE_TURN) * NOTE_GROW;
    const room = w - NOTE_EDGE * 2;
    while (size > 14 && wide(size) > room) size *= Math.max(0.8, Math.min(0.98, room / wide(size)));
    const half = wide(size) / 2;
    // 歪著貼，一邊會比中間低
    const foot = oy + core.wall.rows * cell - size * 0.75 + half * NOTE_TURN;
    const at = y - core.drop;
    const note: Note = { text, x: clamp(x, NOTE_EDGE + half, w - NOTE_EDGE - half), y: Math.max(size + 60, onWall ? Math.min(at, foot) : at), size, half, turn: NOTE_TURN, age: 0, life: 1.4 };
    // 兩張貼紙疊在一起誰都讀不到：留大的那張，不然就換成新的
    const under = this.notes.filter((n) => Math.abs(n.x - note.x) < half + n.half && Math.abs(n.y - note.y) < (size + n.size) * 0.7);
    if (under.some((n) => n.size > size && n.age < 0.6)) return;
    this.notes = [...this.notes.filter((n) => !under.includes(n)), note].slice(-3);
  }

  private colorOf(i: number): string {
    const kind = this.core.kind[i];
    return kind === 'nail' ? this.look.nail : kind === 'gift' ? this.look.gift : this.look.brick;
  }

  /** 一塊磚斷成幾截 */
  private crumble(i: number, force: number) {
    const { core } = this;
    const { cell } = core.field;
    const b = core.wall.bricks[i];
    const color = this.colorOf(i);
    for (let k = 0; k < b.w; k++) {
      const x = core.brickX(i) + (k + 0.5) * cell;
      const y = core.brickY(i) + cell / 2;
      const big = Math.random() < 0.6;
      this.shards.push({
        x, y, w: cell * (big ? 0.85 : 0.5), h: cell * (big ? 0.6 : 0.4), color, age: 0, keep: big && Math.random() < 0.7,
        vx: (Math.random() - 0.5) * 460 * force, vy: -Math.random() * 330 * force, turn: Math.random() * 3, spin: (Math.random() - 0.5) * 18,
      });
    }
    this.shards.push({ x: core.brickX(i), y: core.brickY(i), w: cell * 0.24, h: cell * 0.24, color, age: 0, keep: false, vx: (Math.random() - 0.5) * 600, vy: -Math.random() * 300, turn: 0, spin: 9 });
    if (this.shards.length > 500) this.shards.splice(0, this.shards.length - 500);
  }

  private crash(x: number, y: number, w: number, i: number) {
    const { cell } = this.core.field;
    const color = this.colorOf(i);
    for (let k = 0; k < 3; k++) {
      this.shards.push({
        x: x + (k - 1) * w * 0.3, y, w: (w / 3) * (0.6 + Math.random() * 0.4), h: cell * (0.4 + Math.random() * 0.3), color, age: 0, keep: k !== 1 || Math.random() < 0.5,
        vx: (Math.random() - 0.5) * 220, vy: -60 - Math.random() * 170, turn: Math.random() * 3, spin: (Math.random() - 0.5) * 16,
      });
    }
  }

  /** 一段文字放哪都不會壞的保險：換螢幕大小時碎片與瓦礫直接清掉 */
  resized() {
    this.shards = [];
    this.rubble = [];
    this.notes = [];
    this.trails.clear();
    this.heap = new Float32Array(Math.ceil(this.core.field.w / BIN) + 1);
    this.lastPaddle = this.core.paddle.x;
  }
}
