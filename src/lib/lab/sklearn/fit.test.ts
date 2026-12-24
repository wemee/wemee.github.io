/**
 * 八堂的 Out 從手機到桌機都不可以裁字、疊字。
 * 不用真的畫：用一張只記「哪些字寫在哪裡」的假畫布，字寬照實際用的字體估，再兩兩比對。
 */
import { describe, expect, it } from 'vitest';
import * as c1 from '../cells/ml/scikit-learn/01-worldview';
import * as c2 from '../cells/ml/scikit-learn/02-classification';
import * as c3 from '../cells/ml/scikit-learn/03-regression';
import * as c4 from '../cells/ml/scikit-learn/04-preprocessing';
import * as c5 from '../cells/ml/scikit-learn/05-evaluation';
import * as c6 from '../cells/ml/scikit-learn/06-unsupervised';
import * as c7 from '../cells/ml/scikit-learn/07-trees';
import * as c8 from '../cells/ml/scikit-learn/08-end-to-end';
import type { Ctx } from '../plot';
import { toss } from './coin';
import { knn, leaves } from './models';
import type { Screen } from './plane';

interface Word {
  text: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** JetBrains Mono 每個字 0.6em；Noto Sans TC 的數字 0.555em，800 那種粗的寬一點 */
function em(char: string, mono: boolean, bold: boolean): number {
  if (char > '\u2e7f') return 1;
  if (mono) return 0.6;
  if (char === '%') return bold ? 0.96 : 0.92;
  if (char === ' ') return 0.23;
  if (char === '.') return bold ? 0.33 : 0.28;
  return bold ? 0.6 : 0.56;
}

function paper() {
  const words: Word[] = [];
  let state = { font: '12px sans', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1, x: 0, y: 0, turned: false };
  const saved: (typeof state)[] = [];
  const width = (text: string) => {
    const size = Number(/([\d.]+)px/.exec(state.font)![1]);
    const [mono, bold] = [/Mono/.test(state.font), /\b[78]00\b/.test(state.font)];
    return [...text].reduce((n, c) => n + em(c, mono, bold), 0) * size;
  };
  const known: Record<string, unknown> = {
    measureText: (text: string) => ({ width: width(text) }),
    save: () => void saved.push({ ...state }),
    restore: () => void (state = saved.pop() ?? state),
    translate: (x: number, y: number) => ((state.x += x), (state.y += y)),
    rotate: () => (state.turned = true),
    fillText(text: string, x: number, y: number) {
      if (state.turned || state.globalAlpha < 0.05 || !text.trim()) return;
      const size = Number(/([\d.]+)px/.exec(state.font)![1]);
      const w = width(text);
      const x0 = state.x + x - (state.textAlign === 'right' ? w : state.textAlign === 'center' ? w / 2 : 0);
      const tall = /[\u2e80-\uffef]/.test(text) ? 0.84 : 0.73;
      const base = state.y + y + { top: 0.8, middle: 0.36, alphabetic: 0 }[state.textBaseline as 'top']! * size;
      words.push({ text, x0, x1: x0 + w, y0: base - tall * size, y1: base + 0.06 * size });
    },
  };
  const ctx = new Proxy(known, {
    get: (t, k: string) => (k in t ? t[k] : k in state ? state[k as 'font'] : () => {}),
    set: (_, k: string, v) => (k in state && ((state as Record<string, unknown>)[k] = v), true),
  });
  return { ctx: ctx as unknown as Ctx, words };
}

/** 超出畫布的、互相疊到的 */
function faults(words: Word[], w: number, h: number): string[] {
  const out = words.filter((a) => a.x0 < -2 || a.x1 > w + 1 || a.y0 < -2 || a.y1 > h + 2).map((a) => `「${a.text}」超出去：${Math.round(a.x0)}～${Math.round(a.x1)}, ${Math.round(a.y0)}～${Math.round(a.y1)}`);
  words.forEach((a, i) =>
    words.slice(i + 1).forEach((b) => {
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1) out.push(`「${a.text}」疊到「${b.text}」`);
    }),
  );
  return out;
}

const blank: Screen = { fit: () => false, print() {}, step: () => false, draw() {} };
type Draw = (ctx: Ctx, w: number, h: number) => unknown;
/** [並排時的高度範圍, 上下疊時的高度範圍, 每一種畫面] */
type Lesson = { tall: [number, number]; stacked: [number, number]; looks: Draw[] };

