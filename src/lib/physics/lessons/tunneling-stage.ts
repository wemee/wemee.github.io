/**
 * 穿隧那台儀器會動的部分：軌道、鉛板與貓門、鈴、翻牌、三扇玻璃裡的波。
 * 機殼和刻字是 DOM，這裡只收下它們量好的位置（Spots），全部畫在蓋在上面的一張 canvas 上。
 * 誰會過、數字怎麼記，由頁面決定；這裡只負責演，演到撞牆、敲鈴時用 on 回報。
 */
import { clamp, lerp, reducedMotion } from '@/lib/kit/juice';
import { BEAM, GLASS, glowStroke, graticule } from '../bench/phosphor';
import { MAX_PLATES, Packet, START } from './tunneling';

type G = CanvasRenderingContext2D;
export type Kind = 'electron' | 'steel';
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 舞台左上角是 (0,0)，單位 CSS px */
export interface Spots {
  w: number;
  h: number;
  /** 機櫃頂面，軌道就在上面 */
  deck: number;
  rack: Box;
  hits: Box;
  passes: Box;
  /** 三扇玻璃，中間那扇在牆裡 */
  left: Box;
  inside: Box;
  right: Box;
}

interface Ball {
  kind: Kind;
  pass: boolean;
  /** 0 出槍口、1 碰到牆、2 走完 */
  p: number;
  /** 每秒走多少 p */
  pace: number;
  counted: boolean;
  /** 看得出結果的那一刻：彈開，或敲到鈴 */
  done?: () => void;
}

export interface StageEvents {
  /** 碰到牆的那一刻 */
  hit(ball: { kind: Kind; pass: boolean }): void;
  /** 敲到鈴 */
  bell(): void;
  /** 鉛板落定或抽走 */
  plate(placed: boolean): void;
}

const MONO = "'B612 Mono', ui-monospace, Menlo, monospace";
const SANS = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
const INK = '#26251f';
/** 牆的左右各留一點框 */
const FRAME = 0.075;
/** 模擬的時間單位（ħ/eV）一秒跑幾個。力氣 2 的電子 0.6 秒撞到牆 */
const RATE = 18.6;
/** 外面兩扇玻璃看得到幾 Å */
const VIEW = 70;

export class Stage {
  energy = 2;
  kind: Kind = 'electron';
  hits = 0;
  passes = 0;
  doorOpened = 0;
  /** 一秒丟幾顆，太快時球只畫一部分，數字照實記 */
  private balls: Ball[] = [];
  private count = 2;
  /** 每片板子離定位多遠：0 插好、1 完全抽出來 */
  private lift: number[] = Array.from({ length: MAX_PLATES }, (_, i) => (i < 2 ? 0 : 1));
  private fall = new Array<number>(MAX_PLATES).fill(0);
  private door = new Array<number>(MAX_PLATES).fill(0);
  private swing = new Array<number>(MAX_PLATES).fill(0);
  private flip = { hits: 1, passes: 1 };
  private shown = { hits: 0, passes: 0 };
  private packet: Packet | null = null;
  private ring = 0;
  private recoil = 0;
  private jolt = 0;
  private naps: { left: number; wake: () => void }[] = [];
  private spots: Spots | null = null;
  private readonly calm = reducedMotion();

  constructor(private on: StageEvents) {}

  get plates() {
    return this.count;
  }
  set plates(n: number) {
    this.count = clamp(n, 1, MAX_PLATES);
  }

  layout(spots: Spots) {
    this.spots = spots;
  }

  /** 出槍口到碰牆要幾秒 */
  get flight() {
    return -START / (2 * Math.sqrt(3.81 * this.energy)) / RATE;
  }

  /** 丟一顆。hurry 是連丟時的快轉；done 等看得出過沒過才叫，紙上的帳不能比球先知道 */
  shoot(pass: boolean, hurry = 1, done?: () => void) {
    this.recoil = 1;
    if (this.balls.length > 26) return false;
    this.balls.push({ kind: this.kind, pass, p: 0, pace: hurry / this.flight, counted: false, done });
    // 波一次只演一顆，上一顆還沒走完就不打斷它
    if (this.kind === 'electron' && (!this.packet || this.packet.time > this.packet.arrival * 1.9)) this.packet = new Packet(this.energy, this.count);
    return true;
  }

