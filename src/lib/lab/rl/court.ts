/** 接水果的球場：07 和 08 共用的畫法，和一步一步走的動畫 */
import { ease } from '@/lib/kit/juice';
import type { Rng } from '@/lib/kit/rng';
import { INK } from '../colors';
import type { Box, Ctx } from '../plot';
import { resetCatch, stepCatch, type Catch, type Eyes } from './catch';
import { penguin, type Pose } from './penguin';

/** 一場遊戲加上它的動畫：step 走一步，tick 讓畫面追上 */
export class Match {
  g: Catch;
  /** 畫面上的位置，介於兩步之間 */
  paddle: number;
  x: number;
  y: number;
  /** 剛落地：1 接到、−1 漏接，0 還在掉 */
  landed: 0 | 1 | -1 = 0;
  since = 0;
  got: boolean[] = [];
  private from: Catch;
  private to: Catch;
  private k = 1;

  constructor(readonly grid: number, private readonly rng: Rng) {
    this.g = resetCatch(grid, rng);
    this.from = this.to = { ...this.g };
    ({ paddle: this.paddle, x: this.x, y: this.y } = this.g);
  }

  /** 走一步。水果落地時 g 已經是下一顆，畫面會先把這一顆演完 */
  step(action: number): number {
    this.from = { ...this.g };
    const x = this.g.x;
    const reward = stepCatch(this.g, action, this.rng);
    this.to = reward ? { ...this.g, x, y: 0 } : { ...this.g };
    this.k = 0;
    this.landed = 0;
    if (reward) this.got.push(reward > 0);
    this.pending = reward;
    return reward;
  }
  private pending = 0;

  /** 這一步演完了沒 */
  get still() {
    return this.k >= 1;
  }

  tick(dt: number, span: number) {
    this.since += dt;
    if (this.k < 1) {
      this.k = Math.min(1, this.k + dt / span);
      const { from, to } = this;
      this.paddle = from.paddle + (to.paddle - from.paddle) * ease.outQuad(this.k);
      this.x = to.x;
      this.y = from.y + (to.y - from.y) * this.k;
      if (this.k === 1 && this.pending) {
        this.landed = this.pending as 1 | -1;
        this.since = 0;
      }
    }
  }

  /** 落地演完，換下一顆 */
  next() {
    this.landed = 0;
    this.from = this.to = { ...this.g };
    ({ paddle: this.paddle, x: this.x, y: this.y } = this.g);
  }

  get lean() {
    return this.k < 1 ? this.to.paddle - this.from.paddle : 0;
  }
}

