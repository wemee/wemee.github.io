import { describe, expect, it } from 'vitest';
import type { Pt } from '../paper/pen';
import { Plot } from '../paper/plot';
import { BLOB, OPENING, POP, SHORT, axisWords, boxOf, castOf, handleAt, intoBox, intoDisc, isSmall, longest, platesOf, roomy, slotOf, sumBox, tagsOf, tastePad, tasteView, titleBox, type Box, type TasteState } from './layout';
import { ARM, FIXED } from './same';
import { samePad, sameView } from './sameDraw';
import { createSeats } from './seats';
import { FOODS, WATER, dot, long, placed, ranking, shadow } from './taste';

/** 手機直拿、小手機、橫拿、平板、窄視窗、桌機 */
const SCREENS: [number, number][] = [[390, 489], [360, 403], [844, 359], [768, 594], [900, 752], [1280, 752], [1920, 1032]];
/** 繞一圈，每 6 度一枝 */
const AROUND = Array.from({ length: 60 }, (_, i) => (i * 6 * Math.PI) / 180);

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

/** 箭頭轉一圈，字和把手記得自己上次站哪裡，和真的在轉的時候一樣 */
function* turning(p: Plot, buttons: Box[], left: number, sizes: number[]): Generator<[TasteState, string]> {
  for (const pull of [0, 1]) for (const size of sizes) {
    const seats = createSeats();
    for (const a of AROUND) {
      const s = pose(p, buttons, a, pull, size);
      seats.step(p, s, left, Infinity);
      yield [s, `${((a * 180) / Math.PI).toFixed()} 度 ${pull} ${size}`];
    }
  }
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

  it('一打開、站到圓上以後，箭頭往外往裡都真的拉得動', () => {
    for (const [now, most] of [[long(OPENING), longest(p, 0)], [roomy(p), longest(p, 1)]]) {
      expect(most / now).toBeGreaterThan(1.25);
      expect(now / SHORT).toBeGreaterThan(1.25);
    }
  });

  it('轉一圈：把手抓得到、不在按鈕底下，名次和名字不和算式、標題、按鈕、黃點、軸上的字疊在一起', () => {
    none((bad) => {
      const words = [tool, sumBox(p, left), titleBox(p, left)];
      for (const [s, spot] of turning(p, buttons, left, [SHORT, 9])) {
        const tip = p.px(s.tip);
        const at = p.px(handleAt(p, s));
        const [x, y] = at;
        if (Math.min(x - left, w - x, y, h - y) < 14) bad(`把手出畫面 ${spot}`);
        if (buttons.some((b) => intoDisc(b, at, BLOB + 5) > 0)) bad(`把手壓到按鈕 ${spot}`);
        if (Math.hypot(tip[0] - x, tip[1] - y) <= 40) bad(`把手離箭頭太近 ${spot}`);
        if (intoDisc(sumBox(p, left), at, BLOB) >= BLOB) bad(`把手蓋住算式 ${spot}`);

        const { rank, name } = s.tags![s.focus];
        const axes = axisWords(p).map(boxOf);
        s.tags!.forEach(({ name }, i) => {
          if (name && axes.some((b) => intoBox(boxOf(name), b) >= 3)) bad(`${FOODS[i].name} 疊到軸上的字 ${spot}`);
        });
        if (rank!.text !== '1') bad(`不是第一名 ${spot}`);
        for (const label of [rank!, name!]) {
          const b = boxOf(label);
          if (b.x < left || b.x + b.w > w) bad(`${label.text} 出畫面 ${spot}`);
          if (words.some((f) => intoBox(b, f) >= 2)) bad(`${label.text} 疊到字或按鈕 ${spot}`);
          if (intoDisc(b, tip, BLOB) >= 4) bad(`${label.text} 壓到黃點 ${spot}`);
        }
      }
    });
  });

  it('點哪一盤、箭頭指哪裡，名字都不會被算式蓋掉', () => {
    none((bad) => {
      for (const a of AROUND.filter((_, i) => i % 9 === 0)) for (const pull of [0, 1]) for (let i = 1; i < FOODS.length; i++) {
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

describe('影子', () => {
  /** 滑到圓上的每一段路，每個方向，每一盤 */
  const each = (check: (s: TasteState, b: Pt) => void) => {
    const { p, buttons } = sheet(390, 489);
    for (const pull of [0, 0.5, 1]) for (const a of AROUND) FOODS.forEach(({ at }, i) => check(pose(p, buttons, a, pull, 2.6, i), at));
  };

  it('點公式的 |b|cosθ，亮的那一段不會比 |b| 長，乘上箭頭就是分數', () => {
    each((s, b) => {
      const { from, foot, cast } = castOf(s, 'p');
      expect(from).toEqual(b);
      expect(long(foot)).toBeLessThanOrEqual(long(b) + 1e-9);
      expect(long(foot)).toBeCloseTo(Math.abs(cast), 9);
      expect(cast * long(s.tip)).toBeCloseTo(dot(s.tip, b), 9);
    });
  });

  it('站到圓上，箭頭指茶葉蛋是 1.58，指臭豆腐是 4.61，不是圓的半徑 3.6', () => {
    const { p, buttons } = sheet(390, 489);
    for (const [id, size] of [['egg', 1.58], ['tofu', 4.61]] as const) {
      const i = FOODS.findIndex((f) => f.id === id);
      const s = pose(p, buttons, Math.atan2(FOODS[i].at[1], FOODS[i].at[0]), 1, 2.2, i);
      expect(castOf(s, 'p').cast).toBeCloseTo(size, 2);
      expect(castOf(s, null).cast).toBeCloseTo(3.6, 9);
    }
  });

  it('垂直線真的垂直', () => {
    each((s) => {
      for (const lit of [null, 'p']) {
        const { from, foot } = castOf(s, lit);
        expect(dot([from[0] - foot[0], from[1] - foot[1]], s.tip)).toBeCloseTo(0, 9);
      }
    });
  });
});

describe('換位置的時候', () => {
  it.each([SCREENS[0], SCREENS[5]])('%i × %i：把手和字用滑的，不會一閃就到別的地方，停下來就到位', (w, h) => {
    const { p, left, buttons } = sheet(w, h);
    const seats = createSeats();
    let was: { s: TasteState; knob: Pt } | undefined;
    none((bad) => {
      // 示範的速度：每秒 24 度
      for (let d = 0; d < 360; d += 0.4) {
        const s = { ...pose(p, buttons, (d * Math.PI) / 180, 0, 2.8), slot: was?.s.slot };
        seats.step(p, s, left, 1 / 60);
        const knob = p.px(handleAt(p, s));
        if (was) {
          const jump = Math.hypot(knob[0] - was.knob[0], knob[1] - was.knob[1]);
          if (jump > w * 0.05 + 18) bad(`把手 ${d.toFixed(1)} 度跳了 ${jump.toFixed()}`);
        }
        was = { s, knob };
      }
    });
    const { s } = was!;
    let steps = 0;
    while (seats.step(p, s, left, 1 / 60)) if (++steps > 60) break;
    expect(steps).toBeLessThan(40);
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