  /** 丟一顆，球太多演不下就直接記帳：不管怎樣 done 一定會叫到 */
  toss(pass: boolean, hurry = 1, done?: () => void) {
    if (this.shoot(pass, hurry, done)) return;
    this.book(1, +pass);
    done?.();
  }

  /**
   * 等 seconds 秒的舞台時間。捲走或切分頁的時候舞台會停，等的人也跟著停，回來從原地接下去；
   * 用 setTimeout 的話時間照走，球全部擠在槍口。
   */
  rest(seconds: number) {
    return new Promise<void>((wake) => this.naps.push({ left: seconds, wake }));
  }

  /** 照抽好的籤一顆一顆丟：先慢慢丟幾顆看清楚，再一口氣丟完，最後一顆落定才算完 */
  async volley(draws: readonly boolean[], on: { rate(perSecond: number): void; land(pass: boolean): void }) {
    for (const [i, pass] of draws.entries()) {
      const slow = i < 4;
      on.rate(slow ? 2 : 30);
      this.toss(pass, slow ? 1.5 : 3, () => on.land(pass));
      await this.rest(slow ? 0.38 : 0.032);
    }
    while (this.balls.length) await this.rest(0.05);
  }

  /** 連丟太快，直接記帳不演 */
  book(hits: number, passes: number) {
    this.hits += hits;
    this.passes += passes;
    if (passes) this.ding();
  }

  private ding() {
    this.ring = 1;
    this.on.bell();
  }

  /** 換了牆或力氣：舊的波不算數了 */
  retune() {
    this.packet = null;
  }

  update(dt: number) {
    this.ring = Math.max(0, this.ring - dt * 1.5);
    this.recoil = Math.max(0, this.recoil - dt * 8);
    this.jolt = Math.max(0, this.jolt - dt * 5);
    this.flip.hits = Math.min(1, this.flip.hits + dt * 7);
    this.flip.passes = Math.min(1, this.flip.passes + dt * 7);

    for (let i = 0; i < MAX_PLATES; i++) {
      if (i < this.count && this.lift[i] > 0) {
        // 自由落體，落到底有一聲鏘
        this.fall[i] += dt * 9;
        this.lift[i] = this.calm ? 0 : this.lift[i] - this.fall[i] * dt;
        if (this.lift[i] <= 0) {
          this.lift[i] = this.fall[i] = 0;
          this.jolt = 1;
          this.on.plate(true);
        }
      } else if (i >= this.count && this.lift[i] < 1) {
        if (this.lift[i] === 0) this.on.plate(false);
        this.fall[i] = 0;
        this.lift[i] = this.calm ? 1 : Math.min(1, this.lift[i] + dt * 4.5);
      }
      // 門是吊著的，被撞到會晃，沒撞到就不動
      this.swing[i] += (-this.door[i] * 190 - this.swing[i] * 9) * dt;
      this.door[i] += this.swing[i] * dt;
      if (this.door[i] < 0) {
        this.door[i] = 0;
        this.swing[i] *= -0.35;
      }
    }

    for (const ball of this.balls) {
      const before = ball.p;
      ball.p += dt * ball.pace;
      if (before < 1 && ball.p >= 1) {
        this.hits++;
        this.on.hit(ball);
        const pushed = ball.kind === 'steel' ? ball.pass : ball.pass && this.energy > 5;
        if (pushed) {
          this.doorOpened++;
          for (let i = 0; i < this.count; i++) this.swing[i] = 24;
        } else if (!ball.pass) this.swing[0] = 2.4;
        if (!ball.pass) ball.done?.();
      }
      if (!ball.counted && ball.pass && ball.p >= 1.86) {
        ball.counted = true;
        this.passes++;
        this.ding();
        ball.done?.();
      }
    }
    this.balls = this.balls.filter((b) => b.p < 2);
    for (const nap of this.naps) if ((nap.left -= dt) <= 0) nap.wake();
    this.naps = this.naps.filter((nap) => nap.left > 0);

    if (this.packet) {
      this.packet.advance(dt * RATE);
      if (this.packet.time > this.packet.arrival * 2.7) this.packet = null;
    }
    for (const key of ['hits', 'passes'] as const) {
      if (this.shown[key] === this[key]) continue;
      this.shown[key] = this[key];
      this.flip[key] = 0;
    }
  }

