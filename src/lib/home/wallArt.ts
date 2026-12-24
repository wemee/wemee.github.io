/**
 * 把開場畫出來。整面黃牆是不透明的，敲掉的磚就在上面打一個真的洞，
 * 底下那層 DOM（三間房間的圖）自己從洞裡透出來，所以倒掉之後連結就在原地，不用換場。
 */
import { ease, lerp } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { LOOKS, NOTE_GROW, noteBorder, type Scene, type Shard } from '@/lib/games/breakout/scene';
import { CRACK_SECONDS, type Opening } from './opening';

type Ctx = CanvasRenderingContext2D;
const DT = 1 / 60;

export const PAINT = { wall: '#ffc61a', shade: '#eaa800', ink: '#1c1a2b', red: '#e2321f', sideTop: '#8a5e00', sideLeft: '#b98206' } as const;
export const LOOK = { ...LOOKS.day, brick: PAINT.ink, nail: PAINT.red, gift: '#fff' };

const FONT = '"Home Round", "PingFang TC", "Microsoft JhengHei", sans-serif';

export interface Paint {
  alpha: number;
  dpr: number;
  shake: { x: number; y: number };
  /** 板子上的字：電腦／你。flip 是翻牌翻到哪，0～1 */
  label: string;
  flip: number;
  /** 洞的邊緣有多厚 */
  thick: number;
  /** 牆倒了：板子和球收走，地上的碎磚往下掉幾 px */
  sink: number;
}

let plaster: CanvasPattern | null = null;
/** 油漆刷過的痕跡，淡到只剩「這是一面牆」 */
function plasterOf(g: Ctx): CanvasPattern | null {
  if (plaster) return plaster;
  const size = 420;
  const tile = document.createElement('canvas');
  tile.width = tile.height = size;
  const t = tile.getContext('2d')!;
  const rng = createRng(11);
  for (let i = 0; i < 150; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const w = rng.range(40, 170);
    t.fillStyle = rng.next() < 0.5 ? 'rgba(255,240,170,.05)' : 'rgba(190,120,0,.035)';
    // 四個角都畫一次，貼磚時接得起來
    for (const [dx, dy] of [[0, 0], [size, 0], [0, size], [size, size]]) t.fillRect(x - dx, y - dy, w, rng.range(1, 3) + 1);
  }
  for (let i = 0; i < 90; i++) {
    t.fillStyle = `rgba(140,90,0,${rng.range(0.05, 0.14)})`;
    const s = rng.range(0.6, 1.8);
    t.fillRect(rng.range(0, size), rng.range(0, size), s, s);
  }
  plaster = g.createPattern(tile, 'repeat');
  return plaster;
}

/** 格線對齊實體像素，洞和洞之間才不會有一條髮絲般的縫 */
function grid(game: Opening, dpr: number) {
  const { ox, oy, cell } = game.core.field;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  return { x: (c: number) => snap(ox + c * cell), y: (r: number) => snap(oy + r * cell) };
}

/** 敲掉的磚連成的洞，同一列相連的併成一個長方形 */
function holes(g: Ctx, game: Opening, dpr: number, dx = 0, dy = 0): boolean {
  const { bricks } = game.wall;
  const { alive } = game.core;
  const at = grid(game, dpr);
  let any = false;
  g.beginPath();
  for (let i = 0; i < bricks.length; i++) {
    if (alive[i]) continue;
    const { x, y } = bricks[i];
    let end = x + bricks[i].w;
    while (i + 1 < bricks.length && !alive[i + 1] && bricks[i + 1].y === y && bricks[i + 1].x === end) end += bricks[++i].w;
    any = true;
    g.rect(at.x(x) + dx, at.y(y) + dy, at.x(end) - at.x(x), at.y(y + 1) - at.y(y));
  }
  return any;
}

