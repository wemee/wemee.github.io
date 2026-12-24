/**
 * 打磚塊的規則，沒有畫面、沒有 DOM，同一個種子永遠跑出同一局。
 *
 *   const core = new BreakoutCore(field, wall, { seed: 1 });
 *   core.step(1 / 60, { x: 640 });       // 板子中心想去的地方
 *   for (const e of core.events) …;       // 這一步發生的事，畫面與聲音照著演
 *
 * 規則只有三條：球打到磚，那一小塊碎掉；跟紅色釘子斷了關係的磚整片垮下來；
 * 垮下來的磚用板子頂，會飛回去砸別的磚。
 */
import { damp } from '@/lib/kit/juice';
import { createRng, type Rng } from '@/lib/kit/rng';
import type { Wall } from './wall';

/** 場地與大小，單位都是 px。由 fieldFor 依螢幕算出來 */
export interface Field {
  w: number;
  h: number;
  /** 球彈回來的天花板 */
  top: number;
  /** 磚牆左上角與一格的大小 */
  ox: number;
  oy: number;
  cell: number;
  /** 牆腳最低能壓到哪，再下去牆下面那行字就沒地方放了 */
  lowest: number;
  paddleY: number;
  paddleW: number;
  ballR: number;
  /** 每秒幾 px */
  speed: number;
}

/** 每一關的脾氣，跟那個詞的意思有關 */
export type Twist =
  /** 報表：黑磚要打兩次 */
  | 'double'
  /** 開會：打到一半會延長 */
  | 'extend'
  /** 房租：每個月都會長回來 */
  | 'regrow'
  /** 主管：整面牆慢慢靠過來 */
  | 'lower'
  /** 加班：天黑了，規則不變 */
  | 'night'
  /** 週末：漏接不扣，球掉了這一關就結束 */
  | 'weekend';

export type Gift = 'pearl' | 'bento' | 'hammer';
export type BrickKind = 'ink' | 'nail' | 'gift';

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** 珍珠：掉了不可惜 */
  pearl: boolean;
  /** 正中板子打出來的，下一擊特別重 */
  heavy: boolean;
  /** 上一次碰到東西之後飛了幾秒，抓卡住用 */
  idle: number;
}

/** 離開牆、正在空中的磚 */
export interface Loose {
  i: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  spin: number;
  /** 還要等多久才輪到它掉 */
  wait: number;
  /** 被板子頂回去了 */
  up: boolean;
}

export interface FallingGift {
  kind: Gift;
  x: number;
  y: number;
}

export type GameEvent =
  /** by：被什麼打碎的 */
  | { type: 'brick'; i: number; by: 'ball' | 'brick' | 'pearl'; combo: number }
  | { type: 'crack'; i: number }
  | { type: 'nail'; i: number }
  | { type: 'heavy'; x: number; y: number }
  /** x、y、w 是垮掉那一片的中心與寬度 */
  | { type: 'collapse'; count: number; x: number; y: number; w: number }
  | { type: 'loosen'; i: number }
  | { type: 'land'; x: number; i: number }
  | { type: 'header'; x: number; y: number }
  | { type: 'paddle'; x: number; offset: number; sweet: boolean }
  | { type: 'bounce'; x: number; y: number }
  | { type: 'gift'; kind: Gift; x: number; y: number }
  | { type: 'caught'; kind: Gift; x: number; y: number }
  | { type: 'regrow'; bricks: number[]; month: number }
  | { type: 'extend'; bricks: number[] }
  | { type: 'launch'; x: number }
  | { type: 'miss'; x: number }
  | { type: 'clear' }
  | { type: 'over' };

export interface Input {
  /** 板子中心想去的位置；不給就停在原地 */
  x?: number;
  /** 發球；給數字就是角度，0 是正上方 */
  launch?: boolean | number;
}

export interface Options {
  seed?: number;
  lives?: number;
  twist?: Twist;
  /** 球速倍率 */
  pace?: number;
}

