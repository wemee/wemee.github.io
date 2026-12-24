import { describe, expect, it } from 'vitest';
import type { Pt } from '../paper/pen';
import { Plot } from '../paper/plot';
import { BLOB, POP, SHORT, boxOf, handleAt, intoBox, intoDisc, isSmall, longest, platesOf, slotOf, sumBox, tagsOf, tastePad, tasteView, titleBox, type Box, type TasteState } from './layout';
import { ARM, FIXED } from './same';
import { samePad, sameView } from './sameDraw';
import { FOODS, WATER, placed, ranking, shadow } from './taste';

/** 手機直拿、小手機、橫拿、平板、窄視窗、桌機 */
const SCREENS: [number, number][] = [[390, 489], [360, 403], [844, 359], [768, 594], [900, 752], [1280, 752], [1920, 1032]];
/** 繞一圈，每 4 度一枝 */
const AROUND = Array.from({ length: 90 }, (_, i) => (i * 4 * Math.PI) / 180);

function sheet(w: number, h: number) {
  const p = new Plot({} as CanvasRenderingContext2D);
  const left = w > 860 ? Math.min(Math.max(w * 0.29, 320), 400) : 0;
  const pad = tastePad({ w, h });
  p.fit(w, h, tasteView({ w, h }), { top: pad.top, bottom: pad.bottom, left: (pad.left ?? 24) + left, right: pad.right ?? 24 });
  // 「拉到一樣遠」在右下角，靜音在右上角：和 math.css 一樣的位置
  const [side, low] = w > 860 ? [18, 16] : [10, 10];
  const tool: Box = { x: w - side - 126, y: h - low - 44, w: 126, h: 44 };
  const mute: Box = { x: w - 56, y: w > 860 ? 12 : 4, w: 44, h: 44 };
  return { p, left, tool, buttons: [tool, mute] };
}

/** 三角板頂著第一名、第一名跳起來的樣子。focus 不給就是在說第一名 */
function pose(p: Plot, buttons: Box[], angle: number, pull: number, size: number, focus?: number): TasteState {
  const r = Math.min(size, longest(p, pull));
  const tip: Pt = [Math.cos(angle) * r, Math.sin(angle) * r];
  const first = ranking(tip, pull)[0];
  const now = focus ?? first;
  return { tip, pull, edge: shadow(tip, placed(FOODS[first].at, pull)), focus: now, size: FOODS.map((_, i) => (i === now && i !== WATER ? POP : 1)), buttons };
}

/** 幾萬次量測只比對一次，才跑得快；壞了會列出是哪幾個方向 */
function none(check: (bad: (why: string) => void) => void) {
  const found: string[] = [];
  check((why) => found.push(why));
  expect(found.slice(0, 12)).toEqual([]);
}

