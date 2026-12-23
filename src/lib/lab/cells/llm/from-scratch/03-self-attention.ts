import { damp } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { heatmap, MONO, type Ctx } from '@/lib/lab/plot';
import { manualSeed, matmul, softmax, transpose } from '@/lib/lab/torch';

/** 嵌入是亂數，貼什麼字都一樣；挑唐詩只是因為下一堂起整個模組都在念它 */
const WORDS = [...'月落烏啼霜滿'];
const T = WORDS.length;
const C = 16;
const GLYPH = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";

/** 照 notebook 的順序抽亂數、照 notebook 的算式算。預設值算出來的矩陣和它的輸出一字不差 */
export function attention({ seed, head, scale, mask }: { seed: number; head: number; scale: boolean; mask: boolean }): number[][] {
  const rng = manualSeed(seed);
  const x = rng.randn(T, C);
  const key = rng.linear(C, head);
  const query = rng.linear(C, head);
  const att = matmul(matmul(x, transpose(query)), transpose(matmul(x, transpose(key))));
  return WORDS.map((_, i) =>
    softmax(WORDS.map((_, j) => (mask && j > i ? -Infinity : att.data[i * T + j] * (scale ? head ** -0.5 : 1)))),
  );
}

/** 每一列最亮的那格，平均多亮。遮罩開著時第一列只有自己，一定是 1，不算 */
export const sharpness = (att: number[][]) => att.slice(1).reduce((sum, row) => sum + Math.max(...row), 0) / (T - 1);

