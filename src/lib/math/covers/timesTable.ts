/**
 * 封底的九九乘法表。滑過 6×4，就鋪出 6 乘 4 的長方形；答案一樣的格子一起圈起來，
 * 它們的角都落在同一條曲線（長 × 寬 ＝ 24）上。
 */
import { clamp, fitCanvas, reducedMotion } from '@/lib/kit';
import { brush } from '../paper/pen';
import { tap } from '../paper/sounds';
import type { Pt } from '../paper/pen';

/** 1～9 裡乘起來是 n 的所有寫法 */
export function pairs(n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let a = 1; a <= 9; a++) if (n % a === 0 && n / a <= 9) out.push([a, n / a]);
  return out;
}

export function sentence(a: number, b: number): string {
  const n = a * b;
  const others = pairs(n).filter(([x, y]) => !(x === a && y === b) && !(x === b && y === a));
  const swap = a === b ? '' : `，換個方向鋪也一樣`;
  const more = others.length ? `${n} 還躲在 ${others.map(([x, y]) => `${x}×${y}`).join('、')}。` : '';
  return `長 ${a}、寬 ${b}，要鋪 ${n} 格${swap}。${more}`;
}

export function mountTable(box: HTMLElement, say: HTMLElement): void {
  const cells = [...box.querySelectorAll<HTMLElement>('[data-n]')];

  const view = fitCanvas(box.querySelector<HTMLElement>('.tt-ink')!, { onResize: () => draw() });
  const { ctx: g } = view;
  let at: [number, number] = [6, 4];

  function draw(): void {
    view.clear();
    const u = view.width / 9;
    const [a, b] = at;
    const n = a * b;
    g.fillStyle = '#ffc61a';
    g.globalCompositeOperation = 'source-over';
    g.fillRect(0, 0, a * u, b * u);
    // 長 × 寬 ＝ n 的曲線，剛好穿過每一個圈起來的格子的右下角
    const curve: Pt[] = [];
    for (let x = n / 9.4; x <= 9.4; x += 0.12) curve.push([x * u, (n / x) * u]);
    if (curve.length > 2) brush(g, curve, 'ink', { width: 2.4, seed: 4, dash: [9, 6] });
    for (const [x, y] of pairs(n)) {
      const c: Pt = [(x - 0.5) * u, (y - 0.5) * u];
      const r = u * 0.4;
      brush(g, Array.from({ length: 26 }, (_, i): Pt => {
        const t = -1.2 + (i / 25) * 6.75;
        return [c[0] + Math.cos(t) * r * (1.04 - i * 0.003), c[1] + Math.sin(t) * r * 0.94];
      }), 'red', { width: 2.8, seed: x * 9 });
    }
  }
  const pick = (a: number, b: number) => {
    a = clamp(a, 1, 9);
    b = clamp(b, 1, 9);
    if (a === at[0] && b === at[1] && say.textContent) return;
    at = [a, b];
    for (const el of cells) el.classList.toggle('on', Number(el.dataset.n) === a * b);
    say.textContent = sentence(a, b);
    draw();
  };
  pick(...at);

  // 沒人碰的時候，自己挑幾個有好幾種鋪法的
  const show: [number, number][] = [[6, 4], [3, 4], [9, 4], [2, 9], [8, 3], [6, 2], [4, 4]];
  let i = 0;
  const timer = reducedMotion() ? 0 : setInterval(() => !document.hidden && pick(...show[++i % show.length]), 2600);
  const mine = () => clearInterval(timer);

  const from = (e: PointerEvent) => {
    const r = box.querySelector('.tt-ink')!.getBoundingClientRect();
    mine();
    pick(Math.floor(((e.clientX - r.left) / r.width) * 9) + 1, Math.floor(((e.clientY - r.top) / r.height) * 9) + 1);
  };
  box.addEventListener('pointermove', (e) => (e.pointerType === 'mouse' || e.buttons) && from(e));
  box.addEventListener('pointerdown', (e) => {
    tap();
    from(e);
  });
  box.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    mine();
    pick(at[0] + d[0], at[1] + d[1]);
  });
}
