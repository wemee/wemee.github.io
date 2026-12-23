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

export function draw(ctx: Ctx, w: number, h: number, { att, focus }: View) {
  const wide = w >= 720;
  const label = wide ? 22 : 18;
  const small = wide ? 0 : 52;
  const boxW = wide ? Math.min(560, w * 0.6) : w - small;
  const top = label * 1.7;
  const cellW = (boxW - label * 1.9) / T;
  const cellH = (h - top - (wide ? 0 : 30)) / T;
  const x0 = label * 1.9;

  // 格子不必是正方形：寬一點，數字才讀得到
  ctx.save();
  ctx.translate(x0, top);
  ctx.scale(1, cellH / cellW);
  ctx.translate(-x0, -top);
  heatmap(ctx, att, { box: [x0, top, cellW * T, cellW * T], vmin: 0, vmax: 1, focusRow: null, gap: 3 });
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < T; i++) {
    ctx.font = `700 ${label}px ${GLYPH}`;
    ctx.fillStyle = i === focus ? INK.white : INK.dim;
    ctx.fillText(WORDS[i], label * 0.75, top + (i + 0.5) * cellH);
    ctx.fillStyle = INK.dim;
    ctx.fillText(WORDS[i], x0 + (i + 0.5) * cellW, label * 0.75);
    for (let j = 0; j < T; j++) {
      const v = att[i][j];
      if (v < 0.005) continue;
      ctx.font = `${i === focus ? '700 ' : ''}${wide ? 15 : 12}px ${MONO}`;
      ctx.fillStyle = v > 0.55 ? INK.well : INK.white;
      ctx.globalAlpha = i === focus ? 1 : 0.7;
      ctx.fillText(v.toFixed(2), x0 + (j + 0.5) * cellW, top + (i + 0.5) * cellH);
      ctx.globalAlpha = 1;
    }
    if (!wide) blend(ctx, att[i], w - small / 2 + 4, top + (i + 0.5) * cellH, 34);
  }

  // 正在看的那一列
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.strokeRect(x0 - 3, top + focus * cellH - 3, cellW * T + 3, cellH + 2);

  if (!wide) {
    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'right';
    ctx.fillText('out →', w, h - 10);
    return;
  }

  // 右邊：這一列混出來的字
  const gx = boxW + (w - boxW) / 2 + 14;
  const gs = Math.min(230, w - boxW - 60);
  const cy = top + (focus + 0.5) * cellH;
  const gy = top + (h - top) / 2 - 12;
  ctx.strokeStyle = INK.faint;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0 + cellW * T + 4, cy);
  ctx.bezierCurveTo(x0 + cellW * T + 40, cy, gx - gs / 2 - 46, gy, gx - gs / 2 - 8, gy);
  ctx.stroke();
  blend(ctx, att[focus], gx, gy, gs);
  const best = att[focus].indexOf(Math.max(...att[focus]));
  ctx.font = `15px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText(`「${WORDS[focus]}」眼裡的這句：${Math.round(att[focus][best] * 100)}% 是「${WORDS[best]}」`, gx, h - 10);
}

export default defineCell({
  ask: '六個字互相看，誰看誰比較多？',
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
  height: 320,
  demo: [
    { set: 'scale', to: false, hold: 500 },
    { set: 'head', to: 256, ms: 1300, hold: 1500 },
  ],
  note: '六個字的嵌入和 notebook 一樣是亂數，還沒訓練過，所以別急著解釋「月」為什麼看「烏」。右邊把字照權重疊起來，代表 att @ v；真的 v 是一串數字，不是字形。',
  leaves: '它知道該看誰了，可是疊到五十層，第一層還學得到東西嗎？',

  run(out) {
    let target = attention(out.values);
    const view: View = { att: target.map((r) => [...r]), focus: T - 1 };
    const stage = out.canvas(
      { height: (w) => (w >= 720 ? 320 : Math.min(360, Math.round(w * 0.92))), label: '注意力權重' },
      (ctx, w, h) => draw(ctx, w, h, view),
    );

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
      if (!p) return;
      const top = (stage.width >= 720 ? 22 : 18) * 1.7;
      const row = Math.floor(((p.y - top) / (stage.height - top)) * T);
      if (row >= 0 && row < T) view.focus = row;
    });

    return (v, changed) => {
      target = attention(v);
      const sharp = sharpness(target);
      stage.label = `6×6 的注意力權重，每一列最大的一格平均 ${sharp.toFixed(2)}`;
      if (!v.mask) {
        out.say('右上角亮了。第一個字「月」已經在偷看後面的字，等於考試前先看過答案。');
      } else if (!v.scale && v.head >= 64) {
        out.say(`每一列最亮的那格平均佔了 ${sharp.toFixed(2)}：分數一放大，softmax 就只肯挑一個字，其他的看不見了。把 \`* head_size ** -0.5\` 點回來試試。`);
      } else if (v.scale && v.head >= 64) {
        out.say(`head_size 拉到 ${v.head}，最亮的那格平均還是 ${sharp.toFixed(2)}。乘上那個負二分之一次方，六個字就都還看得見。`);
      } else if (changed.includes('seed') && changed.length === 1) {
        out.say('換一批亂數，圖案整個不同，但左下亮、右上暗不會變。');
      } else out.say(null);
    };
  },
});
