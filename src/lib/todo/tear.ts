/**
 * 把紙從夾子上扯下來。拉紙角，打孔線從右邊一格一格裂到左邊；沒裂過一半放手會黏回去。
 * 只管「扯」，扯下來之後紙要去哪裡由 onTorn 決定。
 */
import { onDrag } from '@/lib/kit/input';
import { pen } from './pen';

/** 打孔線有幾格 */
const HOLES = 34;
/** 整條裂開時紙歪幾度 */
const LEAN = 4.6;

export interface TearOptions {
  /** 會跟著動的那一層，transform-origin 要在左上角 */
  sheet: HTMLElement;
  /** 可以抓的地方。單純點一下就自動撕 */
  handle: HTMLElement;
  calm: boolean;
  can(): boolean;
  /** 剛開始裂、又黏回去 */
  onChange(tearing: boolean): void;
  onTorn(transform: string): void;
}

export function createTear({ sheet, handle, calm, can, onChange, onTorn }: TearOptions) {
  let raf = 0;
  let busy = false;
  let popped = 0;

  /** p：裂了幾成。左上角最後才斷，所以右邊先掉下來 */
  const pose = (p: number, x = 0, y = 0) => {
    const transform = `translate(${x}px, ${y}px) rotate(${p * LEAN}deg)`;
    sheet.style.transform = transform;
    const holes = Math.floor(p * HOLES);
    if (holes > popped) pen.hole(holes);
    popped = holes;
    return transform;
  };
  const clear = () => {
    cancelAnimationFrame(raf);
    sheet.style.transform = '';
    popped = 0;
    busy = false;
    onChange(false);
  };
  const torn = (p: number, x = 0, y = 0) => {
    const transform = pose(p, x, y);
    clear();
    onTorn(transform);
  };
  const run = (from: number, to: number, ms: number, done: () => void) => {
    const start = performance.now();
    cancelAnimationFrame(raf);
    const step = (now: number) => {
      const t = Math.min((now - start) / ms, 1);
      // 先卡住再一路裂下去
      pose(from + (to - from) * (to > from ? t * t : 1 - (1 - t) ** 3));
      if (t < 1) raf = requestAnimationFrame(step);
      else done();
    };
    raf = requestAnimationFrame(step);
  };

  /** 自己撕 */
  const auto = (from = 0) => {
    if (busy && !from) return;
    if (!can()) return;
    if (calm) return onTorn('none');
    busy = true;
    onChange(true);
    run(from, 1, 380 * (1 - from) + 60, () => {
      pen.rip();
      torn(1);
    });
  };

  let pulled = 0;
  let free: { x: number; y: number } | null = null;
  onDrag(handle, {
    point: (e) => ({ x: e.clientX, y: e.clientY }),
    start: () => {
      if (busy || !can()) return false;
      pulled = 0;
      free = null;
    },
    move: (p) => {
      if (calm) return;
      const [dx, dy] = [p.x - p.startX, p.y - p.startY];
      if (!busy) {
        if (Math.hypot(dx, dy) < 6) return;
        busy = true;
        onChange(true);
      }
      if (free) return void pose(1, p.x - free.x, p.y - free.y);
      // 手機拇指往下只有一百多 px 的空間，往哪個方向拉都算
      const reach = Math.min(170, innerHeight * 0.16);
      pulled = Math.min(1, Math.max(0, (Math.hypot(dx, dy) - 6) / reach));
      pose(pulled);
      if (pulled === 1) {
        free = { x: p.x, y: p.y };
        pen.rip();
        navigator.vibrate?.(12);
      }
    },
    end: (p, cancelled) => {
      if (!busy) return void (!cancelled && auto());
      if (free) return torn(1, p.x - free.x, p.y - free.y);
      if (pulled > 0.5) return auto(pulled);
      run(pulled, 0, 200, clear);
    },
  });

  // 鍵盤按的。滑鼠點的已經在 end 處理過了
  handle.addEventListener('click', (e) => e.detail === 0 && auto());

  return { auto };
}
