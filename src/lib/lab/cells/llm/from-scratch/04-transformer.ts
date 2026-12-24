import { damp } from '@/lib/kit';
import { INK, onRamp, ramp } from '@/lib/lab/colors';
import { CORPUS, VOCAB } from '@/lib/lab/corpus';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { backward, crossEntropy, forward, initGPT, type GPT } from '@/lib/lab/minigpt';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import './phone.css';

const T = 5;
const C = 128;
const WORDS = [...CORPUS].slice(0, T);
const IDS = [...CORPUS].slice(0, T + 1).map((c) => VOCAB.indexOf(c));
const MOST = 12;

export interface Walk {
  /** 每一層（含輸入）字和字之間的 cos 相似度，T×T */
  alike: number[][];
  /** 兩兩平均。1 就是五個字變成同一個向量 */
  blur: number[];
  /** loss 傳回到每一層的梯度大小 */
  grad: number[];
}

/** 同一個 seed 建一隻 MiniGPT(vocab_size, n_layer=L)，讓五個字走一遍，再把 loss 往回傳 */
export function walk({ seed, layers, residual, norm }: { seed: number; layers: number; residual: boolean; norm: boolean }): Walk {
  const key = `${seed}/${layers}/${residual}/${norm}`;
  const old = walked.get(key);
  if (old) return old;
  const gpt = build(seed, layers);
  const tape = forward(gpt, IDS.slice(0, T), { residual, norm });
  const { dHidden } = backward(gpt, tape, crossEntropy(tape, IDS.slice(1), VOCAB.length).dLogits);
  const alike = tape.hidden.map((h) => {
    const size = WORDS.map((_, t) => Math.hypot(...h.subarray(t * C, t * C + C)));
    return Array.from({ length: T * T }, (_, k) => {
      const [i, j] = [Math.floor(k / T), k % T];
      let dot = 0;
      for (let c = 0; c < C; c++) dot += h[i * C + c] * h[j * C + c];
      return dot / (size[i] * size[j]);
    });
  });
  const now = {
    alike,
    blur: alike.map((m) => (m.reduce((a, b) => a + b, 0) - T) / (T * (T - 1))),
    grad: dHidden.map((g) => Math.hypot(...g)),
  };
  walked.set(key, now);
  return now;
}

const walked = new Map<string, Walk>();
let made: { key: string; gpt: GPT } | undefined;
function build(seed: number, layer: number): GPT {
  const key = `${seed}/${layer}`;
  if (made?.key !== key) made = { key, gpt: initGPT({ vocab: VOCAB.length, embd: C, head: 4, layer, block: 64 }, seed) };
  return made!.gpt;
}

const UP = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
/** 0.03 照印，再小就寫成 10 的幾次方 */
export const tiny = (v: number) => {
  if (v >= 0.0095) return v >= 9.95 ? v.toFixed(0) : v >= 0.95 ? v.toFixed(1) : v.toFixed(2);
  if (!(v > 0)) return '0';
  return `10⁻${[...String(Math.round(-Math.log10(v)))].map((d) => UP[Number(d)]).join('')}`;
};

export interface View extends Walk {
  residual: boolean;
  norm: boolean;
}