export function apple(ctx: Ctx, x: number, y: number, r: number, color: string = INK.red) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 10, r / 10);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.bezierCurveTo(4, -11, 11, -8, 10, 0);
  ctx.bezierCurveTo(9, 8, 4, 11, 0, 8.6);
  ctx.bezierCurveTo(-4, 11, -9, 8, -10, 0);
  ctx.bezierCurveTo(-11, -8, -4, -11, 0, -6);
  ctx.fill();
  ctx.strokeStyle = INK.dim;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.quadraticCurveTo(0, -10, 2.6, -12);
  ctx.stroke();
  ctx.fillStyle = INK.green;
  ctx.beginPath();
  ctx.ellipse(5.4, -11.4, 4, 2, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface CourtOptions {
  /** 少了哪個數字，就把那個東西糊成所有可能的位置 */
  eyes?: Eyes;
  /** 關燈：什麼都不畫 */
  dark?: boolean;
  basket?: string;
  pose?: Pose;
  /** 臉慢慢轉過去 */
  turn?: number;
}

/** 翅膀舉高時，身體中間到翅膀尖是身高的幾倍 */
const WINGS = 0.56;

export function drawCourt(ctx: Ctx, [x0, y0, w, h]: Box, m: Match, { eyes, dark, basket = INK.dim, pose, turn = 0 }: CourtOptions = {}) {
  const n = m.grid;
  const floor = y0 + h - Math.max(8, h * 0.035);
  const size = Math.min((w / n) * 1.3, h * 0.27);
  // 翅膀舉起來比一格寬：兩邊留一點，站在最左、最右那一格才不會被切掉
  const side = Math.max(0, (size * WINGS - w / n / 2) / (1 - 1 / n));
  const cw = (w - side * 2) / n;
  const rim = floor - size * 1.17;
  const r = Math.min(cw * 0.27, h * 0.052);
  const top = y0 + r + 10;
  const rowH = (rim - r * 0.6 - top) / (n - 1);
  const px = (c: number) => x0 + side + (c + 0.5) * cw;
  const py = (row: number) => rim - r * 0.6 - row * rowH;

  ctx.fillStyle = INK.well;
  ctx.fillRect(x0, y0, w, h);
  if (dark) {
    ctx.strokeStyle = INK.faint;
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, w, h);
  ctx.clip();
  for (let c = 0; c < n; c += 2) {
    ctx.fillStyle = '#06303c';
    const [a, b] = [c ? px(c - 0.5) : x0, c < n - 1 ? px(c + 0.5) : x0 + w];
    ctx.fillRect(a, y0, b - a, h);
  }
  ctx.fillStyle = '#0f4a57';
  ctx.fillRect(x0, floor, w, y0 + h - floor);

  const all = Array.from({ length: n }, (_, i) => i);
  const see = eyes ?? { paddle: true, x: true, y: true };
  const homes = see.paddle ? [m.paddle] : all;
  const cols = see.x ? [m.x] : all;
  const rows = see.y ? [m.y] : all.slice(1);
  const missed = m.landed < 0;
  const caught = m.landed > 0;
  const lean = see.paddle ? m.lean : 0;

  for (const c of homes) {
    ctx.globalAlpha = see.paddle ? 1 : 0.34;
    const x = px(c);
    const hop = caught ? Math.abs(Math.sin(m.since * 10)) * size * 0.08 * Math.max(0, 1 - m.since * 2) : 0;
    penguin(ctx, x, floor - hop + 1, size, {
      wings: 1.62,
      turn,
      lean: lean * 0.1,
      steps: lean ? [m.y % 1 > 0.5 ? 1 : 0, m.y % 1 > 0.5 ? 0 : 1] : undefined,
      eyes: caught ? 'happy' : missed ? 'shut' : 'open',
      look: caught || missed ? 0 : 0.8,
      ...pose,
    });
    if (caught && see.x && see.y) apple(ctx, x, rim - hop - r * 0.2, r);
    // 頭上的籃子
    const bw = Math.min(cw * 0.42, size * 0.46);
    ctx.fillStyle = basket;
    ctx.beginPath();
    ctx.moveTo(x - bw, rim - hop);
    ctx.lineTo(x + bw, rim - hop);
    ctx.lineTo(x + bw * 0.72, rim - hop + size * 0.2);
    ctx.lineTo(x - bw * 0.72, rim - hop + size * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgb(0 33 43 / 0.35)';
    ctx.fillRect(x - bw * 0.88, rim - hop + size * 0.07, bw * 1.76, Math.max(1.5, size * 0.025));
  }
  ctx.globalAlpha = see.x && see.y ? 1 : see.x || see.y ? 0.42 : 0.3;
  if (missed) {
    if (see.x) {
      // 砸在地上
      ctx.fillStyle = INK.red;
      ctx.beginPath();
      ctx.ellipse(px(m.x), floor, r * 1.7, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const k of [-1, -0.4, 0.5, 1.1]) {
        ctx.beginPath();
        ctx.arc(px(m.x) + k * r * 2, floor - r * (0.6 + Math.abs(k) * 0.5) * Math.max(0.2, 1 - m.since * 2), r * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (!caught) for (const c of cols) for (const row of rows) apple(ctx, px(c), py(row), r);
  ctx.restore();
}
