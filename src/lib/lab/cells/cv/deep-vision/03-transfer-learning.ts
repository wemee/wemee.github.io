import { clamp, damp } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { parseFeatures, train } from '@/lib/lab/cv/fewshot';
import { bytes, CREDIT, loadPhoto, once, raster, ready } from '@/lib/lab/cv/photo';
import { ZH } from '@/lib/lab/cv/smallnet';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { loadImage } from '@/lib/lab/thumbs/data';

const TRAINED = 'ResNet18_Weights.DEFAULT';
const EPOCHS = 100;
/** 紅燈照片裡那隻狗，排在 100 張考題後面 */
const DOG = 100;
const CROP: [number, number, number, number] = [395, 262, 280, 280];

const loadSheet = once(() => loadImage('/lab/cv/deep-vision/few-shot.webp'));
const features = { yes: once(async () => parseFeatures(await bytes('/lab/cv/deep-vision/resnet-yes.bin'))), no: once(async () => parseFeatures(await bytes('/lab/cv/deep-vision/resnet-no.bin'))) };

export interface View {
  sheet: CanvasImageSource | null;
  dog: CanvasImageSource | null;
  k: number;
  guess: Uint8Array;
  /** 每張考題現在飛到哪裡 */
  at: { x: number; y: number }[];
  hot: number;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const cols = wide ? 10 : 5;
  const cw = w / cols;
  const head = wide ? 46 : 32;
  const foot = wide ? 58 : 38;
  const ch = (h - head) / (10 / cols);
  const per = wide ? 2 : 3;
  const t = Math.min((cw - 8) / per, wide ? 40 : 24);
  return { wide, cols, cw, ch, head, foot, per, t };
}