  /* ---------------- 畫 ---------------- */

  /** 牆的幾何：第 i 片從哪裡開始、一片多寬 */
  private wall(s: Spots) {
    const pad = s.rack.w * FRAME;
    const w = (s.rack.w - pad * 2) / MAX_PLATES;
    return { x: s.rack.x + pad, w, pad };
  }

  draw(g: G) {
    const s = this.spots;
    if (!s) return;
    const r = clamp(s.w * 0.0098, 7.5, 12);
    const wall = this.wall(s);
    const lane = s.deck - r - 3;

    this.rails(g, s, r, wall);
    this.gun(g, s, lane, r);
    this.drawBell(g, s, lane, r);
    g.save();
    if (this.jolt > 0 && !this.calm) g.translate(0, Math.sin(this.jolt * 20) * this.jolt * 1.6);
    this.rack(g, s, wall, r);
    g.restore();
    for (const ball of this.balls) this.ball(g, s, ball, lane, r, wall);
    this.doors(g, s, wall, r);
    this.glasses(g, s, wall);
    this.reel(g, s.hits, this.hits, this.flip.hits);
    this.reel(g, s.passes, this.passes, this.flip.passes);
  }

  /** 機櫃頂上的溝，球在裡面滾 */
  private rails(g: G, s: Spots, r: number, wall: { x: number }) {
    const y = s.deck - 3;
    for (const [x, w] of [[6, s.rack.x - 6], [s.rack.x + s.rack.w, s.w - s.rack.x - s.rack.w - 6]]) {
      g.fillStyle = '#2f2e27';
      g.fillRect(x, y, w, 7);
      g.fillStyle = 'rgb(255 255 255 / .38)';
      g.fillRect(x, y, w, 1.5);
      // 前面那條擋邊
      g.fillStyle = '#8d897c';
      g.fillRect(x, y + 3.5, w, 3.5);
      g.fillStyle = 'rgb(255 255 255 / .5)';
      g.fillRect(x, y + 3.5, w, 1);
    }
  }

  private gun(g: G, s: Spots, lane: number, r: number) {
    const k = r / 11;
    const x = 12 * k - this.recoil * 5 * k;
    g.save();
    g.translate(x, lane);
    g.scale(k, k);
    // 座子
    g.fillStyle = '#1d1c17';
    g.fillRect(6, 10, 44, 8);
    g.fillRect(20, 2, 16, 14);
    // 槍身：一段黑、一段黃銅
    const tube = (from: number, to: number, half: number, stops: [string, string, string, string]) => {
      const c = g.createLinearGradient(0, -half, 0, half);
      c.addColorStop(0, stops[0]);
      c.addColorStop(0.26, stops[1]);
      c.addColorStop(0.3, stops[2]);
      c.addColorStop(1, stops[3]);
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(from, -half, to - from, half * 2, 3);
      g.fill();
    };
    tube(-4, 48, 17, ['#6b685d', '#4a483e', '#35342b', '#1a1914']);
    tube(44, 60, 20, ['#f4dc9a', '#e2bb5f', '#c99a3c', '#7a571b']);
    tube(58, 74, 14, ['#6b685d', '#4a483e', '#35342b', '#1a1914']);
    g.fillStyle = 'rgb(0 0 0 / .35)';
    for (const x of [6, 14, 22, 30]) g.fillRect(x, -16, 2.5, 32);
    g.restore();
  }

  private muzzle(r: number) {
    return (12 + 74) * (r / 11);
  }

  private bellAt(s: Spots, lane: number, r: number) {
    return { x: s.w - 46 * (r / 11), y: lane + r + 2 };
  }