describe.each(SCREENS)('版面 %i × %i', (w, h) => {
  const { p, left, tool, buttons } = sheet(w, h);

  it('站到圓上以後，不管指哪裡、箭頭多長，尖端和黃點都整顆露在盤子外面', () => {
    expect(longest(p, 1)).toBeGreaterThan(SHORT * 1.4);
    none((bad) => {
      for (const a of AROUND) {
        const s = pose(p, buttons, a, 1, 9);
        const [x, y] = p.px(s.tip);
        platesOf(p, s).slice(1).forEach(({ at, r }, i) => Math.hypot(at[0] - x, at[1] - y) > r + BLOB + 2 || bad(`${FOODS[i + 1].name} ${a}`));
      }
    });
  });

  it('把手整顆在畫面裡，不在按鈕底下，也不和箭頭的黃點搶', () => {
    none((bad) => {
      for (const a of AROUND) for (const pull of [0, 1]) for (const size of [SHORT, 2.4, 9]) {
        const s = pose(p, buttons, a, pull, size);
        const at = p.px(handleAt(p, s));
        const [x, y] = at;
        const [tx, ty] = p.px(s.tip);
        const where = `${a} ${pull} ${size}`;
        if (Math.min(x - left, w - x, y, h - y) < 14) bad(`出畫面 ${where}`);
        if (buttons.some((b) => intoDisc(b, at, BLOB + 5) > 0)) bad(`壓到按鈕 ${where}`);
        if (Math.hypot(tx - x, ty - y) <= 40) bad(`離箭頭太近 ${where}`);
        if (intoDisc(sumBox(p, left), at, BLOB) >= BLOB) bad(`蓋住算式 ${where}`);
      }
    });
  });

  it('名次和名字不寫到算式、標題、按鈕上，也不壓到箭頭的黃點', () => {
    none((bad) => {
      for (const a of AROUND) for (const pull of [0, 1]) for (const size of [2, 9]) {
        const s = pose(p, buttons, a, pull, size);
        const { rank, name } = tagsOf(p, s, left)[s.focus];
        if (rank!.text !== '1') bad(`不是第一名 ${a}`);
        for (const label of [rank!, name!]) {
          const b = boxOf(label);
          const where = `${label.text} ${a} ${pull} ${size}`;
          if (b.x < left || b.x + b.w > w) bad(`出畫面 ${where}`);
          if ([tool, sumBox(p, left), titleBox(p, left)].some((f) => intoBox(b, f) >= 2)) bad(`疊到字或按鈕 ${where}`);
          if (intoDisc(b, p.px(s.tip), BLOB) >= 4) bad(`壓到黃點 ${where}`);
        }
      }
    });
  });

  it('點哪一盤、箭頭指哪裡，名字都不會被算式蓋掉', () => {
    none((bad) => {
      for (const a of AROUND.filter((_, i) => i % 5 === 0)) for (const pull of [0, 1]) for (let i = 1; i < FOODS.length; i++) {
        const s = pose(p, buttons, a, pull, 2.6, i);
        const b = boxOf(tagsOf(p, s, left)[i].name!);
        if ([tool, sumBox(p, left), titleBox(p, left)].some((f) => intoBox(b, f) >= 2)) bad(`${FOODS[i].name} ${a} ${pull}`);
      }
    });
  });

  it('第二幕：手臂和頭怎麼轉都不會伸進上面那條字裡', () => {
    const small = isSmall({ w, h });
    // 橫拿的手機很矮，字就在圖旁邊的空地上
    if (small && w >= 600) return;
    const q = new Plot({} as CanvasRenderingContext2D);
    // 紙邊在右邊
    q.fit(w - left, h, sameView({ w, h }), { left: 24, right: 24, ...samePad({ w, h }) });
    const base = Math.atan2(FIXED[1], FIXED[0]);
    none((bad) => {
      // 袖子最遠到 4.55 格，半寬 0.38
      for (let d = 0; d <= 180; d += 3) {
        const [, y] = q.px([0, Math.sin(base + (d * Math.PI) / 180) * (ARM + 1.55) + 0.2]);
        if (y <= (small ? 88 : 82)) bad(`${d} 度，${y}`);
      }
    });
  });
});

describe('推的時候', () => {
  it('把手停在手底下，不會自己躲開', () => {
    const { p, buttons } = sheet(390, 489);
    const s = pose(p, buttons, -0.6, 0, 2.6);
    const start = handleAt(p, s);
    s.grab = slotOf(p, s, start);
    const order = ranking(s.tip);
    const from = p.px(start);
    for (const i of order.slice(0, 8)) {
      s.edge = shadow(s.tip, FOODS[i].at);
      const [x, y] = p.px(handleAt(p, s));
      // 只沿著箭頭的方向走，不會往旁邊跳
      const side = ((x - from[0]) * s.tip[1] + (y - from[1]) * s.tip[0]) / Math.hypot(...s.tip);
      expect(Math.abs(side)).toBeLessThan(12);
    }
  });
});
