/** 第二張紙：拖黃點轉紙，重心跑出去的那一格就有一個圓 */
import { reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, onLight, reveal, sfx } from '../paper';
import { marginOf } from '../paper/paper';
import type { Pt } from '../paper/pen';
import type { Chain } from './circles';
import { sizeOf } from './path';
import { big, drawWind, passed, reach, wind, type Axis } from './wind';

/** 和樣式表的斷點一樣：再窄，標題就疊在圖的上面 */
const SMALL = 861;
/** 比這個窄，評語一定放不進數字下面 */
const NARROW = 600;

export function mountWind(stage: HTMLElement, first: Chain): (chain: Chain, demo: boolean) => void {
  let chain = first;
  let k = 0;
  let glow: string | null = null;
  /** 紙最多轉幾圈 */
  let most = reach(chain);
  /** 量過的格子和量到的半徑，示範量的也算：這張表只管畫柱子 */
  let found = new Map<number, number>([[0, 0]]);
  /** 自己轉到過的格子。出聲、寫說明只看這個，不然示範會先把答案用掉 */
  const yours = new Set<number>();
  /** 手碰過黃點了沒。點一下紙也會讓示範停住，那不算自己轉的 */
  let mine = false;
  /** 剛剛響過的那一格，手停在旁邊抖不要一直響 */
  let rang = 0;
  const pad = { top: 0, right: 16, bottom: 0, left: 16 };
  /** 評語寫在右上角。夠寬的紙、手機橫拿才寫在數字下面，不然會壓在繞起來的線上 */
  const aside = (w: number, h: number) => w < NARROW || (w < SMALL && h >= 420);

  const paper = createPaper(stage, {
    grid: 'square',
    view: ({ w, h }) => {
      // 圖讓開左上角的數字；手機橫拿時數字在圖的旁邊，不用讓
      const open = w - marginOf(stage).right;
      pad.top = aside(open, h) ? (w < NARROW ? 68 : w < SMALL ? 90 : 108) : h < 420 ? 20 : 56;
      pad.bottom = w < SMALL ? 110 : 150;
      const { x, y } = sizeOf(chain.loop.points.map(([a, b]): Pt => [a - chain.center[0], b - chain.center[1]]));
      const far = Math.max(-x[0], x[1], -y[0], y[1]) * 1.04;
      return { x: [-far, far], y: [-far, far] };
    },
    pad,
    label: '你畫的那一筆，紙一邊轉一邊描，繞成一團。紅點是重心',
    draw(p) {
      const small = p.w < SMALL;
      const w = wind(chain.loop, chain.center, k);
      drawWind(p, chain.loop, w, k, { axis: axis(), found, yours, count: { x: small ? 14 : 34, y: small ? 8 : 18, size: small ? 56 : 96 }, note: noteOf(w.mean), beside: aside(p.w - p.covered, p.h) ? p.w - p.covered - 14 : undefined, glow });
      const at = paper.inv([axis().x + k * axis().step, axis().y]);
      if (!('held' in grip.el.dataset) && Math.hypot(at[0] - grip.at[0], at[1] - grip.at[1]) > 1e-3) grip.put(at);
      p.dot(at, { r: 6 });
    },
  });

  function axis(): Axis {
    const width = paper.w - paper.covered;
    const small = paper.w < SMALL;
    const step = Math.min((width - (small ? 56 : 120)) / (most * 2), 440 / most);
    return { x: width / 2, step, y: paper.h - (small ? 56 : 70), tall: (small ? 46 : 64) / (chain.circles[0]?.r || 1), most };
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
      return paper.inv([Math.min(Math.max(x, a.x - a.step * most), a.x + a.step * most), a.y]);
    },
    start: () => {
      mine = true;
      sfx.tap();
    },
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
    mine = true;
    settle(Math.min(Math.max(Math.round(k) + by, -most), most));
  }, { capture: true });

  function turn(to: number): void {
    for (const v of passed(k, to)) measure(v);
    k = to;
    paper.redraw();
  }
  function measure(v: number): void {
    const r = v ? (chain.circles.find((c) => c.f === v)?.r ?? 0) : 0;
    found.set(v, r);
    if (!mine) return;
    yours.add(v);
    if (v === rang) return;
    rang = v;
    if (r > chain.size * 0.08) sound.pluck(196 * 2 ** (Math.min(r / chain.circles[0].r, 1) * 1.5), { gain: 0.16, id: 'found', gap: 60 });
    if (v && r >= big(chain)) reveal('found');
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
  // 點一下紙，示範停在半路上：走完到最近的那一格
  paper.onTouch(() => mine || settle(Math.round(k)));
  if (reducedMotion()) turn(chain.circles[0].f);

  return (next, demo) => {
    // 正在這裡轉紙的時候，不要被上面自己換的示範打斷
    if (demo && paper.touched) return;
    chain = next;
    most = reach(chain);
    found = new Map([[0, 0]]);
    yours.clear();
    rang = 0;
    k = 0;
    paper.refit();
  };
}
