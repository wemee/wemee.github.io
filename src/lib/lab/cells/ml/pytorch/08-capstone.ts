import { clamp, damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { grab } from '@/lib/lab/pytorch/grab';
import { attract, countRun, onReset, touched } from '@/lib/lab/pytorch/handoff';
import { cnn, unpack, type Tensor } from '@/lib/lab/pytorch/nets';
import { manualSeed, softmax } from '@/lib/lab/torch';

const S = 28;
const CLOTHES = 30;
const SHAPES = [[16, 1, 3, 3], [16], [32, 16, 3, 3], [32], [64, 1568], [64], [10, 64], [10]];
/** notebook 的 classes，加上中文 */
export const NAMES = ['T 恤', '長褲', '套頭衫', '洋裝', '大衣', '涼鞋', '襯衫', '球鞋', '包包', '短靴'];

const best = (p: number[]) => p.indexOf(Math.max(...p));

/** 「T 恤」前面要空一格 */
const gap = (name: string) => (name.startsWith('T') ? ` ${name}` : name);

export interface Shop {
  /** fashion_cnn.pt 裡的數字 */
  state: Tensor[];
  /** 剛蓋好、還沒載入任何東西的同一個網路 */
  empty: Tensor[];
  clothes: Float32Array[];
  label: Uint8Array;
}

export function readShop(bytes: ArrayBuffer): Shop {
  const { tensors, end } = unpack(bytes, 0, SHAPES);
  const raw = new Uint8Array(bytes);
  const rng = manualSeed(0);
  return {
    state: tensors,
    // PyTorch 的初始值：±1/√(每個神經元吃幾個輸入)，偏差也一樣
    empty: SHAPES.map((shape, i) => {
      const fan = SHAPES[i - (i % 2)].slice(1).reduce((a, b) => a * b, 1);
      return { shape, data: Float32Array.from({ length: shape.reduce((a, b) => a * b, 1) }, () => (rng.rand() * 2 - 1) / Math.sqrt(fan)) };
    }),
    clothes: Array.from({ length: CLOTHES }, (_, i) => Float32Array.from(raw.subarray(end + i * S * S, end + (i + 1) * S * S), (v) => v / 255)),
    label: raw.slice(end + CLOTHES * S * S, end + CLOTHES * S * S + CLOTHES),
  };
}

export const ask = (shop: Shop, x: Float32Array, loaded: boolean): number[] => softmax(cnn(x, loaded ? shop.state : shop.empty));

const BRUSH = 2.1;
/** 剪掉一塊，或補上一塊顏色一樣的布 */
export function tailor(x: Float32Array, cx: number, cy: number, cut: boolean, cloth: number, r = BRUSH) {
  for (let i = Math.max(0, Math.floor(cy - r)); i <= Math.min(S - 1, Math.floor(cy + r)); i++) {
    for (let j = Math.max(0, Math.floor(cx - r)); j <= Math.min(S - 1, Math.floor(cx + r)); j++) {
      if (Math.hypot(j + 0.5 - cx, i + 0.5 - cy) > r) continue;
      const k = i * S + j;
      x[k] = cut ? 0 : Math.max(x[k], cloth);
    }
  }
}

export interface View {
  x: Float32Array;
  /** 沒動過的樣子，被剪掉的地方留一個影子 */
  whole: Float32Array;
  /** 長條現在畫多長（追著真的值跑） */
  bars: number[];
  /** 沒動剪刀之前、權重有載進來時的答案。拿掉 load_state_dict 也是跟它比 */
  first: number[];
  /** 這件衣服它說過哪些答案，第一個是沒動剪刀之前的 */
  seen: Set<number>;
  top: number;
  touched: boolean;
  scissors: { x: number; y: number; cut: boolean } | null;
}

export function layout(w: number, h: number) {
  const wide = w >= 600;
  const side = wide ? Math.min(h - 30, 300, w * 0.4) : Math.min(180, w * 0.5);
  const left = side + (wide ? 44 : 16);
  return { wide, side, left, top: 2, row: (wide ? Math.min(h, 310) : Math.min(h, 270)) / 10, cell: side / S };
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, side, left, top, row, cell } = layout(w, h);
  ctx.fillStyle = INK.well;
  ctx.fillRect(0, top, side, side);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    bitmap(S, S, (r, c) => {
      const k = r * S + c;
      // 剪掉的地方留一點淡淡的藍影，看得出原本在哪
      return v.x[k] > 0.02 ? [253, 246, 227, v.x[k]] : [74, 163, 228, v.whole[k] * 0.22];
    }),
    0,
    top,
    side,
    side,
  );
  ctx.restore();
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, top + 0.75, side - 1.5, side - 1.5);
  if (v.scissors) {
    const { x, y, cut } = v.scissors;
    ctx.beginPath();
    ctx.arc(x, y, cell * BRUSH, 0, Math.PI * 2);
    ctx.strokeStyle = cut ? INK.red : INK.green;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = `700 14px ${SANS}`;
    ctx.fillStyle = cut ? INK.red : INK.green;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    // 字放在上面，不要被手指蓋住
    ctx.fillText(cut ? '剪' : '補', x, Math.max(top + 14, y - cell * BRUSH - (wide ? 8 : 26)));
  }
  // 手機上衣服底下還有位置，把答案放大寫在那裡，手指擋不到
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (!wide && v.top >= 0) {
    ctx.font = `700 26px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(NAMES[v.top], 0, top + side + 34);
  }
  if (v.touched) {
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.touch;
    ctx.fillText('換一件新的', 0, top + side + (wide ? 21 : 64));
  }

  const label = wide ? 82 : 46;
  const value = wide ? 52 : 36;
  const len = w - left - label - value;
  const size = wide ? 15 : 13;
  v.bars.forEach((p, i) => {
    const y = i * row + row / 2;
    const on = i === v.top;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = on ? `900 ${wide ? 22 : size}px ${SANS}` : `${size}px ${SANS}`; // 桌機的答案直接在這一排放大
    ctx.fillStyle = on ? INK.white : INK.dim;
    ctx.fillText(NAMES[i], left + label - 10, y);
    const bh = Math.min(row - 8, 20);
    ctx.fillStyle = INK.raise;
    ctx.fillRect(left + label, y - bh / 2, len, bh);
    ctx.fillStyle = on ? INK.green : INK.faint;
    ctx.fillRect(left + label, y - bh / 2, Math.max(2, len * p), bh);
    // 沒動剪刀之前在哪裡
    if (v.touched) {
      ctx.fillStyle = INK.white;
      ctx.fillRect(left + label + len * v.first[i] - 1, y - bh / 2 - 2, 2, bh + 4);
    }
    ctx.textAlign = 'right';
    ctx.font = on ? `700 ${wide ? 19 : size}px ${MONO}` : `${size}px ${MONO}`;
    ctx.fillStyle = on ? INK.white : INK.dim;
    ctx.fillText(`${Math.round(p * 100)}%`, w - 2, y);
    if (v.seen.has(i) && v.seen.size > 1) {
      ctx.beginPath();
      ctx.arc(left + label + len - 9, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = INK.green;
      ctx.fill();
    }
  });
}

/** 一開始拿哪一件：一件套頭衫 */
const FIRST = 8;
/** 示範剪左邊那隻袖子，從肩膀到袖口（第幾格）。只剪這一隻它不會改口，另一隻留給你 */
export const SLEEVE = (t: number) => [3.4 - 0.9 * t, 9.5 + 18 * t] as const;
const CUT = 1.6;
const HOLD = 2;

export default defineCell({
  ask: '剪掉袖子，它會改口嗎？',
  invite: '在黃框裡把兩隻袖子塗掉，看右邊的答案跟著變。',
  code: `
    torch.save(model.state_dict(), "fashion_cnn.pt")

    fresh = make_model()  # 換一台電腦，蓋一個一模一樣的空網路
    state = torch.load("fashion_cnn.pt")
    [[load|fresh.load_state_dict(state)]]
    fresh.eval()
    print(classes[fresh(clothes[[[i]]]).argmax(1)])
  `,
  params: {
    load: snip(true, { label: '把存好的權重載進來' }),
    i: num(FIRST, { min: 0, max: CLOTHES - 1, label: '第幾件衣服' }),
  },
  height: 320,
  demo: [], // 示範演在圖上，見下面的 attract
  note: '每動一刀，整個網路就在你的瀏覽器裡重算一次。為了好下載，這裡用寬度減半的版本：105,866 個參數，壓成 8 位元後 106 KB，考 2,000 張測試圖對 86%。',
  leaves: '它會看圖了。能不能讓它自己下場玩，邊輸邊學？',

  run(out) {
    let shop: Shop | null = null;
    const view: View = {
      x: new Float32Array(S * S),
      whole: new Float32Array(S * S),
      bars: Array(10).fill(0.1),
      first: Array(10).fill(0.1),
      seen: new Set(),
      top: -1,
      touched: false,
      scissors: null,
    };
    let goal = view.bars;
    let cloth = 0.6;
    const stage = out.canvas({ height: (w) => (w >= 600 ? [264, 320] : [250, 290]), label: '一件衣服，和十種答案的把握' }, (ctx, w, h) => {
      if (shop) draw(ctx, w, h, view);
    });
    const ready = grab(out, ['pytorch-fashion.bin'], async ([f]) => void (shop = readShop(await f.arrayBuffer())));

    /** 長條追著真的值跑，追到了回傳 true */
    const chase = (dt: number) => {
      view.bars = view.bars.map((b, i) => (out.reduced ? goal[i] : damp(b, goal[i], 14, dt)));
      const still = view.bars.every((b, i) => Math.abs(b - goal[i]) <= 0.002);
      if (still) view.bars = goal;
      return still;
    };
    out.loop((dt) => {
      if (chase(dt) && !view.scissors) return false;
    });

    const think = () => {
      goal = ask(shop!, view.x, out.values.load);
      const was = view.top;
      view.top = best(goal);
      const p = Math.round(goal[view.top] * 100);
      const name = NAMES[view.top];
      stage.label = `它說這件是${name}，把握 ${p}%`;
      if (!out.values.load) {
        return out.say(
          view.touched
            ? '裡面全是亂數，怎麼剪都是一成左右。先把 `load_state_dict` 那行點回來。'
            : '同樣的網路，裡面全是亂數，每一類都猜一成。學到的東西全在那個檔案裡。',
        );
      }
      const known = view.seen.has(view.top);
      view.seen.add(view.top);
      if (view.touched) {
        if (was !== view.top && touched(out)) {
          sound.pluck(known ? 392 : 523 * 2 ** (view.seen.size / 12), { gain: 0.2, id: 'change' });
        }
        const before = NAMES[best(view.first)];
        if (name === before) out.say(`還說是${gap(name)}，把握從 ${Math.round(view.first[view.top] * 100)}% 變成 ${p}%。再剪。`);
        else if (shop!.label[out.values.i] === view.top) out.say(`它改口了：從${gap(before)}變成${gap(name)}。這次對了，本來就是${gap(name)}。`);
        else out.say(`它改口了：從${gap(before)}變成${gap(name)}。這件你騙出 ${view.seen.size - 1} 種別的答案。`);
      } else {
        const real = shop!.label[out.values.i];
        out.say(real === view.top ? `它說是${gap(name)}，把握 ${p}%。動剪刀吧，空白的地方可以補布。` : `這件其實是${gap(NAMES[real])}，它看成${gap(name)}了。換你修一修。`);
      }
    };
    const wear = (i: number) => {
      view.whole = shop!.clothes[i];
      view.x = view.whole.slice();
      view.touched = false;
      view.first = ask(shop!, view.whole, true);
      view.seen = new Set([best(view.first)]);
      const on = view.x.filter((v) => v > 0.2);
      cloth = on.reduce((a, b) => a + b, 0) / on.length;
      think();
    };

    /** 附近有沒有布：離布很遠才算要補，不然都是要剪 */
    const near = (cx: number, cy: number) => {
      for (let i = 0; i < view.x.length; i++) {
        if (view.x[i] > 0.15 && Math.hypot((i % S) + 0.5 - cx, Math.floor(i / S) + 0.5 - cy) < 2.4) return true;
      }
      return false;
    };
    const work = (x0: number, y0: number, x1: number, y1: number) => {
      const { cell, top } = layout(stage.width, stage.height);
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / cell));
      for (let k = 1; k <= n; k++) {
        tailor(view.x, (x0 + ((x1 - x0) * k) / n) / cell, (y0 + ((y1 - y0) * k) / n - top) / cell, view.scissors!.cut, cloth);
      }
      view.touched = true;
      sound.noise({ release: 0.05, gain: 0.07, filter: { type: 'highpass', freq: view.scissors!.cut ? 4200 : 1500 }, id: 'snip', gap: 70 });
      think();
    };
    stage.drag({
      start: (p) => {
        const { side, cell, top } = layout(stage.width, stage.height);
        if (!shop || p.x > side || p.y > side + top) return false;
        view.scissors = { x: p.x, y: p.y, cut: near(p.x / cell, (p.y - top) / cell) };
        work(p.x, p.y, p.x, p.y);
      },
      move: (p) => {
        Object.assign(view.scissors!, { x: p.x, y: p.y });
        work(p.x - p.dx, p.y - p.dy, p.x, p.y);
      },
      end: () => {
        view.scissors = null;
        countRun(out, 'load');
      },
    });
    void ready.then(() => {
      if (!shop) return;
      let mine: View['scissors'] = null;
      attract(out, (t, dt) => {
        // 有人接手的話，剪刀可能已經在他手上了，不要拿走
        if (view.scissors === mine) view.scissors = null;
        if (t === null) {
          // 他碰的是程式碼：那隻袖子不是他剪的，補回去再說話。直接接著剪的就讓他剪下去
          if (!view.scissors) wear(out.values.i);
          return;
        }
        const { cell, top } = layout(stage.width, stage.height);
        if (t < CUT) {
          const [x, y] = SLEEVE(clamp(t / CUT, 0, 1));
          tailor(view.x, x, y, true, cloth);
          view.touched = true;
          view.scissors = mine = { x: x * cell, y: y * cell + top, cut: true };
          think();
        } else if (t > CUT + HOLD && view.touched) wear(out.values.i);
        const still = chase(dt);
        stage.draw();
        if (t > CUT + HOLD && still) return false;
      });
    });
    /** 「換一件新的」那幾個字 */
    const again = (x: number, y: number) => {
      const { wide, side, top } = layout(stage.width, stage.height);
      return x < 100 && y > top + side + (wide ? 0 : 40) && y < top + side + (wide ? 40 : 84);
    };
    stage.tap((p) => {
      if (shop && view.touched && again(p.x, p.y)) wear(out.values.i);
    });
    onReset(out, () => shop && wear(out.values.i));

    return async ({ i }, changed) => {
      await ready;
      if (!shop) return;
      if (changed.includes('i') || view.top < 0) wear(i);
      else think();
    };
  },
});
