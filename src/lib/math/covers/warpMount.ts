import { read } from '@/lib/kit';
import { createPaper, num, sfx, type Grip, type Paper } from '../paper';
import type { Pt } from '../paper/pen';
import { TALL, det, drawBook, snapArea, springStep, stateOf, type State, type Tip } from './warp';

const HOME: [Pt, Pt] = [[1, 0], [0, 1]];
/** 沒人碰的時候自己拉：哪一枝、拉到哪 */
const PULLS: [0 | 1, Pt][] = [[1, [0.62, 0.86]], [0, [0.86, 0.42]], [0, [-0.62, 0.16]], [1, [0.94, 0.3]]];
const SAY: Record<State, (d: number) => string> = {
  rest: () => '抓一個黃點，拉。',
  same: () => '歪成這樣，面積居然一樣。',
  bigger: (d) => `變大了，面積是原來的 ${num(d)} 倍。`,
  smaller: (d) => `變小了，面積剩 ${num(d)} 倍。`,
  flipped: () => '翻過去了。面積是負的，意思是你看到背面。',
  flat: () => '壓成一條線了，面積是 0。真的矩陣到這一步就救不回來，這本有裝橡皮筋。',
};

export function mountWarp(stage: HTMLElement, panel: HTMLElement): Paper {
  const tips: [Tip, Tip] = [{ at: HOME[0], v: [0, 0] }, { at: HOME[1], v: [0, 0] }];
  const out = (name: string) => panel.querySelector<HTMLElement>(`[data-out="${name}"]`)!;
  const cells = ['a', 'b', 'c', 'd'].map(out);
  const [area, say] = [out('det'), out('say')];
  const name = () => read<{ name?: string }>('wemee:math:cover', {}).name ?? '';
  const styles = getComputedStyle(stage);
  const look = { ink: styles.getPropertyValue('--cover').trim(), stock: styles.getPropertyValue('--stock').trim(), mark: styles.getPropertyValue('--mark').trim(), name: name() };

  const paper = createPaper(stage, {
    view: ({ w }) => (w < 860 ? { x: [-0.2, 1.2], y: [-0.08, TALL + 0.1] } : { x: [-0.3, 1.3], y: [-0.13, TALL + 0.12] }),
    pad: { top: 8, right: 20, bottom: 14, left: 20 },
    label: '一本線性代數作業簿，寬邊掛在綠箭頭上、高邊掛在紅箭頭上。拉動任何一枝箭頭，整本簿子跟著變形',
    draw(p) {
      const [i, j] = [tips[0].at, tips[1].at];
      drawBook(p, i, j, look);
      // 簿子不透明，墊在畫布底下的黃點會被它蓋掉，所以在這裡畫
      [i, j].forEach((at, n) => p.dot(at, { color: look.mark, r: grips[n].held ? 24 : 17, seed: 2 + n }));
      p.arrow([0, 0], i, { pen: 'green', width: 7, head: 24, wobble: 0.6, part: 'i' });
      p.arrow([0, 0], j, { pen: 'red', width: 7, head: 24, wobble: 0.6, part: 'j' });
      p.dot([0, 0], { r: 7 });
    },
  });

  let last: State | '' = '';
  const write = () => {
    const [i, j] = [tips[0].at, tips[1].at];
    [i[0], j[0], i[1], j[1]].forEach((v, n) => (cells[n].textContent = num(v)));
    const d = det(i, j);
    const s = stateOf(i, j);
    area.textContent = num(d);
    say.textContent = SAY[s](d);
    if (s !== last && last && paper.touched && (s === 'flat' || s === 'flipped')) sfx.snap();
    last = s;
  };

  let stop: (() => void) | null = null;
  const spring = () => {
    stop?.();
    stop = paper.play((dt) => {
      let moving = false;
      tips.forEach((tip, k) => {
        if (grips[k].held) return;
        springStep(tip, HOME[k], dt);
        grips[k].at = tip.at;
        if (Math.hypot(tip.at[0] - HOME[k][0], tip.at[1] - HOME[k][1]) + Math.hypot(...tip.v) * 0.05 > 0.002) moving = true;
        else [tip.at, tip.v] = [HOME[k], [0, 0]];
      });
      write();
      return moving;
    });
  };

  const grips = ([0, 1] as const).map((n): Grip => {
    let byHand = false;
    const grip = paper.grip({
      at: HOME[n],
      label: n ? '紅箭頭的尖端，拉高邊' : '綠箭頭的尖端，拉寬邊',
      part: n ? 'j' : 'i',
      step: 0.05,
      lock: ([x, y]) => snapArea(n, [Math.min(Math.max(x, -1.5), 1.7), Math.min(Math.max(y, -1.2), 1.7)], tips[1 - n].at),
      start: () => (byHand = true),
      move: (at) => {
        tips[n].at = at;
        tips[n].v = [0, 0];
        write();
      },
      end: () => {
        // 方向鍵移的先留著，讓人慢慢調；離開那個點才彈回去
        if (byHand) {
          sfx.tap();
          spring();
        }
        byHand = false;
      },
    });
    grip.el.addEventListener('blur', () => !grip.held && spring());
    return grip;
  });

  write();
  let t0 = 0;
  paper.attract((t) => {
    const dt = t - t0;
    t0 = t;
    const phase = t % 3.4;
    const [n, to] = PULLS[Math.floor(t / 3.4) % PULLS.length];
    if (phase < 1) {
      const k = phase * phase * (3 - 2 * phase);
      tips[n].at = [HOME[n][0] + (to[0] - HOME[n][0]) * k, HOME[n][1] + (to[1] - HOME[n][1]) * k];
      tips[n].v = [0, 0];
    } else if (phase > 1.7) springStep(tips[n], HOME[n], dt);
    // 上一枝還沒停穩就換下一枝，另一枝也要繼續彈完
    springStep(tips[1 - n], HOME[1 - n], dt);
    tips.forEach((tip, k) => (grips[k].at = tip.at));
    write();
  }, 0);
  // 示範演到一半被打斷：沒被抓住的那枝自己彈回去
  paper.onTouch(spring);

  document.addEventListener('input', (e) => {
    if (!(e.target as HTMLElement).matches('[data-field="name"]')) return;
    look.name = name();
    paper.redraw();
  });
  return paper;
}
