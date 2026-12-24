import { clamp, ease, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { grab } from '@/lib/lab/pytorch/grab';
import { beforeGiveBack, giveBack } from '@/lib/lab/pytorch/handoff';
import { manualSeed, softmax } from '@/lib/lab/torch';

/** 牆上的照片：CIFAR-10 測試集裡各 48 張馬和船，順序打散 */
const PHOTOS = 96;
const EACH = PHOTOS / 2;
const DIM = 512;
/** 一開始拿來示範的那一對 */
const [HORSE, SHIP] = [1, 5];

export interface Wall {
  /** 0 是馬、1 是船 */
  label: Uint8Array;
  /** 第幾匹馬、第幾艘船，是牆上的哪一張 */
  horses: number[];
  ships: number[];
  /** resnet18 去掉最後一層之後，每張照片吐出的 512 個數字 */
  trained: Float32Array[];
  random: Float32Array[];
}

export function readWall(bytes: ArrayBuffer): Wall {
  const view = new DataView(bytes);
  const label = new Uint8Array(bytes, 8, PHOTOS);
  const features = (k: number) =>
    Array.from({ length: PHOTOS }, (_, i) =>
      Float32Array.from(new Uint8Array(bytes, 8 + PHOTOS + (k * PHOTOS + i) * DIM, DIM), (v) => v * view.getFloat32(k * 4, true)),
    );
  const all = [...label.keys()];
  return {
    label,
    horses: all.filter((i) => !label[i]),
    ships: all.filter((i) => label[i]),
    trained: features(0),
    random: features(1),
  };
}

/** notebook 的 train_clf：一層 nn.Linear(512, 2)，Adam、lr=1e-3、80 輪，每輪看完所有示範 */
export function trainClf(X: Float32Array[], y: number[], epochs = 80, lr = 1e-3) {
  const rng = manualSeed(0);
  const w = rng.linear(DIM, 2).data; // 一列 512 個，先馬後船
  const all = new Float64Array(w.length + 2);
  all.set(w);
  for (const j of [0, 1]) all[w.length + j] = (rng.rand() * 2 - 1) / Math.sqrt(DIM);
  const [m, v, g] = [0, 0, 0].map(() => new Float64Array(all.length));
  const logits = (x: Float32Array) => {
    const out = [all[DIM * 2], all[DIM * 2 + 1]];
    for (let i = 0; i < DIM; i++) {
      out[0] += all[i] * x[i];
      out[1] += all[DIM + i] * x[i];
    }
    return out;
  };
  for (let t = 1; t <= epochs; t++) {
    g.fill(0);
    X.forEach((x, k) => {
      const p = softmax(logits(x));
      for (const j of [0, 1]) {
        const e = (p[j] - (y[k] === j ? 1 : 0)) / X.length;
        for (let i = 0; i < DIM; i++) g[j * DIM + i] += e * x[i];
        g[DIM * 2 + j] += e;
      }
    });
    for (let i = 0; i < all.length; i++) {
      m[i] = 0.9 * m[i] + 0.1 * g[i];
      v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
      all[i] -= (lr * (m[i] / (1 - 0.9 ** t))) / (Math.sqrt(v[i] / (1 - 0.999 ** t)) + 1e-8);
    }
  }
  return logits;
}

/** 教兩張，剩下 94 張每張說「比較像船」多少（負的是馬） */
export function sortWall(wall: Wall, trained: boolean, horse: number, ship: number) {
  const features = trained ? wall.trained : wall.random;
  const taught = [wall.horses[horse], wall.ships[ship]];
  const logits = trainClf(
    taught.map((i) => features[i]),
    [0, 1],
  );
  const lean = features.map((x) => {
    const [a, b] = logits(x);
    return b - a;
  });
  let right = 0;
  lean.forEach((v, i) => {
    if (!taught.includes(i) && v > 0 === !!wall.label[i]) right++;
  });
  return { taught, lean, right };
}

export interface Spot {
  x: number;
  y: number;
  s: number;
}

/**
 * 每張照片的位子。它說是馬的從左邊排進來、說是船的從右邊排進來，越有把握越靠外。
 * 教的那兩張放大，擺在中間。
 */
export function seats(w: number, h: number, lean: ArrayLike<number>, taught: number[]) {
  const wide = w >= 600;
  const head = wide ? 24 : 98;
  const rows = wide ? 7 : 8;
  const cell = Math.min((h - head) / rows, wide ? (w - 230) / 14 : (w - 34) / 12);
  const spots: Spot[] = new Array(lean.length);
  const side = (list: number[], from: number, dir: 1 | -1) =>
    list.forEach((i, k) => {
      const col = Math.floor(k / rows);
      spots[i] = { x: from + dir * col * cell + (dir < 0 ? -cell : 0), y: head + (k % rows) * cell, s: cell };
    });
  const rest = Array.from({ length: lean.length }, (_, i) => i).filter((i) => !taught.includes(i));
  const horses = rest.filter((i) => lean[i] <= 0).sort((a, b) => lean[a] - lean[b]);
  const ships = rest.filter((i) => lean[i] > 0).sort((a, b) => lean[b] - lean[a]);
  side(horses, 0, 1);
  side(ships, w, -1);
  // 兩堆中間的空地
  const used = [horses, ships].map((l) => Math.ceil(l.length / rows) * cell);
  const mid = (used[0] + (w - used[1])) / 2;
  const big = wide ? Math.min(92, (w - used[0] - used[1]) / 2 - 22) : 56;
  if (wide) {
    spots[taught[0]] = { x: mid - big - 8, y: head + 20, s: big };
    spots[taught[1]] = { x: mid + 8, y: head + 20, s: big };
  } else {
    spots[taught[0]] = { x: 0, y: 20, s: big };
    spots[taught[1]] = { x: w - big, y: 20, s: big };
  }
  return { spots, mid, big, head, cell, count: [horses.length, ships.length] };
}

/** 現在每張照片飛到哪裡 */
function where(to: Spot[], { from, fly }: { from: Spot[] | null; fly: number }): Spot[] {
  return to.map((b, i) => {
    const a = from?.[i] ?? b;
    const t = ease.inOutCubic(clamp(fly * 1.5 - ((i * 37) % 48) / 96, 0, 1));
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s: a.s + (b.s - a.s) * t };
  });
}

