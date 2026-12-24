/** 第二張紙：拖黃點轉紙，重心跑出去的那一格就有一個圓 */
import { reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, onLight, reveal, sfx } from '../paper';
import type { Pt } from '../paper/pen';
import type { Chain } from './circles';
import { sizeOf } from './path';
import { drawWind, wind, type Axis } from './wind';

const MOST = 10;
/** 和樣式表的斷點一樣：再窄，標題就疊在圖的上面 */
const SMALL = 861;

export function mountWind(stage: HTMLElement, first: Chain): (chain: Chain, demo: boolean) => void {
  let chain = first;
  let k = 0;
  let glow: string | null = null;
  /** 停過的格子，量到的半徑 */
  let found = new Map<number, number>([[0, 0]]);
  const box = { right: 0, small: false };

  const paper = createPaper(stage, {
    grid: 'square',
    view: () => {
      const { x, y } = sizeOf(chain.loop.points.map(([a, b]): Pt => [a - chain.center[0], b - chain.center[1]]));
      const far = Math.max(-x[0], x[1], -y[0], y[1]) * 1.04;
      return { x: [-far, far], y: [-far, far] };
    },
    pad: { top: 20, right: 16, bottom: stage.clientWidth < SMALL ? 110 : 150, left: 16 },
    label: '你畫的那一筆，紙一邊轉一邊描，繞成一團。紅點是重心',
    draw(p) {
      const small = p.w < SMALL;
      const right = p.covered;
      if (box.right !== right || box.small !== small) Object.assign(box, { right, small });
      const w = wind(chain.loop, chain.center, k);
      drawWind(p, chain.loop, w, k, { axis: axis(), found, count: { x: small ? 14 : 34, y: small ? 8 : 18, size: small ? 56 : 96 }, note: noteOf(w.mean), glow });
      const at = paper.inv([axis().x + k * axis().step, axis().y]);
      if (!('held' in grip.el.dataset) && Math.hypot(at[0] - grip.at[0], at[1] - grip.at[1]) > 1e-3) grip.put(at);
      p.dot(at, { r: 6 });
    },
  });

  function axis(): Axis {
    const width = paper.w - paper.covered;
    const small = paper.w < SMALL;
    const step = Math.min((width - (small ? 56 : 120)) / (MOST * 2), 44);
    return { x: width / 2, step, y: paper.h - (small ? 56 : 70), tall: (small ? 46 : 64) / (chain.circles[0]?.r || 1), most: MOST };
  }

  function noteOf(mean: Pt): string {
    if (Math.abs(k - Math.round(k)) > 0.02) return '';
    if (!Math.round(k)) return '紙沒動，就是你的畫';
    const r = Math.hypot(...mean);
    return r > chain.size * 0.08 ? `抓到了，半徑 ${num(r, 1)} 格` : '抵銷光了，這裡沒什麼圓';
  }

  const grip = paper.grip({
    at: [0, 0],
    label: '紙轉幾圈',
    sound: false,
    lock: (at) => {
      if (!paper?.w) return at;
      const a = axis();
      const [x] = paper.px(at);
      return paper.inv([Math.min(Math.max(x, a.x - a.step * MOST), a.x + a.step * MOST), a.y]);
    },
    start: () => sfx.tap(),
    move: (at) => {
      turn((paper.px(at)[0] - axis().x) / axis().step);
      sfx.scratch(0.4);
    },
    end: () => settle(Math.round(k)),
    say: () => `紙轉 ${Math.round(k)} 圈`,
  });
  stage.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (e.target !== grip.el || !by) return;
    e.preventDefault();
    e.stopPropagation();
    paper.touch();
    settle(Math.min(Math.max(Math.round(k) + by, -MOST), MOST));
  }, { capture: true });

  function turn(to: number): void {
    // 經過的每一格都量下來
    const [a, b] = [Math.min(k, to), Math.max(k, to)];
    for (let v = Math.ceil(a - 1e-6); v <= b + 1e-6; v++) measure(v);
    k = to;
    paper.redraw();
  }
  function measure(v: number): void {
    if (found.has(v)) return;
    const r = v ? (chain.circles.find((c) => c.f === v)?.r ?? 0) : 0;
    found.set(v, r);
    if (!paper.touched) return;
    if (r > chain.size * 0.08) sound.pluck(196 * 2 ** (Math.min(r / chain.circles[0].r, 1) * 1.5), { gain: 0.16, id: 'found', gap: 60 });
    if (r > chain.size * 0.3) reveal('found');
  }
  let moving = 0;
  function settle(to: number): void {
    const from = k;
    const id = ++moving;
    paper.tween(180, (s) => id === moving && !('held' in grip.el.dataset) && turn(from + (to - from) * s));
  }

  onLight((part) => {
    glow = part;
    paper.redraw();
  });

  // 自己先轉給你看：一格一格停，讓人看到重心什麼時候跑出去
  const route = [0, 1, 2, -1, -2, -3, 0];
  paper.attract((t) => {
    const at = (t / 1.7) % (route.length - 1);
    const i = Math.floor(at);
    const s = Math.min(Math.max((at - i - 0.45) / 0.55, 0), 1);
    turn(route[i] + (route[i + 1] - route[i]) * s * s * (3 - 2 * s));
  }, 1.7);
  if (reducedMotion()) turn(chain.circles[0].f);

  return (next, demo) => {
    // 正在這裡轉紙的時候，不要被上面自己換的示範打斷
    if (demo && paper.touched) return;
    chain = next;
    found = new Map([[0, 0]]);
    k = 0;
    paper.refit();
  };
}