export const LIVES = 3;
/** 球打到磚，連旁邊多遠（格）的一起碎 */
const BLAST = 1.6;
const HEAVY_BLAST = 3;
const PEARL_BLAST = 1.2;
const HEADER_BLAST = 1.6;
/** 打在板子最邊邊時，偏離垂直的角度 */
export const MAX_ANGLE = 1.08;
/** 離正中央多近算「正中」 */
export const SWEET = 0.12;
const HAMMER_SECONDS = 5;
const BENTO_SECONDS = 12;
/** 剩這麼多塊就開始自己鬆動 */
const LOOSEN_AT = 0.07;
const LOOSEN_EVERY = 0.42;
/** 房租：幾秒算一個月、一個月長回幾塊。收滿十二個月就退租，不然會打不完 */
const MONTH = 2.6;
const RENT = 3;
const MONTHS = 12;

export class BreakoutCore {
  readonly wall: Wall;
  field: Field;
  readonly twist?: Twist;
  /** 每塊磚：還在不在牆上、還要打幾下、是什麼磚 */
  readonly alive: Uint8Array;
  readonly hp: Uint8Array;
  readonly kind: BrickKind[];
  /** 牆上還有幾塊 */
  left: number;
  balls: Ball[] = [];
  loose: Loose[] = [];
  gifts: FallingGift[] = [];
  paddle: { x: number; before: number; w: number };
  /** 球黏在板子上等發球 */
  held = true;
  lives: number;
  /** 有球在飛的秒數 */
  time = 0;
  /** 從上次碰到板子到現在打掉幾塊 */
  combo = 0;
  bestCombo = 0;
  broken = 0;
  /** 垮得最多的一次 */
  bestCollapse = 0;
  hammer = 0;
  bento = 0;
  state: 'play' | 'clear' | 'over' = 'play';
  events: GameEvent[] = [];
  /** 字多的時候磚又小又多，一擊就敲大塊一點，不然八個字要打三分鐘 */
  private readonly reach: number;
  /** 牆往下移了多少（主管） */
  drop = 0;
  /** 收工：板子拿走了，掉下來的東西沒人接 */
  closed = false;

  private rng: Rng;
  private pace: number;
  private hits = 0;
  private loosenIn = LOOSEN_EVERY;
  private rentIn = MONTH;
  private month = 0;
  private extended = false;
  private giftQueue: Gift[];

  constructor(field: Field, wall: Wall, { seed = 1, lives = LIVES, twist, pace = 1 }: Options = {}) {
    this.field = field;
    this.wall = wall;
    this.twist = twist;
    this.lives = lives;
    this.pace = pace;
    this.rng = createRng(seed);
    const n = wall.bricks.length;
    this.left = n;
    this.reach = Math.max(1, Math.sqrt(n / 230));
    this.alive = new Uint8Array(n).fill(1);
    this.hp = new Uint8Array(n).fill(twist === 'double' ? 2 : 1);
    this.kind = new Array(n).fill('ink');
    for (const i of wall.nails) {
      this.kind[i] = 'nail';
      this.hp[i] = 1;
    }
    this.giftQueue = this.rng.shuffle<Gift>(['pearl', 'bento', 'hammer']);
    if (twist !== 'weekend') this.placeGifts();
    this.paddle = { x: field.w / 2, before: field.w / 2, w: field.paddleW };
    this.balls = [this.newBall()];
  }

  /** 白磚裡有東西。彼此離遠一點，不要一球就拿光 */
  private placeGifts() {
    const { bricks } = this.wall;
    const want = Math.min(6, Math.max(1, Math.round(bricks.length / 60)));
    const free = this.rng.shuffle(bricks.map((_, i) => i).filter((i) => this.kind[i] === 'ink' && bricks[i].w > 1));
    const chosen: number[] = [];
    for (let k = 0; k < want && free.length; k++) {
      const far = (i: number) => Math.min(99, ...chosen.map((c) => Math.hypot(bricks[i].x - bricks[c].x, bricks[i].y - bricks[c].y)));
      const pick = free.slice(0, 12).reduce((a, b) => (far(b) > far(a) ? b : a));
      free.splice(free.indexOf(pick), 1);
      chosen.push(pick);
      this.kind[pick] = 'gift';
      this.hp[pick] = 1;
    }
  }