/** 每張考題該待在哪裡：同一類疊一疊，對的在下面，錯的堆上面 */
export function seats(guess: Uint8Array, w: number, h: number) {
  const { cols, cw, ch, head, foot, per, t } = layout(w, h);
  const out: { x: number; y: number; s: number }[] = [];
  for (let c = 0; c < 10; c++) {
    const pile = Array.from(guess, (g, i) => (g === c ? i : -1)).filter((i) => i >= 0 && i !== DOG);
    pile.sort((a, b) => Number(truth(b) === c) - Number(truth(a) === c));
    const dog = guess[DOG] === c ? t * 1.7 : 0;
    const rows = Math.ceil(pile.length / per);
    const room = ch - foot - 6 - dog;
    const step = Math.min(t + 1, rows > 1 ? (room - t) / (rows - 1) : t);
    const [x0, base] = [(c % cols) * cw + (cw - per * t - (per - 1)) / 2, head + (Math.floor(c / cols) + 1) * ch - foot];
    pile.forEach((i, j) => (out[i] = { x: x0 + (j % per) * (t + 1), y: base - t - Math.floor(j / per) * step, s: t }));
    if (dog) out[DOG] = { x: x0 + (per * t - dog) / 2, y: base - t - (rows - 1) * step - dog - 3, s: dog };
  }
  return out;
}
const truth = (i: number) => (i === DOG ? 5 : Math.floor(i / 10));
export const right = (guess: Uint8Array) => guess.slice(0, 100).reduce((n, g, i) => n + Number(g === truth(i)), 0);

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  if (!v.sheet) return;
  const { wide, cols, cw, ch, head, foot } = layout(w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.textBaseline = 'alphabetic';
  // 每一欄的底：類別名字，和它看過的那幾張
  for (let c = 0; c < 10; c++) {
    const [x, base] = [(c % cols) * cw, head + (Math.floor(c / cols) + 1) * ch - foot];
    ctx.fillStyle = INK.faint;
    ctx.fillRect(x + 3, base + 2, cw - 6, 2);
    const s = wide ? 26 : 20;
    const n = v.k;
    const fan = wide ? Math.min(s * 0.62, (cw - 10 - s) / Math.max(1, n - 1)) : Math.min(8, 20 / Math.max(1, n - 1));
    if (wide) {
      ctx.font = `15px ${SANS}`;
      ctx.fillStyle = INK.text;
      ctx.textAlign = 'center';
      ctx.fillText(ZH[c], x + cw / 2, base + 22);
      const from = x + (cw - s - (n - 1) * fan) / 2;
      for (let j = 0; j < n; j++) ctx.drawImage(v.sheet, j * 32, c * 32, 32, 32, from + j * fan, base + 31, s, s);
    } else {
      ctx.font = `12px ${SANS}`;
      ctx.fillStyle = INK.text;
      ctx.textAlign = 'left';
      const tw = ctx.measureText(ZH[c]).width;
      const total = tw + 5 + s + (n - 1) * fan;
      const from = x + Math.max(1, (cw - total) / 2);
      ctx.fillText(ZH[c], from, base + 21);
      for (let j = 0; j < n; j++) ctx.drawImage(v.sheet, j * 32, c * 32, 32, 32, from + tw + 5 + j * fan, base + 7, s, s);
    }
  }
  const home = seats(v.guess, w, h);
  const one = (i: number, big = false) => {
    const { s } = home[i];
    const { x, y } = v.at[i] ?? home[i];
    const k = big ? 2.4 : 1;
    const S = Math.max(s, big ? 34 : 0) * k;
    const [X, Y] = big ? [clamp(x + s / 2 - S / 2, 2, w - S - 2), clamp(y + s / 2 - S / 2, 2, h - S - 2)] : [x, y];
    const ok = v.guess[i] === truth(i);
    if (i === DOG) ctx.drawImage(v.dog!, X, Y, S, S);
    else ctx.drawImage(v.sheet!, (i % 10) * 32, (10 + Math.floor(i / 10)) * 32, 32, 32, X, Y, S, S);
    const edge = i === DOG ? 3 : big ? 3 : 2;
    if (!ok || i === DOG || big) {
      ctx.strokeStyle = !ok ? INK.red : INK.white;
      ctx.lineWidth = edge;
      ctx.strokeRect(X + edge / 2, Y + edge / 2, S - edge, S - edge);
    }
    return { X, Y, S };
  };
  // 上面的先畫，疊得擠的時候露出來的是每張的上緣
  const order = home.map((_, i) => i).sort((a, b) => home[a].y - home[b].y);
  for (const i of order) if (i !== DOG && i !== v.hot) one(i);
  one(DOG);
  if (v.hot >= 0) {
    const { X, Y, S } = one(v.hot, true);
    const ok = v.guess[v.hot] === truth(v.hot);
    const text = ok ? `${ZH[truth(v.hot)]}，答對` : `是${ZH[truth(v.hot)]}，不是${ZH[v.guess[v.hot]]}`;
    ctx.font = `14px ${SANS}`;
    const tw = ctx.measureText(text).width + 14;
    const [tx, ty] = [clamp(X + S / 2 - tw / 2, 0, w - tw), Y + S + 26 > h ? Y - 26 : Y + S];
    ctx.fillStyle = ok ? INK.white : INK.red;
    ctx.fillRect(tx, ty, tw, 26);
    ctx.fillStyle = INK.well;
    ctx.textAlign = 'center';
    ctx.fillText(text, tx + tw / 2, ty + 18);
  }
  const n = right(v.guess);
  ctx.textAlign = 'left';
  ctx.font = `${wide ? 17 : 14}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  const lead = '100 張考題，答對 ';
  ctx.fillText(lead, 0, wide ? 28 : 20);
  const lw = ctx.measureText(lead).width;
  ctx.font = `700 ${wide ? 34 : 24}px ${MONO}`;
  ctx.fillStyle = INK.white;
  ctx.fillText(String(n), lw + 2, wide ? 32 : 22);
}

export default defineCell({
  ask: '每類只給一張，它學得會嗎？',
  invite: '拖 `range(0)` 讓它學，再把 `weights=` 換成 None。',
  code: `
    model = resnet18(weights=[[weights]])
    for p in model.parameters():
        p.requires_grad = False                     # 凍結整個 backbone
    model.fc = nn.Linear(model.fc.in_features, 10)  # 全新的頭
    opt = torch.optim.Adam(model.fc.parameters(), lr=1e-3)
    x, y = few(train_set, [[k]])   # 每類只給幾張
    for ep in range([[epochs]]):
        opt.zero_grad()
        loss_fn(model(x), y).backward()
        opt.step()
  `,
  params: {
    weights: pick(TRAINED, [TRAINED, 'None'], { label: '看過 ImageNet 的權重，或亂數' }),
    k: num(1, { values: [1, 2, 5, 10], label: '每類給它看幾張' }),
    epochs: num(0, { min: 0, max: EPOCHS, step: 5, label: '練幾輪' }),
  },
  height: 400,
  demo: [{ set: 'epochs', to: 60, ms: 1800, hold: 1500 }],
  note: `${CREDIT}小圖是 CIFAR-10 原圖。凍結的 ResNet-18 先在 Mac 上算好每張圖的 512 維特徵；新頭的 5,130 個參數是在你的瀏覽器裡當場訓練的，每輪把那幾張全看一次。`,
  leaves: '狗、貓的圖不夠，能不能把同一張翻一翻、裁一裁，當成好幾張？',

  run(out) {
    const view: View = { sheet: null, dog: null, k: 1, guess: new Uint8Array(101), at: [], hot: -1 };
    const learned = new Map<string, Uint8Array[]>();
    const stage = out.canvas({ height: (w) => (w >= 620 ? [300, 470] : [270, 420]), label: '一百張考題被分到十類' }, (ctx, w, h) => {
      const home = seats(view.guess, w, h);
      if (view.at.length !== home.length || size !== w * 1e4 + h) {
        view.at = home.map(({ x, y }) => ({ x, y }));
        size = w * 1e4 + h;
      }
      draw(ctx, w, h, view);
    });
    let size = 0;

    out.loop((dt) => {
      if (!view.sheet || !view.at.length) return false;
      const home = seats(view.guess, stage.width, stage.height);
      let gap = 0;
      view.at.forEach((p, i) => {
        const rate = 7 + ((i * 37) % 11) * 0.7; // 有快有慢，才看得出是一張一張飛過去
        p.x = out.reduced ? home[i].x : damp(p.x, home[i].x, rate, dt);
        p.y = out.reduced ? home[i].y : damp(p.y, home[i].y, rate, dt);
        gap = Math.max(gap, Math.abs(p.x - home[i].x), Math.abs(p.y - home[i].y));
      });
      if (gap < 0.3) return false;
    });
    stage.hover((p) => {
      view.hot = -1;
      if (!p || !view.sheet) return;
      const home = seats(view.guess, stage.width, stage.height);
      home.forEach((s, i) => {
        if (p.x >= s.x && p.x < s.x + s.s && p.y >= s.y && p.y < s.y + s.s && (view.hot < 0 || s.y >= home[view.hot].y)) view.hot = i;
      });
    });

    return async ({ weights, k, epochs }, changed) => {
      const pretrained = weights === TRAINED;
      const got = await ready(out, Promise.all([loadSheet(), features[pretrained ? 'yes' : 'no'](), loadPhoto()]));
      if (!got) return;
      const v = out.values;
      if (v.weights !== weights) return; // 等檔案的時候又換了
      view.sheet = got[0];
      view.dog ??= raster(got[2].source, 120, 120, CROP).source;
      const key = `${pretrained}${v.k}`;
      if (!learned.has(key)) learned.set(key, train(got[1], v.k, EPOCHS));
      view.k = v.k;
      view.guess = learned.get(key)![v.epochs];
      stage.draw();
      const n = right(view.guess);
      const dog = view.guess[DOG];
      stage.label = `${pretrained ? '看過 ImageNet' : '亂數'}的 backbone，每類 ${k} 張、練 ${epochs} 輪，100 張考題答對 ${n} 張`;
      if (changed.length > 1 && !v.epochs) out.say(null);
      else if (!v.epochs) out.say(`新頭還是亂數，等於用猜的，對 ${n} 張。`);
      else if (!pretrained) out.say(`同一顆頭、同樣的考題，沒看過世界的 backbone 只對 ${n} 張。`);
      else if (v.k === 1 && v.epochs >= 30) out.say(`每類只看過一張，就對 ${n} 張。後座那隻狗，它說是${ZH[dog]}。`);
      else if (v.epochs >= 30) out.say(`每類 ${v.k} 張，對 ${n} 張。後座那隻狗，它說是${ZH[dog]}。`);
      else out.say(`練 ${v.epochs} 輪，對 ${n} 張。再往右拖。`);
    };
  },
});
