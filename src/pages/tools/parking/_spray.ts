/** 噴漆：罐子沿著路徑走，漆一口一口疊上去。鐵板上留下噴到外面的，地上只有洞裡的那些 */
import { canvas as makeCanvas, type Ctx } from '@/lib/parking/art/letters';
import { puff } from '@/lib/parking/art/mist';
import type { Cell } from '@/lib/parking/layout';
import type { Plate } from './_plate';

const COLOR = '#f6f3ea';
/** 一整趟大約多久；地大就走久一點，不要快到看不清楚 */
const TRIP_MS = 950;
const FASTEST = 1.5;

export interface SprayOptions {
  wet: HTMLCanvasElement;
  /** 噴完該長的樣子，跟 wet 一樣大 */
  finished: HTMLCanvasElement;
  plate: Plate;
  can: HTMLElement;
  scale: number;
  cells: Cell[];
  signal: AbortSignal;
  /** 使用者自己拿著罐子的位置；沒拿著是 null */
  hand(): { x: number; y: number } | null;
}

/** 一行一行來回掃，每行多掃出去一點 */
function route(cells: Cell[]) {
  const lines: { x0: number; x1: number; y: number; r: number }[] = [];
  for (const c of cells) {
    const line = (lines[c.line] ??= { x0: c.x, x1: c.x, y: c.y + c.h / 2, r: c.h / 2 });
    line.x0 = Math.min(line.x0, c.x);
    line.x1 = Math.max(line.x1, c.x + c.w);
  }
  const radius = Math.max(26, Math.min(190, Math.max(...lines.map((l) => l.r)) * 0.86));
  const points: { x: number; y: number }[] = [];
  lines.forEach((l, i) => {
    // 高的字上下擺著噴，擺得夠密才噴得滿；矮的一刷就過
    const amp = l.r > 60 ? l.r * 0.5 : 0;
    const swings = amp ? Math.max(2, Math.round((l.x1 - l.x0) / (radius * 0.8))) : 1;
    const xs = Array.from({ length: swings + 1 }, (_, n) => l.x0 + ((l.x1 - l.x0) * n) / swings);
    if (i % 2) xs.reverse();
    xs.forEach((x, n) => points.push({ x, y: l.y + (n % 2 ? amp : -amp) }));
  });
  return { points, radius };
}

export async function spray({ wet, finished, plate, can, scale: k, cells, signal, hand }: SprayOptions) {
  const { points, radius } = route(cells);
  const mist = [1, 2, 3].map((seed) => puff(radius * k, COLOR, seed));
  const cover = makeCanvas(wet.width, wet.height);
  const c = cover.getContext('2d')! as Ctx;
  const w = wet.getContext('2d')! as Ctx;

  const lengths = points.map((p, i) => (i ? Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  const along = (d: number) => {
    for (let i = 1; i < points.length; i++) {
      if (d <= lengths[i]) { const t = d / (lengths[i] || 1); return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * t, y: points[i - 1].y + (points[i].y - points[i - 1].y) * t }; }
      d -= lengths[i];
    }
    return points[points.length - 1];
  };

  let count = 0;
  const hit = (p: { x: number; y: number }) => {
    const image = mist[count++ % mist.length];
    c.drawImage(image, p.x * k - image.width / 2, p.y * k - image.height / 2);
    plate.stain(image, p.x, p.y);
  };
  const show = (alpha = 1) => {
    w.globalCompositeOperation = 'copy';
    w.drawImage(cover, 0, 0);
    w.globalCompositeOperation = 'source-in';
    w.drawImage(finished, 0, 0);
    w.globalCompositeOperation = 'source-over';
    if (alpha < 1) { w.globalAlpha = 1 - alpha; w.drawImage(finished, 0, 0); w.globalAlpha = 1; }
  };
  const move = (p: { x: number; y: number }, lean: number) => { can.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${lean}deg)`; };

  const speed = Math.min(FASTEST, total / TRIP_MS);
  const gap = radius * 0.34;
  let gone = 0, since = 0;
  let last = points[0];
  let before = performance.now();
  can.dataset.on = '';
  while (gone < total && !signal.aborted) {
    const now = await new Promise<number>(requestAnimationFrame);
    const dt = Math.min(50, now - before);
    before = now;
    const held = hand();
    const from = last;
    // 自己噴的時候路線照走不停：手停在一個地方，其他字還是會被補完
    if (!held) gone += speed * dt;
    const to = held ?? along(gone);
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    since += far + (held ? dt * 0.12 : 0);
    const stamps = Math.min(14, Math.floor(since / gap));
    for (let i = 1; i <= stamps; i++) hit({ x: from.x + ((to.x - from.x) * i) / stamps, y: from.y + ((to.y - from.y) * i) / stamps });
    since -= stamps * gap;
    last = to;
    move(to, Math.max(-16, Math.min(16, (to.x - from.x) * 0.9)));
    show();
  }
  delete can.dataset.on;
  if (signal.aborted) return;
  // 噴不到的角落補滿
  const start = performance.now();
  for (let t = 0; t < 1 && !signal.aborted; ) { t = Math.min(1, ((await new Promise<number>(requestAnimationFrame)) - start) / 120); show(1 - t * 0.999); }
  w.globalCompositeOperation = 'copy';
  w.drawImage(finished, 0, 0);
  w.globalCompositeOperation = 'source-over';
}
