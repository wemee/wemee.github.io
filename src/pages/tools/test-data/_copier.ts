/** 影印過很多次的髒：掀著蓋子的黑邊、裝訂孔、感光鼓的直條、碳粉點。次數越多越髒。 */
import { createRng } from '@/lib/kit/rng';

type Ctx = CanvasRenderingContext2D;
const INK = '28,26,43';

/** 紙上的髒，畫在字的下面。narrow 是手機，沒有放裝訂孔的邊 */
export function drawDirt(g: Ctx, w: number, h: number, copies: number, narrow = false) {
  g.clearRect(0, 0, w, h);
  const rng = createRng(77);
  const worn = Math.min(copies, 40);

  // 黑邊：一小段一小段的長度都不一樣，靠外面實、靠裡面散成點
  const edge = (length: number, depth: number, plot: (along: number, inward: number, size: number, alpha: number) => void) => {
    let reach = depth;
    for (let i = 0; i < length; i += 2) {
      reach += (depth - reach) * 0.04 + rng.gauss(0, depth * 0.05);
      plot(i, 0, Math.max(1, reach * 0.42), 0.92);
      for (let k = 0; k < 3; k++) {
        const deep = reach * (0.3 + Math.abs(rng.gauss(0, 0.42)));
        plot(i + rng.range(-2, 2), deep, rng.range(0.6, 2), rng.range(0.25, 0.85));
      }
    }
  };
  const depth = narrow ? 5 : 13;
  edge(h, depth, (y, x, s, a) => {
    g.fillStyle = `rgba(${INK},${a})`;
    if (x) g.fillRect(x, y, s, s);
    else g.fillRect(0, y, s, 2.4);
  });
  edge(w, depth * 0.55, (x, y, s, a) => {
    g.fillStyle = `rgba(${INK},${a})`;
    if (y) g.fillRect(x, y, s, s);
    else g.fillRect(x, 0, 2.4, s);
  });

  if (!narrow) {
    // 裝訂孔印出來是黑的
    for (const at of [0.24, 0.68]) {
      const x = 36;
      const y = Math.min(h, 760) * at;
      g.fillStyle = `rgba(${INK},.94)`;
      g.beginPath();
      for (let a = 0; a <= 40; a++) {
        const r = 9.5 + rng.gauss(0, 0.35);
        g.lineTo(x + Math.cos((a / 40) * Math.PI * 2) * r, y + Math.sin((a / 40) * Math.PI * 2) * r);
      }
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.9)';
      for (let i = 0; i < 7; i++) g.fillRect(x + rng.gauss(0, 5), y + rng.gauss(0, 5), 1, 1);
    }
  }

  // 感光鼓刮傷，每一張都會在同一條直線上
  const streaks = 1 + Math.floor(worn / 6);
  for (let i = 0; i < streaks; i++) {
    const x = rng.range(0.1, 0.98) * w;
    g.fillStyle = `rgba(${INK},${0.05 + rng.next() * 0.07})`;
    let y = 0;
    while (y < h) {
      const len = rng.range(20, 160);
      g.fillRect(x, y, rng.next() < 0.3 ? 2 : 1, len);
      y += len + rng.range(0, 60);
    }
  }

  // 碳粉點：每多印一張就多一點，前面的位置不變，看得出是同一張紙越印越髒
  const dots = createRng(4128);
  const specks = Math.round((w * h) / 9000 * (0.5 + worn * 0.09));
  for (let i = 0; i < specks; i++) {
    const big = dots.next();
    const size = big > 0.985 ? dots.range(2, 3.4) : big > 0.85 ? 1.5 : 0.9;
    g.fillStyle = `rgba(${INK},${dots.range(0.25, 0.8)})`;
    g.beginPath();
    g.arc(dots.range(0, w), dots.range(0, h), size / 1.4, 0, 7);
    g.fill();
  }
}

/** 碳粉沒印上去的白點，蓋在黑線黑字上面。只在黑的地方看得到 */
export function drawDropout(g: Ctx, w: number, h: number, copies: number) {
  g.clearRect(0, 0, w, h);
  const rng = createRng(31);
  const n = Math.round(((w * h) / 1100) * (0.6 + Math.min(copies, 40) * 0.05));
  g.fillStyle = '#fff';
  for (let i = 0; i < n; i++) {
    const s = rng.next() > 0.9 ? 1.6 : 0.8;
    g.fillRect(rng.range(0, w), rng.range(0, h), s, s);
  }
}

export function fit(canvas: HTMLCanvasElement, paint: (g: Ctx, w: number, h: number) => void) {
  const { offsetWidth: w, offsetHeight: h } = canvas;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  paint(g, w, h);
}

export const SCAN_MS = 620;

/**
 * 燈掃過去，掃到哪裡換到哪裡：把舊的樣子拍下來蓋在上面，跟著燈一路切掉。
 * 要在內容換掉之前呼叫；回傳的函式在換好之後叫，燈才開始走。
 */
export function prepareScan(sheet: HTMLElement): () => void {
  sheet.parentElement!.querySelectorAll('[data-scan]').forEach((el) => el.remove());
  const old = sheet.cloneNode(true) as HTMLElement;
  old.dataset.scan = '';
  old.classList.add('is-old');
  old.setAttribute('aria-hidden', 'true');
  old.inert = true;
  old.removeAttribute('id');
  old.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  old.querySelectorAll('[name]').forEach((el) => el.removeAttribute('name'));
  // cloneNode 不會帶走使用者選的值
  const now = sheet.querySelectorAll('select');
  old.querySelectorAll('select').forEach((el, i) => (el.value = now[i].value));
  const light = document.createElement('i');
  light.dataset.scan = '';
  light.className = 'scan-light';
  light.setAttribute('aria-hidden', 'true');
  return () => {
    sheet.after(old, light);
    const width = sheet.offsetWidth;
    const timing = { duration: SCAN_MS, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'forwards' } as const;
    old.animate({ clipPath: ['inset(-20px -20px -20px 0px)', `inset(-20px -20px -20px ${width}px)`] }, timing);
    light.animate({ transform: ['translateX(0)', `translateX(${width}px)`] }, timing).finished.then(
      () => {
        old.remove();
        light.animate({ opacity: [1, 0] }, { duration: 160, fill: 'forwards' }).finished.then(() => light.remove(), () => {});
      },
      () => old.remove(),
    );
  };
}
