import { clamp, damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { merge, parseMasks, SEG_NAMES, sticker, type Mask, type SegModel, type Sticker } from '@/lib/lab/cv/masks';
import { BUTTON_CSS, bytes, CREDIT, loadPhoto, once, PHOTO, ready, style, type Raster } from '@/lib/lab/cv/photo';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

const INSTANCE = 'result.masks.data[i]';
/** 同類 是 result.boxes.cls == result.boxes.cls[i]，寫開來手機放不下。手機看不到註解，所以名字自己要說得清楚 */
const SEMANTIC = 'result.masks.data[同類].any(0)';
/** 還沒抓東西之前的 i：信心最低的那一片 */
const LAST = 19;
const PERSON = SEG_NAMES.indexOf('人');
/** 台灣話怎麼數：九個人、兩台汽車、一隻狗 */
const UNIT = SEG_NAMES.map((n) => (n === '狗' ? '隻' : /車/.test(n) ? '台' : '個'));
const loadMasks = once(async () => parseMasks(await bytes('/lab/cv/deep-vision/masks.bin'), PHOTO.w, PHOTO.h));

/** 抱起來的一片 */
export interface Piece {
  mask: Mask;
  art: Sticker;
  /** 離原本的位置多遠，照片像素 */
  dx: number;
  dy: number;
  /** 離桌面多高 0～1，影子跟著變 */
  lift: number;
}
export interface View {
  photo: CanvasImageSource | null;
  pieces: Piece[];
  /** 滑鼠底下那一片 */
  hot: Sticker | null;
  /** 正在看的那一片：右邊印它的資料 */
  info: { cls: number; count: number; area: number; conf: number; semantic: boolean } | null;
  held: boolean;
  /** 還沒碰過：狗輕輕抖一下 */
  nudge: number;
  dog: Sticker | null;
}

/** 說明字專用的那一條，抱出來的東西只能從後面過 */
const FACTS = { wide: 112, narrow: 62 };

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const side = wide ? Math.max(190, w - h * (PHOTO.w / PHOTO.h) - 28) : 0;
  const pw = wide ? w - side - 28 : w;
  return { wide, k: pw / PHOTO.w, pw, ph: Math.min(wide ? h : h - FACTS.narrow, (pw * PHOTO.h) / PHOTO.w), tx: pw + 28, side };
}

/** 抱著的那片最遠能放到哪：不能整片藏到說明字後面，也不能掉出畫布 */
export function within(art: Pick<Sticker, 'x' | 'y' | 'w' | 'h'>, dx: number, dy: number, w: number, h: number) {
  const { wide, k, pw, ph } = layout(w, h);
  const cx = clamp((art.x + dx + art.w / 2) * k, -0.1 * art.w * k, w + 0.1 * art.w * k);
  const lift = Math.min((art.h / 2) * k, 48);
  // 還在照片上的，本來站多低就可以多低
  const home = (art.y + art.h / 2) * k;
  const lowest = wide && cx > pw ? h - FACTS.wide - lift : Math.max((wide ? h : ph) - lift, home);
  const cy = clamp((art.y + dy + art.h / 2) * k, -0.1 * art.h * k, lowest);
  return { dx: cx / k - art.x - art.w / 2, dy: cy / k - art.y - art.h / 2 };
}

/** 照片後面什麼都沒有：影像軟體用來表示「透明」的棋盤格 */
function checker(ctx: Ctx, w: number, h: number) {
  const s = 9;
  ctx.fillStyle = '#0b3a46';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#041f27';
  for (let y = 0; y < h / s; y++) for (let x = y % 2; x < w / s; x += 2) ctx.fillRect(x * s, y * s, s, s);
}

