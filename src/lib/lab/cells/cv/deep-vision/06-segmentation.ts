import { clamp, damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { merge, parseMasks, SEG_NAMES, sticker, type Mask, type SegModel, type Sticker } from '@/lib/lab/cv/masks';
import { BUTTON_CSS, bytes, CREDIT, loadPhoto, once, PHOTO, ready, style, type Raster } from '@/lib/lab/cv/photo';
import { defineCell } from '@/lib/lab/live/cell';
import { pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

const INSTANCE = 'result.masks.data[i]';
const SEMANTIC = 'result.masks.data[result.boxes.cls == c].any(0)';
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
  info: { name: string; count: number; area: number; conf: number; semantic: boolean } | null;
  held: boolean;
  /** 還沒碰過：狗輕輕抖一下 */
  nudge: number;
  dog: Sticker | null;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const side = wide ? Math.max(190, w - h * (PHOTO.w / PHOTO.h) - 28) : 0;
  const pw = wide ? w - side - 28 : w;
  return { wide, k: pw / PHOTO.w, pw, ph: Math.min(wide ? h : h - 62, (pw * PHOTO.h) / PHOTO.w), tx: pw + 28, side };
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
  if (v.dog && v.nudge > 0 && !v.pieces.length) put(v.dog, 0, -5 * v.nudge, 0.3 * v.nudge, Math.sin(v.nudge * 12) * 0.025);
  for (const p of v.pieces) put(p.art, p.dx, p.dy, p.lift);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const i = v.info;
  const share = i ? (i.area / (PHOTO.w * PHOTO.h)) * 100 : 0;
  if (wide) {
    // 還沒東西的時候是一塊空的貼紙板
    if (!i) {
      ctx.strokeStyle = INK.faint;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 7]);
      ctx.strokeRect(tx + 0.75, 0.75, side - 1.5, h - 1.5);
      ctx.setLineDash([]);
      ctx.font = `15px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.textAlign = 'center';
      ctx.fillText('抱到這裡來', tx + side / 2, h / 2 + 5);
      return;
    }
    const y = h - 86;
    ctx.font = `700 24px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(i.semantic && i.count > 1 ? `${i.name}，全部一片` : i.name, tx, y);
    ctx.font = `14px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(`mask.sum() = ${i.area.toLocaleString('en')}`, tx, y + 30);
    ctx.fillText(`佔整張照片 ${share.toFixed(1)}%`, tx, y + 52);
    ctx.fillText(i.semantic ? `${i.count} 個混在一起` : `信心 ${Math.round(i.conf * 100)}%`, tx, y + 74);
  } else {
    ctx.font = `700 17px ${SANS}`;
    ctx.fillStyle = i ? INK.white : INK.dim;
    ctx.fillText(i ? (i.semantic && i.count > 1 ? `${i.name}，${i.count} 個連成一片` : i.name) : '還沒抱走任何東西', 0, ph + 27);
    if (!i) return;
    ctx.font = `13px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(`${i.area.toLocaleString('en')} 像素，佔照片 ${share.toFixed(1)}%`, 0, ph + 49);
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
        piece = [[how]]   # 你抱起來的那一片
  `,
  params: {
    size: pick('x', ['x', 'n'], { label: '分割模型的大小' }),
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
    const cache = new Map<Mask, Sticker>();
    const merged = new Map<string, Mask>();
    const view: View = { photo: null, pieces: [], hot: null, info: null, held: false, nudge: 0, dog: null };
    const stage = out.canvas({ height: (w) => (w >= 620 ? [290, Math.min(470, (w - 218) * 0.75)] : [250, w * 0.75 + 62]), label: '等紅燈的照片，每個東西都可以抱走' }, (ctx, w, h) => draw(ctx, w, h, view));

    const art = (m: Mask) => {
      if (!cache.has(m)) cache.set(m, sticker(photo!, m));
      return cache.get(m)!;
    };
    /** 那個點上最小的一片：被抱走的不算 */
    const under = (p: { x: number; y: number }): Mask | null => {
      if (!all) return null;
      const { k, pw, ph } = layout(stage.width, stage.height);
      if (p.x < 0 || p.y < 0 || p.x >= pw || p.y >= ph) return null;
      const at = Math.floor(p.y / k) * PHOTO.w + Math.floor(p.x / k);
      const { size, how } = out.values;
      const hit = all[size].filter((m) => m.bits[at]).sort((a, b) => a.area - b.area)[0];
      if (!hit) return null;
      if (how === INSTANCE) return hit;
      const key = `${size}${hit.cls}`;
      if (!merged.has(key)) merged.set(key, merge(all[size], hit.cls, PHOTO.w, PHOTO.h));
      return merged.get(key)!;
    };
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
      view.info = { name: SEG_NAMES[m.cls], count: all![size].filter((q) => q.cls === m.cls).length, area: m.area, conf: m.conf, semantic: how === SEMANTIC };
    };
    const tell = () => {
      const { size, how } = out.values;
      const last = view.pieces.at(-1);
      if (!last) return out.say(null);
      const name = SEG_NAMES[last.mask.cls];
      const same = all![size].filter((q) => q.cls === last.mask.cls).length;
      if (how === SEMANTIC && same > 1) out.say(`你只抓一個，${same} 個${name}全跟著走。語意分割沒有「這一個」。`);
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
        describe(piece.mask);
        reset.hidden = false;
        // 在圖上抱走東西，也算動過這格程式
        tell();
        stage.canvas.style.cursor = 'grabbing';
        return true;
      },
      move(p) {
        if (!piece) return;
        const { k } = layout(stage.width, stage.height);
        const { w, h } = piece.art;
        piece.dx = clamp(p.x / k - grab.x, -piece.art.x - w * 0.6, stage.width / k - piece.art.x - w * 0.4);
        piece.dy = clamp(p.y / k - grab.y, -piece.art.y - h * 0.6, stage.height / k - piece.art.y - h * 0.4);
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

    return async ({ size, how }, changed) => {
      if (!all) {
        const got = await ready(out, Promise.all([loadPhoto(), loadMasks()]));
        if (!got) return;
        [photo, all] = got;
        view.photo = photo.source;
        view.dog = art(all.x.find((m) => m.cls === 6)!);
      }
      // 剛掛上，或按了復原：每樣東西都回到原位
      const fresh = size === 'x' && how === INSTANCE;
      if (fresh) back();
      else {
        // 換了切法，桌上那幾片就對不上了；挑同一類最大的先抱起來給你看
        used = true;
        const before = view.pieces.at(-1);
        back();
        const list = all[size];
        const m = how === SEMANTIC ? null : changed.includes('size') && size === 'n' ? list.filter((q) => q.cls === 2).sort((a, b) => b.area - a.area)[0] : null;
        const target = how === SEMANTIC ? merge(list, before && before.mask.cls !== 6 ? before.mask.cls : 0, PHOTO.w, PHOTO.h) : (m ?? list.find((q) => q.cls === 6) ?? list[0]);
        if (how === SEMANTIC) merged.set(`${size}${target.cls}`, target);
        view.pieces = [{ mask: target, art: art(target), dx: 30, dy: -34, lift: 1 }];
        describe(target);
        reset.hidden = false;
      }
      stage.label = `${size === 'x' ? '大' : '小'}模型切出 ${all[size].length} 片遮罩，${how === INSTANCE ? '一個東西一片' : '同一類併成一片'}`;
      if (fresh) out.say(null);
      else tell();
    };
  },
});
