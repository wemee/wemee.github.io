import { clamp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { once, ready } from '@/lib/lab/cv/photo';
import { LIKES } from '@/lib/lab/cv/neurons';
import { ZH } from '@/lib/lab/cv/smallnet';
import { talker } from '@/lib/lab/cv/talk';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { loadImage } from '@/lib/lab/thumbs/data';

/** 牆上只掛每一段的前 30 顆 */
export const SHOWN = 30;
/** 每一段看得到的範圍（感受野）；第 3 段超過整張圖，直接給 32×32 */
export const SEES = [6, 16, 36];
const TILE = [6, 16, 32];

/** 最興奮的九張裡，最多的那一類和它有幾張 */
export function favourite(depth: number, channel: number): { cls: number; count: number } {
  const nine = LIKES[depth - 1].slice(channel * 9, channel * 9 + 9);
  let best = { cls: 0, count: 0 };
  for (let c = 0; c < 10; c++) {
    const count = nine.split(String(c)).length - 1;
    if (count > best.count) best = { cls: c, count };
  }
  return best;
}
/** 九張幾乎都是同一種東西的，有幾顆 */
export const experts = (depth: number) => Array.from({ length: SHOWN }, (_, c) => favourite(depth, c)).filter((f) => f.count >= 7).length;

const loadWalls = once(() => Promise.all([1, 2, 3].map((d) => loadImage(`/lab/cv/deep-vision/neurons-${d}.webp`))));

export interface View {
  walls: CanvasImageSource[] | null;
  depth: number;
  /** 換段數的時候，新的一面從 0 長到 1 */
  fresh: number;
  from: number;
  channel: number;
  hot: number;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  if (wide) {
    const gap = 5;
    const cell = Math.min((h + gap) / 5 - gap, (w * 0.62 + gap) / 6 - gap);
    const wall = 6 * (cell + gap) - gap;
    const x = wall + 34;
    // 說明放下面或放旁邊，看哪一種九張圖比較大
    const [below, beside] = [Math.min(w - x, h - 118), Math.min(h, w - x - 170)];
    return { cols: 6, cell, gap, stacked: below >= beside, big: { x, y: 0, s: Math.max(below, beside) } };
  }
  const gap = 3;
  const cell = (w + gap) / 10 - gap;
  const y = 3 * (cell + gap) + 12;
  return { cols: 10, cell, gap, stacked: false, big: { x: 0, y, s: Math.min(h - y, w * 0.5) } };
}
export const spot = (i: number, w: number, h: number) => {
  const { cols, cell, gap } = layout(w, h);
  return { x: (i % cols) * (cell + gap), y: Math.floor(i / cols) * (cell + gap), s: cell };
};

/** 第 i 顆神經元的九張小圖，3×3 */
function nine(ctx: Ctx, wall: CanvasImageSource, depth: number, i: number, x: number, y: number, s: number, seam: number) {
  const t = TILE[depth - 1];
  const each = (s - seam * 2) / 3;
  for (let j = 0; j < 9; j++) {
    const sx = (i % 10) * t * 3 + (j % 3) * t;
    const sy = Math.floor(i / 10) * t * 3 + Math.floor(j / 3) * t;
    ctx.drawImage(wall, sx, sy, t, t, x + (j % 3) * (each + seam), y + Math.floor(j / 3) * (each + seam), each, each);
  }
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  if (!v.walls) return;
  const { cols, stacked, big } = layout(w, h);
  ctx.imageSmoothingEnabled = false;
  const look = v.hot >= 0 ? v.hot : v.channel;
  for (let i = 0; i < SHOWN; i++) {
    const { x, y, s } = spot(i, w, h);
    // 新的一面從左上往右下翻過來
    const t = clamp(v.fresh * 2 - ((i % cols) + Math.floor(i / cols)) / 14, 0, 1);
    nine(ctx, v.walls[(t > 0 ? v.depth : v.from) - 1], t > 0 ? v.depth : v.from, i, x, y, s, 0);
    if (t > 0 && t < 1) {
      ctx.fillStyle = `rgba(0,43,54,${1 - t})`;
      ctx.fillRect(x, y, s, s);
    }
    if (i !== look) {
      ctx.fillStyle = 'rgba(0,43,54,.18)';
      ctx.fillRect(x, y, s, s);
    }
  }
  const at = spot(look, w, h);
  ctx.strokeStyle = INK.well;
  ctx.lineWidth = 6;
  ctx.strokeRect(at.x, at.y, at.s, at.s);
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = 3;
  ctx.strokeRect(at.x, at.y, at.s, at.s);

  nine(ctx, v.walls[v.depth - 1], v.depth, look, big.x, big.y, big.s, 3);
  const { cls, count } = favourite(v.depth, look);
  const x = stacked ? big.x : big.x + big.s + 18;
  const base = stacked ? big.y + big.s + 32 : big.y + 22;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${stacked ? 22 : 18}px ${SANS}`;
  ctx.fillStyle = INK.white;
  const title = count >= 5 ? `9 張有 ${count} 張是${ZH[cls]}` : '9 張各是各的東西';
  ctx.fillText(title, x, base);
  ctx.font = `14px ${MONO}`;
  ctx.fillStyle = INK.dim;
  const side = Math.min(SEES[v.depth - 1], 32);
  const lines = [`第 ${v.depth} 段，第 ${look} 顆`, side < 32 ? `它一次看 ${side}×${side} 像素` : '它一次看整張 32×32'];
  lines.forEach((t, i) => ctx.fillText(t, x, base + (stacked ? 28 : 30) + i * 22));
  const n = experts(v.depth);
  ctx.font = `14px ${SANS}`;
  ctx.fillStyle = INK.text;
  if (stacked) ctx.fillText(`牆上 ${SHOWN} 顆，${n} 顆認得出一種東西`, x, base + 76);
  else [`牆上 ${SHOWN} 顆，`, `${n} 顆認得出一種東西`].forEach((t, i) => ctx.fillText(t, x, base + 88 + i * 20));
}

export default defineCell({
  ask: '疊三層，它看得懂什麼？',
  invite: '把 `[:1]` 拖到 3，看這面牆上的神經元在看什麼。',
  code: `
    model.eval()   # 訓練好了，三段 conv_block
    maps = []
    with torch.no_grad():
        for x, y in test_loader:
            x, y = x.to(device), y.to(device)
            maps.append(model.features[:[[depth]]](x)[:, [[neuron]]])
    score = torch.cat(maps).flatten(1).amax(1)   # 每張圖讓它多興奮
    best = score.topk(9).indices                 # 最興奮的 9 張
  `,
  params: {
    depth: num(1, { min: 1, max: 3, label: '只用前面幾段' }),
    neuron: num(13, { min: 0, max: SHOWN - 1, label: '第幾顆神經元' }),
  },
  height: 400,
  demo: [{ set: 'depth', to: 3, ms: 1200, hold: 1600 }],
  note: '照 notebook 訓練 6 個 epoch 的網路（測試準確率 81.6%），在 CIFAR-10 的一萬張測試圖上找每顆神經元最興奮的九個位置，只剪下它看得到的那一塊。每一段掛前 30 顆，沒有挑過；九張裡有七張同類，就算它認得出一種東西。',
  leaves: '這面牆花了五萬張照片才練出來。如果你手上每類只有幾張呢？',

  run(out) {
    const say = talker(out);
    const view: View = { walls: null, depth: 1, from: 1, fresh: 1, channel: 13, hot: -1 };
    const stage = out.canvas({ height: (w) => (w >= 620 ? [290, Math.min(460, w * 0.52)] : [250, w * 0.8]), label: '三十顆神經元最興奮的小圖' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      view.fresh = out.reduced ? 1 : Math.min(1, view.fresh + dt / 0.55);
      if (view.fresh >= 1) return false;
    });
    const hit = (p: { x: number; y: number }) => {
      for (let i = 0; i < SHOWN; i++) {
        const { x, y, s } = spot(i, stage.width, stage.height);
        if (p.x >= x - 2 && p.x < x + s + 2 && p.y >= y - 2 && p.y < y + s + 2) return i;
      }
      return -1;
    };
    stage.hover((p) => {
      const i = p ? hit(p) : -1;
      if (i >= 0 && i !== view.hot) sound.tone({ freq: 640 + i * 24, type: 'triangle', attack: 0.001, release: 0.03, gain: 0.05, id: 'neuron' });
      view.hot = i;
      stage.canvas.style.cursor = i >= 0 ? 'pointer' : '';
    });
    stage.tap((p) => {
      const i = hit(p);
      if (i >= 0) out.set('neuron', i);
    });

    return async ({ depth, neuron }, changed) => {
      if (!view.walls) {
        const got = await ready(out, loadWalls());
        if (!got) return;
        view.walls = got;
      }
      if (depth !== view.depth) {
        view.from = view.depth;
        view.depth = depth;
        view.fresh = out.reduced ? 1 : 0;
      }
      view.channel = neuron;
      const { cls, count } = favourite(depth, neuron);
      stage.label = `第 ${depth} 段的 ${SHOWN} 顆神經元，第 ${neuron} 顆最興奮的九張裡有 ${count} 張是${ZH[cls]}`;
      if (changed.length > 1) say(null);
      else if (changed.includes('neuron') && count >= 7) say(`九張有 ${count} 張是${ZH[cls]}。沒人指派過，它自己長成這樣。`);
      else if (depth === 1) say('第 1 段只看得到一小塊，它們在找顏色和邊。');
      else if (depth === 2) say('第 2 段開始有零件：輪子、眼睛、一條水平線。');
      else say(neuron === 13 ? '九張全是狗。沒人指派過它，是它自己長成狗偵測器。' : `第 3 段，${experts(3)} 顆認得出整樣東西。在牆上換一顆看看。`);
    };
  },
});
