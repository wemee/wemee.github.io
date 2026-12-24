/** 第 4 課第二幕：帳篷每天往前搬一點，一條線穿過所有的腳印，紅色正方形塞進最小的框 */
import { clamp, damp, debug, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, reveal, sfx, type Pt } from '@/lib/math/paper';
import { fit, height, mean, miss, squares, type Line } from './mle';
import { drawFoot } from './mleArt';
import { tight } from './mleView';

const START: [number, number][] = [[1, 1.7], [2.25, 3.1], [3.5, 2.35], [4.75, 4.1], [6, 3.5], [7.25, 5.75], [8.5, 5.05], [9.75, 6.6]];
/** 線的兩個把手在哪兩天 */
const ENDS = [0.35, 10.6] as const;
const TOP = 7.9;

export function mountLine(): void {
  const solve = document.querySelector<HTMLButtonElement>('#fit-solve')!;
  const tidy = document.querySelector<HTMLButtonElement>('#fit-home')!;
  const dots = START.map((d) => [...d] as [number, number]);
  let line: Line = { a: 6.4, b: -0.35 };
  /** 找到以後，手不在線上，線就自己待在最好的地方 */
  let glued = false;
  let found = false;
  let snug = 0;

  const paper = createPaper('#line', {
    grid: 'dots',
    // 手機的紙比較高：大正方形放到腳印下面，總面積寫在最上面空出來的那一條
    view: ({ w }) => ({ x: [0, 12.1], y: w < 600 ? [-6.2, 9.1] : [-1.55, 8] }),
    pad: { top: 14, bottom: 16, left: 14, right: 18 },
    label: '八天的腳印散在紙上，一條線穿過去。每個腳印到線的距離長出一個紅色正方形，右下角把它們合成一個大的',
    draw,
  });
  const small = () => tight(paper.w, paper.h);
  /** 大正方形靠著這個角。手機的紙比較高，放到腳印下面去 */
  /** 手機底下那排按鈕佔掉 55px，框底下還要寫一行字 */
  const corner = (): Pt => [12, paper.w < 600 ? Math.max(paper.inv([0, paper.h - 82])[1], -4.5) : -0.95];
  const on = (x: number) => line.a + line.b * x;
  const through = (y0: number, y1: number): Line => {
    const b = (y1 - y0) / (ENDS[1] - ENDS[0]);
    return { a: y0 - b * ENDS[0], b };
  };
  const total = () => squares(dots, line);
  const least = () => squares(dots, fit(dots));

  let was = total();
  const ends = ENDS.map((x, i) =>
    paper.grip({
      at: [x, on(x)],
      label: i ? '線的右端' : '線的左端',
      part: 'line',
      lock: ([, y]) => [x, clamp(y, 0, TOP)],
      move: ([, y]) => {
        glued = false;
        line = i ? through(on(ENDS[0]), y) : through(y, on(ENDS[1]));
      },
      start: () => (was = total()),
      end: () => {
        // 差一點點就幫忙塞好，手機的手指粗，放寬一點。變小了才吸進去，用方向鍵往外走的時候才離得開
        const now = total();
        if (now < least() * (small() ? 1.3 : 1.1) && now <= was) land();
        was = now;
      },
      say: () => `大正方形面積 ${num(total(), 1)}`,
    }),
  );

  /** 塞得進虛線框了 */
  function land(): void {
    glued = true;
    sound.thud({ freq: 110, gain: 0.5 });
    sfx.snap();
    snug = 1;
    if (!found) {
      found = true;
      prints.forEach((p) => p.show(true));
    }
    reveal('fit');
  }

  const prints = dots.map(([x], i) =>
    paper.grip({
      at: dots[i],
      label: `第 ${i + 1} 天的腳印`,
      part: 'foot',
      step: 0.2,
      lock: ([, y]) => [x, clamp(y, 0.1, TOP)],
      move: ([, y]) => {
        dots[i][1] = y;
        glued = true;
        tidy.hidden = false;
        if (Math.abs(y - START[i][1]) > 2) reveal('pull');
      },
      say: ([, y]) => `在 ${num(y, 1)} 步`,
    }),
  );
  for (const p of prints) p.show(false);

  solve.addEventListener('click', () => {
    paper.touch();
    land();
  });
  tidy.addEventListener('click', () => {
    paper.touch();
    tidy.hidden = true;
    sfx.scratch(1);
    const from = dots.map((d) => d[1]);
    void paper.tween(450, (k) => dots.forEach((d, i) => prints[i].put([d[0], (d[1] = from[i] + (START[i][1] - from[i]) * k)])));
  });

  let last = total();
  paper.play((dt) => {
    snug = Math.max(snug - dt / 0.35, 0);
    if (glued && !ends.some((e) => e.held)) {
      const to = fit(dots);
      const k = (a: number, b: number) => (reducedMotion() || Math.abs(a - b) < 0.002 ? b : damp(a, b, 13, dt));
      line = through(k(on(ENDS[0]), to.a + to.b * ENDS[0]), k(on(ENDS[1]), to.a + to.b * ENDS[1]));
    }
    ends.forEach((e, i) => !e.held && e.put([ENDS[i], on(ENDS[i])]));
    // 越大塊聲音越低
    const now = total();
    if (paper.touched && Math.abs(Math.sqrt(now) - Math.sqrt(last)) > 0.22) {
      last = now;
      sound.tone({ freq: 760 / (1 + Math.sqrt(now) * 0.55), type: 'triangle', attack: 0.004, release: 0.09, gain: 0.07, id: 'area', gap: 60 });
    }
  });

  /* -------------------------------------------- 畫 */

  function draw(): void {
    const s = small();
    // 每一天的帳篷，側躺著畫：柱子插在線上
    const wide = Math.sqrt(least() / dots.length);
    const { g } = paper;
    for (const [x] of dots) {
      const y = on(x);
      const side: Pt[] = Array.from({ length: 25 }, (_, i) => {
        const v = y + (i / 12 - 1) * 2.9 * wide;
        return paper.px([x + height('round', v, { at: y, width: wide }) * 1.25 * wide, v]);
      });
      g.save();
      g.fillStyle = 'rgba(159, 185, 222, .34)';
      g.beginPath();
      side.forEach((q) => g.lineTo(...q));
      g.fill();
      g.restore();
      paper.ink(side, { pen: 'print', width: 1.3, seed: 5 });
      paper.line([x, y - 2.9 * wide], [x, y + 2.9 * wide], { pen: 'print', width: 1, alpha: 0.6 });
    }

    drawBig(s);

    dots.forEach((d, i) => {
      const r = miss(d, line);
      // 往線的外側長，才不會蓋住線
      const dir = r * line.b > 0 ? -1 : 1;
      const [x, y] = d;
      const l = Math.abs(r);
      if (l > 0.02) paper.poly([[x, y], [x, y - r], [x + dir * l, y - r], [x + dir * l, y]], { part: 'squares', fill: 'red', pen: 'red', width: s ? 1.8 : 2.4, seed: 20 + i * 5 });
    });

    paper.line([-1, on(-1)], [12.1, on(12.1)], { part: 'line', width: s ? 3.4 : 4.6, seed: 3 });
    for (const [i, x] of ENDS.entries()) paper.dot([x, on(x)], { r: s ? 6 : 8, seed: i });
    dots.forEach(([x, y], i) => drawFoot(paper, x, y, { left: i % 2 === 1, size: s ? 9 : 13 }));

    if (found && glued) {
      const c: Pt = [mean(dots.map((d) => d[0])), mean(dots.map((d) => d[1]))];
      paper.circle(c, (s ? 9 : 13) / paper.ux, { pen: 'red', width: 2.6, seed: 8, part: 'mean' });
      paper.text('平均', c, { pen: 'red', size: s ? 16 : 21, dy: s ? -26 : -40, align: 'center', part: 'mean' });
    }
  }

  /** 全部的小正方形倒進一個大的。一條一條，每條的面積就是那一塊 */
  function drawBig(s: boolean): void {
    const side = Math.sqrt(total());
    const min = Math.sqrt(least());
    const [cx, cy] = corner();
    const fits = glued && Math.abs(side - min) < 0.02;
    paper.poly([[cx - side, cy], [cx, cy], [cx, cy + side], [cx - side, cy + side]], { part: 'squares', fill: 'rgba(226, 50, 31, .5)', pen: 'red', width: s ? 2.2 : 3, seed: 90 });
    let y = cy;
    dots.forEach((d, i) => {
      y += miss(d, line) ** 2 / side;
      if (i < dots.length - 1) paper.line([cx - side, y], [cx, y], { pen: 'red', width: 1.2, seed: 100 + i, alpha: 0.5 });
    });
    const grow = min + snug * 0.16;
    paper.poly([[cx - grow, cy], [cx, cy], [cx, cy + grow], [cx - grow, cy + grow]], { pen: 'ink', width: s ? 2.2 : 3, dash: fits ? undefined : [8, 6], seed: 120 });
    const size = s ? 19 : 28;
    // 手機的大正方形上面全是腳印和線，數字改寫在最上面的角落：直拿靠左，橫拿靠右（左邊可能是紙邊）
    const upright = paper.w < 600;
    if (s) paper.text(`總面積 ${total().toFixed(1)}`, paper.inv([upright ? 14 : paper.w - 14, 24]), { pen: 'red', size: 26, align: upright ? 'left' : 'right', part: 'squares' });
    else paper.text(total().toFixed(1), [cx - side, cy + side], { pen: 'red', size: 42, dx: 2, dy: -26, part: 'squares' });
    paper.text(fits ? '塞進去了' : '把紅的塞進虛線框', [cx, cy], { pen: fits ? 'red' : 'ink', size, dy: s ? 13 : 19, align: 'right' });
  }

  paper.attract((t) => {
    line = through(4.6 + 2 * Math.sin(t * 0.7 + 0.6), 3.6 + 2 * Math.sin(t * 0.52 + 3.4));
  }, 0.4);

  debug(Object.assign((window.__work as object) ?? {}, { line: { paper, solve: () => solve.click(), state: () => ({ line, best: fit(dots), total: total(), least: least(), found }), move: (i: number, y: number) => { dots[i][1] = y; prints[i].put([0, y]); glued = true; } } }));
}