/** 牆、洞、還在的磚。倒的時候也拿這個去切成一塊一塊 */
export function drawWall(g: Ctx, game: Opening, scene: Scene, { dpr, thick }: Pick<Paint, 'dpr' | 'thick'>) {
  const { core, wall } = game;
  const { w, h, cell } = core.field;
  g.fillStyle = PAINT.wall;
  g.fillRect(0, 0, w, h);
  const coat = plasterOf(g);
  if (coat) {
    g.fillStyle = coat;
    g.fillRect(0, 0, w, h);
  }
  const gap = Math.max(1, cell * 0.09);
  const lift = Math.max(2, cell * 0.24);
  const box = (i: number, dx = 0, dy = 0) => g.rect(core.brickX(i) + gap / 2 + dx, core.brickY(i) + gap / 2 + dy, wall.bricks[i].w * cell - gap, cell - gap);

  g.fillStyle = PAINT.shade;
  g.beginPath();
  for (let i = 0; i < wall.bricks.length; i++) if (core.alive[i] && scene.arrive[i] >= 1) box(i, lift, lift);
  g.fill();

  // 洞：先整個挖穿，再補上影子和牆的切面。evenodd 加一個大框，塗的就是「洞裡、但不在平移後的洞裡」那一圈
  g.save();
  if (holes(g, game, dpr)) {
    g.clip();
    g.globalCompositeOperation = 'destination-out';
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    for (const [dx, dy, fill] of [[thick * 1.5, thick * 2.3, 'rgba(12,8,24,.34)'], [thick * 0.62, thick, PAINT.sideTop], [thick * 0.62, 0, PAINT.sideLeft]] as const) {
      holes(g, game, dpr, dx, dy);
      g.rect(-50, -50, w + 100, h + 100);
      g.fillStyle = fill;
      g.fill('evenodd');
    }
  }
  g.restore();

  g.fillStyle = PAINT.ink;
  g.beginPath();
  for (let i = 0; i < wall.bricks.length; i++) if (core.alive[i] && scene.arrive[i] >= 1) box(i);
  g.fill();
  // 每塊磚上緣一線光，近看才不是一片死黑
  g.fillStyle = 'rgba(255,255,255,.1)';
  g.beginPath();
  for (let i = 0; i < wall.bricks.length; i++) if (core.alive[i] && scene.arrive[i] >= 1) g.rect(core.brickX(i) + gap / 2, core.brickY(i) + gap / 2, wall.bricks[i].w * cell - gap, Math.max(0.7, cell * 0.08));
  g.fill();

  for (let i = 0; i < wall.bricks.length; i++) {
    if (!core.alive[i] || scene.arrive[i] >= 1) continue;
    const spot = scene.brickSpot(i);
    const bw = wall.bricks[i].w * cell - gap;
    g.save();
    g.translate(spot.x, spot.y);
    g.rotate(spot.turn);
    g.scale(spot.scale, spot.scale);
    g.fillStyle = PAINT.ink;
    g.fillRect(-bw / 2, -(cell - gap) / 2, bw, cell - gap);
    g.restore();
  }
}