  private drawBell(g: G, s: Spots, lane: number, r: number) {
    const k = r / 11;
    const { x, y } = this.bellAt(s, lane, r);
    const shake = this.calm ? 0 : Math.sin(this.ring * 46) * this.ring * 0.13;
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    if (this.ring > 0) {
      g.strokeStyle = `rgb(255 255 255 / ${0.85 * this.ring})`;
      g.lineWidth = 3;
      g.lineCap = 'round';
      for (const i of [0, 1]) {
        const R = 34 + (1 - this.ring) * 20 + i * 10;
        g.beginPath();
        g.arc(0, -16, R, -Math.PI * 0.74, -Math.PI * 0.56);
        g.stroke();
        g.beginPath();
        g.arc(0, -16, R, -Math.PI * 0.44, -Math.PI * 0.26);
        g.stroke();
      }
    }
    g.fillStyle = '#1d1c17';
    g.beginPath();
    g.roundRect(-25, -7, 50, 8, 3);
    g.fill();
    g.rotate(shake);
    const c = g.createLinearGradient(-22, -30, 20, -4);
    c.addColorStop(0, '#fff3c4');
    c.addColorStop(0.3, '#ecc458');
    c.addColorStop(0.75, '#c08a24');
    c.addColorStop(1, '#7d5413');
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(-22, -7);
    g.bezierCurveTo(-21, -34, 21, -34, 22, -7);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgb(255 255 255 / .8)';
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(-1, -10, 15, Math.PI * 1.1, Math.PI * 1.42);
    g.stroke();
    g.fillStyle = '#7d5413';
    g.fillRect(-22, -9, 44, 2);
    g.fillStyle = '#35342b';
    g.beginPath();
    g.roundRect(-3.5, -34, 7, 8, 2.5);
    g.fill();
    g.restore();
  }

