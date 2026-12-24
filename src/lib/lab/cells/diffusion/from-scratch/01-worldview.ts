import { clamp, ease, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { loadMnist, type Digit } from '@/lib/lab/denoise/digits';
import { frame, hiss, picture, snow } from '@/lib/lab/denoise/paint';
import { ready } from '@/lib/lab/denoise/ready';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

/** notebook 這一堂的加噪：直線混合，只是示意 */
export const mixIn = (x0: ArrayLike<number>, noise: ArrayLike<number>, s: number): Float32Array =>
  Float32Array.from({ length: x0.length }, (_, i) => (1 - s) * x0[i] + s * noise[i]);

/** 認出來的那一刻：當時的樣子、是誰、雜訊佔幾成 */
export interface Found {
  image: Float32Array;
  label: number;
  s: number;
}

export function layout(w: number, h: number) {
  if (w >= 620) {
    const size = Math.min(h - 11, w * 0.47); // 下緣留給把手
    const x = size + 40;
    return { wide: true, size, pad: { x, y: 34, w: Math.min(w - x, 460), h: 150 }, trail: { x, y: h - 98, tile: 72, gap: 14 } };
  }
  const size = Math.min(h - 106, w - 164);
  return { wide: false, size, pad: { x: size + 14, y: 0, w: w - size - 14, h: 212 }, trail: { x: 0, y: h - 70, tile: 48, gap: 12 } };
}

/** 在雪花上要拖多遠，才會從 100% 走到 0。手機的圖太小，一比一會太敏感 */
export const travel = (size: number) => Math.max(260, size);

/** 圖的下緣當滑軌：黃的把手停在雜訊佔的那個比例，左右各一個箭頭 */
function grip(ctx: Ctx, size: number, s: number) {
  const [gw, gh] = [34, 20];
  const x = clamp(s * size, gw / 2, size - gw / 2);
  ctx.fillStyle = INK.touch;
  ctx.fillRect(0, size - 2, x, 4);
  ctx.fillRect(x - gw / 2, size - gh / 2, gw, gh);
  ctx.fillStyle = INK.well;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + side * 12, size);
    ctx.lineTo(x + side * 5, size - 5);
    ctx.lineTo(x + side * 5, size + 5);
    ctx.fill();
  }
}

