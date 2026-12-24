import { clamp, share, sound } from '@/lib/kit';
import { INK, rampRGB } from '@/lib/lab/colors';
import { snow } from '@/lib/lab/denoise/paint';
import { ready } from '@/lib/lab/denoise/ready';
import { walk, type Walk } from '@/lib/lab/denoise/sample';
import { loadUNet, SIZE, type UNet } from '@/lib/lab/denoise/unet';
import { defineCell } from '@/lib/lab/live/cell';
import { num, text } from '@/lib/lab/live/params';
import { bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';

export const STEPS = 10;
const MAX = 8;
/** 0～9 一個一個音，打生日就是一段旋律 */
const NOTES = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5'];

/** 第幾張、第幾個字，都有自己的雪花。種子一樣就一模一樣 */
export const seedOf = (seed: number, copy: number, at: number) => `generate:${seed}:${copy}:${at}`;

export const digitsOf = (prompt: string): number[] => [...prompt].filter((c) => c >= '0' && c <= '9').map(Number);

export interface Glyph {
  walk: Walk;
  noise: Float32Array;
}

/**
 * n 份、每份 len 個字，要怎麼排字才最大：一份可以折成好幾行，份數多也可以排成兩欄。
 * 份跟份之間空一點，同一份的兩行貼在一起。
 */
export function layout(w: number, h: number, n: number, len: number) {
  const GAP = 0.35;
  let best = { cell: 0, per: len, lines: 1, cols: 1, rows: n };
  for (const cols of n > 1 ? [1, 2] : [1]) {
    const rows = Math.ceil(n / cols);
    // 生日折成「年／月日」兩行剛好，再折就唸不出來了
    for (const lines of len > 4 ? [1, 2] : [1]) {
      const per = Math.ceil(len / lines);
      const cell = Math.min(w / (cols * per + (cols - 1) * GAP), h / (rows * lines + (rows - 1) * GAP));
      // 差不多大就不要折
      if (cell > best.cell * 1.1) best = { cell, per, lines, cols, rows };
    }
  }
  const { cell, per, lines, cols, rows } = best;
  const [wide, tall] = [cell * per, cell * lines];
  const x0 = (w - cols * wide - (cols - 1) * GAP * cell) / 2;
  const y0 = (h - rows * tall - (rows - 1) * GAP * cell) / 2;
  return {
    ...best,
    px: cell / SIZE,
    at: (copy: number, k: number) => [x0 + (copy % cols) * (wide + GAP * cell) + (k % per) * cell, y0 + Math.floor(copy / cols) * (tall + GAP * cell) + Math.floor(k / per) * cell] as const,
  };
}

/** 整塊都是雪花，字從裡面顯影；四周的雪花跟著一起沉下去 */
export function draw(ctx: Ctx, w: number, h: number, glyphs: Glyph[][], margin: Float32Array) {
  const len = Math.max(1, glyphs[0]?.length ?? 1);
  const { px, at } = layout(w, h, Math.max(1, glyphs.length), len);
  const cols = Math.ceil(w / px);
  const rows = Math.ceil(h / px);
  const field = new Float32Array(cols * rows);
  const all = glyphs.flat();
  const done = all.length ? all.reduce((sum, g) => sum + g.walk.at / g.walk.steps, 0) / all.length : 0;
  const quiet = done ** 1.5;
  for (let i = 0; i < field.length; i++) field[i] = (1 - quiet) * margin[i % margin.length] - quiet;
  glyphs.forEach((row, copy) =>
    row.forEach((g, k) => {
      const [c0, r0] = at(copy, k).map((v) => Math.round(v / px));
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) if (r0 + r >= 0 && r0 + r < rows && c0 + c >= 0 && c0 + c < cols) field[(r0 + r) * cols + c0 + c] = g.walk.x[r * SIZE + c];
      }
    }),
  );
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bitmap(rows, cols, (r, c) => rampRGB('dusk', (field[r * cols + c] + 1) / 2)), 0, 0, cols * px, rows * px);
}

const STYLE = `
/* 手機的輸入框是 16px，旁邊撐寬度的字是 15px，八個數字會少一截 */
@media (max-width: 719px) { .code .slot.text { font-size: 16px; } }
.take { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
.take button { min-height: 44px; padding: 0 16px; border: 0; background: ${INK.raise}; color: ${INK.text}; font: 15px ${SANS}; cursor: pointer; }
.take button:focus-visible { outline: 3px solid ${INK.touch}; outline-offset: 2px; }
.take span { font: 14px ${MONO}; color: ${INK.dim}; }
@media (hover: hover) { .take button:hover { background: ${INK.touch}; color: ${INK.well}; } }`;

