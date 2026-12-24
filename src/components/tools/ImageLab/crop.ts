/** 裁切框。拖角落、拖邊、拖整個框；方向鍵搬、Shift＋方向鍵改大小 */
import { dragCrop, fitAspect, type Rect, type Size } from '@/lib/imagelab/geometry';

export interface Cropper {
  open(crop: Rect, image: Size): void;
  close(): Rect;
  /** 像素的寬 ÷ 高；null 自由 */
  aspect(ratio: number | null): void;
  readonly rect: Rect;
}

export function createCropper(root: HTMLElement, onChange: (crop: Rect) => void): Cropper {
  let crop: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let image: Size = { w: 1, h: 1 };
  let ratio: number | null = null;
  const lock = () => (ratio ? (ratio * image.h) / image.w : null);
  const min = () => ({ w: Math.max(16 / image.w, 32 / (root.clientWidth || 1)), h: Math.max(16 / image.h, 32 / (root.clientHeight || 1)) });

  const paint = () => {
    root.style.setProperty('--x', String(crop.x));
    root.style.setProperty('--y', String(crop.y));
    root.style.setProperty('--w', String(crop.w));
    root.style.setProperty('--h', String(crop.h));
    onChange(crop);
  };

  let from: { crop: Rect; x: number; y: number; hx: number; hy: number } | null = null;
  root.addEventListener('pointerdown', (e) => {
    const grip = (e.target as HTMLElement).closest<HTMLElement>('[data-grip]');
    if (!grip || e.button) return;
    e.preventDefault();
    e.stopPropagation();
    root.setPointerCapture(e.pointerId);
    const [hx, hy] = grip.dataset.grip!.split(',').map(Number);
    from = { crop, x: e.clientX, y: e.clientY, hx, hy };
    root.querySelector<HTMLElement>('.crop-box')!.focus({ preventScroll: true });
  });
  root.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dx = (e.clientX - from.x) / root.clientWidth;
    const dy = (e.clientY - from.y) / root.clientHeight;
    crop = dragCrop(from.crop, from.hx, from.hy, dx, dy, lock(), min());
    paint();
  });
  for (const type of ['pointerup', 'pointercancel'] as const) root.addEventListener(type, () => (from = null));
  root.querySelector('.crop-box')!.addEventListener('keydown', (event) => {
    const e = event as KeyboardEvent;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const grip = e.shiftKey ? 1 : 0;
    crop = dragCrop(crop, d[0] ? grip : 0, d[1] ? grip : 0, d[0] * 0.01, d[1] * 0.01, lock(), min());
    paint();
  });

  return {
    get rect() { return crop; },
    open(rect, size) {
      crop = rect;
      image = size;
      ratio = null;
      root.hidden = false;
      paint();
    },
    close() {
      root.hidden = true;
      return crop;
    },
    aspect(r) {
      ratio = r;
      if (r) crop = fitAspect(crop, r, image);
      paint();
    },
  };
}