/** 把字照權重疊起來：畫面上的 att @ v */
function blend(ctx: Ctx, row: number[], cx: number, cy: number, size: number) {
  ctx.save();
  ctx.font = `900 ${size}px ${GLYPH}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK.white;
  // 相加而不是蓋過去，六個字的份量才公平
  ctx.globalCompositeOperation = 'lighter';
  row.forEach((w, i) => {
    if (w < 0.01) return;
    ctx.globalAlpha = Math.min(1, w);
    ctx.fillText(WORDS[i], cx, cy);
  });
  ctx.restore();
}

export interface View {
  att: number[][];
  focus: number;
}

/** 回傳熱圖，hover 要問它指到第幾列 */
export function draw(ctx: Ctx, w: number, h: number, { att, focus }: View) {
  const wide = w >= 720;
  // 手機沒有右邊那個大字，每一列的結果直接排在列尾
  const side = wide ? 0 : 52;
  const boxW = wide ? Math.min(560, w * 0.6) : w - side;
  const map = heatmap(ctx, att, {
    box: [0, 0, boxW, h],
    stretch: true, // 格子寬一點，數字才讀得到
    vmin: 0,
    vmax: 1,
    gap: 3,
    text: (v) => (v < 0.005 ? null : v.toFixed(2)),
    textSize: wide ? 15 : 13,
    rowLabels: WORDS,
    colLabels: WORDS,
    labelSize: wide ? 22 : 18,
    labelFont: GLYPH,
  });
  const [x0, y0, mapW] = map.box;
  const [, cellH] = map.cell;

  // 正在看的那一列
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.strokeRect(x0 - 3, y0 + focus * cellH - 3, mapW + 6, cellH + 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (!wide) {
    att.forEach((row, i) => blend(ctx, row, w - side / 2 + 4, map.mid(i, 0)[1], 34));
    ctx.font = `13px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('out', w - side / 2 + 4, y0 - 15);
    return map;
  }

  // 右邊：這一列混出來的字
  const gx = boxW + (w - boxW) / 2 + 14;
  const gs = Math.min(230, w - boxW - 60, h - y0 - 40);
  const cy = map.mid(focus, 0)[1];
  const gy = y0 + (h - y0) / 2 - 14;
  ctx.strokeStyle = INK.faint;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0 + mapW + 5, cy);
  ctx.bezierCurveTo(x0 + mapW + 40, cy, gx - gs / 2 - 46, gy, gx - gs / 2 - 8, gy);
  ctx.stroke();
  blend(ctx, att[focus], gx, gy, gs);
  const best = att[focus].indexOf(Math.max(...att[focus]));
  ctx.font = `15px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText(`「${WORDS[focus]}」眼裡的這句：${Math.round(att[focus][best] * 100)}% 是「${WORDS[best]}」`, gx, h - 10);
  return map;
}

export default defineCell({
  ask: '六個字互相看，誰看誰比較多？',
  invite: '點掉 `* head_size ** -0.5`，再把 `head_size` 往右拖。',
  code: `
    torch.manual_seed([[seed]])
    B, T, C = 1, 6, 16  # 1 句、6 個 token、每個 16 維
    head_size = [[head]]

    q, k, v = query(x), key(x), value(x)
    att = q @ k.transpose(-2, -1) [[scale|* head_size ** -0.5]]
    [[mask|att = att.masked_fill(tril == 0, float("-inf"))]]  # 未來位置設成 -inf
    att = F.softmax(att, dim=-1)  # 每一列加總為 1
    out = att @ v  # 用權重加權平均 Value
  `,
  params: {
    seed: num(0, { min: 0, max: 40, label: '亂數種子' }),
    head: num(16, { values: [4, 8, 16, 32, 64, 128, 256], label: 'head_size，每個字拿幾個數字去比對' }),
    scale: snip(true, { label: '縮放：除以根號 head_size' }),
    mask: snip(true, { label: '因果遮罩：不准看後面的字' }),
  },
  height: 300,
  demo: [
    { set: 'scale', to: false, hold: 500 },
    { set: 'head', to: 256, ms: 1300, hold: 1500 },
  ],
  note: '六個字的嵌入和 notebook 一樣是亂數，還沒訓練過，所以別急著解釋「月」為什麼看「烏」。右邊把字照權重疊起來，代表 att @ v；真的 v 是一串數字，不是字形。',
  leaves: '它知道該看誰了，可是疊到五十層，第一層還學得到東西嗎？',

  run(out) {
    let target = attention(out.values);
    const view: View = { att: target.map((r) => [...r]), focus: T - 1 };
    let map: ReturnType<typeof draw>;
    const stage = out.canvas({ height: [280, 340], label: '注意力權重' }, (ctx, w, h) => (map = draw(ctx, w, h, view)));

    // 權重滑過去，不要用跳的：看得出是哪一格把別人的份吃掉
    out.loop((dt) => {
      let gap = 0;
      view.att.forEach((row, i) =>
        row.forEach((v, j) => {
          row[j] = out.reduced ? target[i][j] : damp(v, target[i][j], 14, dt);
          gap = Math.max(gap, Math.abs(row[j] - target[i][j]));
        }),
      );
      if (gap < 0.001) return false;
    });
    stage.hover((p) => {
      view.focus = (p && map.at(p)?.row) ?? view.focus;
    });

    return (v, changed) => {
      target = attention(v);
      const sharp = sharpness(target);
      stage.label = `6×6 的注意力權重，每一列最大的一格平均 ${sharp.toFixed(2)}`;
      if (!v.mask) {
        out.say('右上角亮了。第一個字「月」已經在偷看後面的字，等於考試前先看過答案。');
      } else if (!v.scale && v.head >= 64) {
        out.say(`每一列最亮的那格平均佔 ${sharp.toFixed(2)}，softmax 只肯挑一個字了。把那段點回來試試。`);
      } else if (v.scale && v.head >= 64) {
        out.say(`拉到 ${v.head}，最亮的那格平均還是 ${sharp.toFixed(2)}。有縮放，六個字就都還看得見。`);
      } else if (changed.includes('seed') && changed.length === 1) {
        out.say('換一批亂數，圖案整個不同，可是右上角永遠是暗的。');
      } else out.say(null);
    };
  },
});
