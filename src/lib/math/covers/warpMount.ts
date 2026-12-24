import { read } from '@/lib/kit';
import { createPaper, num, sfx, type Grip, type Paper } from '../paper';
import type { Pt } from '../paper/pen';
import type { View } from '../paper/plot';
import { TALL, det, drawBook, keepIn, snapArea, springStep, stateOf, type State, type Tip } from './warp';

const HOME: [Pt, Pt] = [[1, 0], [0, 1]];
/** 看得到的範圍，左緣和上緣也是簿子的邊界。左邊那塊空地是留給翻面的 */
const WIDE: View = { x: [-0.7, 1.25], y: [-0.09, TALL + 0.34] };
const SLIM: View = { x: [-0.42, 1.2], y: [-0.08, TALL + 0.36] };
/** 沒人碰的時候自己拉：哪一枝、拉到哪。拉到最遠也都還在畫面裡（手機窄，會先碰到邊界） */
const PULLS: [0 | 1, Pt][] = [[1, [-0.46, 0.92]], [0, [0.92, 0.31]], [0, [-0.62, 0.12]], [1, [0.3, 0.55]]];
/** 示範的彈簧軟一點，彈過頭也不會甩出畫面 */
const CALM = 14;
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

  const room = (w: number) => (w < 860 ? SLIM : WIDE);
  const paper = createPaper(stage, {
    view: ({ w }) => room(w),
    // 桌機左邊多留的，是紅線和黃點的半徑
    pad: { top: 8, right: 14, bottom: 14, left: stage.clientWidth < 860 ? 14 : 44 },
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

  /** 往原位彈一步，撞到邊界就彈開 */
  const recoil = (n: 0 | 1, dt: number, damp?: number) => {
    const tip = tips[n];
    springStep(tip, HOME[n], dt, 210, damp);
    const at = keepIn(n, tip.at, tips[1 - n].at, room(paper.w));
    tip.v = [at[0] === tip.at[0] ? tip.v[0] : -0.4 * tip.v[0], at[1] === tip.at[1] ? tip.v[1] : -0.4 * tip.v[1]];
    tip.at = at;
  };

  let stop: (() => void) | null = null;
  const spring = () => {
    stop?.();
    stop = paper.play((dt) => {
      let moving = false;
      tips.forEach((tip, k) => {
        if (grips[k].held) return;
        recoil(k as 0 | 1, dt);
        grips[k].at = tip.at;
        if (Math.hypot(tip.at[0] - HOME[k][0], tip.at[1] - HOME[k][1]) + Math.hypot(...tip.v) * 0.05 > 0.002) moving = true;
        else [tip.at, tip.v] = [HOME[k], [0, 0]];
      });
      write();
      return moving;
    });
  };

  const grips = ([0, 1] as const).map((n): Grip => {
    const grip = paper.grip({
      at: HOME[n],
      label: n ? '紅箭頭的尖端，拉高邊' : '綠箭頭的尖端，拉寬邊',
      part: n ? 'j' : 'i',
      step: 0.05,
      lock: ([x, y]) => snapArea(n, keepIn(n, [Math.min(x, 1.7), Math.max(y, -1.2)], tips[1 - n].at, room(paper.w)), tips[1 - n].at),
      move: (at) => {
        tips[n].at = at;
        tips[n].v = [0, 0];
        write();
      },
      end: (_, grip) => {
        // 方向鍵移的先留著，讓人慢慢調；離開那個點才彈回去
        if (grip.held) return;
        sfx.tap();
        spring();
      },
    });
    grip.el.addEventListener('blur', () => grip.held || spring());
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
      const at: Pt = [HOME[n][0] + (to[0] - HOME[n][0]) * k, HOME[n][1] + (to[1] - HOME[n][1]) * k];
      tips[n].at = keepIn(n, at, tips[1 - n].at, room(paper.w));
      tips[n].v = [0, 0];
    } else if (phase > 1.7) recoil(n, dt, CALM);
    // 上一枝還沒停穩就換下一枝，另一枝也要繼續彈完
    recoil(n ? 0 : 1, dt, CALM);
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