  private newBall(): Ball {
    const { paddleY, ballR } = this.field;
    return { x: this.paddle.x, y: paddleY - ballR, vx: 0, vy: 0, r: ballR, pearl: false, heavy: false, idle: 0 };
  }

  /** 現在的球速：每碰一次板子快一點點 */
  get speed(): number {
    return this.field.speed * this.pace * Math.min(1.4, 1 + this.hits * 0.018);
  }

  brickX(i: number): number {
    return this.field.ox + this.wall.bricks[i].x * this.field.cell;
  }
  brickY(i: number): number {
    return this.field.oy + this.drop + this.wall.bricks[i].y * this.field.cell;
  }
  /** 牆最多能往下壓多少 */
  get maxDrop(): number {
    const { lowest, oy, cell } = this.field;
    return Math.max(0, lowest - oy - this.wall.rows * cell);
  }
  private midX(i: number): number {
    return this.brickX(i) + (this.wall.bricks[i].w * this.field.cell) / 2;
  }

  /** 換了螢幕大小：東西照比例搬過去 */
  resize(field: Field) {
    const old = this.field;
    const sx = field.w / old.w;
    const sy = field.h / old.h;
    const size = field.cell / old.cell;
    this.field = field;
    this.drop = Math.min(this.drop * sy, this.maxDrop);
    this.paddle.x *= sx;
    this.paddle.before = this.paddle.x;
    for (const o of [...this.balls, ...this.loose, ...this.gifts]) {
      o.x *= sx;
      o.y *= sy;
    }
    for (const b of this.balls) {
      b.r *= size;
      b.vx *= sy;
      b.vy *= sy;
    }
  }

  step(dt: number, input: Input = {}) {
    this.events = [];
    // 分出勝負，主管就回他的位子，結果那行字也跟著退回原位
    if (this.state !== 'play') this.drop = damp(this.drop, 0, 6, dt);
    if (this.state !== 'over') this.movePaddle(input.x, dt);
    if (this.state === 'clear') {
      // 過關的慢動作裡球還在飛，不要突然定住
      for (const ball of this.balls) this.moveBall(ball, dt);
    } else if (this.held && this.state === 'play') {
      const ball = this.balls[0];
      ball.x = this.paddle.x;
      ball.y = this.field.paddleY - ball.r;
      if (input.launch !== undefined && input.launch !== false) this.launch(input.launch === true ? undefined : input.launch);
    } else if (this.state === 'play') {
      this.time += dt;
      for (const ball of this.balls) this.moveBall(ball, dt);
      this.dropBalls();
      if (this.state === 'play') this.runTwist(dt);
    }
    this.moveLoose(dt);
    this.moveGifts(dt);
    if (this.hammer > 0) this.hammer -= dt;
    if (this.bento > 0) this.bento -= dt;
    if (this.state === 'play') this.loosenLast(dt);
    if (this.left === 0 && this.state === 'play') {
      this.state = 'clear';
      this.events.push({ type: 'clear' });
    }
  }

  launch(angle = this.rng.range(-0.55, 0.55)) {
    if (!this.held) return;
    this.held = false;
    const ball = this.balls[0];
    this.aim(ball, angle);
    this.events.push({ type: 'launch', x: ball.x });
  }

  /** 讓球往這個角度飛，0 是正上方 */
  aim(ball: Ball, angle: number) {
    ball.vx = Math.sin(angle) * this.speed;
    ball.vy = -Math.cos(angle) * this.speed;
  }