export function draw(ctx: Ctx, w: number, h: number, image: Float32Array, found: Found[], s: number) {
  const { wide, size, pad, trail } = layout(w, h);
  picture(ctx, image, 0, 0, size);
  frame(ctx, 0, 0, size);
  grip(ctx, size, s);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (wide) {
    ctx.font = `15px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('底下藏著一個手寫數字，是幾？', pad.x, 18);
  }
  const room = Math.floor((w - trail.x + trail.gap) / (trail.tile + trail.gap));
  ctx.font = `${wide ? 15 : 13}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  if (found.length) {
    if (wide) ctx.fillText('你認出來的時候，它長這樣', trail.x, trail.y - 12);
  } else {
    // 還沒有戰績：先把位子畫出來，讓人知道認出來會留在這裡
    for (let k = 0; k < Math.min(room, wide ? 5 : 6); k++) frame(ctx, trail.x + k * (trail.tile + trail.gap), trail.y, trail.tile);
    ctx.fillText('認出來的會留在這裡', trail.x, trail.y - 12);
  }
  found.slice(-room).forEach((f, k) => {
    const x = trail.x + k * (trail.tile + trail.gap);
    picture(ctx, f.image, x, trail.y, trail.tile);
    frame(ctx, x, trail.y, trail.tile);
    ctx.font = `700 ${wide ? 15 : 13}px ${MONO}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(String(f.label), x, trail.y + trail.tile + 18);
    ctx.font = `${wide ? 14 : 12}px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(`${Math.round(f.s * 100)}%`, x + 14, trail.y + trail.tile + 18);
  });
}

const STYLE = `
.pad { position: absolute; display: grid; gap: 8px; }
.pad button { min-width: 44px; min-height: 44px; border: 0; background: #0b4351; color: ${INK.white}; font: 700 22px ${MONO}; cursor: pointer; }
.pad .next { font: 700 16px ${SANS}; background: ${INK.white}; color: ${INK.well}; }
.pad button[disabled] { opacity: 0.35; cursor: default; }
.pad button[data-no] { background: transparent; box-shadow: inset 0 0 0 2px ${INK.line}; color: ${INK.red}; text-decoration: line-through; }
.pad button[data-yes] { opacity: 1; background: ${INK.cyan}; color: ${INK.well}; }
.pad button:focus-visible { outline: 3px solid ${INK.touch}; outline-offset: 2px; }
@media (hover: hover) { .pad button:not([disabled]):hover { background: ${INK.touch}; color: ${INK.well}; } }`;

export default defineCell({
  ask: '滿天雪花裡，藏了哪個數字？',
  invite: '在雪花上慢慢往左拖，一認出來就按那個數字。',
  code: `
    x0, label = mnist[[[i]]]  # 先不告訴你是幾

    noise = [[again|torch.randn_like(x0)]]
    s = [[s]]  # 雜訊佔幾成
    noisy = (1 - s) * x0 + s * noise
    ax.imshow(((noisy[0].clamp(-1, 1) + 1) / 2), cmap="gray")
  `,
  params: {
    i: num(1, { min: 0, max: 99, label: '第幾張圖' }),
    again: call({ label: '重抽雜訊' }),
    s: num(1, { min: 0, max: 1, step: 0.01, label: '雜訊佔幾成' }),
  },
  height: 400,
  demo: [{ set: 's', to: 0.7, ms: 1700, hold: 900 }],
  note: '圖是 MNIST 訓練集的前 100 張，順序跟 notebook 一樣。這裡的加雜訊是照比例直接混，只是示意；真正的加法在下一堂。',
  leaves: '加雜訊只要一行。可是要加多快、加幾次，機器才學得會倒著走？',

  run(out) {
    let digits: Digit[] = [];
    let noise = snow('first');
    let image = new Float32Array(0);
    const found: Found[] = [];
    /** 這一張猜錯過誰、猜對了沒 */
    let missed = new Set<number>();
    let solved = false;
    let clear = 0;
    let shake = 0;

    const mix = () => {
      if (!digits.length) return;
      const { i, s } = out.values;
      image = mixIn(digits[i].x, noise, s * (1 - ease.inOutQuad(clear)));
    };

    const stage = out.canvas({ height: (w) => (w >= 620 ? [340, 440] : [300, 330]), label: '一片雪花，底下藏著一個手寫數字' }, (ctx, w, h) => {
      if (!digits.length) return;
      ctx.translate(shake ? Math.sin(shake * 60) * shake * 24 : 0, 0);
      draw(ctx, w, h, image, found, out.values.s);
      if (out.thumb) return;
      const { wide, pad } = layout(w, h);
      Object.assign(keys.style, { left: `${pad.x}px`, top: `${pad.y}px`, width: `${pad.w}px`, gridTemplateColumns: `repeat(${wide ? 5 : 3}, 1fr)`, gridAutoRows: wide ? '64px' : '46px', gap: wide ? '8px' : '6px' });
      // 手機照電話的排法，0 在最下面
      buttons.forEach((b, n) => (b.style.order = String(wide ? n : (n + 9) % 10)));
      next.style.gridColumn = wide ? '1 / -1' : 'span 2';
      next.style.order = '10';
      next.style.fontSize = wide ? '17px' : '15px';
    });

    // 直接把雪花撥開。程式碼裡的 s 靠在螢幕左緣，手機上拖沒幾步就到底
    let from = 0;
    let moved = false; // 直著滑的手指也會晃幾格，橫移夠多才算在撥雪花
    const onSnow = (p: { x: number; y: number }) => {
      const { size } = layout(stage.width, stage.height);
      return p.x <= size && p.y <= size + 12;
    };
    stage.drag({
      sideways: true, // 手機上雪花佔滿整個寬，直著滑要能捲頁
      start(p) {
        if (!digits.length || !onSnow(p)) return false;
        from = out.values.s;
        moved = false;
        return true;
      },
      move(p) {
        if (!moved && Math.abs(p.x - p.startX) < 6) return;
        moved = true;
        const { size } = layout(stage.width, stage.height);
        out.set('s', from + (p.x - p.startX) / travel(size));
      },
      end: (_, cancelled) => void (cancelled && moved && out.set('s', from)),
    });
    stage.hover((p) => {
      const on = !!p && onSnow(p);
      stage.canvas.style.cursor = on ? 'ew-resize' : '';
      out.light(on ? 's' : null);
    });

    const keys = document.createElement('div');
    keys.className = 'pad';
    keys.setAttribute('role', 'group');
    keys.setAttribute('aria-label', '你看到幾？');
    const style = document.createElement('style');
    style.textContent = STYLE;
    const buttons = Array.from({ length: 10 }, (_, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = String(n);
      b.addEventListener('click', () => answer(n), { signal: out.signal });
      return b;
    });
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'next';
    next.textContent = '下一張';
    next.addEventListener(
      'click',
      () => {
        out.set('i', (out.values.i + 1) % 100);
        out.set('s', 1);
      },
      { signal: out.signal },
    );
    if (!out.thumb) {
      keys.append(style, ...buttons, next);
      stage.canvas.parentElement!.append(keys);
    }

    const refresh = () => {
      const label = digits[out.values.i]?.label;
      buttons.forEach((b, n) => {
        b.disabled = solved;
        b.toggleAttribute('data-no', missed.has(n));
        b.toggleAttribute('data-yes', solved && n === label);
      });
      next.style.visibility = solved ? 'visible' : 'hidden';
    };

    function answer(n: number) {
      const { i, s } = out.values;
      if (!digits.length || solved) return;
      out.ran();
      if (s === 1) {
        // 完全沒有訊號：不管猜什麼，都是他自己看出來的
        sound.pluck(['C4', 'D4', 'E4', 'G4', 'A4'][n % 5], { gain: 0.12 });
        return out.say(`這是純雜訊，底下什麼都沒有。你看到的 \`${n}\`，是你自己生出來的。`);
      }
      if (n !== digits[i].label) {
        missed.add(n);
        shake = 0.25;
        sound.thud({ gain: 0.25 });
        refresh();
        play();
        return out.say(`不是 \`${n}\`。雪花再往左拖一點。`);
      }
      solved = true;
      found.push({ image: mixIn(digits[i].x, noise, s), label: n, s });
      sound.chord(['G4', 'C5', 'E5'], { gain: 0.09, strum: 0.05 });
      refresh();
      play();
      const mean = found.reduce((sum, f) => sum + f.s, 0) / found.length;
      if (found.length >= 3) out.say(`${found.length} 張平均下來，雜訊佔到 ${Math.round(mean * 100)}% 你還認得出來。`);
      else if (s >= 0.6) out.say(`${Math.round(s * 100)}% 都是雜訊，你照樣認出 \`${n}\`。模型要學的就是這個。`);
      else out.say(`是 \`${n}\`，不過雜訊只剩 ${Math.round(s * 100)}%。下一張早一點猜。`);
    }

    // out.loop 只有值改變才會醒，按答案不改值，所以自己跑這一小段：猜錯搖一下、猜對顯影
    let playing = 0;
    function play() {
      cancelAnimationFrame(playing);
      let last = performance.now();
      const tick = (now: number) => {
        if (out.signal.aborted) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        shake = out.reduced ? 0 : Math.max(0, shake - dt);
        if (solved) clear = out.reduced ? 1 : Math.min(1, clear + dt / 0.9);
        mix();
        stage.draw();
        if (shake || (solved && clear < 1)) playing = requestAnimationFrame(tick);
      };
      playing = requestAnimationFrame(tick);
    }

    return async ({ i, s, again }, changed) => {
      if (!digits.length) digits = (await ready(out, loadMnist())) ?? [];
      if (!digits.length) return;
      if (changed.includes('i') || changed.includes('again')) noise = snow(`${i}-${again}`);
      if (changed.includes('i')) {
        missed = new Set();
        solved = false;
      }
      // 認出來之後再去拖 s，就照他拖的給他看
      cancelAnimationFrame(playing);
      clear = 0;
      mix();
      refresh();
      stage.draw();
      if (changed.length === 1 && changed[0] === 's') hiss(s);
      stage.label = `第 ${i} 張圖，雜訊佔 ${Math.round(s * 100)}%`;
      if (!solved) out.say(null);
    };
  },
});
