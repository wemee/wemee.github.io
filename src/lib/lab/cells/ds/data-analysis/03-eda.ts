import { INK } from '@/lib/lab/colors';
import { actor, nameTag, nearest, paint, place, walk, type Actor } from '@/lib/lab/crowd';
import { defineCell } from '@/lib/lab/live/cell';
import { pick, snip } from '@/lib/lab/live/params';
import { MONO, type Box, type Ctx } from '@/lib/lab/plot';
import { steady } from '@/lib/lab/steady';
import { CLASSES, describe, PEOPLE, TOWNS, who, type Passenger } from '@/lib/lab/titanic';

export const INDEX = {
  sex: { names: ['female', 'male'], of: (p: Passenger) => p.sex },
  who: { names: ['child', 'man', 'woman'], of: who },
  embark_town: { names: ['Cherbourg', 'Queenstown', 'Southampton'], of: (p: Passenger) => p.port && TOWNS[p.port] },
} as const;
export type Index = keyof typeof INDEX;

export interface Room {
  row: string;
  col: string | null;
  people: Passenger[];
  alive: number;
}

/** df.pivot_table(values="survived", index, columns="class", aggfunc="mean")，順序也照 pandas 排 */
export function pivot(index: Index, byClass: boolean): Room[] {
  const { names, of } = INDEX[index];
  return names.flatMap((row) =>
    (byClass ? CLASSES : [null]).map((col) => {
      const people = PEOPLE.filter((p) => of(p) === row && (col === null || CLASSES[p.pclass - 1] === col));
      return { row, col, people, alive: people.filter((p) => p.alive).length };
    }),
  );
}
export const mean = (r: Room) => r.alive / r.people.length;

export interface View {
  crowd: Actor[];
  rooms: Room[];
  boxes: Box[];
  /** 每間房上面留給字的高度；字放不進一行就疊兩行 */
  head: { h: number; stacked: boolean };
  /** 換了分法之後數字淡進來，0～1 */
  fresh: number;
  hot: number;
  pick: Actor | null;
}

const PAD = 0.62; // 一個人的寬是格高的幾倍，跟 crowd.ts 一樣

/**
 * 每一欄由上往下疊幾間房，人都一樣大。先問人最大可以多大：
 * 給定大小，每一欄要多寬才疊得進 h，全部加起來不超過 w 就行。
 */
export function arrange(v: View, w: number, h: number) {
  const wide = w >= 640;
  const cols = [...new Set(v.rooms.map((r) => r.col))];
  const top = cols[0] === null ? 0 : wide ? 26 : 20;
  const gap = wide ? 18 : 10;
  const stacked = !wide && cols.length > 1 && v.rooms.some((r) => r.row.length > 6);
  v.head = { h: stacked ? 38 : wide ? 38 : 26, stacked };
  const inCol = (c: string | null) => v.rooms.filter((r) => r.col === c);
  // 一欄至少要放得下「0.19 Southampton」，字才不會疊到隔壁房間
  const least = wide ? 98 + 9 * Math.max(...v.rooms.map((r) => r.row.length)) : 96;

  const layout = (size: number) => {
    const widths = cols.map((c) => {
      const rooms = inCol(c);
      for (let k = Math.ceil(least / (size * PAD)); ; k++) {
        const tall = rooms.reduce((sum, r) => sum + v.head.h + Math.ceil(r.people.length / k) * size, 0) + (rooms.length - 1) * (wide ? 8 : 4);
        if (tall <= h - top) return k * size * PAD;
        if (k > 900) return Infinity;
      }
    });
    return widths.reduce((a, b) => a + b, 0) + gap * (cols.length - 1) <= w ? widths : null;
  };
  let size = wide ? 30 : 20;
  let widths = layout(size);
  while (!widths && size > 3) widths = layout((size -= 0.2));
  widths ??= cols.map(() => w / cols.length);

  // 剩下的寬照比例補滿，人站鬆一點
  const stretch = (w - gap * (cols.length - 1)) / widths.reduce((a, b) => a + b, 0);
  const placed = new Set<number>();
  v.boxes = [];
  let x = 0;
  cols.forEach((c, k) => {
    const rooms = inCol(c);
    const per = Math.round(widths![k] / (size * PAD));
    const width = widths![k] * stretch;
    const used = rooms.reduce((sum, r) => sum + v.head.h + Math.ceil(r.people.length / per) * size, 0);
    const between = Math.min(wide ? 26 : 14, rooms.length > 1 ? (h - top - used) / (rooms.length - 1) : 0);
    let y = top;
    for (const r of rooms) {
      const lines = Math.ceil(r.people.length / per);
      const inside = [...r.people].sort((a, b) => Number(b.alive) - Number(a.alive)).map((p) => (placed.add(p.i), v.crowd[p.i]));
      place(inside, { rows: lines, cols: per, size, width, height: lines * size }, x, y + v.head.h, 'down');
      v.boxes[v.rooms.indexOf(r)] = [x, y, width, v.head.h + lines * size];
      y += v.head.h + lines * size + between;
    }
    x += width + gap;
  });
  // 沒寫在哪裡上船的兩個人，pandas 不會把他們算進任何一格
  for (const a of v.crowd) a.stay = placed.has(a.p.i) ? 1 : 0;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 640;
  if (v.hot >= 0) {
    const [x, y, bw, bh] = v.boxes[v.hot];
    ctx.fillStyle = INK.raise;
    ctx.fillRect(x - 6, y - 2, bw + 12, bh + 8);
  }
  paint(ctx, v.crowd);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const big = `700 ${wide ? 32 : 20}px ${MONO}`;
  v.rooms.forEach((r, k) => {
    const [x, y] = v.boxes[k];
    const line = v.head.stacked ? y + 26 : y + v.head.h / 2 - 2;
    ctx.globalAlpha = v.fresh;
    ctx.font = big;
    ctx.fillStyle = INK.white;
    const value = mean(r).toFixed(2);
    ctx.fillText(value, x, line);
    const next = x + ctx.measureText(value).width + (wide ? 12 : 7);
    ctx.globalAlpha = 1;
    ctx.fillStyle = INK.dim;
    ctx.font = `${wide ? 15 : 12}px ${MONO}`;
    if (v.head.stacked) ctx.fillText(r.row, x, y + 8);
    else ctx.fillText(r.row, next, line + (wide ? 5 : 2));
    if (r.col && y === v.boxes[0][1]) {
      ctx.fillStyle = INK.text;
      ctx.font = `${wide ? 15 : 13}px ${MONO}`;
      ctx.fillText(r.col, x, wide ? 9 : 7);
    }
  });
  if (v.pick) nameTag(ctx, w, h, v.pick, describe(v.pick.p));
}

