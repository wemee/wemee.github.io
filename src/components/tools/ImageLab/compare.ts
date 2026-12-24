/**
 * 左邊原本、右邊壓過，中間一條可以拉的黃線。
 * 兩張都用 canvas 畫（不是一張 <img> 一張 canvas），縮放方式才會一樣，差別才真的是壓縮造成的。
 */
import { clamp } from '@/lib/kit/juice';

export interface Compare {
  /** 線在哪：0 是最左邊（整張都是壓過的），1 是最右邊 */
  line: number;
  before(bitmap: ImageBitmap): void;
  after(bitmap: ImageBitmap | null): void;
  /** 1 是整張塞進來 */
  readonly zoom: number;
  toggleZoom(): void;
  readonly frame: HTMLElement;
  /** 把手正被抓著 */
  readonly busy: boolean;
}

export function createCompare(box: HTMLElement, { onTouch, onZoom }: { onTouch(): void; onZoom(zoom: number): void }): Compare {
  const frame = box.querySelector<HTMLElement>('.frame')!;
  const sheets = frame.querySelector<HTMLElement>('.sheets')!;
  const [left, right] = sheets.querySelectorAll('canvas');
  const handle = frame.querySelector<HTMLElement>('.line')!;
  const tags = frame.querySelectorAll<HTMLElement>('.tag');
  const poster = sheets.querySelector('img')!;
  // 照片還沒好之前先照海報的比例排，不然會先縮成一小塊再跳大
  let size = { w: Number(poster.getAttribute('width')), h: Number(poster.getAttribute('height')) };
  let fit = { w: 0, h: 0 };
  let zoom = 1, px = 0, py = 0;
  let line = 0.5;

  const paint = () => {
    px = clamp(px, fit.w * (1 - zoom), 0);
    py = clamp(py, fit.h * (1 - zoom), 0);
    sheets.style.transform = `translate(${px}px, ${py}px) scale(${zoom})`;
    // 線的位置記在畫框上；換算到被放大、被搬動的紙上才知道要從哪裡切
    const cut = clamp((line * fit.w - px) / (fit.w * zoom || 1), 0, 1);
    right.style.clipPath = `inset(0 0 0 ${cut * 100}%)`;
    left.style.clipPath = `inset(0 ${(1 - cut) * 100}% 0 0)`; // 有透明的圖，底下那張會透出來
    handle.style.left = `${line * 100}%`;
    handle.setAttribute('aria-valuenow', String(Math.round(line * 100)));
    tags[0].style.opacity = line * fit.w > tags[0].offsetWidth + 24 ? '1' : '0';
    tags[1].style.opacity = (1 - line) * fit.w > tags[1].offsetWidth + 24 ? '1' : '0';
    const shown = (fit.w * zoom * devicePixelRatio) / size.w;
    sheets.style.imageRendering = shown > 2.5 ? 'pixelated' : 'auto';
    frame.classList.toggle('zoomed', zoom > 1);
  };
  const layout = () => {
    box.closest('.lab')!.classList.toggle('tall', size.w < size.h * 0.95);
    const k = Math.min(box.clientWidth / size.w, box.clientHeight / size.h);
    // 小圖示不要硬放大到整個畫面
    const s = Math.min(k, Math.max(1, 240 / Math.max(size.w, size.h)));
    fit = { w: Math.max(40, Math.round(size.w * s)), h: Math.max(24, Math.round(size.h * s)) };
    frame.style.width = `${fit.w}px`;
    frame.style.height = `${fit.h}px`;
    box.parentElement!.style.setProperty('--fw', `${fit.w}px`); // 旁邊的按鈕貼著照片走
    paint();
  };
  new ResizeObserver(layout).observe(box);

  const put = (canvas: HTMLCanvasElement, bitmap: ImageBitmap) => {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(bitmap);
  };

  /** 看原始像素要放幾倍 */
  const full = () => Math.max(2, size.w / fit.w);
  const zoomTo = (z: number, x = fit.w / 2, y = fit.h / 2) => {
    z = clamp(z, 1, full() * 4);
    px = x - ((x - px) / zoom) * z;
    py = y - ((y - py) / zoom) * z;
    zoom = z;
    if (zoom < 1.02) zoom = 1;
    paint();
    onZoom(zoom);
  };
  const toggleZoom = (x?: number, y?: number) => zoomTo(zoom > 1 ? 1 : full(), x, y);

  /* 一指：線（放大時抓到線才算，不然是搬照片）。兩指：縮放 */
  const fingers = new Map<number, { x: number; y: number }>();
  let holding: 'line' | 'photo' | 'pinch' | null = null;
  let grab = 0;
  const spot = (e: { clientX: number; clientY: number }) => {
    const r = frame.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  frame.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const p = spot(e);
    fingers.set(e.pointerId, p);
    onTouch();
    frame.setPointerCapture(e.pointerId);
    if (fingers.size === 2) return void (holding = 'pinch');
    const near = Math.abs(p.x - line * fit.w) < 28;
    holding = zoom > 1 && !near ? 'photo' : 'line';
    grab = near ? line * fit.w - p.x : 0;
    if (holding === 'line') {
      line = clamp((p.x + grab) / fit.w, 0, 1);
      paint();
      if (e.pointerType === 'mouse') handle.focus({ preventScroll: true });
    }
  });
  frame.addEventListener('pointermove', (e) => {
    const old = fingers.get(e.pointerId);
    if (!old) return;
    const p = spot(e);
    if (holding === 'pinch' && fingers.size === 2) {
      const other = [...fingers].find(([id]) => id !== e.pointerId)![1];
      const far = (a: typeof p, b: typeof p) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
      zoomTo(zoom * (far(p, other) / far(old, other)), other.x, other.y);
    } else if (holding === 'photo') {
      px += p.x - old.x;
      py += p.y - old.y;
      paint();
    } else if (holding === 'line') {
      line = clamp((p.x + grab) / fit.w, 0, 1);
      paint();
    }
    fingers.set(e.pointerId, p);
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    frame.addEventListener(type, (e) => {
      fingers.delete(e.pointerId);
      if (!fingers.size) holding = null;
      else if (holding === 'pinch') holding = 'photo';
    });
  frame.addEventListener('dblclick', (e) => toggleZoom(spot(e).x, spot(e).y));
  frame.addEventListener(
    'wheel',
    (e) => {
      // 觸控板的兩指縮放在瀏覽器裡就是 Ctrl＋滾輪。一般滾輪留給捲頁
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      onTouch();
      zoomTo(zoom * Math.exp(-e.deltaY * 0.01), spot(e).x, spot(e).y);
    },
    { passive: false },
  );
  handle.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -0.02, ArrowRight: 0.02, PageUp: 0.1, PageDown: -0.1, Home: -1, End: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    onTouch();
    line = clamp(line + step, 0, 1);
    paint();
  });

  return {
    frame,
    get line() { return line; },
    set line(v) { line = clamp(v, 0, 1); paint(); },
    get zoom() { return zoom; },
    get busy() { return holding !== null; },
    toggleZoom: () => toggleZoom(),
    before(bitmap) {
      const same = bitmap.width / bitmap.height === size.w / size.h;
      size = { w: bitmap.width, h: bitmap.height };
      put(left, bitmap);
      if (!same) {
        // 換了一張，或裁了、轉了：右邊那張已經對不上，先收起來
        zoom = 1;
        onZoom(1);
        right.style.visibility = 'hidden';
      }
      layout();
    },
    after(bitmap) {
      if (bitmap) put(right, bitmap);
      right.style.visibility = bitmap ? '' : 'hidden';
    },
  };
}
