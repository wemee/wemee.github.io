/** 多人接力這一課的畫：頻道那條時間帶、撞在一起的紅色、天黑之後一盞一盞的燈。都是純畫圖。 */
import { clamp, ease } from '@/lib/kit/juice';
import type { Shout } from '../MeshSim';
import { halo, INK, MAP_FONT } from '../map/basemap';
import { SIGNAL } from '../map/waves';

const PAPER = '#fffaf0';
const RED = '#c22a1f';

/**
 * 同時開口的人疊在一起：第幾層、那一堆總共幾層。沒有人搶的時候就是一層，佔滿整條
 */
export function lanes(shouts: Pick<Shout, 'start' | 'end'>[]): { at: number; of: number }[] {
  const out = shouts.map(() => ({ at: 0, of: 1 }));
  const order = shouts.map((_, i) => i).sort((a, b) => shouts[a].start - shouts[b].start);
  let pile: number[] = [];
  let until = -Infinity;
  let free: number[] = [];
  const close = () => pile.forEach((i) => (out[i].of = free.length));
  for (const i of order) {
    const { start, end } = shouts[i];
    if (start >= until) {
      close();
      [pile, free, until] = [[], [], -Infinity];
    }
    let k = free.findIndex((t) => t <= start);
    if (k < 0) k = free.push(0) - 1;
    free[k] = end;
    out[i].at = k;
    pile.push(i);
    until = Math.max(until, end);
  }
  close();
  return out;
}

export interface Tape {
  shouts: Shout[];
  /** 山下那個人聽到的時間，毫秒；沒聽到是 Infinity */
  arrived: number;
  /** 播到哪，毫秒 */
  now: number;
  /** 整條多長，毫秒 */
  span: number;
}

/** 一條時間帶：橘色是有人聽懂的，紅色是被撞掉的，高度照人數分 */
export function drawTape(ctx: CanvasRenderingContext2D, width: number, height: number, { shouts, arrived, now, span }: Tape): void {
  ctx.fillStyle = '#e9e0c6';
  ctx.fillRect(0, 0, width, height);
  const x = (ms: number) => (ms / span) * width;
  ctx.fillStyle = 'rgba(34, 41, 42, 0.16)';
  for (let s = 1000; s < span; s += 1000) ctx.fillRect(Math.round(x(s)), 0, 1, height);
  const lane = lanes(shouts);
  shouts.forEach((s, i) => {
    if (s.start > now) return;
    const x0 = x(s.start);
    const w = Math.max(1, x(Math.min(now, s.end)) - x0 - 1);
    const tall = height / lane[i].of;
    const y0 = lane[i].at * tall;
    const h = tall - (lane[i].of > 1 ? 0.8 : 0);
    const bad = s.end <= now ? s.lost.length / Math.max(1, s.lost.length + s.heard.length) : 0;
    ctx.fillStyle = SIGNAL;
    ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = RED;
    ctx.fillRect(x0, y0, w, h * bad);
  });
  if (arrived <= now) {
    const at = x(arrived);
    ctx.fillStyle = INK;
    ctx.fillRect(at - 1, 0, 2, height);
    ctx.beginPath();
    ctx.moveTo(at, 0);
    ctx.lineTo(at + 11, 5.5);
    ctx.lineTo(at, 11);
    ctx.fill();
  } else if (now > 0 && now < span && shouts.some((s) => s.end > now)) {
    ctx.fillStyle = INK;
    ctx.fillRect(x(now) - 0.75, 0, 1.5, height);
  }
}

/** 腳下的圓牌：拿到訊息的是橘的，閉嘴的是灰的 */
export function drawStand(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, state: 'none' | 'has' | 'hush', since: number): void {
  const pop = state === 'none' ? 1 : 1 + 0.7 * Math.exp(-since * 7) * Math.cos(since * 16);
  ctx.beginPath();
  ctx.ellipse(x, y, r * pop, r * 0.62 * pop, 0, 0, Math.PI * 2);
  ctx.fillStyle = state === 'has' ? SIGNAL : state === 'hush' ? '#8a8d80' : PAPER;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

/** 等著被點：一圈黃的往外擴 */
export function drawInvite(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number): void {
  for (const k of [0, 0.5]) {
    const t = (time * 0.8 + k) % 1;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (1 + t * 1.5), r * 0.62 * (1 + t * 1.5), 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 198, 26, ${(1 - t).toFixed(2)})`;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
}

/** 兩個人同時講，中間的人什麼都沒聽到 */
export function drawCrash(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, age: number): void {
  const t = clamp(age / 0.75, 0, 1);
  if (t >= 1) return;
  const r = size * (0.55 + 0.75 * ease.outExpo(t));
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1 - t) * 2);
  ctx.translate(x, y);
  ctx.rotate(x * 0.7 + t * 0.3);
  ctx.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const d = r * (i % 2 ? 0.62 : 1 + 0.16 * Math.sin(i * 5 + x));
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = Math.max(2, r * 0.17);
  ctx.lineCap = 'round';
  const k = r * 0.27;
  ctx.beginPath();
  ctx.moveTo(-k, -k);
  ctx.lineTo(k, k);
  ctx.moveTo(k, -k);
  ctx.lineTo(-k, k);
  ctx.stroke();
  ctx.restore();
}

/** 頭上冒出來的一個字 */
export function drawPuff(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, age: number): void {
  const t = clamp(age / 1.1, 0, 1);
  if (t >= 1) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1 - t) * 2.5);
  ctx.font = `17px ${MAP_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  halo(ctx, text, x, y - 9 * ease.outCubic(t), INK, PAPER, 5);
  ctx.restore();
}

/** 訊息走過的路：紙色的邊、橘色的線，grown 是長到幾成 */
export function drawPath(ctx: CanvasRenderingContext2D, points: { x: number; y: number }[], grown: number, width: number, flow = 0): void {
  if (points.length < 2 || grown <= 0) return;
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = lengths.reduce((a, b) => a + b, 0) * Math.min(1, grown);
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 0; i < lengths.length && left > 0; i++) {
    const f = Math.min(1, left / Math.max(lengths[i], 1e-6));
    ctx.lineTo(points[i].x + (points[i + 1].x - points[i].x) * f, points[i].y + (points[i + 1].y - points[i].y) * f);
    left -= lengths[i];
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = width + 4;
  ctx.stroke();
  ctx.strokeStyle = SIGNAL;
  ctx.lineWidth = width;
  ctx.stroke();
  if (flow) {
    ctx.save();
    ctx.setLineDash([3, 15]);
    ctx.lineDashOffset = -flow;
    ctx.strokeStyle = '#ffe2c4';
    ctx.lineWidth = Math.max(1.6, width * 0.4);
    ctx.stroke();
    ctx.restore();
  }
}

/** 夜裡的一盞燈。glow 0～1 */
export function drawLamp(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, glow: number): void {
  if (glow <= 0) return;
  const r = size * (1.6 + glow * 2.4);
  const light = ctx.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, `rgba(255, 226, 150, ${0.95 * glow})`);
  light.addColorStop(0.22, `rgba(255, 196, 92, ${0.55 * glow})`);
  light.addColorStop(1, 'rgba(255, 170, 60, 0)');
  ctx.fillStyle = light;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.beginPath();
  ctx.arc(x, y, size * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255, 250, 232, ${glow})`;
  ctx.fill();
}

export { INK, PAPER, RED };
