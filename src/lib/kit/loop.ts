/**
 * 遊戲迴圈：邏輯固定步長，畫面插值。
 *   const loop = createLoop({ element: canvas, update(dt) {…}, render(alpha) {…} });
 *   loop.start();  loop.pause();  loop.timeScale = 0.3;  loop.step();  loop.freeze(80);
 * 分頁隱藏或 element 離開畫面會自動停，回來從原地接著跑，不補跑。
 */
import { createHitStop } from './juice';

export interface LoopOptions {
  /** 邏輯更新，dt 永遠是 1/hz 秒 */
  update(dt: number): void;
  /**
   * 畫面。alpha 0～1 是「上一步 → 這一步」走到哪，移動的東西畫 lerp(前, 後, alpha)。
   * frame 是真實經過的秒數，給不該跟著慢動作的東西（震動、UI）用。
   */
  render?(alpha: number, frame: number): void;
  /** 每秒幾步，預設 60 */
  hz?: number;
  /** 這個元素離開畫面就停 */
  element?: Element;
  /** 分頁切走、捲出畫面時收到 false，回來收到 true（自己呼叫 pause 不會觸發） */
  onVisible?(visible: boolean): void;
}

export interface Loop {
  start(): void;
  pause(): void;
  readonly paused: boolean;
  /** 0.3 是慢動作，8 是快轉 */
  timeScale: number;
  /** 立刻跑 n 步再畫一次；step(0) 只重畫（暫停中 canvas 變大小時用） */
  step(n?: number): void;
  /** 頓格：邏輯停住 ms 毫秒，畫面照畫 */
  freeze(ms: number): void;
  destroy(): void;
}

/** 卡頓或剛回來時，一幀最多補這麼多秒 */
const MAX_FRAME = 0.1;

export function createLoop(options: LoopOptions): Loop {
  const { update, render, hz = 60, element, onVisible } = options;
  const step = 1 / hz;
  const hitStop = createHitStop();
  let playing = false;
  let onScreen = true;
  let visible = !document.hidden;
  let active = false;
  let raf = 0;
  let last = -1;
  let owed = 0;
  let alpha = 1;

  const tick = (now: number) => {
    let frame = last < 0 ? 0 : Math.min(Math.max(now - last, 0) / 1000, MAX_FRAME);
    last = now;
    // 60Hz 螢幕的間隔會在 16～17ms 之間抖，不吸附的話會有一幀跑 0 步、下一幀跑 2 步，看得出來
    if (Math.abs(frame - step) < 0.001) frame = step;

    try {
      owed += hitStop.eat(frame) * loop.timeScale;
      while (active && owed >= step - 1e-9) {
        owed -= step;
        update(step);
      }
      alpha = Math.min(Math.max(owed / step, 0), 1);
      render?.(alpha, frame);
    } finally {
      // 這一幀拋錯也要排下一幀：錯誤照樣會出現在 console，但畫面不會從此停住。
      // update 裡可能已經 pause 又 start 過，先取消才不會變成兩條迴圈
      cancelAnimationFrame(raf);
      if (active) raf = requestAnimationFrame(tick);
    }
  };

  const sync = () => {
    const nowVisible = onScreen && !document.hidden;
    const changed = nowVisible !== visible;
    visible = nowVisible;
    if (active !== (playing && visible)) {
      active = !active;
      last = -1;
      cancelAnimationFrame(raf);
      if (active) raf = requestAnimationFrame(tick);
    }
    if (changed) onVisible?.(visible);
  };

  document.addEventListener('visibilitychange', sync);
  const observer = element
    ? new IntersectionObserver((entries) => {
        onScreen = entries[entries.length - 1].isIntersecting;
        sync();
      })
    : null;
  if (element) observer?.observe(element);

  const loop: Loop = {
    timeScale: 1,
    get paused() {
      return !playing;
    },
    start() {
      playing = true;
      sync();
    },
    pause() {
      playing = false;
      sync();
    },
    step(n = 1) {
      for (let i = 0; i < n; i++) update(step);
      if (n > 0) alpha = 1;
      render?.(alpha, 0);
    },
    freeze: (ms) => hitStop.hit(ms),
    destroy() {
      loop.pause();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
    },
  };
  return loop;
}
