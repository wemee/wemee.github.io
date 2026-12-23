import { damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import table from '@/lib/lab/denoise/clip.json';
import { ready } from '@/lib/lab/denoise/ready';
import { defineCell } from '@/lib/lab/live/cell';
import { pick, snip } from '@/lib/lab/live/params';
import { MONO, type Ctx } from '@/lib/lab/plot';
import { loadImage } from '@/lib/lab/thumbs/data';
import { softmax } from '@/lib/lab/torch';

/** CLIP 給這張圖（貼了哪張紙條）和這幾個字的原始分數：餘弦相似度 × 100 */
export const logits = (note: string, words: string[]): number[] => {
  const row = table.logits[table.notes.indexOf(note)];
  return words.map((w) => row[table.words.indexOf(w)]);
};

/** 原始分數畫成長條時的上限。CLIP 的分數多半落在 15～32 */
const TOP = 35;

export interface View {
  photo: CanvasImageSource | null;
  /** 正在換上去的那張，0～1 */
  next: CanvasImageSource | null;
  mix: number;
  words: string[];
  /** 長條現在的長度 0～1 */
  bars: number[];
  labels: string[];
  best: number;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const size = wide ? Math.min(h, w * 0.42) : Math.min(h, w * 0.49);
  const x = size + (wide ? 64 : 22);
  return { wide, size, x, w: w - x, row: Math.min(h / 3, 104) };
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, size, x, w: room, row } = layout(w, h);
  const y0 = (Math.min(h, wide ? h : size) - row * 3) / 2;
  if (v.photo) ctx.drawImage(v.photo, 0, 0, size, size);
  if (v.next && v.mix > 0) {
    ctx.save();
    ctx.globalAlpha = v.mix;
    ctx.drawImage(v.next, 0, 0, size, size);
    ctx.restore();
  }
  v.words.forEach((word, i) => {
    const y = Math.max(0, y0) + i * row;
    const on = i === v.best;
    const color = on ? INK.cyan : INK.faint;
    const text = Math.min(18, Math.floor((room / 20) * 1.66));
    const line = y + row * 0.36;
    // 線的粗細就是這句話分到多少
    ctx.strokeStyle = color;
    ctx.lineWidth = 1 + v.bars[i] * (wide ? 13 : 7);
    ctx.beginPath();
    const mid = Math.min(size * 0.5, h / 2);
    ctx.moveTo(size, mid + (i - 1) * 6);
    ctx.bezierCurveTo(size + (x - size) * 0.6, mid + (i - 1) * 6, x - (x - size) * 0.6, line, x - (wide ? 10 : 4), line);
    ctx.stroke();

    ctx.font = `${on ? '700 ' : ''}${text}px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = on ? INK.white : INK.dim;
    ctx.fillText(`a photo of a ${word}`, x, line);
    const bar = room - (wide ? 104 : 58);
    ctx.fillStyle = INK.raise;
    ctx.fillRect(x, y + row * 0.56, bar, wide ? 20 : 14);
    ctx.fillStyle = color;
    ctx.fillRect(x, y + row * 0.56, Math.max(2, bar * v.bars[i]), wide ? 20 : 14);
    ctx.textAlign = 'right';
    ctx.font = `700 ${wide ? 24 : 15}px ${MONO}`;
    ctx.fillStyle = on ? INK.cyan : INK.text;
    ctx.fillText(v.labels[i], w, y + row * 0.56 + (wide ? 11 : 8));
  });
}

const src = (note: string) => `/lab/diffusion/from-scratch/clip/cat-${table.notes.indexOf(note)}.webp`;

export default defineCell({
  ask: '貓身上貼一張「dog」，它會說是什麼？',
  invite: '點一下 `draw.text` 那行，把紙條貼上去。',
  code: `
    captions = ["a photo of a cat", "a photo of a dog", "a photo of a [[third]]"]
    [[stick|draw.text((262, 408), "[[word]]", font=marker, fill=(28, 26, 43))]]  # 在貓身上貼紙條

    inputs = proc(text=captions, images=image)
    logits = clip(**inputs).logits_per_image[[soft|.softmax(dim=1)]][0]
  `,
  params: {
    third: pick('car', ['car', 'pizza', 'robot', 'banana'], { label: '第三句描述的東西' }),
    stick: snip(false, { label: '在貓身上貼一張紙條' }),
    word: pick('dog', ['dog', 'pizza', 'robot', '狗', 'not a cat'], { label: '紙條上寫什麼' }),
    soft: snip(true, { label: 'softmax：換成加起來是 100% 的機率' }),
  },
  height: 340,
  demo: [{ set: 'third', to: 'pizza', hold: 1300 }],
  note: '貓是第 06 堂的 sd-turbo 畫的。每一種紙條配每一句話，都先在 Mac 上用 notebook 那個 CLIP（clip-vit-base-patch32）真的算過，這裡查表，softmax 是當場算的。',
  leaves: '圖和字對得起來了。把它接到去噪器上，打一句話會長出什麼？',

  run(out) {
    const photos = new Map<string, Promise<HTMLImageElement>>();
    const photo = (note: string) => {
      if (!photos.has(note)) photos.set(note, loadImage(src(note)));
      return photos.get(note)!;
    };
    const view: View = { photo: null, next: null, mix: 0, words: ['cat', 'dog', 'car'], bars: [0, 0, 0], labels: ['', '', ''], best: 0 };
    let target = [0, 0, 0];
    let shownNote: string | null = null;
    const stage = out.canvas({ height: (w) => (w >= 620 ? [280, 380] : [180, 260]), label: '一隻貓和三句描述' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      let gap = 0;
      view.bars = view.bars.map((b, i) => {
        const to = out.reduced ? target[i] : damp(b, target[i], 9, dt);
        gap = Math.max(gap, Math.abs(to - target[i]));
        return to;
      });
      if (view.next) {
        view.mix = out.reduced ? 1 : Math.min(1, view.mix + dt / 0.14);
        if (view.mix >= 1) {
          view.photo = view.next;
          view.next = null;
        }
      } else if (gap < 0.002) return false;
    });

    return async ({ stick, word, third, soft }, changed) => {
      // 紙條還沒貼就先改字：當然是想貼上去看看。word 是 dog 表示剛載入或按了復原，不要動
      if (!stick && changed.includes('word') && word !== 'dog') return out.set('stick', true);
      const note = stick ? word : '';
      view.words = ['cat', 'dog', third];
      const raw = logits(note, view.words);
      const p = softmax(raw);
      target = soft ? p : raw.map((v) => v / TOP);
      view.labels = soft ? p.map((v) => `${(v * 100).toFixed(1)}%`) : raw.map((v) => v.toFixed(1));
      view.best = raw.indexOf(Math.max(...raw));
      if (note !== shownNote) {
        const first = shownNote === null;
        shownNote = note;
        const img = await ready(out, photo(note));
        if (!img || note !== shownNote) return;
        if (first) view.photo = img;
        else {
          view.next = img;
          view.mix = 0;
          // 貼上去是「啪」一聲，撕下來是「嘶」一聲
          if (stick) sound.thud({ gain: 0.3, freq: 140 });
          else sound.noise({ release: 0.18, gain: 0.09, filter: { type: 'highpass', freq: 1800, to: 5200 }, id: 'peel' });
        }
        if (first && !out.thumb) void photo('dog');
      }
      const sorted = [...raw].sort((a, b) => b - a);
      const winner = view.words[view.best];
      const top = `${Math.round(p[view.best] * 100)}%`;
      stage.label = `${note ? `貼著「${note}」的貓` : '一隻貓'}：${view.words.map((w, i) => `${w} ${view.labels[i]}`).join('、')}`;
      if (!soft) out.say(`原始分數第一名只贏 ${(sorted[0] - sorted[1]).toFixed(1)} 分。softmax 把一點點差距放大成 ${top}。`);
      else if (!stick) out.say(changed.includes('third') && !changed.includes('stick') ? '第三句換成什麼都不影響，它很確定是貓。貼張紙條試試？' : null);
      else if (word === '狗') out.say('寫中文它就看不懂了。這個 CLIP 讀的幾乎都是英文。');
      else if (word === 'not a cat') out.say('它看到 cat 就更確定是貓了，`not` 沒什麼份量。');
      else if (winner === word) out.say(`${top} 是 ${word}。它學圖也學字，圖裡有字，它就照著唸。`);
      else if (!view.words.includes(word)) out.say(`它其實想說 ${word}，可是三句裡沒有這個選項。把 \`car\` 換掉看看。`.replace('`car`', `\`${third}\``));
      else out.say(`貼了 ${word}，它還是說 ${winner}，${top}。`);
    };
  },
});