export function draw(ctx: Ctx, w: number, h: number, { alike, grad, residual, norm }: View) {
  const L = alike.length - 1;
  // 桌機往右走；手機往下走，十二層才放得下
  const down = w < 600;
  const long = down ? h : w;
  const wide = down ? w : h;
  const label = down ? 38 : 26; // 「輸入、1、2…」佔的地方
  const strip = down ? 56 : 54; // 梯度那一排，連標題
  const head = down ? 20 : 0; // 手機的標題要印在最上面
  const pitch = Math.min(down ? 66 : 210, (long - head - 2) / (L + 1));
  const lane = (wide - label - strip) / T;
  const glyph = Math.min(pitch * (down ? 0.86 : 0.7), lane * 0.84, 54);
  const slab = Math.max(3, Math.min(14, pitch * 0.12));
  const pos = (l: number, t: number): [number, number] => {
    const a = head + (l + 0.5) * pitch;
    const b = label + (t + 0.5) * lane;
    return down ? [b, a] : [a, b];
  };
  const bar = (l: number, a: number, thick: number, from: number, size: number) => {
    const at = head + (l + 0.5) * pitch + a - thick / 2;
    if (down) ctx.fillRect(from, at, size, thick);
    else ctx.fillRect(at, from, thick, size);
  };

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 每一層是一片板子，字要穿過去
  for (let l = 1; l <= L; l++) {
    ctx.fillStyle = norm ? '#175163' : '#4b3340';
    bar(l - 0.5, 0, slab, label, lane * T);
  }
  // 殘差：從板子旁邊繞過去的那條線，讓原本的字直接加回來
  if (residual) {
    ctx.strokeStyle = INK.dim;
    ctx.lineWidth = down ? 1.5 : 2;
    ctx.beginPath();
    for (let t = 0; t < T; t++) {
      for (let l = 1; l <= L; l++) {
        const [x0, y0] = pos(l - 1, t);
        const [x1, y1] = pos(l, t);
        const g = glyph * 0.56;
        if (down) (ctx.moveTo(x0, y0 + g), ctx.lineTo(x1, y1 - g));
        else (ctx.moveTo(x0 + g, y0), ctx.lineTo(x1 - g, y1));
      }
    }
    ctx.stroke();
  }

  // 兩個字多像，就疊得多濃。完全一樣的時候，五個字糊成同一坨
  ctx.save();
  ctx.font = `900 ${glyph}px ${SANS}`;
  ctx.fillStyle = INK.white;
  ctx.globalCompositeOperation = 'lighter';
  alike.forEach((m, l) => {
    for (let i = 0; i < T; i++) {
      const row = WORDS.map((_, j) => Math.max(0, m[i * T + j]));
      const sum = row.reduce((a, b) => a + b, 0);
      const [x, y] = pos(l, i);
      row.forEach((v, j) => {
        if (v / sum < 0.01) return;
        ctx.globalAlpha = Math.min(1, v / sum);
        ctx.fillText(WORDS[j], x, y);
      });
    }
  });
  ctx.restore();

  // 第幾層
  ctx.font = `${down ? 13 : 14}px ${MONO}`;
  ctx.fillStyle = INK.dim;
  for (let l = 0; l <= L; l++) {
    const [x, y] = pos(l, 0);
    const text = l === 0 ? '輸入' : pitch > 72 && !down ? `第 ${l} 層` : String(l);
    if (down) ctx.fillText(text, label / 2 - 3, y);
    else ctx.fillText(text, x, 9);
  }

  // 訓練的訊號從最後一層往回傳，傳到這裡還剩幾成
  const from = wide - strip;
  ctx.fillStyle = INK.dim;
  if (down) {
    ctx.font = `13px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText('傳回來的訊號', w, 8);
  } else {
    ctx.font = `14px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('訓練時，訊號從右邊往左傳，傳到這一層還有幾倍', 0, from + 12);
  }
  ctx.textAlign = 'center';
  const lid = down ? 6 : 24;
  grad.forEach((g, l) => {
    const share = g / grad[L];
    const t = Math.max(0, Math.min(1, 1 + Math.log10(Math.max(share, 1e-16)) / 15));
    ctx.fillStyle = ramp('ember', 0.1 + 0.62 * t);
    bar(l, 0, pitch - 2, from + lid, strip - lid);
    ctx.fillStyle = onRamp('ember', 0.1 + 0.62 * t);
    ctx.font = `${Math.min(13, pitch * 0.27 + (down ? 7 : 0))}px ${MONO}`;
    const [x, y] = pos(l, 0);
    if (down) ctx.fillText(tiny(share), wide - (strip - lid) / 2, y);
    else ctx.fillText(tiny(share), x, from + lid + (strip - lid) / 2 + 1);
  });
}