  private movePaddle(x: number | undefined, dt: number) {
    const { paddle, field } = this;
    const wide = field.paddleW * (this.bento > 0 ? 1.55 : 1);
    paddle.w += (wide - paddle.w) * Math.min(1, dt * 14);
    paddle.before = paddle.x;
    if (x !== undefined) paddle.x = x;
    paddle.x = Math.min(field.w - paddle.w / 2, Math.max(paddle.w / 2, paddle.x));
  }

  /** 這一點有沒有碰到磚。給 AI 用時傳自己那份 alive */
  brickAt(x: number, y: number, r: number, alive = this.alive): number {
    const { cell, ox, oy } = this.field;
    const { cols, rows, at } = this.wall;
    const top = oy + this.drop;
    const x0 = Math.max(0, Math.floor((x - r - ox) / cell));
    const x1 = Math.min(cols - 1, Math.floor((x + r - ox) / cell));
    const y0 = Math.max(0, Math.floor((y - r - top) / cell));
    const y1 = Math.min(rows - 1, Math.floor((y + r - top) / cell));
    let found = -1;
    let nearest = r * r;
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const k = at[j * cols + i];
        if (k < 0 || !alive[k]) continue;
        const dx = x - Math.min(Math.max(x, ox + i * cell), ox + (i + 1) * cell);
        const dy = y - Math.min(Math.max(y, top + j * cell), top + (j + 1) * cell);
        const d = dx * dx + dy * dy;
        if (d < nearest) {
          nearest = d;
          found = k;
        }
      }
    return found;
  }

  /** 給 AI 預想用的分身：同一套規則，但打壞的是影子牆 */
  fork(): BreakoutCore {
    const ghost: BreakoutCore = Object.create(BreakoutCore.prototype);
    return Object.assign(ghost, this, {
      alive: this.alive.slice(), hp: this.hp.slice(), kind: this.kind.slice(), giftQueue: [],
      balls: [], loose: [], gifts: [], events: [], rng: createRng(1), paddle: { x: -1e6, before: -1e6, w: 0 },
    });
  }

  moveBall(ball: Ball, dt: number) {
    const { w, top, paddleY } = this.field;
    ball.idle += dt;
    let go = Math.hypot(ball.vx, ball.vy) * dt;
    const stride = Math.min(ball.r, this.field.cell) * 0.7;
    while (go > 0) {
      const part = Math.min(stride, go);
      go -= part;
      const v = Math.hypot(ball.vx, ball.vy);
      const x = ball.x + (ball.vx / v) * part;
      let k = this.brickAt(x, ball.y, ball.r);
      if (k >= 0) {
        this.hitBrick(k, ball);
        if (this.hammer > 0 && !ball.pearl) ball.x = x;
        else ball.vx = -ball.vx;
      } else if (x < ball.r || x > w - ball.r) {
        ball.vx = x < ball.r ? Math.abs(ball.vx) : -Math.abs(ball.vx);
        this.events.push({ type: 'bounce', x: ball.x, y: ball.y });
      } else ball.x = x;

      const before = ball.y;
      const y = ball.y + (ball.vy / v) * part;
      k = this.brickAt(ball.x, y, ball.r);
      if (k >= 0) {
        this.hitBrick(k, ball);
        if (this.hammer > 0 && !ball.pearl) ball.y = y;
        else ball.vy = -ball.vy;
      } else if (y < top + ball.r) {
        ball.vy = Math.abs(ball.vy);
        this.events.push({ type: 'bounce', x: ball.x, y: ball.y });
      } else ball.y = y;

      // 要從上面穿過板子的高度才算接到，從側面撞進來的不算
      if (ball.vy > 0 && before + ball.r <= paddleY + 6 && ball.y + ball.r >= paddleY && this.catches(ball.x, ball.r)) {
        this.hitPaddle(ball);
      }
      this.unstick(ball);
    }
  }

  private catches(x: number, r: number): boolean {
    return !this.closed && Math.abs(x - this.paddle.x) <= this.paddle.w / 2 + r;
  }

  private hitPaddle(ball: Ball) {
    const { paddle } = this;
    const offset = Math.min(1, Math.max(-1, (ball.x - paddle.x) / (paddle.w / 2)));
    const sweet = Math.abs(offset) < SWEET;
    this.hits++;
    if (!ball.pearl) this.combo = 0;
    ball.heavy = sweet;
    ball.y = this.field.paddleY - ball.r;
    ball.idle = 0;
    this.aim(ball, offset * MAX_ANGLE);
    this.events.push({ type: 'paddle', x: ball.x, offset, sweet });
  }

  /** 幾乎水平的球會來回彈到天荒地老；太久沒碰到東西也推它一把 */
  private unstick(ball: Ball) {
    const v = Math.hypot(ball.vx, ball.vy);
    const least = v * (ball.idle > 4 ? 0.55 : 0.24);
    if (Math.abs(ball.vy) >= least) return;
    ball.vy = (ball.vy < 0 ? -1 : 1) * least;
    ball.vx = Math.sign(ball.vx || 1) * Math.sqrt(v * v - least * least);
  }

  /** 以碰到的地方為中心，敲掉一小塊牆 */
  private hitBrick(k: number, ball: Ball) {
    const { cell } = this.field;
    ball.idle = 0;
    const by = ball.pearl ? 'pearl' : 'ball';
    let radius = (ball.pearl ? PEARL_BLAST : BLAST) * this.reach;
    if (ball.heavy) {
      radius = HEAVY_BLAST * this.reach;
      ball.heavy = false;
      this.events.push({ type: 'heavy', x: ball.x, y: ball.y });
    }
    // 中心放在球碰到的那一格，不是磚的正中間，敲掉的缺口才會在球打的地方
    const near = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
    const x = near(ball.x, this.brickX(k), this.brickX(k) + this.wall.bricks[k].w * cell);
    this.blast(k, x, this.brickY(k) + cell / 2, radius, by);
    this.letGo(x, this.brickY(k));
  }

  /** 哪些磚在這一擊的範圍內 */
  inBlast(x: number, y: number, radius: number, alive = this.alive): number[] {
    const { cell } = this.field;
    const { bricks } = this.wall;
    const out: number[] = [];
    for (let i = 0; i < bricks.length; i++) {
      if (!alive[i]) continue;
      const left = this.brickX(i);
      const dx = x - Math.min(Math.max(x, left), left + bricks[i].w * cell);
      const dy = y - (this.brickY(i) + cell / 2);
      if (dx * dx + dy * dy < (radius * cell) ** 2) out.push(i);
    }
    return out;
  }

  private blast(k: number, x: number, y: number, radius: number, by: 'ball' | 'brick' | 'pearl') {
    for (const i of this.inBlast(x, y, radius)) {
      // 範圍內的磚離得遠的只震一下；報表的磚第一下只會裂
      if (this.hp[i] > 1) {
        this.hp[i]--;
        this.events.push({ type: 'crack', i });
        continue;
      }
      this.breakBrick(i, by);
    }
    if (this.alive[k] && this.hp[k] === 1 && this.twist !== 'double') this.breakBrick(k, by);
  }

  private breakBrick(i: number, by: 'ball' | 'brick' | 'pearl') {
    if (!this.alive[i]) return;
    this.alive[i] = 0;
    this.left--;
    this.broken++;
    this.bestCombo = Math.max(this.bestCombo, ++this.combo);
    this.events.push({ type: 'brick', i, by, combo: this.combo });
    if (this.kind[i] === 'nail') this.events.push({ type: 'nail', i });
    if (this.kind[i] === 'gift') this.openGift(i);
  }

  /** 驗收用的後門：直接打掉這一塊 */
  kill(i: number) {
    this.release(i, 0.05);
  }

  private openGift(i: number) {
    const kind = this.giftQueue.shift();
    if (!kind) return;
    this.giftQueue.push(kind);
    this.kind[i] = 'ink';
    const gift = { kind, x: this.midX(i), y: this.brickY(i) };
    this.gifts.push(gift);
    this.events.push({ type: 'gift', ...gift });
  }

  /** 從釘子出發走一遍，走不到的磚就沒有支撐了 */
  private letGo(x: number, y: number) {
    const { links, nails, bricks } = this.wall;
    const safe = new Uint8Array(bricks.length);
    const queue = nails.filter((i) => this.alive[i]);
    for (const i of queue) safe[i] = 1;
    for (const i of queue) for (const n of links[i]) if (this.alive[n] && !safe[n]) safe[n] = 1, queue.push(n);
    let count = 0;
    let [left, right, sumY] = [Infinity, -Infinity, 0];
    for (let i = 0; i < bricks.length; i++) {
      if (!this.alive[i] || safe[i]) continue;
      count++;
      left = Math.min(left, this.brickX(i));
      right = Math.max(right, this.brickX(i) + bricks[i].w * this.field.cell);
      sumY += this.brickY(i);
      const away = Math.hypot(this.midX(i) - x, this.brickY(i) - y) / this.field.cell;
      this.release(i, 0.1 + away * 0.016);
    }
    if (count) {
      this.bestCollapse = Math.max(this.bestCollapse, count);
      this.events.push({ type: 'collapse', count, x: (left + right) / 2, y: sumY / count, w: right - left });
    }
  }

  private release(i: number, wait: number) {
    this.alive[i] = 0;
    this.left--;
    this.broken++;
    this.bestCombo = Math.max(this.bestCombo, ++this.combo);
    if (this.kind[i] === 'gift') this.openGift(i);
    this.loose.push({
      i, x: this.midX(i), y: this.brickY(i) + this.field.cell / 2, vx: this.rng.range(-26, 26), vy: 0,
      turn: 0, spin: this.rng.range(-3, 3), wait, up: false,
    });
  }

  private moveLoose(dt: number) {
    const { field, paddle } = this;
    const scale = field.h / 800;
    this.loose = this.loose.filter((b) => {
      if ((b.wait -= dt) > 0) return true;
      const before = b.y;
      b.vy += (b.up ? 700 : 1500) * scale * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      if (b.x < 0 || b.x > field.w) b.vx = b.x < 0 ? Math.abs(b.vx) : -Math.abs(b.vx);
      if (b.up && b.vy >= 0) b.up = false;
      if (b.y < field.top) {
        b.y = field.top;
        b.vy = Math.abs(b.vy) * 0.3;
        b.up = false;
      }

      const k = this.brickAt(b.x, b.y, field.cell * 0.4);
      // 往下掉的磚只是掉下去；頂回去的才有力氣砸牆。
      // 結束之後就不算了，不然畫面寫週末剩 29 小時，牆卻還在垮
      if (k >= 0 && b.up && this.state === 'play') {
        this.blast(k, b.x, this.brickY(k) + field.cell / 2, HEADER_BLAST * this.reach, 'brick');
        this.letGo(b.x, b.y);
        return false;
      }
      const line = field.paddleY - field.cell * 0.4;
      if (!this.closed && b.vy > 0 && before <= line && b.y > line && Math.abs(b.x - paddle.x) < paddle.w / 2 + field.cell) {
        const offset = (b.x - paddle.x) / (paddle.w / 2);
        b.y = line;
        b.vy = -field.h * this.rng.range(1.02, 1.16);
        b.vx = offset * field.w * 0.16 + this.rng.range(-40, 40);
        b.spin = this.rng.range(-14, 14);
        b.up = true;
        this.events.push({ type: 'header', x: b.x, y: b.y });
      }
      if (b.y < field.paddleY + 46 * scale) return true;
      this.events.push({ type: 'land', x: b.x, i: b.i });
      return false;
    });
  }

  private moveGifts(dt: number) {
    const { field, paddle } = this;
    this.gifts = this.gifts.filter((g) => {
      g.y += field.h * 0.235 * dt;
      if (this.state === 'play' && g.y > field.paddleY - 14 && g.y < field.paddleY + 26 && Math.abs(g.x - paddle.x) < paddle.w / 2 + 16) {
        this.events.push({ type: 'caught', kind: g.kind, x: g.x, y: g.y });
        this.give(g.kind);
        return false;
      }
      return g.y < field.h + 40;
    });
  }

  give(kind: Gift) {
    if (kind === 'bento') this.bento = BENTO_SECONDS;
    if (kind === 'hammer') this.hammer = HAMMER_SECONDS;
    if (kind === 'pearl' && !this.held) {
      for (const angle of [-0.62, -0.2, 0.2, 0.62]) {
        const pearl: Ball = { ...this.newBall(), r: this.field.ballR * 0.78, pearl: true };
        this.aim(pearl, angle + this.rng.range(-0.08, 0.08));
        this.balls.push(pearl);
      }
    }
  }

  private dropBalls() {
    const { h } = this.field;
    const before = this.balls.length;
    const last = this.balls[before - 1];
    this.balls = this.balls.filter((b) => b.y < h + b.r * 2);
    if (this.balls.length || !before) return;
    this.events.push({ type: 'miss', x: last.x });
    this.combo = 0;
    this.hammer = 0;
    // 週末不扣特休：放手本來就是正確答案
    if (this.twist !== 'weekend') this.lives--;
    if (this.lives <= 0 || this.twist === 'weekend') {
      this.state = 'over';
      this.events.push({ type: 'over' });
      return;
    }
    this.hits = Math.floor(this.hits / 2);
    this.held = true;
    this.balls = [this.newBall()];
  }

  /** 最後幾塊不拖：自己鬆動掉下來，讓你頂 */
  private loosenLast(dt: number) {
    if (this.held || this.left === 0 || this.left > Math.max(5, this.wall.bricks.length * LOOSEN_AT)) return;
    if ((this.loosenIn -= dt) > 0) return;
    this.loosenIn = LOOSEN_EVERY;
    const rest = this.wall.bricks.map((_, i) => i).filter((i) => this.alive[i]);
    const i = this.rng.pick(rest);
    this.release(i, 0.3);
    this.events.push({ type: 'loosen', i });
  }

  private runTwist(dt: number) {
    const { bricks, links } = this.wall;
    const total = bricks.length;
    if (this.twist === 'lower') {
      this.drop = Math.min(this.maxDrop, this.drop + this.field.h * 0.0052 * dt);
    }
    if (this.twist === 'extend' && !this.extended && this.left < total * 0.42) {
      this.extended = true;
      const back = this.rng.shuffle(bricks.map((_, i) => i).filter((i) => !this.alive[i] && this.clearOfBalls(i))).slice(0, Math.round(total * 0.3));
      for (const i of back) this.restore(i);
      this.events.push({ type: 'extend', bricks: back });
    }
    if (this.twist === 'regrow' && this.month < MONTHS && this.left > total * 0.12 && (this.rentIn -= dt) <= 0) {
      this.rentIn = MONTH;
      const edge = bricks.map((_, i) => i).filter((i) => !this.alive[i] && links[i].some((n) => this.alive[n]) && this.clearOfBalls(i));
      const back = this.rng.shuffle(edge).slice(0, RENT);
      for (const i of back) this.restore(i);
      this.events.push({ type: 'regrow', bricks: back, month: ++this.month });
    }
  }

  private restore(i: number) {
    this.alive[i] = 1;
    this.hp[i] = 1;
    this.left++;
  }

  private clearOfBalls(i: number): boolean {
    return this.balls.every((b) => Math.hypot(b.x - this.midX(i), b.y - this.brickY(i)) > this.field.cell * 4);
  }
}