export interface View {
  photos: CanvasImageSource | null;
  label: ArrayLike<number>;
  lean: number[];
  taught: number[];
  /** 從哪裡飛來 */
  from: Spot[] | null;
  /** 0 剛出發、1 到了 */
  fly: number;
  right: number;
  hover: number | null;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 600;
  const plan = seats(w, h, v.lean, v.taught);
  const { spots, mid, big, head, count } = plan;
  const now = where(spots, v);

  ctx.textBaseline = 'alphabetic';
  ctx.font = `${wide ? 14 : 13}px ${SANS}`;
  ctx.fillStyle = INK.text;
  const tag = wide ? 16 : head - 6;
  ctx.textAlign = 'left';
  ctx.fillText(`它說是馬 ${count[0]}`, 0, tag);
  ctx.textAlign = 'right';
  ctx.fillText(`它說是船 ${count[1]}`, w, tag);

  const photo = (i: number, { x, y, s }: Spot) => {
    if (v.photos) ctx.drawImage(v.photos, (i % 12) * 32, Math.floor(i / 12) * 32, 32, 32, x + 1, y + 1, s - 2, s - 2);
    else ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
  };
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const settled = v.fly >= 1;
  now.forEach((spot, i) => {
    if (v.taught.includes(i)) return;
    photo(i, spot);
      // 分錯的框紅，飛到了才揭曉
    if (settled && v.lean[i] > 0 !== !!v.label[i]) {
      ctx.strokeStyle = INK.red;
      ctx.lineWidth = wide ? 3.5 : 3;
      const e = ctx.lineWidth / 2 + 0.5;
      ctx.strokeRect(spot.x + e, spot.y + e, spot.s - e * 2, spot.s - e * 2);
    }
  });
  if (v.hover !== null && settled && !v.taught.includes(v.hover)) {
    const { x, y, s } = now[v.hover];
    const g = wide ? 10 : 7;
    ctx.save();
    ctx.shadowColor = INK.well;
    ctx.shadowBlur = 12;
    photo(v.hover, { x: clamp(x - g, 0, w - s - g * 2), y: clamp(y - g, 0, h - s - g * 2), s: s + g * 2 });
    ctx.restore();
  }

  v.taught.forEach((i, k) => {
    const spot = now[i];
    photo(i, spot);
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 2;
    ctx.strokeRect(spot.x, spot.y, spot.s, spot.s);
    if (!settled) return;
    ctx.font = `700 ${wide ? 14 : 13}px ${SANS}`;
    ctx.fillStyle = INK.white;
    if (wide) {
      ctx.textAlign = 'center';
      ctx.fillText(k ? '這是船' : '這是馬', spot.x + big / 2, spot.y - 8);
    } else {
      ctx.textAlign = k ? 'right' : 'left';
      ctx.fillText(k ? '教它：這是船' : '教它：這是馬', k ? w : 0, 13);
    }
  });

  // 成績
  ctx.textAlign = 'center';
  const base = wide ? head + big + 88 : 62;
  ctx.font = `900 ${wide ? 60 : 44}px ${MONO}`;
  ctx.fillStyle = INK.white;
  if (settled) ctx.fillText(String(v.right), wide ? mid : w / 2, base);
  ctx.font = `${wide ? 14 : 13}px ${SANS}`;
  ctx.fillStyle = INK.text;
  ctx.fillText(settled ? '94 張裡分對' : '分類中', wide ? mid : w / 2, base + (wide ? 26 : 20));
  return plan;
}

/** 照片還在下載：先畫空的位子 */
function vacant(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = INK.well;
  const half = Array.from({ length: PHOTOS }, (_, i) => (i % 2 ? 1 : -1));
  for (const { x, y, s } of seats(w, h, half, [0, 1]).spots) ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
}

const TRAINED = 'ResNet18_Weights.DEFAULT';