export function drawMoving(g: Ctx, game: Opening, scene: Scene, p: Paint) {
  const { core, wall } = game;
  const { cell, h } = core.field;
  const back = DT * (1 - p.alpha);
  const gap = Math.max(1, cell * 0.09);
  g.save();
  g.translate(0, p.sink);
  drawRubble(g, scene.rubble);
  g.restore();
  g.save();
  g.translate(p.shake.x, p.shake.y);
  for (const s of scene.shards) shard(g, s, back, s.keep ? 1 : Math.max(0, 1 - s.age / 0.7));
  for (const l of core.loose) {
    const bw = wall.bricks[l.i].w * cell - gap;
    const wait = l.wait > 0;
    const x = l.x - (wait ? 0 : l.vx * back) + (wait ? Math.sin(scene.time * 70 + l.i) * 1.4 : 0);
    const y = l.y - (wait ? 0 : l.vy * back);
    for (const [d, fill] of [[wait ? 3 : 8, 'rgba(60,30,0,.28)'], [0, l.up ? PAINT.red : PAINT.ink]] as const) {
      g.save();
      g.translate(x + d, y + d);
      g.rotate(l.turn);
      g.fillStyle = fill;
      g.fillRect(-bw / 2, -(cell - gap) / 2, bw, cell - gap);
      g.restore();
    }
  }
  const playing = game.mode !== 'down';
  if (playing) paddle(g, game, scene, p);
  for (const b of playing ? core.balls : []) {
    if (b.y > h + 30) continue;
    const x = b.x - (core.held ? 0 : b.vx * back);
    const y = b.y - (core.held ? 0 : b.vy * back);
    const color = b.pearl ? PAINT.ink : PAINT.red;
    const trail = scene.trails.get(b);
    if (trail && !core.held) {
      g.strokeStyle = b.heavy ? color : 'rgba(190,110,0,.5)';
      g.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        g.lineWidth = b.r * ((1.7 * i) / trail.length);
        g.beginPath();
        g.moveTo(trail[i - 1].x, trail[i - 1].y);
        g.lineTo(trail[i].x, trail[i].y);
        g.stroke();
      }
    }
    disc(g, x + 4, y + 5, b.r, 'rgba(60,30,0,.28)');
    // 描一圈牆的顏色，球飛到深色的房間前面也看得到
    disc(g, x, y, b.r + 2, PAINT.wall);
    disc(g, x, y, b.r, color);
  }
  for (const r of scene.rings) {
    const t = r.age / 0.3;
    g.strokeStyle = PAINT.red;
    g.lineWidth = Math.max(0.5, 8 * (1 - t));
    g.beginPath();
    g.arc(r.x, r.y, r.r * (0.35 + t), 0, 7);
    g.stroke();
  }
  for (const n of scene.notes) {
    const t = n.age / n.life;
    const grow = t < 0.1 ? lerp(0.6, NOTE_GROW, t * 10) : Math.max(1, NOTE_GROW - (t - 0.1) * 0.6);
    g.save();
    g.translate(n.x, n.y);
    g.rotate(n.turn);
    g.scale(grow, grow);
    g.globalAlpha = t > 0.8 ? (1 - t) * 5 : 1;
    g.font = `${n.size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = noteBorder(n.size);
    g.strokeStyle = '#fff';
    g.strokeText(n.text, 0, 0);
    g.fillStyle = '#c92614';
    g.fillText(n.text, 0, 0);
    g.restore();
  }
  g.restore();
}

function disc(g: Ctx, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}

/** 板子就是一塊名牌：上面寫著現在是誰在打 */
function paddle(g: Ctx, game: Opening, scene: Scene, { alpha, label, flip }: Paint) {
  const { paddle: at, field } = game.core;
  const x = at.before + (at.x - at.before) * alpha;
  const y = field.paddleY + scene.dip * 5;
  const tall = field.w < field.h ? 24 : 26;
  const you = label === '你';
  // 翻牌：壓扁、換字、彈開
  const squash = Math.abs(Math.cos(Math.min(1, flip) * Math.PI));
  g.save();
  g.translate(x, y + tall / 2);
  g.scale(1, Math.max(0.06, squash));
  const half = at.w / 2;
  const plate = (dx: number, dy: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(-half + dx, -tall / 2 + dy, at.w, tall, 5);
    g.fill();
  };
  plate(5, 6, 'rgba(60,30,0,.28)');
  plate(0, 0, you ? PAINT.red : PAINT.ink);
  g.fillStyle = you ? '#fff' : PAINT.wall;
  g.font = `${tall * 0.68}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 0, 1);
  // 兩顆固定名牌的螺絲
  for (const s of [-1, 1]) disc(g, s * (half - 11), 0, 2.6, you ? '#ffb3a8' : '#6b6680');
  g.restore();
}

function shard(g: Ctx, s: Shard, back: number, scale: number) {
  if (scale <= 0) return;
  const c = Math.cos(s.turn - s.spin * back) * scale;
  const n = Math.sin(s.turn - s.spin * back) * scale;
  g.save();
  g.transform(c, n, -n, c, s.x - s.vx * back, s.y - s.vy * back);
  g.fillStyle = s.color;
  g.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
  g.restore();
}

