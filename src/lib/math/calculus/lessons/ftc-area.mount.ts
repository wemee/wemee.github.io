/** 第 4 課第二幕的接線：拖 a、b 兩個夾子，或把下面整條線上下搬 */
import { clamp, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, reveal, type Pt } from '@/lib/math/paper';
import { PAIRS, swept } from './ftc-area';
import { drawArea, drawClip, frameOf, levelY, xOf, type AreaLook, type Frame } from './ftc-area.draw';

export function mountArea(stage: HTMLElement, list: HTMLElement, remark: HTMLElement) {
  const tickets = [...list.querySelectorAll<HTMLButtonElement>('button')];
  const look: AreaLook = { pair: PAIRS[0], a: PAIRS[0].a, b: PAIRS[0].b, c: 0 };
  let r: Frame;
  const paper = createPaper(stage, {
    label: '上面是函數 f，a 和 b 之間塗了顏色；下面是它的反導數 F，右邊的紅線量出 F(b) 和 F(a) 差多少',
    view: ({ w, h }) => ({ x: [0, w], y: [-h, 0], free: true }),
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    draw(p) {
      r = frameOf(p.w, p.h, p.covered, look.pair);
      drawArea(p, r, look);
      const end = look.pair.x[1];
      const spots: Pt[] = [[xOf(r, look.a), r.rail], [xOf(r, look.b), r.rail], [xOf(r, end), levelY(r, look.pair.F(end) + look.c)]];
      grips.forEach((g, i) => {
        g.at = p.inv(spots[i]);
        drawClip(p, spots[i], ['a', 'b', 'C'][i], r.small);
      });
    },
  });

  let beep = 0;
  /** 塗越多，音越高 */
  const hum = () => {
    const v = swept(look.pair, look.a, look.b);
    const step = Math.round(v * 6);
    if (step !== beep) sound.pluck(330 * 2 ** (clamp(v, -3, 5) / 4), { gain: 0.14, release: 0.35, gap: 45, id: 'sweep' });
    beep = step;
  };
  const clip = (key: 'a' | 'b') => paper.grip({
    at: [0, 0],
    label: key === 'a' ? '夾子 a，從哪裡開始' : '夾子 b，到哪裡為止',
    part: key === 'a' ? 'Fa' : 'Fb',
    step: 8,
    move(at) {
      const [lo, hi] = look.pair.x;
      let x = clamp((paper.px(at)[0] - r.ox) / r.sx, lo, hi);
      // 靠近整數（或原本的好位置）就吸過去，答案才是漂亮的數字
      for (const nice of [0, look.pair.a, look.pair.b, 2 * Math.PI, Math.PI, 1, -1, 2]) if (Math.abs(nice - x) * r.sx < 7 && nice >= lo && nice <= hi) x = nice;
      look[key] = x;
      hum();
    },
    end: () => {
      reveal('twice');
      if (look.b < look.a - 0.05) reveal('back');
    },
    say: () => `${key} 在 ${num(look[key])}，塗掉的是 ${num(swept(look.pair, look.a, look.b))}`,
  });
  const lift = paper.grip({
    at: [0, 0],
    label: '下面整條線，上下搬',
    part: 'C',
    step: 8,
    move(at) {
      const end = look.pair.x[1];
      look.c = clamp((r.low + at[1]) / r.sy - look.pair.F(end), -r.play, r.play);
      if (Math.abs(look.c) < 0.03) look.c = 0;
    },
    end: () => reveal('plus'),
    say: () => `往上搬了 ${num(look.c)}，兩次水位的差還是 ${num(swept(look.pair, look.a, look.b))}`,
  });
  const grips = [clip('a'), clip('b'), lift];
  grips.forEach((g) => g.el.classList.add('bare'));

  function pick(i: number, quiet = false): void {
    look.pair = PAIRS[i];
    const { a, b } = PAIRS[i];
    look.c = 0;
    look.a = a;
    tickets.forEach((t, j) => t.setAttribute('aria-pressed', String(i === j)));
    if (!quiet) {
      tickets[i].dataset.done = '';
      remark.textContent = PAIRS[i].remark;
    }
    void paper.tween(quiet ? 0 : 700, (k) => {
      look.b = a + (b - a) * k;
      if (!quiet) hum();
    });
  }
  tickets.forEach((t, i) => t.addEventListener('click', () => {
    paper.touch();
    pick(i);
  }));
  pick(0, true);
  if (!reducedMotion()) paper.attract((t) => {
    const { a, b } = PAIRS[0];
    look.b = a + (b - a) * (0.5 - 0.5 * Math.cos(t * 1.1));
    look.c = 0.35 * r?.play * Math.sin(t * 0.45);
  });
  paper.onTouch(() => (tickets[0].dataset.done = ''));

  return { look, paper, pick };
}
