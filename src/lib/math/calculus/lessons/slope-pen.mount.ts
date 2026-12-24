/** 第 1 課第二幕的接線：描斜率、填導數表 */
import { clamp, ease } from '@/lib/kit';
import { createPaper, num, sfx, type View } from '@/lib/math/paper';
import { SPECIMENS, Trace, drawPen, viewOf, type PenLook } from './slope-pen';

export function mountPen(stage: HTMLElement, table: HTMLElement, remark: HTMLElement) {
  const traces = SPECIMENS.map((s) => new Trace(s));
  const rows = [...table.querySelectorAll<HTMLButtonElement>('button')];
  let at = 0;
  const look: PenLook = { s: SPECIMENS[0], prev: SPECIMENS[0], k: 1, x: -1.1, trace: traces[0] };
  // 起點左邊那一小段先描好，一路往右推到底就算描完
  look.trace.mark(look.s.from, look.x);

  const paper = createPaper(stage, {
    label: '一條曲線，上面貼著一把會跟著傾斜的尺。推著它走，紅筆就把每一點的斜率記成高度',
    view: viewOf(look.s),
    pad: { top: 30, bottom: 30 },
    draw: (p) => drawPen(p, look),
  });

  const go = (x: number) => {
    x = clamp(x, look.s.from, look.s.to);
    if (look.s.id === 'abs' && Math.abs(x) < 0.05) x = 0;
    if (look.k === 1) look.trace.mark(look.x, x);
    look.x = x;
    if (look.k === 1 && !rows[at].dataset.done && look.trace.done > 0.95) finish();
    paper.redraw();
  };
  const finish = () => {
    look.trace.fill();
    rows[at].dataset.done = '';
    rows[at].querySelector('.ans')!.removeAttribute('aria-hidden');
    if (paper.touched) sfx.tick();
    remark.textContent = look.s.remark;
  };

  const tip = paper.grip({
    at: [look.x, look.s.at(look.x)],
    label: '曲線上的尺，左右推',
    lock: ([x]) => {
      const u = clamp(x, look.s.from, look.s.to);
      return [u, look.s.at(u)];
    },
    move: ([x]) => {
      go(x);
      tip.at = [look.x, look.s.at(look.x)];
    },
    say: ([x]) => `x 是 ${num(x)}，斜率 ${Number.isFinite(look.s.slope(x)) ? num(look.s.slope(x)) : '沒有'}`,
  });

  const pick = (i: number, by = true) => {
    if (by) paper.touch();
    rows.forEach((r, n) => r.setAttribute('aria-pressed', String(n === i)));
    remark.textContent = rows[i].dataset.done === undefined ? '' : SPECIMENS[i].remark;
    if (i === at) return;
    at = i;
    const [a, b] = [viewOf(look.s), viewOf(SPECIMENS[i])];
    Object.assign(look, { prev: look.s, s: SPECIMENS[i], trace: traces[i], k: 0 });
    const x0 = look.x;
    const x1 = look.s.from + (look.s.to - look.s.from) * 0.12;
    tip.show(false);
    sfx.flip();
    void paper.tween(650, (k) => {
      if (look.s !== SPECIMENS[i]) return;
      look.k = k;
      look.x = x0 + (x1 - x0) * k;
      const mix = (key: 'x' | 'y') => [0, 1].map((n) => a[key][n] + (b[key][n] - a[key][n]) * k) as [number, number];
      paper.look({ x: mix('x'), y: mix('y') } satisfies View);
      if (k < 1) return;
      tip.show(true);
      tip.put([x1, 0]);
      look.trace.mark(look.s.from, x1);
    }, { ease: ease.inOutCubic });
  };
  rows.forEach((r, i) => r.addEventListener('click', () => pick(i)));

  // 示範：慢慢描完第一條
  paper.attract((t) => {
    const k = 0.5 - 0.5 * Math.cos(Math.min(t / 7, 1) * Math.PI);
    go(look.s.from + (look.s.to - look.s.from) * (0.18 + 0.5 * k));
    tip.put([look.x, 0]);
  }, 5);
  return { paper, look, go, pick };
}