function drawRubble(g: Ctx, rubble: Shard[]) {
  g.fillStyle = PAINT.ink;
  g.beginPath();
  for (const { x, y, w, h, turn } of rubble) {
    const [ax, ay] = [(Math.cos(turn) * w) / 2, (Math.sin(turn) * w) / 2];
    const [bx, by] = [(-Math.sin(turn) * h) / 2, (Math.cos(turn) * h) / 2];
    g.moveTo(x - ax - bx, y - ay - by);
    g.lineTo(x + ax - bx, y + ay - by);
    g.lineTo(x + ax + bx, y + ay + by);
    g.lineTo(x - ax + bx, y - ay + by);
    g.closePath();
  }
  g.fill();
}

/* ---------------- 牆倒下來 ---------------- */

interface Slab {
  poly: [number, number][];
  cx: number;
  cy: number;
  /** 裂縫跑到這裡的時間、開始掉的時間 */
  crack: number;
  wait: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  spin: number;
}

/** 整面牆先裂開、再一塊塊掉下去。sheet 是倒的那一刻的牆；上面兩角會留幾塊黏著，才像真的拆過 */
export class Fall {
  age = 0;
  done = false;
  dust: { x: number; y: number; r: number; age: number; life: number; vx: number }[] = [];
  /** 這一步落到底的塊數，拿去配聲音 */
  landed = 0;
  private slabs: Slab[] = [];
  /** 斷面：同一張牆染成切面的顏色，洞的地方才不會被塗滿 */
  private readonly core: HTMLCanvasElement;

  constructor(private readonly sheet: HTMLCanvasElement, private readonly w: number, private readonly h: number, origin: { x: number; y: number }, blank: (w: number, h: number) => HTMLCanvasElement, seed = 3) {
    const rng = createRng(seed);
    this.core = blank(sheet.width, sheet.height);
    const c = this.core.getContext('2d')!;
    c.drawImage(sheet, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = PAINT.sideTop;
    c.fillRect(0, 0, sheet.width, sheet.height);
    // 手機打橫時只切四欄的話，黏在上面的兩角會遮掉半面牆
    const nx = Math.max(w > h ? 7 : 4, Math.round(w / 150));
    const ny = Math.max(4, Math.round(h / 118));
    const dots = Array.from({ length: ny + 1 }, (_, r) => Array.from({ length: nx + 1 }, (_, c): [number, number] => [
      (c / nx) * w + (c && c < nx ? rng.range(-0.36, 0.36) * (w / nx) : 0),
      (r / ny) * h + (r && r < ny ? rng.range(-0.36, 0.36) * (h / ny) : 0),
    ]));
    const reach = Math.hypot(w, h);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const [a, b, d, e] = [dots[r][c], dots[r][c + 1], dots[r + 1][c + 1], dots[r + 1][c]];
      // 有些四邊形再斜切一刀，才不會看出格子
      for (const poly of rng.next() < 0.55 ? [[a, b, d], [a, d, e]] : [[a, b, d, e]]) {
        const cx = poly.reduce((n, p) => n + p[0], 0) / poly.length;
        const cy = poly.reduce((n, p) => n + p[1], 0) / poly.length;
        const far = Math.hypot(cx - origin.x, cy - origin.y) / reach;
        const stuck = cy < (h / ny) * 0.75 && (c === 0 || c === nx - 1 || rng.next() < 0.2);
        this.slabs.push({
          poly, cx, cy, crack: far * CRACK_SECONDS * 1.25,
          // 下面的先掉，上面的沒了支撐才跟著掉
          wait: stuck ? Infinity : CRACK_SECONDS + far * 0.22 + (1 - cy / h) * 0.42 + rng.range(0, 0.1),
          x: 0, y: 0, vx: (cx - origin.x) * 0.16 + rng.range(-30, 30), vy: 0, turn: 0, spin: rng.range(-1.5, 1.5),
        });
      }
    }
    this.slabs.sort((p, q) => p.cy - q.cy);
  }

