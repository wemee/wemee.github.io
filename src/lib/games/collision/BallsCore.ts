/**
 * 桌上的球：從上面往下看，沒有重力、沒有摩擦。一樣是事件驅動——先算出下一次誰會撞到誰、什麼時候，
 * 直接跳到那一刻處理，所以球再快也不會穿過去，完全彈性時能量也不會漏。
 */
export type Material = 'steel' | 'lead' | 'wood' | 'foam';

/** 公斤／公升 */
export const DENSITY: Record<Material, number> = { steel: 7.85, lead: 11.3, wood: 0.6, foam: 0.02 };

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** 公斤 */
  mass: number;
  material: Material;
}

export interface Hit {
  x: number;
  y: number;
  /** 撞在一起之前互相靠近的速度 */
  speed: number;
  a: Ball;
  /** null 是撞到牆 */
  b: Ball | null;
}

/** 畫面上 1 px 當成 1 公釐：半徑 30 px 的鋼珠大約 0.9 公斤 */
export const massOf = (r: number, material: Material) => ((4 / 3) * Math.PI * r ** 3 * DENSITY[material]) / 1e6;

export const MAX_BALLS = 60;
/** 一步裡撞超過這麼多次，表示一堆球黏在一起互相磨，後面的改成完全彈性，才不會算不完 */
const CROWDED = 200;
const GIVE_UP = 600;

export class Table {
  balls: Ball[] = [];
  /** 恢復係數，1 是完全彈性 */
  bounce = 1;
  /** 手上抓著的球：照手的速度走，撞到別人自己不會被推動 */
  held: Ball | null = null;
  private nextId = 1;

  constructor(
    public width: number,
    public height: number,
  ) {}

  add(x: number, y: number, r: number, material: Material, vx = 0, vy = 0): Ball | null {
    if (this.balls.length >= MAX_BALLS || !this.free(x, y, r)) return null;
    const ball = { id: this.nextId++, x, y, vx, vy, r, material, mass: massOf(r, material) };
    this.balls.push(ball);
    return ball;
  }

  /** 這裡放得下半徑 r 的球嗎 */
  free(x: number, y: number, r: number): boolean {
    if (x < r || y < r || x > this.width - r || y > this.height - r) return false;
    return this.balls.every((b) => Math.hypot(b.x - x, b.y - y) >= b.r + r);
  }

  /** 從這一點往外最大可以長到多大 */
  room(x: number, y: number): number {
    const walls = Math.min(x, y, this.width - x, this.height - y);
    return this.balls.reduce((room, b) => Math.min(room, Math.hypot(b.x - x, b.y - y) - b.r), walls);
  }

  at(x: number, y: number, slack = 0): Ball | null {
    const near = this.balls
      .map((ball) => ({ ball, far: Math.hypot(ball.x - x, ball.y - y) - ball.r }))
      .sort((a, b) => a.far - b.far)[0];
    return near && near.far <= slack ? near.ball : null;
  }

