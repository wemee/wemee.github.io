/** 「其實沒有突然」那張圖：兩個宇宙的差距，直軸每一格十倍。建置時先畫示範的那一次，有人玩過就換成他的 */
import { SPLIT, type Night } from './Night';
import { likeness, tenfold } from './scale';

export interface Run {
  spreads: readonly number[];
  /** 從第幾格開始算 */
  start: number;
  /** 動手（伸手或丟星星）、裂開是第幾格 */
  touched: number;
  split: number;
  /** 中間快轉過。秒數是星星那邊的，不是看的人等的 */
  hurried?: boolean;
}

const W = 760;
const H = 400;
const LEFT = 118;
const RIGHT = 20;
const TOP = 26;
const BOTTOM = 44;
const LOW = -6.35;
const HIGH = 0.55;

export const runOf = (night: Night, touched: number, hurried = false): Run => ({
  hurried,
  spreads: night.spreads,
  start: Math.max(night.target.preroll - 1, 0),
  touched,
  split: night.splitTick,
});

/** 縮成一小條，給往下的入口用（84 × 22） */
export function trace({ spreads, touched, start, split }: Run): string {
  const from = Math.min(Number.isFinite(touched) ? touched : start, split - 30);
  const end = Math.min(spreads.length - 1, split + 90);
  return `M${Array.from({ length: 43 }, (_, k) => {
    const d = spreads[Math.round(Math.max(from, 0) + ((end - Math.max(from, 0)) * k) / 42)];
    return `${k * 2} ${(20 - (Math.log10(Math.max(d, 1e-6)) + 6) * 2.9).toFixed(1)}`;
  }).join('L')}`;
}

export function chart({ spreads, start, touched, split }: Run): string {
  start = Math.min(start, Math.max(split - 30, 0));
  const end = Math.min(spreads.length - 1, split + 200);
  const x = (tick: number) => LEFT + ((tick - start) / (end - start)) * (W - LEFT - RIGHT);
  const y = (d: number) => TOP + ((HIGH - Math.log10(Math.max(d, 1e-7))) / (HIGH - LOW)) * (H - TOP - BOTTOM);
  const f = (v: number) => v.toFixed(1);

  const rows = [-6, -5, -4, -3, -2, -1, 0]
    .map((p) => {
      const at = f(y(10 ** p));
      return `<path class="rule" d="M${LEFT} ${at}H${W - RIGHT}"/><text class="thing" x="${LEFT - 12}" y="${at}" dy=".35em">${likeness(10 ** p).replace(/^一[根條片個台座]/, '')}</text>`;
    })
    .join('');
  const points: string[] = [];
  const gap = Math.max(1, Math.round((end - start) / 360));
  for (let t = start; t <= end; t += gap) points.push(`${f(x(t))} ${f(y(spreads[t]))}`);

  const every = (end - start) / 60 > 16 ? 5 : 2;
  let ticks = '';
  for (let s = 0; s <= (end - start) / 60; s += every) ticks += `<text class="second" x="${f(x(start + s * 60))}" y="${H - 14}">${s} 秒</text>`;

  const hand = touched > start && touched < split ? `<path class="mark" d="M${f(x(touched))} ${TOP}V${H - BOTTOM}"/><text class="note" x="${f(x(touched) + 8)}" y="${TOP + 12}">動手</text>` : '';
  const seen = y(SPLIT);
  return (
    `<rect class="unseen" x="${LEFT}" y="${f(seen)}" width="${W - LEFT - RIGHT}" height="${f(H - BOTTOM - seen)}"/>` +
    `${rows}${ticks}${hand}` +
    `<text class="note end" x="${W - RIGHT - 10}" y="${f(H - BOTTOM - 14)}">這一整片，肉眼都看不出來</text>` +
    `<path class="curve" d="M${points.join('L')}"/>` +
    `<circle class="split" cx="${f(x(split))}" cy="${f(y(spreads[split]))}" r="6"/>` +
    `<text class="note end" x="${f(x(split) - 14)}" y="${f(y(spreads[split]) - 12)}">你看到裂開</text>`
  );
}

export function sentence({ spreads, start, touched, split, hurried }: Run, who = '你剛剛'): string {
  const byHand = touched < split;
  const from = byHand ? touched : start;
  const rate = tenfold(spreads, from, split);
  const took = ((split - from) / 60).toFixed(1);
  const what = byHand ? `${who}那一次，從動手到裂開花了 ${took} 秒${hurried ? '（中間快轉過）' : ''}。` : `剛剛那組星沒人碰，過了 ${took} 秒才裂開。`;
  return rate ? `${what}可是差距一路都在變大，平均每 ${rate.toFixed(1)} 秒變成十倍。` : what;
}

export const VIEW_BOX = `0 0 ${W} ${H}`;

/** 捲到圖的時候才重畫 */
export function followRecord(figure: HTMLElement, latest: () => Run | null): void {
  let drawn = '';
  new IntersectionObserver(([entry]) => {
    const run = entry.isIntersecting ? latest() : null;
    const key = run ? `${run.touched} ${run.split} ${run.spreads.length}` : drawn;
    if (!run || key === drawn) return;
    drawn = key;
    figure.querySelector('svg')!.innerHTML = chart(run);
    figure.querySelector('figcaption')!.textContent = sentence(run);
  }).observe(figure);
}
