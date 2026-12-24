/**
 * 頁角的翻頁動畫。它自己不會動：畫到第幾格由讀到哪裡決定，捲多少翻多少，往回捲就倒著翻。
 */
import { reducedMotion } from '@/lib/kit/juice';
import type { Doodle } from './doodles';
import { H, Pen, W } from './pen';

/** 大約捲這麼多像素翻一格 */
const PX_PER_FRAME = 22;

/** 印在紙上時四周多留一點，圈圈和星星跑出邊界才不會被一刀切掉；色塊上的版本要畫滿 */
const BLEED = 8;

interface Colors { ink: string; red: string; paper: string }

function board(canvas: HTMLCanvasElement, colors: () => Colors, bleed: number) {
  const g = canvas.getContext('2d')!;
  let last: [Doodle, number, number] | undefined;
  const paint = (doodle: Doodle, frame: number, variant: number) => {
    last = [doodle, frame, variant];
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (canvas.width !== Math.round(width * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const c = colors();
    const scale = Math.min(canvas.width / (W + bleed * 2), canvas.height / (H + bleed));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
    const pen = new Pen(g, c.ink, c.red, c.paper);
    pen.begin(frame);
    doodle.draw(pen, frame, variant);
  };
  const repaint = () => last && paint(...last);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);
  new ResizeObserver(repaint).observe(canvas);
  return paint;
}

/** 紙上的墨線：顏色跟著書頁走，深淺色切換時也對 */
const onPaper = (canvas: HTMLCanvasElement) => () => {
  const css = getComputedStyle(canvas);
  return { ink: css.getPropertyValue('--ink').trim(), red: css.getPropertyValue('--pen-red').trim(), paper: css.getPropertyValue('--paper').trim() };
};

/** 載入時就決定好的那張塗鴉 */
async function cast(slug: string): Promise<{ doodle: Doodle; variant: number }> {
  const { castOf } = await import('./doodles');
  return castOf(slug);
}

export interface Flip {
  /** 讀到哪裡（0–1）；length 是可以捲的總長，用來決定整篇翻幾輪 */
  show(progress: number, length: number): void;
  /** 用拇指從頭撥到尾 */
  riffle(): void;
}

export async function mountFlip(canvas: HTMLCanvasElement): Promise<Flip> {
  const { doodle, variant } = await cast(canvas.dataset.doodle!);
  const paint = board(canvas, onPaper(canvas), BLEED);
  const n = doodle.n(variant);
  const still = reducedMotion();
  let target = 0;
  let shown = 0;
  let play: { from: number; at: number } | undefined;
  let raf = 0;
  let before = 0;

  const wrap = (f: number, total: number) => (f >= total ? n - 1 : ((Math.floor(f) % n) + n) % n);
  let total = n;

  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    // 一秒最多 24 張，再快就不像翻頁而像影片了
    if (now - before < 40) return;
    before = now;
    if (play) {
      // 影格的時間可能比按下去那一刻還早一點點
      const f = Math.max(0, Math.floor((now - play.at) / 28));
      if (f < n) return paint(doodle, f, variant);
      play = undefined;
      shown = target;
      paint(doodle, wrap(target, total), variant);
      return stop();
    }
    const gap = target - shown;
    if (Math.abs(gap) < 0.5) {
      // 停在哪一張只看讀到哪裡，跟怎麼捲過來的無關
      shown = target;
      paint(doodle, wrap(target, total), variant);
      return stop();
    }
    // 跳章節時中間隔了幾百格，追得快一點，但還是看得到書頁刷過去
    shown += Math.sign(gap) * Math.min(Math.abs(gap), Math.max(1, Math.abs(gap) * 0.2));
    paint(doodle, wrap(Math.round(shown), total), variant);
  }
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const go = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };

  paint(doodle, 0, variant);
  return {
    show(progress, length) {
      const rounds = doodle.once ? 1 : Math.max(1, Math.round(length / PX_PER_FRAME / n));
      total = n * rounds;
      target = Math.min(progress, 1) * total;
      if (still) {
        // 減少動態：只在讀過一大段之後換一張，不逐格翻
        shown = Math.round(progress * 8) * (total / 8);
        paint(doodle, wrap(shown, total), variant);
      } else if (!play) go();
    },
    riffle() {
      play = { from: 0, at: performance.now() };
      go();
    },
  };
}

/** 自己一直演的版本：文末色塊、目錄的頁邊。離開畫面就停 */
export async function mountLoop(
  canvas: HTMLCanvasElement,
  { colors, fps = 14 }: { colors?: () => Colors; fps?: number } = {},
): Promise<{ play(slug: string): void; stop(): void }> {
  const paint = board(canvas, colors ?? onPaper(canvas), colors ? 0 : BLEED);
  let current: { doodle: Doodle; variant: number } | undefined;
  let start = 0;
  let raf = 0;
  let drawn = -1;
  let visible = false;
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (!current) return;
    const n = current.doodle.n(current.variant);
    // 演完在最後一格停一下再重來
    const f = Math.max(0, Math.min(Math.floor(((now - start) / 1000) * fps) % (n + fps), n - 1));
    if (f !== drawn) paint(current.doodle, (drawn = f), current.variant);
  };
  const run = () => {
    cancelAnimationFrame(raf);
    if (visible && current && !reducedMotion()) raf = requestAnimationFrame(tick);
  };
  new IntersectionObserver(([entry]) => {
    visible = entry!.isIntersecting;
    run();
  }).observe(canvas);
  return {
    async play(slug) {
      const next = await cast(slug);
      current = next;
      start = performance.now();
      drawn = -1;
      paint(next.doodle, reducedMotion() ? Math.floor(next.doodle.n(next.variant) * 0.6) : 0, next.variant);
      run();
    },
    stop() {
      current = undefined;
      cancelAnimationFrame(raf);
    },
  };
}
