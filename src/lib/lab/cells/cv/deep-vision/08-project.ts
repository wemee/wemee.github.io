import { clamp, damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { BUTTON_CSS, bytes, CREDIT, loadPhoto, once, PHOTO, photoPicker, raster, ready, style, type Raster } from '@/lib/lab/cv/photo';
import { REJECTED } from '@/lib/lab/cv/rejected';
import { CLASSES, normalize, shrink, SmallNet, ZH } from '@/lib/lab/cv/smallnet';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { softmax } from '@/lib/lab/torch';

const loadNet = once(async () => new SmallNet(await bytes('/lab/cv/deep-vision/smallnet.bin')));

/** 照片裡有什麼，標準答案是人工框的：[名字, x1, y1, x2, y2] */
export const THINGS: [string, number, number, number, number][] = [
  ['紅燈', 0, 55, 118, 100],
  ['狗', 392, 318, 672, 476],
  ['安全帽', 455, 205, 545, 275],
  ['後照鏡', 225, 530, 365, 625],
  ['監視器箱', 780, 55, 865, 175],
  ['天空', 130, 0, 700, 118],
  ['磚道', 740, 470, 1024, 768],
];
/** 框的正中央落在誰身上；太大的框什麼都有，不算 */
export const lookingAt = (left: number, top: number, side: number) =>
  side > 330 ? undefined : THINGS.find(([, a, b, c, d]) => left + side / 2 >= a && left + side / 2 <= c && top + side / 2 >= b && top + side / 2 <= d)?.[0];

export interface View {
  photo: CanvasImageSource | null;
  /** 縮成 32×32 之後，它真正看到的 */
  tiny: CanvasImageSource | null;
  box: { x: number; y: number; side: number };
  probs: Float32Array;
  reject: number;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  // 手機：照片和它看到的小圖並排，答案寫在下面
  const pw = Math.min(((wide ? h : h - 100) * PHOTO.w) / PHOTO.h, w * (wide ? 0.66 : 0.72));
  const x = pw + (wide ? 34 : 12);
  return { wide, pw, ph: (pw * PHOTO.h) / PHOTO.w, k: pw / PHOTO.w, x, tiny: wide ? clamp(h * 0.33, 84, 132) : Math.min(w - x, 110) };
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
    left, top, side = [[left]], [[top]], [[side]]
    pil_img = photo.crop((left, top, left + side, top + side))
    x = test_tf(pil_img).unsqueeze(0).to(device)   # 縮小、正規化
    with torch.no_grad():
        probs = model(x).softmax(1)[0]
    top3 = probs.topk(3)
    if probs.max() < [[reject]]: print("不知道")
  `,
  params: {
    left: num(400, { min: 0, max: 984, step: 4, label: '框的左邊' }),
    top: num(264, { min: 0, max: 728, step: 4, label: '框的上邊' }),
    side: num(272, { min: 40, max: 768, step: 4, label: '框多大' }),
    reject: num(0, { min: 0, max: 0.99, step: 0.01, digits: 2, label: '把握低於多少就說不知道' }),
  },
  height: 400,
  demo: [{ set: 'left', to: 700, ms: 1200, hold: 700 }],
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
    const view: View = { photo: null, tiny: null, box: { x: 400, y: 264, side: 272 }, probs: new Float32Array(10).fill(0.1), reject: 0 };
    const stage = out.canvas({ height: (w) => (w >= 620 ? [290, Math.min(430, w * 0.495)] : [270, w * 0.54 + 100]), label: '照片與觀景窗' }, (ctx, w, h) => draw(ctx, w, h, view));

    const look = () => {
      if (!net || !photo) return;
      const { x, y, side } = view.box;
      const rgb = shrink(photo, x, y, side);
      view.tiny = bitmap(32, 32, (r, c) => [rgb[r * 32 + c], rgb[1024 + r * 32 + c], rgb[2048 + r * 32 + c]]);
      target = Float32Array.from(softmax(Array.from(net.forward(normalize(rgb)))));
    };
    /** 鏡頭或自己的照片：裁成和這張一樣的 4:3 */
    const cover = (img: CanvasImageSource, w: number, h: number) => {
      const s = Math.min(w / 4, h / 3);
      return raster(img, PHOTO.w, PHOTO.h, [(w - s * 4) / 2, (h - s * 3) / 2, s * 4, s * 3]);
    };

    out.loop((dt) => {
      if (video && video.readyState >= 2) {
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
      if (gap < 0.002 && !video) {
        view.probs = target;
        return false;
      }
    });

    let grab: { x: number; y: number } | null = null;
    const inside = (p: { x: number; y: number }) => {
      const { k, ph, pw } = layout(stage.width, stage.height);
      const { x, y, side } = view.box;
      return p.x < pw && p.y < ph && p.x > x * k - 12 && p.x < (x + side) * k + 12 && p.y > y * k - 12 && p.y < (y + side) * k + 12;
    };
    stage.hover((p) => {
      const { pw, ph } = layout(stage.width, stage.height);
      stage.canvas.style.cursor = grab ? 'grabbing' : p && p.x < pw && p.y < ph ? (inside(p) ? 'grab' : 'crosshair') : '';
    });
    stage.drag({
      start(p) {
        const { k, pw, ph } = layout(stage.width, stage.height);
        const touch = matchMedia('(pointer: coarse)').matches;
        if (p.x >= pw || p.y >= ph || (touch && !inside(p))) return false;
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
        (video?.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
        video = null;
        cam.textContent = '開鏡頭';
      };
      const use = (r: Raster) => {
        photo = r;
        mine = true;
        view.photo = r.source;
        home.hidden = false;
        look();
        stage.draw();
        speak();
      };
      cam.addEventListener(
        'click',
        async () => {
          if (video) return stop();
          try {
            const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1024 }, height: { ideal: 768 } } });
            const el = document.createElement('video');
            el.muted = el.playsInline = true;
            el.srcObject = media;
            await el.play();
            if (out.signal.aborted) return media.getTracks().forEach((t) => t.stop());
            mirror = media.getVideoTracks()[0].getSettings().facingMode !== 'environment';
            video = el;
            mine = true;
            home.hidden = false;
            cam.textContent = '停在這一格';
            stage.draw();
            speak();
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
      home.addEventListener(
        'click',
        async () => {
          stop();
          photo = await loadPhoto();
          mine = false;
          view.photo = photo.source;
          home.hidden = true;
          look();
          stage.draw();
          speak();
        },
        { signal: out.signal },
      );
      bar.append(
        photoPicker(out, '放你的照片', (img) => (stop(), use(cover(img, img.width, img.height)))),
        cam,
        home,
      );
      out.el.append(style(`${BUTTON_CSS} .cv-btn[hidden] { display: none; }`), bar);
    }

    const speak = () => {
      const { left, top, side, reject } = out.values;
      const best = target.indexOf(Math.max(...target));
      const pct = percent(target[best]);
      const quiet = target[best] < reject;
      const real = mine ? undefined : lookingAt(left, top, side);
      stage.label = `${real ? `框著${real}，` : ''}${quiet ? '它說不知道' : `它說是${ZH[best]}，${pct}`}`;
      if (reject > 0) {
        const lost = REJECTED[Math.round(reject * 100)];
        const cost = `一萬張考題也會退掉 ${lost < 0.1 ? (lost * 100).toFixed(1) : Math.round(lost * 100)}%`;
        out.say(quiet ? `退掉了。但用這個門檻，${cost}。` : `還是退不掉，它有 ${pct} 的把握。${cost}。`);
      } else if (mine) out.say(`它只會十個詞，所以不管拍到什麼，都是${ZH[best]}這一類的答案。`);
      else if (real === '狗') out.say(best === 5 ? `這次答對了，是狗，${pct} 的把握。再去框別的。` : `明明是狗，它說是${ZH[best]}，${pct} 的把握。`);
      else if (real) out.say(`這是${real}，它硬說是${ZH[best]}，${pct} 的把握。`);
      else out.say(`它只會十個詞，挑了最像的「${ZH[best]}」，${pct}。`);
    };

    return async ({ reject }) => {
      if (!net) {
        const got = await ready(out, Promise.all([loadPhoto(), loadNet()]));
        if (!got) return;
        net = got[1];
        if (!mine) {
          photo = got[0];
          view.photo = photo.source;
        }
      }
      const v = out.values;
      view.box = { x: Math.min(v.left, PHOTO.w - v.side), y: Math.min(v.top, PHOTO.h - v.side), side: v.side };
      view.reject = reject;
      look();
      if (out.reduced) view.probs = target;
      speak();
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
