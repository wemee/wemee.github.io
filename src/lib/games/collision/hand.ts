/** 第三站的手。一根手指只會是一種：按到球就是丟，按在空的地方橫著拖就長出一顆 */
import type { Point } from '../../kit/canvas';
import { clamp } from '../../kit/juice';
import { FASTEST, type Ball, type Material, type Table } from './BallsCore';
import { onSlide } from './slide';

export const MIN_R = 9;

export interface HandOptions {
  point(event: PointerEvent): Point;
  material(): Material;
  /** 抓到球或開始長一顆 */
  start(): void;
  made(ball: Ball): void;
}

export function startHand(canvas: HTMLElement, table: Table, { point, material, start, made }: HandOptions) {
  /** 正在拖出來的新球 */
  let growing: { x: number; y: number; r: number } | null = null;
  /** 球心該去的地方，和它離手指多遠：按在球邊邊也不會把球吸過來撞歪別人 */
  const aim = { x: 0, y: 0, offX: 0, offY: 0 };
  let trail: { x: number; y: number; at: number }[] = [];

  const under = (p: Point, event: PointerEvent) => table.at(p.x, p.y, event.pointerType === 'touch' ? 10 : 3);
  const aimAt = (p: Point) => {
    aim.x = p.x + aim.offX;
    aim.y = p.y + aim.offY;
  };
  const go = (ball: Ball, vx: number, vy: number) => {
    const slow = Math.min(1, FASTEST / (Math.hypot(vx, vy) || 1));
    ball.vx = vx * slow;
    ball.vy = vy * slow;
  };

  onSlide(canvas, {
    point,
    firm: (p) => !!under(p, p.event),
    start(p) {
      start();
      canvas.classList.add('holding');
      const ball = under(p, p.event);
      if (!ball) {
        growing = { x: p.x, y: p.y, r: 0 };
        return;
      }
      table.held = ball;
      ball.vx = ball.vy = 0;
      aim.offX = ball.x - p.x;
      aim.offY = ball.y - p.y;
      aimAt(p);
      trail = [{ x: p.x, y: p.y, at: p.event.timeStamp }];
    },
    move(p) {
      if (growing) {
        growing.r = Math.min(Math.hypot(p.x - growing.x, p.y - growing.y), Math.min(table.width, table.height) * 0.24);
        return;
      }
      aimAt(p);
      trail.push({ x: p.x, y: p.y, at: p.event.timeStamp });
      if (trail.length > 16) trail.shift();
    },
    end(p, cancelled) {
      canvas.classList.remove('holding');
      const { held } = table;
      if (held) {
        table.held = null;
        // 用手指最近 80 毫秒的平均。球是追著手跑的，手機一忙、最後一段晚到，球就已經慢下來了
        const now = p.event.timeStamp;
        const recent = trail.findIndex(({ at }) => now - at < 80);
        const from = recent < 0 ? null : trail[Math.max(0, Math.min(recent, trail.length - 2))];
        const seconds = from ? Math.max(now - from.at, 16) / 1000 : 1;
        const vx = from ? (p.x - from.x) / seconds : 0;
        const vy = from ? (p.y - from.y) / seconds : 0;
        // 手停住才放開，就是放下，不是丟
        if (cancelled || Math.hypot(vx, vy) < 40) go(held, 0, 0);
        else go(held, vx, vy);
      }
      if (!growing) return;
      const { x, y, r } = growing;
      growing = null;
      if (cancelled) return;
      // 只是點一下，也給一顆小的
      const size = Math.min(Math.max(r, 16), table.room(x, y) - 0.01);
      const ball = size >= MIN_R ? table.add(x, y, size, material()) : null;
      if (ball) made(ball);
    },
  });

  return {
    get growing() {
      return growing;
    },
    /** 每一步之前叫：球追著手走，但不會被拖出桌子 */
    follow(dt: number) {
      const { held } = table;
      if (!held) return;
      const x = clamp(aim.x, held.r, table.width - held.r);
      const y = clamp(aim.y, held.r, table.height - held.r);
      go(held, (x - held.x) / dt / 2, (y - held.y) / dt / 2);
    },
    /** 每一步之後叫：長到一半被別人擠過來就縮小 */
    fit() {
      if (growing) growing.r = Math.min(growing.r, table.room(growing.x, growing.y));
    },
  };
}
