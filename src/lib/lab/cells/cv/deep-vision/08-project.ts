import { clamp, createLoop, damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { BUTTON_CSS, bytes, CREDIT, loadPhoto, once, PHOTO, photoPicker, raster, ready, style, type Raster } from '@/lib/lab/cv/photo';
import { REJECTED } from '@/lib/lab/cv/rejected';
import { CLASSES, normalize, shrink, SmallNet, ZH } from '@/lib/lab/cv/smallnet';
import { talker, touched } from '@/lib/lab/cv/talk';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { softmax } from '@/lib/lab/torch';

const loadNet = once(async () => new SmallNet(await bytes('/lab/cv/deep-vision/smallnet.bin')));

/** 一開始框著狗。邊長 152 剛好裝得下紅燈，拖到左上角也裝得下 */
export const START = { left: 524, top: 316, side: 152 } as const;

/** 照片裡有什麼，標準答案是人工框的。word 是它該說的那個詞，沒有就是它根本沒學過 */
export const THINGS: { name: string; word?: number; box: [x1: number, y1: number, x2: number, y2: number] }[] = [
  { name: '狗', word: 5, box: [392, 318, 672, 476] },
  { name: '紅燈', box: [0, 55, 118, 100] },
  { name: '招牌', box: [168, 138, 238, 208] },
  { name: '招牌', box: [706, 25, 745, 185] },
  { name: '安全帽', box: [458, 205, 540, 290] },
  { name: '安全帽', box: [172, 202, 230, 262] },
  { name: '後照鏡', box: [235, 532, 362, 620] },
  { name: '監視器箱', box: [780, 62, 868, 176] },
  { name: '腳踏車', box: [685, 330, 782, 436] },
  { name: '卡車', word: 9, box: [590, 222, 657, 312] },
  { name: '卡車', word: 9, box: [870, 258, 948, 304] },
  { name: '天空', box: [130, 0, 700, 118] },
  { name: '天空', box: [480, 0, 700, 170] },
  { name: '磚道', box: [740, 470, 1024, 768] },
];
/** 框著 THINGS 裡的哪一樣，-1 是都不算。看框住的面積：露出七成以上，在框裡也佔一成二以上 */
export function lookingAt(left: number, top: number, side: number): number {
  let [best, most] = [-1, 0.12];
  THINGS.forEach(({ box: [a, b, c, d] }, i) => {
    const both = Math.max(0, Math.min(c, left + side) - Math.max(a, left)) * Math.max(0, Math.min(d, top + side) - Math.max(b, top));
    const share = both / (side * side);
    if (both / Math.min((c - a) * (d - b), side * side) >= 0.7 && share > most) [best, most] = [i, share];
  });
  return best;
}

/** 考過的一樣東西：它的答案留在照片上 */
export interface Pin {
  /** 框的正中央，照片像素 */
  x: number;
  y: number;
  said: number;
  p: number;
  right: boolean;
}

export interface View {
  photo: CanvasImageSource | null;
  /** 縮成 32×32 之後，它真正看到的 */
  tiny: CanvasImageSource | null;
  box: { x: number; y: number; side: number };
  probs: Float32Array;
  reject: number;
  /** THINGS 的編號 → 它的答案 */
  pins: Map<number, Pin>;
  /** 正框著哪一樣，它的標籤先不畫 */
  now: number;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  // 手機：照片和它看到的小圖並排，答案寫在下面
  const pw = Math.min(((wide ? h : h - 100) * PHOTO.w) / PHOTO.h, w * (wide ? 0.66 : 0.72));
  const x = pw + (wide ? 34 : 12);
  return { wide, pw, ph: (pw * PHOTO.h) / PHOTO.w, k: pw / PHOTO.w, x, tiny: wide ? clamp(h * 0.33, 84, 132) : Math.min(w - x, 110) };
}

/** 照片上的一張標籤，x、y 是正中央 */
export interface Tag {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 標籤不能出照片，也不能壓到先貼的：先貼的不動，後貼的挪到最近的空位 */
export function spread<T extends Tag>(tags: T[], w: number, h: number): T[] {
  const GAP = 3;
  const set: T[] = [];
  for (const t of tags) {
    const [right, low] = [w - t.w / 2 - 2, h - t.h / 2 - 2];
    const [x0, y0] = [clamp(t.x, t.w / 2 + 2, right), clamp(t.y, t.h / 2 + 2, low)];
    // 最近的空位不是原地，就是緊貼著某一張的上下左右
    const xs = [x0, ...set.flatMap((b) => [-1, 1].map((s) => b.x + s * ((b.w + t.w) / 2 + GAP)))].filter((x) => x >= t.w / 2 && x <= right + 2);
    const ys = [y0, ...set.flatMap((b) => [-1, 1].map((s) => b.y + s * ((b.h + t.h) / 2 + GAP)))].filter((y) => y >= t.h / 2 && y <= low + 2);
    const free = (x: number, y: number) => set.every((b) => Math.abs(x - b.x) > (b.w + t.w) / 2 + GAP - 0.01 || Math.abs(y - b.y) > (b.h + t.h) / 2 + GAP - 0.01);
    let [bx, by, least] = [x0, y0, Infinity];
    for (const x of xs) {
      for (const y of ys) {
        const far = Math.hypot(x - x0, y - y0);
        if (far < least && free(x, y)) [bx, by, least] = [x, y, far];
      }
    }
    set.push({ ...t, x: bx, y: by });
  }
  return set;
}

/** 99.6% 不寫成 100%，0.2% 不寫成 0% */
export const percent = (p: number) => `${p > 0.995 || p < 0.01 ? Math.min(p * 100, 99.9).toFixed(1) : Math.round(p * 100)}%`;

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, pw, ph, k, tiny, x } = layout(w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (v.photo) ctx.drawImage(v.photo, 0, 0, PHOTO.w, ph / k, 0, 0, pw, ph);
  // 觀景窗外面壓暗
  const [bx, by, s] = [v.box.x * k, v.box.y * k, v.box.side * k];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, pw, ph);
  ctx.clip();
  ctx.beginPath();
  ctx.rect(0, 0, pw, ph);
  ctx.rect(bx, by, s, s);
  ctx.fillStyle = 'rgba(0,20,28,.58)';
  ctx.fill('evenodd');
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = 4;
  const arm = Math.min(22, s * 0.3);
  for (const [cx, cy, dx, dy] of [[bx, by, 1, 1], [bx + s, by, -1, 1], [bx, by + s, 1, -1], [bx + s, by + s, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * arm);
    ctx.stroke();
  }
  // 考過的東西，它說是什麼就貼什麼
  ctx.font = `700 ${wide ? 15 : 13}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tags = [...v.pins].filter(([i]) => i !== v.now).map(([, pin]) => {
    const out = pin.p < v.reject;
    const text = out ? '不知道' : ZH[pin.said];
    return { x: pin.x * k, y: pin.y * k, w: ctx.measureText(text).width + (wide ? 16 : 10), h: wide ? 26 : 20, text, paint: out ? INK.dim : pin.right ? INK.green : INK.white };
  });
  for (const t of spread(tags, pw, ph)) {
    ctx.fillStyle = t.paint;
    ctx.fillRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h);
    ctx.fillStyle = INK.well;
    ctx.fillText(t.text, t.x, t.y + 1);
  }
  ctx.restore();

  ctx.imageSmoothingEnabled = false;
  if (v.tiny) ctx.drawImage(v.tiny, x, 0, tiny, tiny);
  ctx.imageSmoothingEnabled = true;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${wide ? 14 : 13}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  const [cx, cy] = wide ? [x + tiny + 14, tiny - 24] : [x, tiny + 20];
  ctx.fillText('縮成 32×32，', cx, cy);
  ctx.fillText('它看到這樣', cx, cy + 20);
  if (v.pins.size > 1) {
    const n = [...v.pins.values()].filter((q) => (v.reject > 0 ? q.p < v.reject : q.right)).length;
    ctx.fillStyle = INK.text;
    [`考了 ${v.pins.size} 樣，`, `${v.reject > 0 ? '退掉' : '答對'} ${n} 樣`].forEach((t, i) => ctx.fillText(t, cx, (wide ? 14 : cy + 46) + i * 20));
  }

  const order = Array.from(v.probs, (_, i) => i).sort((a, b) => v.probs[b] - v.probs[a]).slice(0, 3);
  const best = v.probs[order[0]];
  const quiet = best < v.reject;
  const tx = wide ? x : 0;
  const room = w - tx;
  let base = wide ? tiny + (h < 340 ? 46 : 58) : ph + 34;
  ctx.font = `700 ${wide ? 34 : 24}px ${SANS}`;
  ctx.fillStyle = quiet ? INK.dim : INK.white;
  ctx.fillText(quiet ? '不知道' : `這是${ZH[order[0]]}`, tx, base);
  if (!quiet) {
    const text = percent(best);
    ctx.font = `700 ${wide ? (text.length > 3 ? 24 : 28) : 20}px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(text, w, base);
  }
  base += wide ? 20 : 12;
  const gap = wide ? (h - base) / 3 : 20;
  order.slice(0, wide ? 3 : 1).forEach((c, i) => {
    const top = base + i * Math.min(gap, 46);
    const bar = wide ? 13 : 10;
    ctx.fillStyle = INK.raise;
    ctx.fillRect(tx, top, room, bar);
    ctx.fillStyle = i || quiet ? INK.faint : INK.cyan;
    ctx.fillRect(tx, top, Math.max(2, room * v.probs[c]), bar);
    if (v.reject > 0 && !i) {
      ctx.fillStyle = INK.red;
      ctx.fillRect(tx + room * v.reject - 1.5, top - 5, 3, bar + 10);
    }
    if (wide) {
      ctx.font = `13px ${MONO}`;
      ctx.fillStyle = INK.dim;
      ctx.textAlign = 'left';
      ctx.fillText(CLASSES[c], tx, top + bar + 17);
      ctx.textAlign = 'right';
      ctx.fillText(`${(v.probs[c] * 100).toFixed(1)}%`, w, top + bar + 17);
    }
  });
  if (!wide) {
    ctx.font = `13px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'left';
    ctx.fillText('再來是' + order.slice(1).map((c) => `${ZH[c]} ${percent(v.probs[c])}`).join('、'), tx, base + 32);
  }
}

export default defineCell({
  ask: '拿紅燈考它，它會說不知道嗎？',
  invite: '拖著黃框去看紅燈、天空、磚道，看它怎麼答。',
  code: `
    model.eval()   # 練好了，只拿來問
    left, top, side = [[left]], [[top]], [[side]]
    pil_img = photo.crop((left, top, left + side, top + side))
    x = test_tf(pil_img).unsqueeze(0)   # 縮小、正規化
    with torch.no_grad():
        probs = model(x).softmax(1)[0]
    top3 = probs.topk(3)
    if probs.max() < [[reject]]: print("不知道")
  `,
  params: {
    left: num(START.left, { min: 0, max: 984, step: 4, label: '框的左邊' }),
    top: num(START.top, { min: 0, max: 728, step: 4, label: '框的上邊' }),
    side: num(START.side, { min: 40, max: 768, step: 4, label: '框多大' }),
    reject: num(0, { min: 0, max: 0.99, step: 0.01, digits: 2, label: '把握低於多少就說不知道' }),
  },
  height: 400,
  demo: [
    { set: 'left', to: 0, ms: 1300, hold: 0 },
    { set: 'top', to: 8, ms: 1000, hold: 1600 },
  ],
  note: `${CREDIT}notebook 用 ResNet-18；這裡為了塞進瀏覽器，換成第 02 堂那種小 CNN 的瘦身版，11 萬個參數，一樣用 CIFAR-10 訓練。你的照片和鏡頭畫面只在這台裝置上算，不會傳出去。`,
  leaves: '它會的只有這十個詞。換一批照片重新訓練，它就能認你想認的東西。',

  run(out) {
    let net: SmallNet | null = null;
    let photo: Raster | null = null;
    let mine = false;
    let video: HTMLVideoElement | null = null;
    let mirror = false;
    let rest = 0;
    let heard = -2;
    let target = new Float32Array(10).fill(0.1);
    const say = talker(out);
    const view: View = { photo: null, tiny: null, box: { x: START.left, y: START.top, side: START.side }, probs: new Float32Array(10).fill(0.1), reject: 0, pins: new Map(), now: -1 };
    const stage = out.canvas({ height: (w) => (w >= 620 ? [290, Math.min(430, w * 0.495)] : [270, w * 0.54 + 100]), label: '照片與觀景窗' }, (ctx, w, h) => draw(ctx, w, h, view));

    const look = () => {
      if (!net || !photo) return;
      const { left, top, side, reject } = out.values;
      const [x, y] = [Math.min(left, PHOTO.w - side), Math.min(top, PHOTO.h - side)];
      view.box = { x, y, side };
      view.reject = reject;
      view.now = mine ? -1 : lookingAt(x, y, side);
      const rgb = shrink(photo, x, y, side);
      view.tiny = bitmap(32, 32, (r, c) => [rgb[r * 32 + c], rgb[1024 + r * 32 + c], rgb[2048 + r * 32 + c]]);
      target = Float32Array.from(softmax(Array.from(net.forward(normalize(rgb)))));
    };
    /** 鏡頭或自己的照片：裁成和這張一樣的 4:3 */
    const cover = (img: CanvasImageSource, w: number, h: number) => {
      const s = Math.min(w / 4, h / 3);
      return raster(img, PHOTO.w, PHOTO.h, [(w - s * 4) / 2, (h - s * 3) / 2, s * 4, s * 3]);
    };

    // out.loop 睡著以後，只有改了程式碼或碰到圖才會醒；換照片、開鏡頭都不算，所以自己管
    const loop = createLoop({ element: out.el, update: (dt) => step(dt) || loop.pause(), render: () => stage.draw() });
    out.signal.addEventListener('abort', () => loop.destroy());
    /** 往答案靠近一步；已經到了、鏡頭也沒開，就回傳 false 去睡 */
    function step(dt: number): boolean {
      if (video && net && video.readyState >= 2) {
        photo = cover(video, video.videoWidth, video.videoHeight);
        if (mirror) photo = flip(photo);
        view.photo = photo.source;
        // 畫面每格都換，答案一秒看 8 次就夠
        rest -= dt;
        if (rest <= 0) {
          rest = 0.125;
          look();
          // 換了答案才改那句話，不然百分比會一直跳
          const best = target.indexOf(Math.max(...target));
          const now = target[best] < out.values.reject ? -1 : best;
          if (now !== heard) speak();
          heard = now;
        }
      }
      let gap = 0;
      view.probs = view.probs.map((p, i) => {
        const now = out.reduced ? target[i] : damp(p, target[i], 18, dt);
        gap = Math.max(gap, Math.abs(now - target[i]));
        return now;
      });
      if (gap >= 0.002 || video) return true;
      view.probs = target;
      return false;
    }

    const coarse = () => matchMedia('(pointer: coarse)').matches;
    let grab: { x: number; y: number } | null = null;
    const inside = (p: { x: number; y: number }) => {
      const { k, ph, pw } = layout(stage.width, stage.height);
      const { x, y, side } = view.box;
      const m = coarse() ? 20 : 12; // 手機上框只有 38px，四周多收一點
      return p.x < pw && p.y < ph && p.x > x * k - m && p.x < (x + side) * k + m && p.y > y * k - m && p.y < (y + side) * k + m;
    };
    stage.hover((p) => {
      const { pw, ph } = layout(stage.width, stage.height);
      stage.canvas.style.cursor = grab ? 'grabbing' : p && p.x < pw && p.y < ph ? (inside(p) ? 'grab' : 'crosshair') : '';
    });
    stage.drag({
      start(p) {
        const { k, pw, ph } = layout(stage.width, stage.height);
        if (p.x >= pw || p.y >= ph || (coarse() && !inside(p))) return false;
        const { side } = view.box;
        // 點框外面，框就跳過去
        grab = inside(p) ? { x: p.x / k - view.box.x, y: p.y / k - view.box.y } : { x: side / 2, y: side / 2 };
        return true;
      },
      move(p) {
        if (!grab) return;
        const { k, ph } = layout(stage.width, stage.height);
        const { side } = view.box;
        out.set('left', clamp(p.x / k - grab.x, 0, PHOTO.w - side));
        out.set('top', clamp(p.y / k - grab.y, 0, Math.max(0, ph / k - side)));
      },
      end() {
        grab = null;
        pinSoon();
        sound.noise({ release: 0.03, gain: 0.12, filter: { type: 'bandpass', freq: 2600, q: 2 }, id: 'shutter' });
      },
    });

    if (!out.thumb) {
      const bar = document.createElement('div');
      bar.style.cssText = 'display: flex; flex-wrap: wrap; margin: 4px 0 0 -12px';
      const cam = document.createElement('button');
      cam.type = 'button';
      cam.className = 'cv-btn';
      cam.textContent = '開鏡頭';
      const stop = () => {
        if (!video) return;
        (video.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
        video = null;
        cam.textContent = '開鏡頭';
      };
      /** 換了一張圖：框、答案、那句話一起換 */
      const swap = (r: Raster | null, own: boolean) => {
        if (r) view.photo = (photo = r).source;
        mine = own;
        heard = -2;
        home.hidden = !own;
        view.pins.clear();
        // 自己的照片，主角多半在中間、也比較大
        const to = own ? { left: 252, top: 124, side: 520 } : START;
        for (const k of ['side', 'left', 'top'] as const) out.set(k, to[k]);
        answer();
      };
      cam.addEventListener(
        'click',
        async () => {
          if (video) return (stop(), answer());
          try {
            const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1024 }, height: { ideal: 768 } } });
            const el = document.createElement('video');
            el.muted = el.playsInline = true;
            el.srcObject = media;
            await el.play();
            if (out.signal.aborted) return media.getTracks().forEach((t) => t.stop());
            mirror = media.getVideoTracks()[0].getSettings().facingMode !== 'environment';
            video = el;
            cam.textContent = '停在這一格';
            swap(null, true);
          } catch {
            cam.textContent = '鏡頭打不開，可以改放照片';
          }
        },
        { signal: out.signal },
      );
      out.signal.addEventListener('abort', stop);
      const home = document.createElement('button');
      home.type = 'button';
      home.className = 'cv-btn';
      home.textContent = '換回那個紅燈';
      home.hidden = true;
      home.addEventListener('click', async () => (stop(), swap(await loadPhoto(), false)), { signal: out.signal });
      bar.append(
        photoPicker(out, '放你的照片', (img) => (stop(), swap(cover(img, img.width, img.height), true))),
        cam,
        home,
      );
      out.el.append(style(`${BUTTON_CSS} .cv-btn[hidden] { display: none; }`), bar);
    }

    const speak = () => {
      const { reject } = out.values;
      const best = target.indexOf(Math.max(...target));
      const pct = percent(target[best]);
      const quiet = target[best] < reject;
      const thing = view.now < 0 ? undefined : THINGS[view.now];
      stage.label = `${thing ? `框著${thing.name}，` : ''}${quiet ? '它說不知道' : `它說是${ZH[best]}，${pct}`}`;
      if (reject > 0) {
        const lost = REJECTED[Math.round(reject * 100)];
        const cost = lost < 0.0005 ? '一萬張考題也幾乎一張都沒退' : `一萬張考題也會退掉 ${lost < 0.1 ? (lost * 100).toFixed(1) : Math.round(lost * 100)}%`;
        say(quiet ? `退掉了。但用這個門檻，${cost}。` : `還是退不掉，它有 ${pct} 的把握。${cost}。`);
      } else if (mine) say(`它說是${ZH[best]}。它只會十個詞，不管你放什麼，都得挑一個。`);
      else if (!thing) say(`它只會十個詞，挑了最像的「${ZH[best]}」，${pct}。`);
      else if (thing.word === undefined) say(`這是${thing.name}。它只會十個詞，硬說是${ZH[best]}，${pct} 的把握。`);
      else if (thing.word === best) say(`這次答對了，真的是${thing.name}，${pct} 的把握。再去框別的。`);
      else say(`明明是${thing.name}，它說是${ZH[best]}，${pct} 的把握。`);
    };

    /** 停手以後，把它的答案貼在那樣東西上 */
    let timer = 0;
    const pinSoon = () => {
      clearTimeout(timer);
      timer = window.setTimeout(pin, 200);
    };
    const pin = () => {
      const i = grab || !photo ? -1 : view.now;
      // 示範經過的不算，只有一開始那隻狗先記下來
      if (i < 0 || (!touched(out) && out.values.left !== START.left)) return;
      const said = target.indexOf(Math.max(...target));
      const { x, y, side } = view.box;
      view.pins.set(i, { x: x + side / 2, y: y + side / 2, said, p: target[said], right: THINGS[i].word === said });
      stage.draw();
    };
    out.signal.addEventListener('abort', () => clearTimeout(timer));

    /** 重看一次，數字和那句話都換成現在這張圖的 */
    const answer = () => {
      if (!net || !photo) return;
      look();
      if (out.reduced) view.probs = target;
      speak();
      loop.start();
    };

    return async () => {
      if (!net) {
        const got = await ready(out, Promise.all([loadPhoto(), loadNet()]));
        if (!got) return;
        net = got[1];
        if (!mine) view.photo = (photo = got[0]).source;
      }
      answer();
      // 按了復原：從頭考起
      const { left, top, side, reject } = out.values;
      if (left === START.left && top === START.top && side === START.side && !reject) view.pins.clear();
      pinSoon();
    };
  },
});

function flip(r: Raster): Raster {
  const board = document.createElement('canvas');
  board.width = r.w;
  board.height = r.h;
  const g = board.getContext('2d', { willReadFrequently: true })!;
  g.scale(-1, 1);
  g.drawImage(r.source, -r.w, 0);
  return { ...r, data: g.getImageData(0, 0, r.w, r.h).data, source: board };
}
