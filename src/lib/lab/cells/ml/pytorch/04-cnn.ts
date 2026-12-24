import { clamp, ease, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { softmax } from '@/lib/lab/torch';
import { bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { grab } from '@/lib/lab/pytorch/grab';
import { countRun, giveBack } from '@/lib/lab/pytorch/handoff';
import { cnn, mlp, tidy, unpack, type Tensor } from '@/lib/lab/pytorch/nets';

const S = 28;
const TESTS = 12;
const MLP = [[128, 784], [128], [10, 128], [10]];
const CNN = [[16, 1, 3, 3], [16], [32, 16, 3, 3], [32], [10, 1568], [10]];

/** 在 2,000 張測試圖上的準確率（照 notebook 用 8,000 張練 3 輪；由 notebooks/ml/pytorch/_web_data.py 印出） */
export const SCORES = { plain: { mlp: 0.893, cnn: 0.943 }, shuffled: { mlp: 0.891, cnn: 0.849 } };

export interface Nets {
  plain: { mlp: Tensor[]; cnn: Tensor[] };
  shuffled: { mlp: Tensor[]; cnn: Tensor[] };
  perm: Uint16Array;
  tests: Float32Array[];
}

export function readNets(plain: ArrayBuffer, shuffled: ArrayBuffer): Nets {
  const pair = (bytes: ArrayBuffer) => {
    const a = unpack(bytes, 0, MLP);
    const b = unpack(bytes, a.end, CNN);
    return { nets: { mlp: a.tensors, cnn: b.tensors }, end: b.end };
  };
  const [p, s] = [pair(plain), pair(shuffled)];
  return {
    plain: p.nets,
    shuffled: s.nets,
    perm: new Uint16Array(shuffled.slice(s.end, s.end + S * S * 2)),
    tests: Array.from({ length: TESTS }, (_, i) => Float32Array.from(new Uint8Array(plain, p.end + i * S * S, S * S), (v) => v / 255)),
  };
}

/** x.flatten()[perm]：新的第 i 格，坐的是原本的第 perm[i] 格 */
export const reseat = (x: Float32Array, perm: ArrayLike<number>): Float32Array => x.map((_, i) => x[perm[i]]);

export interface Guess {
  digit: number;
  p: number;
}
export function judge(nets: Nets, x: Float32Array, shuffle: boolean): [Guess, Guess] {
  const pair = shuffle ? nets.shuffled : nets.plain;
  const seen = shuffle ? reseat(x, nets.perm) : x;
  return [mlp(seen, pair.mlp), cnn(seen, pair.cnn)].map((logits) => {
    const p = softmax(logits);
    const digit = p.indexOf(Math.max(...p));
    return { digit, p: p[digit] };
  }) as [Guess, Guess];
}

export interface View {
  /** 寫字板上的樣子 */
  pad: Float32Array;
  /** 整理過、還沒換位子的 784 格 */
  x: Float32Array;
  /** 每一格現在走到哪：0 在原位、1 在新位子 */
  walk: number;
  /** 原本的第 j 格要坐到哪裡 */
  seat: ArrayLike<number>;
  shuffle: boolean;
  guess: [Guess, Guess] | null;
  /** 測試圖的答案，自己寫的就沒有 */
  label: number | null;
  drawn: boolean;
}

export function draw(ctx: Ctx, w: number, h: number, { pad, x, walk, seat, shuffle, guess, drawn }: View) {
  const wide = w >= 600;
  const side = wide ? Math.min(h - 28, 262, w * 0.29) : Math.min(148, (w - 56) / 2);
  const gap = wide ? 64 : w - side * 2;
  const cap = wide ? 26 : 22;
  const size = wide ? 14 : 13;
  const cell = side / S;
  const second = side + gap;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${size}px ${SANS}`;
  ctx.fillStyle = INK.text;
  ctx.fillText(drawn ? '你寫的' : '寫在這裡', 0, size + 2);
  ctx.fillText(shuffle ? '換過位子，網路看到的' : '網路看到的', second, size + 2);

  // 左：寫字板。黃框＝可以動
  ctx.fillStyle = INK.well;
  ctx.fillRect(0, cap, side, side);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    bitmap(S, S, (r, c) => [253, 246, 227, pad[r * S + c]]),
    0,
    cap,
    side,
    side,
  );
  ctx.restore();
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, cap + 0.75, side - 1.5, side - 1.5);

  // 中間的箭頭
  const mid = cap + side / 2;
  ctx.strokeStyle = INK.blue;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const [a0, a1] = [side + gap * 0.24, side + gap * 0.76];
  ctx.moveTo(a0, mid);
  ctx.lineTo(a1, mid);
  ctx.moveTo(a1 - 7, mid - 7);
  ctx.lineTo(a1, mid);
  ctx.lineTo(a1 - 7, mid + 7);
  ctx.stroke();

  // 右：784 格，一格一格走到新位子
  ctx.fillStyle = INK.well;
  ctx.fillRect(second, cap, side, side);
  const moving = walk > 0 && walk < 1;
  for (let j = 0; j < S * S; j++) {
    const v = x[j];
    if (v < 0.04) continue;
    const [r, c] = [Math.floor(j / S), j % S];
    const [R, C] = [Math.floor(seat[j] / S), seat[j] % S];
    // 每一格出發的時間差一點，看起來是一群人在換位子
    const t = ease.inOutCubic(clamp(walk * 1.5 - ((j * 37) % 100) / 200, 0, 1));
    const bend = moving ? Math.sin(t * Math.PI) * (((j * 61) % 9) - 4) * cell * 0.9 : 0;
    const px = second + (c + (C - c) * t) * cell + bend;
    const py = cap + (r + (R - r) * t) * cell - bend * 0.6;
    ctx.globalAlpha = v;
    ctx.fillStyle = INK.white;
    ctx.fillRect(px, py, cell + 0.3, cell + 0.3);
  }
  ctx.globalAlpha = 1;

  // 兩個網路各說各的
  const scores = shuffle ? SCORES.shuffled : SCORES.plain;
  const rows = [
    { name: '全連接網路', acc: scores.mlp, was: SCORES.plain.mlp },
    { name: 'CNN', acc: scores.cnn, was: SCORES.plain.cnn },
  ];
  const left = wide ? second + side + 44 : 0;
  const width = wide ? w - left : (w - 22) / 2;
  const each = Math.max((side + 6) / 2, 107); // 一個網路要多高，字才不會疊到下一個
  rows.forEach((row, i) => {
    const x0 = wide ? left : i * (width + 22);
    const y0 = wide ? cap - 6 + i * each : cap + side + 18;
    const big = wide ? Math.min(76, side * 0.3) : 54;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${wide ? 16 : 14}px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(row.name, x0, y0 + 16);
    ctx.font = `900 ${big}px ${MONO}`;
    ctx.fillStyle = guess ? INK.white : INK.faint;
    ctx.fillText(guess ? String(guess[i].digit) : '?', x0, y0 + 24 + big * 0.86);
    const tx = x0 + big * 0.6 + 18;
    ctx.font = `${wide ? 14 : 12}px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(guess ? `把握 ${Math.round(guess[i].p * 100)}%` : '', tx, y0 + 40);
    ctx.fillText('考 2,000 題', tx, y0 + (wide ? 64 : 58));
    // 位子換掉以後變差的那個亮紅
    ctx.font = `700 ${wide ? 22 : 18}px ${MONO}`;
    ctx.fillStyle = row.acc < row.was - 0.02 ? INK.red : INK.text;
    ctx.fillText(`${(row.acc * 100).toFixed(1)}%`, tx, y0 + (wide ? 88 : 79));
    if (wide && i === 0) {
      ctx.strokeStyle = INK.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + each - 9);
      ctx.lineTo(x0 + width, y0 + each - 9);
      ctx.stroke();
    }
  });
  return { side, cap, cell };
}