const flower = (asked: (typeof c1.WHO)[number][], x: number, y: number): Draw => (ctx, w, h) => c1.draw(ctx, w, h, { screen: blank, who: asked.at(-1)!, asked, flower: { x, y }, hot: false });
const chart = c2.createChart();
const wine = (on: boolean, i: number): Draw => (ctx, w, h) => c4.draw(ctx, w, h, { on, i, u: Number(on), v: 0 });
const cut = (o: Partial<c7.View>): Draw => (ctx, w, h) => c7.draw(ctx, w, h, { mode: 'you', axis: 1, t: 40, depth: 2, level: 9, tried: [new Set(), new Set()], scan: 1, spot: null, hot: false, ...o });
const coins = toss(8);
/** 深八層那棵樹，指著理由最長的那幾塊 */
const deep = leaves(c7.forest(8).root).filter((n) => n.depth >= 7).map(({ box }) => ({ x: (Math.max(box[0], 10.9) + Math.min(box[2], 15)) / 2, y: (Math.max(box[1], 0.8) + Math.min(box[3], 4.05)) / 2 }));

const LESSONS: Record<string, Lesson> = {
  '01': { tall: [270, 340], stacked: [330, 400], looks: [flower(['knn'], 5, 1.6), flower([...c1.WHO], 5, 1.6), flower([...c1.WHO], 1, 0.1), flower([...c1.WHO], 7, 2.5)] },
  '02': { tall: [280, 340], stacked: [280, 360], looks: [(ctx, w, h) => chart.draw(ctx, w, h, { i: 84, wrong: 0, k: 1, hot: null, stolen: 0.123 })] },
  '03': { tall: [290, 350], stacked: [290, 380], looks: [false, true].flatMap((peek) => [2, 9].map((d): Draw => (ctx, w, h) => c3.draw(ctx, w, h, c3.calm(d, peek)))) },
  '04': { tall: [300, 350], stacked: [330, 400], looks: [false, true].flatMap((on) => [1, 6, 19, 40].map((i) => wine(on, i))) },
  '05': { tall: [300, 370], stacked: [330, 420], looks: [0.01, 0.03, 0.5].map((t): Draw => (ctx, w, h) => c5.draw(ctx, w, h, { screen: blank, t, at: t, shown: c5.tally(t).accuracy, been: new Set([0.5, t]), hot: false })) },
  '06': {
    tall: [290, 370],
    stacked: [320, 400],
    looks: [[48, 49, 47], [9, 41, 48], [118, 117, 131]].flatMap((start) => [1, 15].map((at): Draw => {
      const now = c6.run(start);
      return (ctx, w, h) => c6.draw(ctx, w, h, { start, now, at: Math.min(at, now.steps), truth: false, past: [], hot: null });
    })),
  },
  '07': { tall: [310, 390], stacked: [340, 440], looks: [cut({}), cut({ mode: 'tree' }), cut({ mode: 'tree', depth: 8 }), ...deep.map((spot) => cut({ mode: 'tree', depth: 8, spot }))] },
  '08': {
    tall: [290, 350],
    stacked: [320, 400],
    looks: [false, true].flatMap((open) => [0, 99].map((at): Draw => (ctx, w, h) => {
      const t = coins.tries[at];
      c8.draw(ctx, w, h, { screen: blank, coins, n: 100, at, model: knn(t.X.slice(0, 50), coins.y.slice(0, 50), t.k), open, tear: Number(open), shown: t.cv });
    })),
  },
};

// 328、358 是手機，600 上下是平板橫放，667、678 是平板直放與小筆電，760 是模組頁的縮圖，846 是桌機
const WIDTHS = [328, 358, 540, 602, 619, 620, 670, 720, 760, 800, 846];

describe.each(Object.entries(LESSONS))('%s 的字', (id, { tall, stacked, looks }) => {
  // 02 要先把整片海量過一次，挑最窄的兩種量就好
  it.each(id === '02' ? [328, 620] : WIDTHS)('Out 寬 %i：不裁、不疊', (w) => {
    const found = new Set<string>();
    // 哪一種排法由寬度決定，兩邊的高度都試，多試不會錯
    for (const h of id === '02' ? [tall[0]] : [...tall, ...stacked]) {
      for (const look of looks) {
        const { ctx, words } = paper();
        look(ctx, w, h);
        faults(words, w, h).forEach((f) => found.add(`高 ${h}：${f}`));
      }
    }
    expect([...found].slice(0, 6)).toEqual([]);
  });
});
