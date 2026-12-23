/**
 * 自動跟著容器大小與 devicePixelRatio 調整的 2D canvas。
 *   const view = fitCanvas(box, { onResize: () => loop.step(0) });
 *   view.clear();  view.ctx.fillRect(0, 0, view.width, view.height);  view.point(event)
 * 給 world: { width, height } 就固定用那個座標系畫，等比縮放置中，多出來的邊在 view.bounds。
 */
export interface Point {
  x: number;
  y: number;
}

export interface FitOptions {
  /** 固定的世界尺寸；不給就用 CSS px */
  world?: { width: number; height: number };
  /** 解析度倍率上限，預設 2 */
  maxDpr?: number;
  /**
   * 尺寸改變「之後」才呼叫，建立當下不會叫（回傳時尺寸已經是對的）。
   * 改大小會把 canvas 清空，而且發生在這一幀的 rAF 之後，所以要在這裡重畫，不然會閃一下。
   */
  onResize?(): void;
}

export interface FittedCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** 畫圖座標系的寬高（有 world 就等於 world） */
  readonly width: number;
  readonly height: number;
  /** 一個座標單位等於幾個 CSS px */
  readonly scale: number;
  /** 整張 canvas 在畫圖座標系裡的範圍，畫滿版背景用 */
  readonly bounds: { x: number; y: number; width: number; height: number };
  /** 清掉整張（含 world 以外的邊），給顏色就填滿 */
  clear(fill?: string): void;
  /** 滑鼠／觸控事件 → 畫圖座標 */
  point(event: { clientX: number; clientY: number }): Point;
  destroy(): void;
}

/** target 給容器就在裡面鋪一張 canvas（容器要有高度）；給 canvas 就直接用（大小由 CSS 決定） */
export function fitCanvas(target: HTMLElement, options: FitOptions = {}): FittedCanvas {
  const { world, maxDpr = 2, onResize } = options;
  const own = !(target instanceof HTMLCanvasElement);
  const canvas = own ? document.createElement('canvas') : target;
  if (own) {
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
    target.prepend(canvas);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('這個瀏覽器拿不到 2D canvas');

  let cssWidth = 0;
  let cssHeight = 0;
  let dpr = 0;
  let width = world?.width ?? 0;
  let height = world?.height ?? 0;
  let scale = 1;
  let bounds = { x: 0, y: 0, width, height };

  /** 回傳有沒有真的改變；沒變就不碰，因為重設 canvas.width 會清空畫面 */
  const measure = (): boolean => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, maxDpr);
    // display:none 時是 0，保留上一次的尺寸，免得算出負的半徑
    if (!w || !h || (w === cssWidth && h === cssHeight && ratio === dpr)) return false;
    cssWidth = w;
    cssHeight = h;
    dpr = ratio;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (canvas.clientWidth !== w) {
      // CSS 沒給寬度時，元素會被 canvas.width 撐大，再觸發 resize，無限長大
      console.warn('fitCanvas：canvas 沒有用 CSS 設定大小，先固定成現在的尺寸', canvas);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }

    scale = world ? Math.min(w / world.width, h / world.height) : 1;
    width = world?.width ?? w;
    height = world?.height ?? h;
    const left = (w - width * scale) / 2;
    const top = (h - height * scale) / 2;
    bounds = { x: -left / scale, y: -top / scale, width: w / scale, height: h / scale };
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, left * dpr, top * dpr);
    return true;
  };
  const refit = () => {
    if (measure()) onResize?.();
  };
  measure();

  const observer = new ResizeObserver(refit);
  observer.observe(canvas);

  // 視窗拖到另一個螢幕時 CSS 尺寸沒變，ResizeObserver 不會叫，要自己盯倍率
  const abort = new AbortController();
  const watchDpr = () => {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        refit();
        watchDpr();
      },
      { once: true, signal: abort.signal },
    );
  };
  watchDpr();

  return {
    canvas,
    ctx,
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get scale() {
      return scale;
    },
    get bounds() {
      return bounds;
    },
    clear(fill) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.restore();
    },
    point(event) {
      const rect = canvas.getBoundingClientRect();
      // 先換回未被 CSS transform 縮放的 px，再扣掉邊框
      const x = ((event.clientX - rect.left) / rect.width) * canvas.offsetWidth - canvas.clientLeft;
      const y = ((event.clientY - rect.top) / rect.height) * canvas.offsetHeight - canvas.clientTop;
      return { x: x / scale + bounds.x, y: y / scale + bounds.y };
    },
    destroy() {
      observer.disconnect();
      abort.abort();
      if (own) canvas.remove();
    },
  };
}