export default defineCell({
  ask: '打你的生日，看它怎麼寫。',
  invite: '點 `2026` 改成你的生日，它會一個字一個字寫出來。',
  code: `
    def generate(prompt, n=4):
        torch.manual_seed([[seed]])  # 同一個種子，永遠同一張
        imgs = [pipe(prompt, num_inference_steps=10).images[0] for _ in range(n)]
        for ax, im in zip(axes, imgs):
            ax.imshow(im); ax.axis("off")
        return imgs

    _ = generate("[[prompt]]", n=[[n]])
  `,
  params: {
    seed: num(4, { min: 0, max: 999, label: '種子' }),
    prompt: text('2026', { label: '要它寫的數字', max: MAX }),
    n: num(2, { min: 1, max: 6, label: '寫幾張' }),
  },
  height: 300,
  demo: [
    { set: 'prompt', to: '20', hold: 60 },
    { set: 'prompt', to: '200', hold: 60 },
    { set: 'prompt', to: '2008', hold: 2200 },
  ],
  note: 'pipe 是第 03 堂那種小模型，11 萬 6 千個參數，整個在你的瀏覽器裡跑，只會寫 0 到 9。notebook 用的是 sd-turbo，可以吃一整句話。',

  run(out) {
    let net: UNet | null = null;
    const margin = snow('margin', 4096);
    let glyphs: Glyph[][] = [];
    /** 算過的字留著：改最後一個字的時候，前面的不用重寫 */
    const kept = new Map<string, Glyph>();
    let said = '';

    const stage = out.canvas({ height: (w) => (w >= 620 ? [240, 340] : [240, 290]), label: '小模型寫的數字' }, (ctx, w, h) => draw(ctx, w, h, glyphs, margin));

    // 別人分享的網址：?write=20261224&seed=7&n=2
    const query = new URLSearchParams(out.thumb ? '' : location.search);
    const shared = digitsOf(query.get('write') ?? '').join('').slice(0, MAX);
    if (shared) {
      // 這是別人寫好的，不要示範完又蓋掉
      out.el.closest<HTMLElement>('[data-cell]')?.setAttribute('data-touched', '');
      queueMicrotask(() => {
        out.set('prompt', shared);
        out.set('seed', clamp(Number(query.get('seed')) || 0, 0, 999));
        out.set('n', clamp(Number(query.get('n')) || 1, 1, 6));
      });
    }

    if (!out.thumb) {
      const bar = document.createElement('div');
      bar.className = 'take';
      const style = document.createElement('style');
      style.textContent = STYLE;
      const note = document.createElement('span');
      note.setAttribute('role', 'status');
      const button = (label: string, act: () => unknown) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', act, { signal: out.signal });
        return b;
      };
      const name = () => digitsOf(out.values.prompt).join('') || 'generate';
      bar.append(
        style,
        button('存成圖片', () => {
          const a = document.createElement('a');
          a.download = `${name()}-seed${out.values.seed}.png`;
          a.href = stage.canvas.toDataURL('image/png');
          a.click();
        }),
        button('分享這張', async () => {
          const url = new URL(location.pathname, location.href);
          url.searchParams.set('write', name());
          url.searchParams.set('seed', String(out.values.seed));
          url.searchParams.set('n', String(out.values.n));
          const result = await share({ text: `這是一個小模型寫的 ${name()}`, url: url.href });
          note.textContent = result === 'copied' ? '網址複製好了，打開就是同一張。' : result === 'failed' ? url.href : '';
        }),
        note,
      );
      out.el.append(bar);
    }

    out.loop(() => {
      if (!net) return;
      const line = glyphs.flat();
      for (const from = performance.now(); performance.now() - from < 11; ) {
        // 一個字寫到一半，下一個就開始：看起來是一路寫過去，不是一格一格跳
        const open = line.filter((g) => !g.walk.done).slice(0, 3);
        if (!open.length) return false;
        for (const g of open) {
          g.walk.step();
          if (g.walk.done) {
            const k = line.indexOf(g);
            const row = glyphs.findIndex((r) => r.includes(g));
            if (row === 0) sound.pluck(NOTES[digitsOf(out.values.prompt)[k] ?? 0], { gain: 0.14, pan: -0.4 + (0.8 * k) / Math.max(1, glyphs[0].length - 1) });
          }
          if (g.walk.at < g.walk.steps - 2) break;
        }
      }
    });

    return async ({ seed, prompt, n }, changed) => {
      net ??= await ready(out, loadUNet());
      if (!net) return;
      const digits = digitsOf(prompt);
      if (kept.size > 160) kept.clear();
      glyphs = Array.from({ length: n }, (_, copy) =>
        digits.map((digit, at) => {
          const key = `${seedOf(seed, copy, at)}:${digit}`;
          let g = kept.get(key);
          if (!g) {
            const noise = snow(seedOf(seed, copy, at));
            kept.set(key, (g = { noise, walk: walk(net!, noise, { steps: STEPS, digit }) }));
          }
          return g;
        }),
      );
      stage.label = digits.length ? `小模型寫的 ${digits.join('')}，寫了 ${n} 次` : '還沒打數字';
      if (!digits.length) said = prompt ? '它只學過 0 到 9，別的字都看不懂。換成 sd-turbo 才聽得懂話。' : '打幾個數字給它。';
      else if (changed.includes('prompt')) said = '每個字都從一片新的雪花開始。想存起來，按下面的按鈕。';
      else if (changed.includes('seed')) said = `種子換成 \`${seed}\`，全部重寫。拖回剛才的數字，又會一模一樣。`;
      else if (changed.includes('n')) said = `同一串數字寫 ${n} 次，沒有兩次一樣，因為每次抽到的雪花不同。`;
      out.say(said || null);
    };
  },
});