type Choice = { layers: number; residual: boolean; norm: boolean };
/** 那句話。gone 是第幾層開始糊掉，沒糊是 -1；share 是傳回第一層的梯度剩幾倍 */
export function verdict({ layers: L, residual, norm }: Choice, gone: number, share: number, reseeded = false): string | null {
  if (!residual && !norm) return L >= 6 ? `一樣糊，而且訊號傳回最前面只剩 ${tiny(share)} 倍，等於沒收到。` : '字糊了，訊號也一路變小。再疊幾層，看下面那排。';
  if (!residual) {
    if (gone < 0) return `才 ${L} 層，五個字已經開始疊在一起。再疊幾層看看。`;
    return reseeded ? `換一批亂數也一樣，第 ${gone} 層就糊成一團。` : `到第 ${gone} 層就分不出「床」和「月」了。後面疊再多層，看到的都是同一坨。`;
  }
  if (!norm) return L >= 8 ? '只拆 LayerNorm，字還分得開。再把 `x +` 也拆掉，看下面那排。' : '只拆 LayerNorm，字還認得出來。再疊高一點，或把 `x +` 也拆掉。';
  return L >= 8 ? `疊了 ${L} 層，每個字都還是自己。現在點掉 \`x +\`。` : null;
}

export default defineCell({
  ask: '少打「x +」兩個字元，會怎樣？',
  invite: '點掉 `x +`，看五個字走到後面變成什麼。',
  code: `
    torch.manual_seed([[seed]])   # 換一批亂數
    gpt = MiniGPT(vocab_size, n_layer=[[layers]])

    def forward(self, x):  # 每一層都長這樣
        x = [[residual|x +]] self.attn([[norm|self.ln1]](x))  # 殘差連接
        x = [[residual|x +]] self.ff([[norm|self.ln2]](x))
        return x
  `,
  params: {
    seed: num(0, { min: 0, max: 9, label: '亂數種子' }),
    layers: num(3, { min: 1, max: MOST, label: '疊幾層' }),
    residual: snip(true, { label: '殘差連接：把原本的 x 加回來' }),
    norm: snip(true, { label: 'LayerNorm' }),
  },
  height: 320,
  demo: [
    { set: 'layers', to: 8, ms: 1000, hold: 400 },
    { set: 'residual', to: false, hold: 2200 },
  ],
  note: '模型是照 notebook 的尺寸現場建的（每個字 128 個數字，還沒訓練）。字疊得多濃，是兩個字的向量有多像（cos 相似度）。最下面那排是訓練的訊號從最後一層往回傳，傳到每一層還剩幾倍。',
  leaves: '零件組好了，可是裡面全是亂數。餵它讀詩，會變成什麼樣子？',

  run(out) {
    const now = walk(out.values);
    const view: View = { ...now, alike: now.alike.map((m) => [...m]), residual: true, norm: true };
    let target = now;
    const stage = out.canvas({ height: (w) => (w < 600 ? [300, 360] : [280, 340]), label: '五個字穿過每一層' }, (ctx, w, h) => draw(ctx, w, h, view));

    // 一層一層糊過去，看得出是從哪裡開始的
    let age = 0;
    let todo: typeof out.values | null = null;
    let reseeded = false;
    out.loop((dt) => {
      if (todo) {
        // 十二層要算幾十毫秒，拖的時候一格畫面最多算一次
        target = walk(todo);
        tell(todo);
        todo = null;
        age = 0;
      }
      age += dt;
      let moving = false;
      view.alike.forEach((m, l) => {
        if (age < l * 0.05) return void (moving = true);
        m.forEach((v, k) => {
          const to = target.alike[l][k];
          m[k] = out.reduced || Math.abs(v - to) < 0.004 ? to : damp(v, to, 12, dt);
          if (m[k] !== to) moving = true;
        });
      });
      if (!moving) return false;
    });

    const tell = (v: typeof out.values) => {
      const { blur, grad } = target;
      view.alike = target.alike.map((m, l) => view.alike[l] ?? [...m]);
      Object.assign(view, { blur, grad, residual: v.residual, norm: v.norm });
      const L = v.layers;
      const share = grad[0] / grad[L];
      const gone = blur.findIndex((b) => b > 0.95);
      stage.label = `${L} 層。最後一層五個字的平均相似度 ${blur[L].toFixed(2)}，第一層收到的梯度是最後一層的 ${tiny(share)} 倍`;
      out.say(verdict(v, gone, share, reseeded));
    };
    return (v, changed) => {
      todo = v;
      reseeded = changed.length === 1 && changed[0] === 'seed';
    };
  },
});