export default defineCell({
  ask: '都說「婦孺優先」，每個女人都是嗎？',
  invite: '點一下灰掉的那段 columns，把每一群人再照艙等分開。',
  code: `
    pivot = df.pivot_table("survived", index="[[index]]", [[cols|columns="class",]]
        observed=True, aggfunc="mean")
    print(pivot.round(2))
  `,
  params: {
    index: pick('sex', ['sex', 'who', 'embark_town'], { label: '橫的照什麼分' }),
    cols: snip(false, { label: '直的再照艙等分' }),
  },
  height: 380,
  demo: [{ set: 'cols', to: true, hold: 2600 }],
  note: '一塊人就是樞紐表的一格，亮著的是活下來的，每個人都畫一樣大。who 把未滿 16 歲的算成 child。',
  leaves: '規律找到了。畫成圖給別人看，會不會看錯？',

  run(out) {
    steady(out);
    const crowd = PEOPLE.map(actor);
    const view: View = { crowd, rooms: pivot('sex', false), boxes: [], head: { h: 0, stacked: false }, fresh: 1, hot: -1, pick: null };
    let size = '';
    /** 點過的人：手指放開、滑鼠離開，名牌都還留著 */
    let kept: Actor | null = null;
    const lay = () => {
      const now = `${stage.width}x${stage.height}`;
      if (now === size) return;
      size = now;
      arrange(view, stage.width, stage.height);
    };
    // 手機留 44px：選 embark_town 時程式碼會多折一行，圖才不會被推出第一屏
    const stage = out.canvas({ height: out.thumb ? 410 : (w) => (w < 640 ? [290, 380] : [290, 430]), label: '樞紐表' }, (ctx, w, h) => {
      lay();
      draw(ctx, w, h, view);
    });
    out.loop((dt) => {
      lay();
      view.fresh = Math.min(1, view.fresh + (out.reduced ? 1 : dt / 0.7));
      if (!walk(crowd, dt, out.reduced) && view.fresh === 1) return false;
    });

    const roomAt = (p: { x: number; y: number }) => view.boxes.findIndex(([x, y, w, h]) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h);
    stage.hover((p) => {
      view.hot = p ? roomAt(p) : -1;
      view.pick = p ? nearest(crowd, p, 9) : kept;
    });
    stage.tap((p) => {
      kept = view.pick;
      const r = view.rooms[roomAt(p)];
      if (r) out.say(`${[r.col, r.row].filter(Boolean).join(' ')}：${r.people.length} 個人，活下來 ${r.alive} 個。`);
    });

    return ({ index, cols }, changed) => {
      view.pick = kept = null;
      view.rooms = pivot(index, cols);
      if (changed.length < 2) view.fresh = 0;
      size = '';
      stage.label = `生還率：${view.rooms.map((r) => `${[r.row, r.col].filter(Boolean).join(' ')} ${mean(r).toFixed(2)}`).join('，')}`;
      if (index === 'sex' && cols) out.say('頭等艙的女人 0.97，三等艙只剩 0.50。同樣是女人，差在住哪一層。');
      else if (index === 'who' && cols) out.say('二等艙的 19 個小孩全活了下來。三等艙 58 個，只有 25 個。');
      else if (index === 'who') out.say('小孩 0.59，比女人還低。「婦孺」裡的孺，也要看是哪一艙。');
      else if (index === 'embark_town' && cols) out.say('差距小了一些，但三等艙還是 0.38 對 0.19。兩個港口的差別，艙等解釋不完。');
      else if (index === 'embark_town') out.say('在 Cherbourg 上船的活得多？先別急著下結論，照艙等分開看。');
      else out.say(null);
    };
  },
});