  /** 桌子變小了，把跑到外面的球推回來 */
  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    for (const b of this.balls) {
      b.x = Math.min(Math.max(b.x, b.r), Math.max(width - b.r, b.r));
      b.y = Math.min(Math.max(b.y, b.r), Math.max(height - b.r, b.r));
    }
  }

  get energy() {
    return this.balls.reduce((sum, b) => sum + (b.mass * (b.vx ** 2 + b.vy ** 2)) / 2, 0);
  }

  step(dt: number): Hit[] {
    const hits: Hit[] = [];
    let left = dt;
    for (let n = 0; n < GIVE_UP; n++) {
      const next = this.soonest(left);
      this.move(next ? next.t : left);
      if (!next) return hits;
      left -= next.t;
      hits.push(this.bump(next.a, next.b, next.nx, next.ny, n > CROWDED ? 1 : this.bounce));
    }
    this.move(left);
    return hits;
  }

  private move(t: number) {
    for (const b of this.balls) {
      b.x += b.vx * t;
      b.y += b.vy * t;
    }
  }

  private soonest(limit: number) {
    let best: { t: number; a: Ball; b: Ball | null; nx: number; ny: number } | null = null;
    let t = limit;
    const { balls, width, height } = this;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a !== this.held) {
        const wallX = a.vx < 0 ? (a.r - a.x) / a.vx : a.vx > 0 ? (width - a.r - a.x) / a.vx : Infinity;
        const wallY = a.vy < 0 ? (a.r - a.y) / a.vy : a.vy > 0 ? (height - a.r - a.y) / a.vy : Infinity;
        if (wallX < t) best = { t: (t = Math.max(wallX, 0)), a, b: null, nx: Math.sign(a.vx), ny: 0 };
        if (wallY < t) best = { t: (t = Math.max(wallY, 0)), a, b: null, nx: 0, ny: Math.sign(a.vy) };
      }
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        const when = touch(a, b);
        if (when < t) best = { t: (t = when), a, b, nx: 0, ny: 0 };
      }
    }
    return best;
  }

  private bump(a: Ball, b: Ball | null, nx: number, ny: number, bounce: number): Hit {
    if (!b) {
      const speed = Math.abs(a.vx * nx + a.vy * ny);
      a.vx -= (1 + bounce) * speed * nx;
      a.vy -= (1 + bounce) * speed * ny;
      return { x: a.x + nx * a.r, y: a.y + ny * a.r, speed, a, b };
    }
    const far = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    nx = (b.x - a.x) / far;
    ny = (b.y - a.y) / far;
    const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    const ia = a === this.held ? 0 : 1 / a.mass;
    const ib = b === this.held ? 0 : 1 / b.mass;
    const push = ((1 + bounce) * speed) / (ia + ib);
    a.vx -= push * ia * nx;
    a.vy -= push * ia * ny;
    b.vx += push * ib * nx;
    b.vy += push * ib * ny;
    return { x: a.x + nx * a.r, y: a.y + ny * a.r, speed, a, b };
  }
}

/** 兩顆球還要多久碰到；分開中或碰不到回 Infinity */
function touch(a: Ball, b: Ball): number {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const vx = b.vx - a.vx;
  const vy = b.vy - a.vy;
  const closing = x * vx + y * vy;
  if (closing >= 0) return Infinity;
  const gap = x * x + y * y - (a.r + b.r) ** 2;
  // 浮點誤差會讓剛撞完的兩顆疊一點點，還在靠近就當成現在撞
  if (gap <= 0) return 0;
  const speed = vx * vx + vy * vy;
  const inside = closing * closing - speed * gap;
  if (inside < 0) return Infinity;
  return gap / (-closing + Math.sqrt(inside));
}

/* ---------------- 擺好的局 ---------------- */

export type Preset = 'break' | 'cradle' | 'eighteen';

export function setUp(table: Table, preset: Preset, random: () => number = Math.random) {
  table.balls = [];
  table.held = null;
  const { width: w, height: h } = table;
  const wide = w > h;
  // 直的螢幕就把整局轉 90 度
  const put = (along: number, across: number, r: number, material: Material, speed = 0) =>
    wide ? table.add(along, h / 2 + across, r, material, speed, 0) : table.add(w / 2 + across, h - along, r, material, 0, -speed);
  const long = Math.max(w, h);
  const short = Math.min(w, h);

  if (preset === 'break') {
    const r = Math.min(short * 0.05, 26);
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i <= row; i++) {
        put(long * 0.58 + row * (r * 1.74 + 0.4), (i - row / 2) * (r * 2 + 0.4), r, 'steel');
      }
    }
    put(long * 0.16, r * 0.06, r * 1.1, 'lead', long * 0.95);
  } else if (preset === 'cradle') {
    const r = Math.min(short * 0.075, 38);
    for (let i = 0; i < 5; i++) put(long * 0.5 + (i - 2) * (r * 2 + 0.3), 0, r, 'steel');
    put(r + 8, 0, r, 'steel', long * 0.55);
  } else {
    // 舊版的那一盒：18 顆，大小不一，誰也停不下來
    for (let n = 0, tries = 0; n < 18 && tries < 2000; tries++) {
      const r = short * (0.026 + random() * 0.034);
      const angle = random() * Math.PI * 2;
      const speed = short * 0.45;
      const made = table.add(r + random() * (w - r * 2), r + random() * (h - r * 2), r, 'steel', Math.cos(angle) * speed, Math.sin(angle) * speed);
      if (made) n++;
    }
  }
}
