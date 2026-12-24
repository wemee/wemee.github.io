/**
 * 停下來的畫面，只能看現在的值，不能看是怎麼走到的：從哪裡拖過來、拖得多快，圖上印的字都要一樣，
 * 也要和報讀器唸的一樣。動畫停在離目標還差一點點的地方，0.20 就會印成 0.21。
 */
import { beforeEach, expect, it, vi } from 'vitest';
import type { CellDef } from './live/cell';
import { cellRoot, fakeDom } from './live/fakeDom';
import { mountCell } from './live/mount';
import { renderCode } from './live/render';
import cleaning from './cells/ds/data-analysis/02-data-cleaning';
import eda from './cells/ds/data-analysis/03-eda';
import charts from './cells/ds/data-analysis/04-visualization';
import features from './cells/ds/data-analysis/05-feature-engineering';
import testing from './cells/ds/data-analysis/06-statistical-testing';
import model from './cells/ds/data-analysis/07-analysis-to-model';
import project from './cells/ds/data-analysis/08-project';

// reducedMotion() 會記住第一次拿到的這個物件
const motion = { matches: false, addEventListener() {}, removeEventListener() {} };
window.matchMedia = (() => motion) as never;
fakeDom();

/** 畫面上現在有的字。清空畫布就重新記；其他都不畫，891 個人一幀一幀畫會很慢 */
let words: string[] = [];
const paper: Record<string, unknown> = {
  clearRect: () => (words = []),
  fillText: (s: string, x: number, y: number) => words.push(`${s} @${x.toFixed(2)},${y.toFixed(2)}`),
  measureText: (s: string) => ({ width: s.length * 8 }),
};
for (const k of 'save restore scale setTransform translate rotate beginPath closePath moveTo lineTo arc quadraticCurveTo rect clip fill stroke fillRect strokeRect setLineDash'.split(' ')) paper[k] = () => {};
HTMLCanvasElement.prototype.getContext = (() => paper) as never;

let frames: FrameRequestCallback[] = [];
let now = 0;
beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
});
/** 走到迴圈自己睡著 */
function rest() {
  for (let k = 0; frames.length; k++) {
    if (k > 200) throw new Error('一直停不下來');
    now += 100;
    frames.splice(0).forEach((f) => f(now));
  }
}

function open(def: CellDef<any>, width: number) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width });
  const root = cellRoot(renderCode(def.code, def.params));
  const cell = mountCell(root, def);
  rest();
  return {
    /** 改成這些值，等它停，回傳圖上的字 */
    go(values: Record<string, unknown>) {
      for (const [k, v] of Object.entries(values)) cell.set(k, v);
      rest();
      return [...words];
    },
    say: () => root.querySelector('[data-say]')!.textContent!,
    label: () => root.querySelector('canvas')!.getAttribute('aria-label')!,
    destroy: () => cell.destroy(),
  };
}

/** 每一格走一圈，最後回到預設值。示範演的那一下也在裡面 */
const tours: [string, CellDef<any>, Record<string, unknown>[]][] = [
  ['02', cleaning, [{ drop: true }, { fill: false }, { drop: false }, { fill: true }]],
  ['03', eda, [{ cols: true }, { index: 'who' }, { index: 'embark_town' }, { index: 'sex', cols: false }]],
  ['04', charts, [{ low: 0.2 }, { high: 0.7 }, { by: 'sex' }, { low: 0.44 }, { by: 'class', low: 0, high: 1 }]],
  ['05', features, [{ hi: 4 }, { hi: 11 }, { lo: 1, hi: 1 }, { parch: false }, { lo: 2, hi: 3 }, { parch: true, lo: 9, hi: 10 }, { lo: 2, hi: 11 }]],
  ['06', testing, [{ n: 80 }, { n: 20, seed: 1 }, { n: 10, seed: 4 }, { n: 160 }, { n: 891, seed: 0 }]],
  ['07', model, [{ sex: '1' }, { fare: 520 }, { pclass: 1, age: 4 }, { family: 11 }, { pclass: 3, sex: '0', age: 28, fare: 8, family: 1 }]],
  ['08', project, [{ sex: false }, { sex: true }, { fare: false }, { fare: true }]],
];
it.each(tours)('%s 慢慢走過來，和一步到位的畫面一字不差', (_, def, stops) => {
  for (const width of [800, 358]) {
    motion.matches = false;
    const walked = open(def, width);
    const seen = stops.map((s) => walked.go(s));
    walked.destroy();
    motion.matches = true;
    const jumped = open(def, width);
    stops.forEach((s, k) => expect(seen[k], `${width} 寬，第 ${k + 1} 站 ${JSON.stringify(s)}`).toEqual(jumped.go(s)));
    jumped.destroy();
  }
});

it('05 示範演完、圈回來，都是 0.20：畫面、報讀器、pandas 說的一樣', () => {
  motion.matches = false;
  const cell = open(features, 800);
  for (const [to, want] of [[{ hi: 4 }, '0.28'], [{ hi: 11 }, '0.20'], [{ lo: 1, hi: 1 }, '−0.20'], [{ lo: 2, hi: 11 }, '0.20']] as const) {
    expect(cell.go(to).map((s) => s.split(' @')[0])).toContain(want);
    expect(cell.label()).toContain(`相關係數 ${want}`);
  }
  cell.destroy();
});

it('06 只看 80 個人以下，不管哪一批，橫軸兩端的 −1.0 和 1.0 都在', () => {
  motion.matches = false;
  const cell = open(testing, 358);
  for (const [n, seed] of [[80, 0], [20, 1], [40, 17], [10, 4]]) {
    cell.go({ n: 891 });
    const ticks = cell.go({ n, seed }).map((s) => s.split(' @')[0]).filter((s) => /^−?\d\.\d$/.test(s));
    expect(ticks, `${n} 人、random_state=${seed}`).toEqual(['−1.0', '−0.5', '0.0', '0.5', '1.0']);
  }
  cell.destroy();
});

it('06 看不出差別的時候，那句話跟圖上的數字不打架', () => {
  motion.matches = true;
  // 發牌子的亂數從 Math.random 取種子，固定下來，測試才不會偶爾抽到 5% 以上
  vi.spyOn(Math, 'random').mockReturnValue(0.42);
  const cell = open(testing, 358);
  vi.restoreAllMocks();
  const width = (s: string) => [...s].reduce((n, c) => n + (c > '\u2e7f' ? 1 : 0.56), 0);
  // 卡方 0.0671、重發大約 3.4%：不能說「有 3% 差這麼多，不能說沒差」
  cell.go({ n: 10, seed: 11, times: 1000 });
  expect(cell.say()).toMatch(/^卡方說 p = 0\.067，重發說 [234]\.\d%，剛好在 0\.05 兩邊/);
  expect(width(cell.say())).toBeLessThanOrEqual(38);
  // 兩個都過不了門檻
  cell.go({ seed: 0 });
  expect(cell.say()).toMatch(/光靠運氣就有 1\d% 差這麼多/);
  // 才十輪，可能一次都沒碰到，也不能說成「有 0% 差這麼多」
  for (const seed of [0, 11, 14, 20, 30]) {
    cell.go({ seed, times: 0 });
    cell.go({ times: 10 });
    expect(cell.say()).not.toMatch(/有 0%/);
    expect(width(cell.say())).toBeLessThanOrEqual(38);
  }
  cell.destroy();
});