let board: HTMLCanvasElement | null = null;

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, k, pw, ph, tx, side } = layout(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, pw, ph);
  ctx.clip();
  checker(ctx, pw, ph);
  if (v.photo) {
    // 在另一張畫布上挖洞，再蓋到棋盤格上
    const scale = 2;
    board ??= document.createElement('canvas');
    if (board.width !== Math.round(pw * scale) || board.height !== Math.round(ph * scale)) {
      board.width = Math.round(pw * scale);
      board.height = Math.round(ph * scale);
    }
    const g = board.getContext('2d')!;
    g.setTransform(scale * k, 0, 0, scale * k, 0, 0);
    g.globalCompositeOperation = 'copy';
    g.drawImage(v.photo, 0, 0);
    g.globalCompositeOperation = 'destination-out';
    for (const p of v.pieces) g.drawImage(p.art.cut, p.art.x, p.art.y);
    ctx.drawImage(board, 0, 0, pw, ph);
  }
  ctx.restore();

  const put = (s: Sticker, dx: number, dy: number, lift: number, tilt = 0) => {
    ctx.save();
    ctx.translate((s.x + dx + s.w / 2) * k, (s.y + dy + s.h / 2) * k);
    ctx.rotate(tilt);
    ctx.scale(1 + lift * 0.04, 1 + lift * 0.04);
    const box = [(-s.w / 2) * k, (-s.h / 2) * k, s.w * k, s.h * k] as const;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 8 + lift * 22;
    ctx.shadowOffsetY = 3 + lift * 14;
    ctx.drawImage(s.edge, ...box);
    ctx.restore();
    ctx.drawImage(s.cut, ...box);
    ctx.restore();
  };
  if (v.hot && !v.held) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, pw, ph);
    ctx.clip();
    ctx.drawImage(v.hot.edge, v.hot.x * k, v.hot.y * k, v.hot.w * k, v.hot.h * k);
    ctx.drawImage(v.hot.cut, v.hot.x * k, v.hot.y * k, v.hot.w * k, v.hot.h * k);
    ctx.restore();
  }
  // 右邊：上面一格放抱出來的東西，下面一條寫字。字最後畫，永遠在最上層
  const tray = h - FACTS.wide - 12;
  if (wide) {
    ctx.strokeStyle = INK.faint;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 7]);
    ctx.strokeRect(tx + 0.75, 0.75, side - 1.5, tray - 1.5);
    ctx.setLineDash([]);
    if (!v.pieces.length) {
      ctx.font = `15px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.textAlign = 'center';
      ctx.fillText('抱到這裡來', tx + side / 2, tray / 2 + 5);
    }
  }
  if (v.dog && v.nudge > 0 && !v.pieces.length) put(v.dog, 0, -5 * v.nudge, 0.3 * v.nudge, Math.sin(v.nudge * 12) * 0.025);
  for (const p of v.pieces) put(p.art, p.dx, p.dy, p.lift);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const i = v.info;
  const share = i ? ((i.area / (PHOTO.w * PHOTO.h)) * 100).toFixed(1) : '';
  const many = !!i && i.semantic && i.count > 1;
  const [name, unit] = i ? [SEG_NAMES[i.cls], UNIT[i.cls]] : ['', ''];
  if (wide) {
    ctx.fillStyle = INK.well;
    ctx.fillRect(tx, h - FACTS.wide, side, FACTS.wide);
    const [x, y] = [tx + 14, h - FACTS.wide + 32];
    ctx.font = `700 ${i ? 22 : 15}px ${SANS}`;
    ctx.fillStyle = i ? INK.white : INK.dim;
    ctx.fillText(i ? (many ? `${i.count} ${unit}${name}，一片` : name) : '還沒抱走任何東西', x, y);
    if (!i) return;
    ctx.font = `14px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(`mask.sum() = ${i.area.toLocaleString('en')}`, x, y + 25);
    ctx.fillText(`佔整張照片 ${share}%`, x, y + 45);
    ctx.fillText(many ? '分不出誰是誰' : `信心 ${Math.round(i.conf * 100)}%`, x, y + 65);
  } else {
    ctx.fillStyle = INK.bg;
    ctx.fillRect(0, ph, w, h - ph);
    ctx.font = `700 17px ${SANS}`;
    ctx.fillStyle = i ? INK.white : INK.dim;
    ctx.fillText(i ? (many ? `${i.count} ${unit}${name}，連成一片` : name) : '還沒抱走任何東西', 0, ph + 27);
    if (!i) return;
    ctx.font = `13px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(`${i.area.toLocaleString('en')} 像素，佔照片 ${share}%`, 0, ph + 49);
  }
}

export default defineCell({
  ask: '把狗抱下車，車上會剩什麼？',
  invite: '直接在照片上，把狗從車上抱下來。',
  code: `
    seg = YOLO("yolov8[[size]]-seg.pt")   # 分割版，n 最小、x 最大
    result = seg("red-light.jpg", conf=0.35)[0]
    if result.masks is not None:
        print("遮罩張量形狀:", tuple(result.masks.data.shape))
        print("偵測到的物件:", [seg.names[int(b.cls)] for b in result.boxes])
        i = [[i]]; piece = [[how]]   # 你抓的那片，或同類的全部
  `,
  params: {
    size: pick('x', ['x', 'n'], { label: '分割模型的大小' }),
    i: num(LAST, { min: 0, max: LAST, label: '第幾個東西，信心高的排前面' }),
    how: pick(INSTANCE, [INSTANCE, SEMANTIC], { label: '一個東西一片，或同類全部一片' }),
  },
  height: 400,
  demo: [],
  note: `${CREDIT}遮罩是 yolov8x-seg 與 yolov8n-seg 先在 Mac 上切好的，邊緣沒有修過。白邊是貼紙效果，不算在像素裡。`,
  leaves: '它切得這麼準，那它到底是看到什麼，才說這是狗？',

  run(out) {
    let photo: Raster | null = null;
    let all: Record<SegModel, Mask[]> | null = null;
    let used = out.thumb;
    let clock = 0;
    /** 現在這片是使用者從照片上抓的，不是改程式碼變出來的 */
    let byHand = false;
    const cache = new Map<Mask, Sticker>();
    const merged = new Map<string, Mask>();
    const view: View = { photo: null, pieces: [], hot: null, info: null, held: false, nudge: 0, dog: null };
    const stage = out.canvas({ height: (w) => (w >= 620 ? [290, Math.min(470, (w - 218) * 0.75)] : [250, w * 0.75 + 62]), label: '等紅燈的照片，每個東西都可以抱走' }, (ctx, w, h) => draw(ctx, w, h, view));

    const art = (m: Mask) => {
      if (!cache.has(m)) cache.set(m, sticker(photo!, m));
      return cache.get(m)!;
    };
    /** 那個點上最小的一片，是 result 裡的第幾個；沒有就 -1 */
    const at = (p: { x: number; y: number }): number => {
      const { k, pw, ph } = layout(stage.width, stage.height);
      if (!all || p.x < 0 || p.y < 0 || p.x >= pw || p.y >= ph) return -1;
      const px = Math.floor(p.y / k) * PHOTO.w + Math.floor(p.x / k);
      return all[out.values.size].reduce((best, m, i, list) => (m.bits[px] && (best < 0 || m.area < list[best].area) ? i : best), -1);
    };
    /** 程式碼裡的 piece：第 i 個自己，或跟它同一類的全部 */
    const cutOut = (i: number): Mask => {
      const { size, how } = out.values;
      const one = all![size][i];
      if (how === INSTANCE) return one;
      const key = `${size}${one.cls}`;
      if (!merged.has(key)) merged.set(key, merge(all![size], one.cls, PHOTO.w, PHOTO.h));
      return merged.get(key)!;
    };
    const under = (p: { x: number; y: number }): Mask | null => (at(p) < 0 ? null : cutOut(at(p)));
    /** 已經抱起來的，從最上面那張開始找 */
    const loose = (p: { x: number; y: number }) => {
      const { k } = layout(stage.width, stage.height);
      return [...view.pieces].reverse().find(({ mask: m, dx, dy }) => {
        const [x, y] = [Math.floor(p.x / k - dx), Math.floor(p.y / k - dy)];
        if (x < m.x || y < m.y || x >= m.x + m.w || y >= m.y + m.h) return false;
        // 手指粗，腿這種細的地方附近也算
        const r = 7;
        for (const [a, b] of [[0, 0], [-r, 0], [r, 0], [0, -r], [0, r]]) if (m.bits[(y + b) * PHOTO.w + x + a]) return true;
        return false;
      });
    };
    const describe = (m: Mask) => {
      const { size, how } = out.values;
      view.info = { cls: m.cls, count: all![size].filter((q) => q.cls === m.cls).length, area: m.area, conf: m.conf, semantic: how === SEMANTIC };
    };
    const tell = () => {
      const { size, how } = out.values;
      const last = view.pieces.at(-1);
      if (!last) return out.say(null);
      const [name, unit] = [SEG_NAMES[last.mask.cls], UNIT[last.mask.cls]];
      const same = all![size].filter((q) => q.cls === last.mask.cls).length;
      if (how === SEMANTIC && same > 1) {
        out.say(byHand ? `你只抓一${unit}，同類的 ${same} ${unit}${name}全跟著走。語意分割沒有「這一${unit}」。` : `同類的 ${same} ${unit}${name}併成一片，拆不開。語意分割沒有「這一${unit}」。`);
      } else if (how === SEMANTIC) out.say(`整張照片只切出一${unit}${name}，併不併都一樣。去抓一個人。`);
      else if (size === 'n' && last.mask.cls === 2 && last.mask.area > 31000) out.say('小模型把狗切成機車的一部分，抱狗會連車一起搬走。');
      else if (last.mask.cls === 6) out.say('車上剩一個狗形的洞。它只知道哪些像素是狗，不知道狗後面是什麼。');
      else out.say(`${name}走了，留下一個洞。再抓一個看看。`);
    };

    stage.hover((p) => {
      if (view.held) return;
      const free = p && loose(p);
      const m = p && !free ? under(p) : null;
      const taken = m && view.pieces.some((q) => q.mask === m);
      view.hot = m && !taken ? art(m) : null;
      if (m && !taken) describe(m);
      stage.canvas.style.cursor = free || view.hot ? 'grab' : '';
    });
    let piece: Piece | null = null;
    let grab = { x: 0, y: 0 };
    /** i 是在照片上抓出來的：桌上的東西已經擺好了，不用重排 */
    let placed = false;
    stage.drag({
      start(p) {
        used = true;
        const { k } = layout(stage.width, stage.height);
        const got = loose(p);
        if (got) piece = got;
        else {
          const m = under(p);
          if (!m || view.pieces.some((q) => q.mask === m)) return false;
          piece = { mask: m, art: art(m), dx: 0, dy: 0, lift: 0 };
          sound.tone({ freq: 240, to: 620, type: 'sine', attack: 0.002, release: 0.09, gain: 0.14, id: 'pop' });
        }
        view.pieces = [...view.pieces.filter((q) => q !== piece), piece];
        grab = { x: p.x / k - piece.dx, y: p.y / k - piece.dy };
        view.held = true;
        view.hot = null;
        byHand = true;
        describe(piece.mask);
        reset.hidden = false;
        tell();
        const i = got ? all![out.values.size].indexOf(piece.mask) : at(p);
        if (i >= 0 && i !== out.values.i) {
          placed = true;
          out.set('i', i);
        }
        stage.canvas.style.cursor = 'grabbing';
        return true;
      },
      move(p) {
        if (!piece) return;
        const { k } = layout(stage.width, stage.height);
        Object.assign(piece, within(piece.art, p.x / k - grab.x, p.y / k - grab.y, stage.width, stage.height));
      },
      end() {
        view.held = false;
        piece = null;
        stage.canvas.style.cursor = 'grab';
        sound.thud({ freq: 110, gain: 0.12 });
        tell();
      },
    });

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'cv-btn';
    reset.textContent = '全部放回去';
    reset.hidden = true;
    reset.style.cssText = 'margin: 2px 0 0 -12px';
    const back = () => {
      view.pieces = [];
      view.info = null;
      view.hot = null;
      reset.hidden = true;
    };
    reset.addEventListener('click', () => (back(), out.say(null), stage.draw()), { signal: out.signal });
    if (!out.thumb) out.el.append(style(`${BUTTON_CSS} .cv-btn[hidden] { display: none; }`), reset);

    out.loop((dt) => {
      let busy = false;
      for (const p of view.pieces) {
        const to = view.held && p === view.pieces.at(-1) ? 1 : 0;
        p.lift = out.reduced ? to : damp(p.lift, to, 14, dt);
        busy ||= Math.abs(p.lift - to) > 0.01;
      }
      // 沒人碰之前，狗每隔幾秒自己動一下
      if (!used && view.dog && !out.reduced) {
        clock += dt;
        const t = clock % 3.4;
        view.nudge = t < 0.9 ? Math.sin((t / 0.9) * Math.PI) : 0;
        busy = true;
      } else view.nudge = 0;
      return busy ? undefined : false;
    });

    return async ({ size, how, i }, changed) => {
      const first = !all;
      if (!all) {
        const got = await ready(out, Promise.all([loadPhoto(), loadMasks()]));
        if (!got) return;
        [photo, all] = got;
        view.photo = photo.source;
        view.dog = art(all.x.find((m) => m.cls === 6)!);
      }
      const list = all[size];
      stage.label = `${size === 'x' ? '大' : '小'}模型切出 ${list.length} 片遮罩，${how === INSTANCE ? '一個東西一片' : '同一類併成一片'}`;
      if (placed && changed.length === 1 && changed[0] === 'i') {
        placed = false;
        return;
      }
      placed = byHand = false;
      back();
      // 剛掛上，或按了復原：每樣東西都回到原位
      if (size === 'x' && how === INSTANCE && i === LAST) return out.say(null);
      used = true;
      // 換了模型，編號就對不上了：大的給你看狗，小的給你看它把狗切進去的那台機車
      if (changed.includes('size') && !first) {
        const show = size === 'x' ? 0 : list.reduce((best, m, j) => (m.cls === 2 && m.area > list[best].area ? j : best), list.findIndex((m) => m.cls === 2));
        if (show !== i) return out.set('i', show);
      }
      // 還沒抓東西就換成語意分割：拿一個人來示範，九個一起被拉走才看得出差別
      if (changed.includes('how') && !first && how === SEMANTIC && size === 'x' && i === LAST) return out.set('i', list.findIndex((m) => m.cls === PERSON));
      if (i >= list.length) throw new PyError('IndexError', `index ${i} is out of bounds for dimension 0 with size ${list.length}`, how, `這個模型只切出 ${list.length} 片，編號到 ${list.length - 1}。`);
      const mask = cutOut(i);
      view.pieces = [{ mask, art: art(mask), dx: 30, dy: -34, lift: 1 }];
      describe(mask);
      reset.hidden = false;
      tell();
    };
  },
});