  /** 不演了，直接看到拆完的樣子 */
  skip() {
    this.age = 9;
    this.slabs = this.slabs.filter((s) => s.wait === Infinity);
    this.dust = [];
    this.done = true;
  }

  update(dt: number) {
    this.age += dt;
    this.landed = 0;
    for (const s of this.slabs) {
      if (this.age < s.wait) continue;
      s.vy += this.h * 4.6 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.turn += s.spin * dt;
    }
    this.slabs = this.slabs.filter((s) => {
      if (s.cy + s.y < this.h + 40) return true;
      this.landed++;
      for (let k = 0; k < 3; k++) this.dust.push({ x: s.cx + s.x + (k - 1) * 34, y: this.h - 4, r: 16 + k * 9, age: 0, life: 0.7 + k * 0.16, vx: (k - 1) * 46 });
      return false;
    });
    for (const d of this.dust) {
      d.age += dt;
      d.x += d.vx * dt;
      d.r += 46 * dt;
      d.y -= 22 * dt;
    }
    this.dust = this.dust.filter((d) => d.age < d.life);
    this.done = this.slabs.every((s) => s.wait === Infinity) && !this.dust.length;
  }

  draw(g: Ctx) {
    const trace = (s: Slab) => {
      g.beginPath();
      s.poly.forEach(([x, y], i) => (i ? g.lineTo(x - s.cx, y - s.cy) : g.moveTo(x - s.cx, y - s.cy)));
      g.closePath();
    };
    for (const s of this.slabs) {
      const loose = this.age >= s.wait;
      const over = this.age > CRACK_SECONDS;
      g.save();
      g.translate(s.cx + s.x, s.cy + s.y);
      g.rotate(s.turn);
      // 斷面的厚度：同一塊往右下錯開一點
      if (over) this.face(g, trace, s, this.core, 5, 8);
      this.face(g, trace, s, this.sheet, 0, 0);
      trace(s);
      if (this.age > s.crack && !loose) {
        g.strokeStyle = PAINT.ink;
        g.lineJoin = 'round';
        g.lineWidth = Math.min(3.4, 0.6 + (this.age - s.crack) * 9);
        g.stroke();
      }
      g.restore();
    }
    for (const d of this.dust) {
      const t = d.age / d.life;
      g.globalAlpha = (1 - t) * 0.5;
      disc(g, d.x, d.y, d.r * ease.outCubic(Math.min(1, t * 2 + 0.3)), '#ffe08a');
    }
    g.globalAlpha = 1;
  }

  private face(g: Ctx, trace: (s: Slab) => void, s: Slab, from: HTMLCanvasElement, dx: number, dy: number) {
    g.save();
    g.translate(dx, dy);
    trace(s);
    g.clip();
    g.drawImage(from, -s.cx, -s.cy, this.w, this.h);
    g.restore();
  }
}

/** 鐵捲門：down 放下來多少（1 到底）；到底之後 ribs 那些橫條淡掉，又是一面平的牆 */
export function drawShutter(g: Ctx, w: number, h: number, down: number, ribs: number) {
  const foot = h * down;
  g.fillStyle = PAINT.wall;
  g.fillRect(0, 0, w, foot);
  if (ribs > 0) {
    g.globalAlpha = ribs;
    const step = 20;
    for (let y = foot - step; y > -step; y -= step) {
      g.fillStyle = PAINT.shade;
      g.fillRect(0, y, w, 3);
      g.fillStyle = '#ffe07a';
      g.fillRect(0, y + 3, w, 2);
    }
    g.fillStyle = PAINT.ink;
    g.fillRect(0, foot - 13, w, 13);
    g.fillStyle = PAINT.wall;
    g.fillRect(w / 2 - 32, foot - 9, 64, 5);
    g.globalAlpha = 1;
  }
}