export default defineCell({
  ask: '只教一張，它會分幾張？',
  invite: '點一匹馬或一艘船，換它當示範，看整面牆重分。',
  code: `
    weights = [[weights]]
    resnet = models.resnet18(weights=weights)
    feature_extractor = nn.Sequential(*list(resnet.children())[:-1])  # 拆掉 fc

    demo = [horses[[[horse]]], ships[[[ship]]]]  # 示範只有兩張
    Xtr, ytr = extract(demo)
    linear = train_clf(nn.Linear(512, 2), Xtr, ytr)
  `,
  params: {
    weights: pick(TRAINED, [TRAINED, 'None'], { label: '用練過的權重，還是亂數' }),
    horse: num(HORSE, { min: 0, max: EACH - 1, label: '用第幾匹馬當示範' }),
    ship: num(SHIP, { min: 0, max: EACH - 1, label: '用第幾艘船當示範' }),
  },
  height: 320,
  demo: [{ set: 'weights', to: 'None', hold: 2600 }],
  note: '照片是 CIFAR-10 測試集的 48 匹馬、48 艘船。resnet18 太大，512 個特徵先在 Mac 上算好（照片放大到 224）；最後那一層是真的在你的瀏覽器裡訓練。',
  leaves: '模型練好了，可是它還關在 notebook 裡。怎麼把它帶出去？',

  run(out) {
    giveBack(out);
    let wall: Wall | null = null;
    let photos: ImageBitmap | null = null;
    let loud = false;
    let plan: ReturnType<typeof seats> | null = null;
    const view: View = { photos: null, label: [], lean: [], taught: [], from: null, fly: 1, right: 0, hover: null };
    const stage = out.canvas({ height: (w) => (w >= 600 ? [240, clamp(Math.round((w - 230) / 2) + 26, 240, 320)] : [276, 306]), label: '照片牆' }, (ctx, w, h) => {
      if (view.photos) plan = draw(ctx, w, h, view);
      else vacant(ctx, w, h);
    });
    const ready = grab(out, ['pytorch-horse-ship.bin', 'pytorch-horse-ship.webp'], async ([bytes, image]) => {
      photos = await createImageBitmap(await image.blob());
      wall = readWall(await bytes.arrayBuffer());
      view.label = wall.label;
    });

    out.loop((dt) => {
      if (view.fly >= 1) return false;
      view.fly = Math.min(1, view.fly + dt / 0.95);
      if (view.fly === 1 && loud) {
        // 分得越好，收尾的和弦越高
        const root = 48 + Math.round((view.right / 94) * 24);
        sound.chord([root, root + 4, root + 7].map((n) => 440 * 2 ** ((n - 69) / 12)), { release: 0.5, gain: 0.05, id: 'sorted' });
      }
    });
    const at = (x: number, y: number) => {
      const i = plan ? where(plan.spots, view).findIndex((s) => x >= s.x && x < s.x + s.s && y >= s.y && y < s.y + s.s) : -1;
      return i < 0 ? null : i;
    };
    stage.hover((p) => {
      view.hover = p && at(p.x, p.y);
      stage.canvas.style.cursor = view.hover === null ? '' : 'pointer';
    });
    let pressed: number | null = null;
    beforeGiveBack(out, (e) => {
      const { left, top, width } = stage.canvas.getBoundingClientRect();
      const zoom = stage.width / width;
      pressed = e.target === stage.canvas ? at((e.clientX - left) * zoom, (e.clientY - top) * zoom) : null;
    });
    stage.tap(() => {
      const i = pressed;
      if (i === null || !wall || view.taught.includes(i)) return;
      view.hover = null;
      if (wall.label[i]) out.set('ship', wall.ships.indexOf(i));
      else out.set('horse', wall.horses.indexOf(i));
    });

    return async ({ weights, horse, ship }, changed) => {
      await ready;
      if (!wall) return;
      const first = !view.photos;
      if (first) view.photos = photos;
      const { lean, taught, right } = sortWall(wall, weights === TRAINED, horse, ship);
      // 從現在的位子出發，不管上一趟飛完了沒
      view.from = first || !plan ? null : where(plan.spots, view);
      Object.assign(view, { lean, taught, right, fly: view.from && !out.reduced ? 0 : 1 });
      loud = !first && !out.thumb;
      if (loud) sound.noise({ attack: 0.1, hold: 0.2, release: 0.5, gain: 0.07, filter: { type: 'bandpass', freq: 1400, to: 3600, q: 0.8 }, id: 'fly' });
      stage.label = `教一匹馬、一艘船，剩下 94 張分對 ${right} 張`;
      if (weights !== TRAINED) out.say(`同樣的網路、同樣兩張示範，權重換成亂數，只分對 ${right} 張。`);
      else if (right === 94) out.say('94 張全對！2,304 種配法裡只有這一種，被你找到了。');
      else if (changed.length === 1 && changed[0] === 'weights') out.say(`練過的回來了，分對 ${right}。它早就會看，你只教了名字。`);
      else out.say(`這一對分對 ${right} 張。2,304 種配法裡，有一種能全對。`);
    };
  },
});