  private rack(g: G, s: Spots, wall: { x: number; w: number; pad: number }, r: number) {
    const { rack } = s;
    const beam = this.beam(s, r);
    const foot = s.inside.y + s.inside.h;
    // 背板
    g.fillStyle = '#23261f';
    g.fillRect(rack.x + 3, beam.y, rack.w - 6, rack.y + rack.h - beam.y);
    // 空的插槽：看得出還能再塞
    for (let i = 0; i < MAX_PLATES; i++) {
      const x = wall.x + i * wall.w;
      g.fillStyle = '#1a1c17';
      g.fillRect(x + 1.5, beam.y, wall.w - 3, foot - beam.y);
      g.fillStyle = 'rgb(255 255 255 / .07)';
      g.fillRect(x + 1.5, beam.y, 1.2, foot - beam.y);
    }
    // 門的高度挖一條通道，看得到牆另一邊的牆壁色
    const { top, bottom } = this.gate(s, r);
    // 鉛板
    g.save();
    g.beginPath();
    g.rect(rack.x, -200, rack.w, foot + 200);
    g.clip();
    for (let i = 0; i < MAX_PLATES; i++) {
      if (this.lift[i] >= 1) continue;
      const up = -this.lift[i] * (foot - beam.y + 30);
      const x = wall.x + i * wall.w;
      const y = beam.y - 10 + up;
      const h = foot - beam.y + 10;
      const c = g.createLinearGradient(x, 0, x + wall.w, 0);
      c.addColorStop(0, '#7d8587');
      c.addColorStop(0.16, '#666e70');
      c.addColorStop(0.72, '#575e60');
      c.addColorStop(1, '#43494b');
      g.fillStyle = c;
      g.fillRect(x + 0.8, y, wall.w - 1.6, h);
      g.fillStyle = '#b4bbbc';
      g.fillRect(x + 0.8, y, Math.max(1.4, wall.w * 0.06), h);
      g.fillStyle = '#262a2b';
      g.fillRect(x + wall.w - Math.max(2, wall.w * 0.09), y, Math.max(1.4, wall.w * 0.06), h);
      // 提把
      g.strokeStyle = '#c9ccc6';
      g.lineWidth = Math.max(2.4, wall.w * 0.11);
      g.beginPath();
      g.roundRect(x + wall.w * 0.27, y - 11, wall.w * 0.46, 15, 4);
      g.stroke();
      // 貓門的洞
      g.fillStyle = '#0f100d';
      g.fillRect(x + 0.8, top + up, wall.w - 1.6, bottom - top);
      // 刻在鉛板上的號碼與鉚釘
      const mid = s.hits.y + s.hits.h * 0.5 + up;
      g.font = `700 ${clamp(wall.w * 0.56, 9, 19)}px ${MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgb(255 255 255 / .26)';
      g.fillText(String(i + 1), x + wall.w / 2, mid + 1.2);
      g.fillStyle = '#262a2b';
      g.fillText(String(i + 1), x + wall.w / 2, mid);
      for (const ry of [s.hits.y - 8, s.hits.y + s.hits.h + 8]) {
        g.fillStyle = '#2e3334';
        g.beginPath();
        g.arc(x + wall.w / 2, ry + up + 0.8, Math.min(3.4, wall.w * 0.13), 0, 7);
        g.fill();
        g.fillStyle = '#939b9c';
        g.beginPath();
        g.arc(x + wall.w / 2 - 0.4, ry + up, Math.min(2.7, wall.w * 0.1), 0, 7);
        g.fill();
      }
    }
    g.restore();

    // 框：頂上的斜紋橫樑、兩根柱子、底座
    const post = Math.max(5, wall.pad * 0.72);
    for (const x of [rack.x, rack.x + rack.w - post]) {
      g.fillStyle = '#31362f';
      g.fillRect(x, beam.y, post, top - beam.y);
      g.fillRect(x, bottom, post, rack.y + rack.h - bottom);
      g.fillStyle = 'rgb(255 255 255 / .22)';
      g.fillRect(x, beam.y, 1.5, top - beam.y);
      g.fillRect(x, bottom, 1.5, rack.y + rack.h - bottom);
    }
    g.save();
    g.beginPath();
    g.roundRect(rack.x - 5, beam.y, rack.w + 10, beam.h, 3);
    g.clip();
    g.fillStyle = '#efb71c';
    g.fillRect(rack.x - 5, beam.y, rack.w + 10, beam.h);
    g.fillStyle = '#1d1c17';
    const pitch = beam.h * 1.55;
    for (let x = rack.x - 5 - pitch; x < rack.x + rack.w + 10; x += pitch) {
      g.beginPath();
      g.moveTo(x, beam.y + beam.h);
      g.lineTo(x + beam.h, beam.y);
      g.lineTo(x + beam.h + pitch * 0.5, beam.y);
      g.lineTo(x + pitch * 0.5, beam.y + beam.h);
      g.fill();
    }
    g.fillStyle = 'rgb(255 255 255 / .45)';
    g.fillRect(rack.x - 5, beam.y, rack.w + 10, 1.5);
    g.fillStyle = 'rgb(0 0 0 / .4)';
    g.fillRect(rack.x - 5, beam.y + beam.h - 2, rack.w + 10, 2);
    g.restore();

    // 底座：門開過幾次。電子過去的時候，這個數字不會動
    const base = { y: foot + 3, h: rack.y + rack.h - foot - 3 };
    g.fillStyle = '#2b2f29';
    g.fillRect(rack.x - 5, base.y, rack.w + 10, base.h);
    g.fillStyle = 'rgb(255 255 255 / .24)';
    g.fillRect(rack.x - 5, base.y, rack.w + 10, 1.5);
    const size = clamp(rack.w * 0.098, 12, 17);
    const cx = rack.x + rack.w / 2;
    const cy = base.y + base.h / 2 + 1;
    g.font = `500 ${size}px ${SANS}`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const n = String(this.doorOpened);
    g.font = `700 ${size * 1.12}px ${MONO}`;
    const nw = g.measureText(n).width + size * 0.7;
    g.font = `500 ${size}px ${SANS}`;
    const [a, b] = ['門開過', '次'];
    const aw = g.measureText(a).width;
    const bw = g.measureText(b).width;
    const gap = size * 0.4;
    let x = cx - (aw + bw + nw + gap * 2) / 2;
    g.fillStyle = '#e7e1d0';
    g.textAlign = 'left';
    g.fillText(a, x, cy);
    x += aw + gap;
    g.fillStyle = '#0f0f0b';
    g.fillRect(x, cy - size * 0.82, nw, size * 1.6);
    g.fillStyle = '#ffe9b8';
    g.font = `700 ${size * 1.12}px ${MONO}`;
    g.fillText(n, x + size * 0.35, cy + 0.5);
    x += nw + gap;
    g.fillStyle = '#e7e1d0';
    g.font = `500 ${size}px ${SANS}`;
    g.fillText(b, x, cy);
  }

  private beam(s: Spots, r: number) {
    const h = clamp(r * 1.5, 11, 17);
    return { y: s.deck - r * 5.2 - h, h };
  }

  /** 貓門的洞，上緣是鉸鏈 */
  private gate(s: Spots, r: number) {
    return { top: s.deck - r * 4.1, bottom: s.deck + 1 };
  }

  private doors(g: G, s: Spots, wall: { x: number; w: number }, r: number) {
    const { top, bottom } = this.gate(s, r);
    const len = bottom - top - 3;
    const thick = clamp(wall.w * 0.3, 4.5, 9);
    for (let i = 0; i < this.count; i++) {
      if (this.lift[i] > 0.02) continue;
      const x = wall.x + i * wall.w + wall.w * 0.36;
      g.save();
      g.translate(x, top + 1);
      g.rotate(-Math.min(1.45, this.door[i]));
      const c = g.createLinearGradient(-thick / 2, 0, thick / 2, 0);
      c.addColorStop(0, '#f2ecda');
      c.addColorStop(0.45, '#cdc5af');
      c.addColorStop(1, '#8b8570');
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(-thick / 2, 0, thick, len, 1.5);
      g.fill();
      g.fillStyle = '#d32c1a';
      g.fillRect(-thick / 2, len - len * 0.24, thick, len * 0.13);
      g.restore();
      g.fillStyle = '#15160f';
      g.beginPath();
      g.arc(x, top + 1, thick * 0.55, 0, 7);
      g.fill();
      g.fillStyle = '#c9ccc6';
      g.beginPath();
      g.arc(x - 0.5, top + 0.5, thick * 0.3, 0, 7);
      g.fill();
    }
  }

  private ball(g: G, s: Spots, b: Ball, lane: number, r: number, wall: { x: number; w: number }) {
    const from = this.muzzle(r);
    const face = wall.x + wall.w * 0.36 - r - clamp(wall.w * 0.15, 2, 5);
    const back = wall.x + this.count * wall.w + r;
    const bell = this.bellAt(s, lane, r).x - 30 * (r / 11);
    const through = b.pass && b.p > 1;
    const pushed = b.kind === 'steel' || this.energy > 5;
    let x: number;
    let fade = 1;
    if (b.p <= 1) x = lerp(from, face, b.p);
    else if (through) {
      const t = Math.min(1, (b.p - 1) / 0.86);
      x = pushed ? lerp(face, bell, t) : lerp(back, bell, t);
      // 敲完鈴，掉進軌道盡頭的洞
      fade = clamp((2 - b.p) / 0.1, 0, 1);
    } else {
      x = lerp(face, from, (b.p - 1) * 0.92);
      fade = clamp((2 - b.p) / 0.25, 0, 1);
    }
    g.save();
    g.globalAlpha = fade * clamp(b.p / 0.06, 0, 1);
    if (b.kind === 'steel') {
      const c = g.createRadialGradient(x - r * 0.35, lane - r * 0.45, r * 0.1, x, lane, r * 1.05);
      c.addColorStop(0, '#ffffff');
      c.addColorStop(0.24, '#cfd6d8');
      c.addColorStop(0.62, '#7d8688');
      c.addColorStop(1, '#31383a');
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, lane, r, 0, 7);
      g.fill();
    } else {
      // 電子沒有清楚的邊：一團霧，越靠近牆越散，量到的那一刻才又是一顆
      const near = b.p <= 1 ? clamp((b.p - 0.45) / 0.55, 0, 1) : clamp(1 - (b.p - 1) * 9, 0, 1);
      const tint = through ? '110 240 160' : '255 250 224';
      const wide = r * lerp(2.1, 3.1, near);
      const halo = g.createRadialGradient(x, lane, 0, x, lane, wide);
      halo.addColorStop(0, `rgb(${tint} / .95)`);
      halo.addColorStop(0.38, `rgb(${tint} / .5)`);
      halo.addColorStop(1, `rgb(${tint} / 0)`);
      g.fillStyle = halo;
      g.fillRect(x - wide, lane - wide, wide * 2, wide * 2);
      g.globalAlpha *= lerp(1, 0.3, near);
      g.fillStyle = through ? '#2fd07a' : '#fffbe8';
      g.beginPath();
      g.arc(x, lane, r * 0.92, 0, 7);
      g.fill();
      g.strokeStyle = 'rgb(20 24 16 / .72)';
      g.lineWidth = 1.6;
      g.stroke();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x - r * 0.32, lane - r * 0.34, r * 0.24, 0, 7);
      g.fill();
    }
    g.restore();
  }

  /** 右邊那扇要放大幾倍才看得清楚漏過去的波：1、10、100…，照單一能量的穿透率換檔 */
  gain = 1;
  /** 連丟時一秒幾顆，寫在左邊那扇玻璃上；沒在連丟就是空的 */
  pace = '';

  private glasses(g: G, s: Spots, wall: { x: number; w: number }) {
    const { left, inside, right } = s;
    const wide = s.w > 640;
    const view = wide ? VIEW : VIEW * 0.72;
    const size = wide ? 16 : 13;
    const pane = (b: Box, cols: number, to: (px: number) => number, zoom: number, tag: string) => {
      g.save();
      g.beginPath();
      g.roundRect(b.x, b.y, b.w, b.h, b === inside ? 2 : 9);
      g.clip();
      g.fillStyle = GLASS;
      g.fillRect(b.x, b.y, b.w, b.h);
      graticule(g, b.x, b.y, b.w, b.h, cols, 4);
      if (b === inside) {
        for (let i = 0; i < MAX_PLATES; i++) {
          if (this.lift[i] > 0.5) continue;
          g.fillStyle = i % 2 ? 'rgb(150 175 170 / .2)' : 'rgb(150 175 170 / .27)';
          g.fillRect(wall.x + i * wall.w, b.y, wall.w, b.h);
          g.fillStyle = 'rgb(210 230 224 / .4)';
          g.fillRect(wall.x + i * wall.w, b.y, 1, b.h);
        }
        g.fillStyle = 'rgb(210 230 224 / .55)';
        g.fillRect(wall.x + this.count * wall.w, b.y, 1.5, b.h);
      }
      const mid = b.y + b.h / 2;
      const half = b.h * 0.45;
      if (this.packet) {
        const step = wide ? 2 : 1.5;
        const tops: [number, number][] = [];
        const wave: [number, number][] = [];
        for (let x = b.x; x <= b.x + b.w + step; x += step) {
          const [height, now] = this.packet.at(to(x));
          // 反射時來回兩道波疊在一起，最高到兩倍
          tops.push([x, clamp((height * zoom) / 2, 0, 1.2) * half]);
          wave.push([x, clamp((now * zoom) / 2, -1.2, 1.2) * half]);
        }
        g.fillStyle = 'rgb(130 255 182 / .13)';
        g.beginPath();
        for (const [x, h] of tops) g.lineTo(x, mid - h);
        for (let i = tops.length - 1; i >= 0; i--) g.lineTo(tops[i][0], mid + tops[i][1]);
        g.fill();
        g.save();
        g.globalAlpha = 0.55;
        for (const sign of [-1, 1]) glowStroke(g, () => tops.forEach(([x, h]) => g.lineTo(x, mid + h * sign)), BEAM, 1, 0.4);
        g.restore();
        glowStroke(g, () => wave.forEach(([x, h]) => g.lineTo(x, mid - h)), BEAM, wide ? 2.2 : 1.7);
      } else {
        g.globalAlpha = 0.5;
        glowStroke(g, () => { g.moveTo(b.x, mid); g.lineTo(b.x + b.w, mid); }, BEAM, 1.4, 0.6);
        g.globalAlpha = 1;
      }
      // 玻璃的反光與內影
      g.fillStyle = 'rgb(255 255 255 / .06)';
      if (b !== inside) {
        g.beginPath();
        g.moveTo(b.x, b.y);
        g.lineTo(b.x + b.w * 0.26, b.y);
        g.lineTo(b.x + b.w * 0.26 - b.h * 0.42, b.y + b.h);
        g.lineTo(b.x, b.y + b.h);
        g.fill();
      }
      g.fillStyle = 'rgb(0 0 0 / .6)';
      g.fillRect(b.x, b.y, b.w, 3);
      if (tag) {
        g.font = `500 ${size}px ${SANS}`;
        g.textBaseline = 'top';
        g.textAlign = b === right ? 'right' : 'left';
        const tx = b === right ? b.x + b.w - 10 : b.x + 10;
        g.lineWidth = 5;
        g.lineJoin = 'round';
        g.strokeStyle = GLASS;
        g.strokeText(tag, tx, b.y + 9);
        g.fillStyle = '#ffd27a';
        g.fillText(tag, tx, b.y + 9);
      }
      g.restore();
    };
    pane(left, Math.round(left.w / 48), (px) => ((px - left.x - left.w) / left.w) * view, 1, this.pace);
    pane(right, Math.round(right.w / 48), (px) => this.count + ((px - right.x) / right.w) * view, this.gain, this.gain > 1 ? `放大 ${this.gain} 倍` : '');
    pane(inside, MAX_PLATES, (px) => (px - wall.x) / wall.w, 1, '');
  }

  /** 翻牌：上半先倒下來，再翻成新數字的下半 */
  private reel(g: G, b: Box, value: number, flip: number) {
    const digits = Math.max(4, String(value).length);
    const w = b.w / digits;
    const now = String(value).padStart(digits, '0');
    const old = String(Math.max(0, value - 1)).padStart(digits, '0');
    g.save();
    g.beginPath();
    g.roundRect(b.x, b.y, b.w, b.h, 4);
    g.clip();
    g.fillStyle = '#100f0b';
    g.fillRect(b.x, b.y, b.w, b.h);
    g.font = `700 ${Math.min(b.h * 0.84, w * 1.24)}px ${MONO}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const gap = clamp(b.w * 0.009, 1.5, 4);
    // 前面補的零暗一點，一眼就看到是幾
    const lead = digits - String(value).length;
    for (let i = 0; i < digits; i++) {
      const x = b.x + i * w;
      const mid = b.y + b.h / 2;
      const card = (text: string, clip: 'top' | 'bottom', squash = 1) => {
        g.save();
        g.translate(0, mid);
        g.scale(1, squash);
        g.beginPath();
        g.rect(x + gap, clip === 'top' ? -b.h / 2 + gap : 0.8, w - gap * 2, b.h / 2 - gap - 0.8);
        g.clip();
        g.fillStyle = clip === 'top' ? '#33322a' : '#28271f';
        g.fillRect(x, -b.h / 2, w, b.h);
        g.fillStyle = i < lead ? '#5b5748' : '#fbf3dc';
        g.fillText(text, x + w / 2, b.h * 0.03);
        g.restore();
      };
      const moving = !this.calm && flip < 1 && now[i] !== old[i];
      card(now[i], 'top');
      card(moving ? old[i] : now[i], 'bottom');
      if (moving) flip < 0.5 ? card(old[i], 'top', 1 - flip * 2) : card(now[i], 'bottom', flip * 2 - 1);
    }
    g.fillStyle = 'rgb(0 0 0 / .5)';
    g.fillRect(b.x, b.y, b.w, 4);
    g.restore();
  }
}