export default defineCell({
  ask: '像素全部換位子，誰還認得？',
  invite: '點第三行，讓 784 個像素換位子。也可以在黃框裡自己寫。',
  code: `
    perm = torch.randperm(28 * 28)  # 一張固定的座位表
    x, label = test[[[i]]]
    [[shuffle|x = x.flatten()[perm].view(1, 28, 28)]]  # 全部換位子

    train_model(mlp)  # 兩個都拿換過的圖重新練
    train_model(cnn)
    print(f"全連接網路準確率：{evaluate(mlp):.1%}")
    print(f"CNN 準確率：{evaluate(cnn):.1%}")
  `,
  params: {
    i: num(0, { min: 0, max: TESTS - 1, label: '第幾張測試圖' }),
    shuffle: snip(false, { label: '每個像素照座位表換位子' }),
  },
  height: 320,
  demo: [{ set: 'shuffle', to: true, hold: 3200 }],
  note: '四個網路（兩種結構，換不換位子）先在 Mac 上照 notebook 的設定練好，壓成 8 位元，在你的瀏覽器裡辨認。你寫的字會先縮放、置中，跟 MNIST 的處理一樣。',
  leaves: 'CNN 考 94 分。可是它是真的看懂了，還是把答案背起來了？',

  run(out) {
    giveBack(out, { shuffle: false });
    let nets: Nets | null = null;
    const blank = () => new Float32Array(S * S);
    const view: View = { pad: blank(), x: blank(), walk: 0, seat: Array.from({ length: S * S }, (_, i) => i), shuffle: false, guess: null, label: null, drawn: false };
    let grid = { side: 1, cap: 0, cell: 1 };
    const stage = out.canvas({ height: (w) => (w >= 600 ? [234, clamp(Math.round(w * 0.29) + 34, 234, 300)] : [272, 300]), label: '同一張圖，兩個網路各自的答案' }, (ctx, w, h) => {
      grid = draw(ctx, w, h, view);
    });

    const think = () => {
      if (!nets) return;
      view.guess = view.x.some((v) => v > 0.1) ? judge(nets, view.x, view.shuffle) : null;
      const [a, b] = view.guess ?? [];
      stage.label = a && b ? `全連接網路說是 ${a.digit}，CNN 說是 ${b.digit}` : '還沒有字';
      if (view.shuffle) out.say('你看是雪花，全連接照樣考 89 分。靠左鄰右舍的 CNN，從 94 掉到 85。');
      else if (view.drawn && a && b) out.say(a.digit === b.digit ? `兩個都說是 ${a.digit}。現在點第三行，把你的字打散。` : `全連接說 ${a.digit}，CNN 說 ${b.digit}。點第三行打散試試。`);
      else out.say(`考 2,000 題，CNN 94 分，全連接 89 分。差在哪？點第三行就知道。`);
    };
    const pick = (i: number) => {
      view.drawn = false;
      view.pad = view.x = nets!.tests[i];
      think();
    };
    const ready = grab(out, ['pytorch-mnist-plain.bin', 'pytorch-mnist-shuffled.bin'], async ([a, b]) => {
      nets = readNets(await a.arrayBuffer(), await b.arrayBuffer());
      nets.perm.forEach((from, to) => ((view.seat as number[])[from] = to));
    });

    out.loop((dt) => {
      const goal = view.shuffle ? 1 : 0;
      view.walk = out.reduced ? goal : clamp(view.walk + Math.sign(goal - view.walk) * dt * 0.8, 0, 1);
      if (view.walk === goal && !writing) return false;
    });

    let writing = false;
    /** 毛筆粗細跟 MNIST 差不多：核心兩格寬，外圍淡一圈 */
    const ink = (x0: number, y0: number, x1: number, y1: number) => {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
      const pad = view.pad;
      for (let k = 0; k <= n; k++) {
        const [cx, cy] = [x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n];
        for (let r = Math.max(0, Math.floor(cy - 3)); r <= Math.min(S - 1, cy + 3); r++) {
          for (let c = Math.max(0, Math.floor(cx - 3)); c <= Math.min(S - 1, cx + 3); c++) {
            const v = clamp(1.75 - Math.hypot(c + 0.5 - cx, r + 0.5 - cy), 0, 1);
            pad[r * S + c] = Math.max(pad[r * S + c], v);
          }
        }
      }
      view.x = tidy(pad);
      think();
    };
    let last = 0;
    stage.drag({
      start: (p) => {
        if (!nets || p.x > grid.side + 8 || p.y < grid.cap - 8 || p.y > grid.cap + grid.side + 8) return false;
        writing = true;
        // 停一下再寫就當作同一個字的下一筆；隔太久、或板子上是考卷，就換新的一張
        if (!view.drawn || p.event.timeStamp - last > 1600) view.pad = blank();
        view.drawn = true;
        const [x, y] = [p.x / grid.cell, (p.y - grid.cap) / grid.cell];
        ink(x, y, x, y);
        sound.noise({ release: 0.06, gain: 0.05, filter: { type: 'bandpass', freq: 3200, q: 1 }, id: 'ink' });
      },
      move: (p) => ink((p.x - p.dx) / grid.cell, (p.y - p.dy - grid.cap) / grid.cell, p.x / grid.cell, (p.y - grid.cap) / grid.cell),
      end: (p) => {
        writing = false;
        last = p.event.timeStamp;
        countRun(out, 'shuffle');
      },
    });

    return async ({ i, shuffle }, changed) => {
      await ready;
      if (!nets) return;
      if (view.shuffle !== shuffle && !out.thumb && changed.length === 1) {
        sound.noise({ attack: 0.12, hold: 0.25, release: 0.5, gain: 0.1, filter: { type: 'bandpass', freq: shuffle ? 900 : 4200, to: shuffle ? 4200 : 900, q: 0.7 }, id: 'seats' });
      }
      view.shuffle = shuffle;
      if (changed.includes('i') || !view.guess) pick(i);
      else think();
    };
  },
});
