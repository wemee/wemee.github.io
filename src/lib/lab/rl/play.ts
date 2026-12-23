/**
 * 「換你玩」：左右鍵，或按住圖的左右半邊。
 *   const hand = steer(out, stage, () => out.set('who', 'you'));   // 第一次出手時把控制權換給你
 *   hand.dir   現在按著哪一邊，-1、0、1
 */
import type { Out, Stage } from '../live/out';

export interface Hand {
  dir: -1 | 0 | 1;
}

export interface SteerOptions {
  /** 每次按下（含中間）都叫一次。一格一格走的遊戲用這個，不必按住 */
  press?(dir: -1 | 0 | 1): void;
  /**
   * 有「不動」這個動作的遊戲才給：圖的中間那一塊，鍵盤是下鍵、S 或空白鍵。
   * 那幾個鍵平常是捲頁用的，所以要告訴它現在輪到你了沒：還沒輪到你，就只在焦點停在圖上時才吃。
   */
  middle?(): boolean;
}

export function steer(out: Out<any>, stage: Stage, take: () => void, { press, middle }: SteerOptions = {}): Hand {
  const hand: Hand = { dir: 0 };
  if (out.thumb) return hand;
  const { canvas } = stage;
  const { signal } = out;
  canvas.tabIndex = 0;
  // 直的滑動還是捲頁：這張圖佔了手機半個螢幕，不能整塊吃掉
  canvas.style.touchAction = 'pan-y';
  canvas.style.userSelect = canvas.style.webkitUserSelect = 'none';
  canvas.style.setProperty('-webkit-touch-callout', 'none');

  const go = (dir: -1 | 0 | 1) => {
    // 示範還在演的話先請它停：外殼聽的是格子裡的鍵盤與指標事件
    canvas.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    take();
    hand.dir = dir;
    press?.(dir);
  };

  let finger: number | null = null;
  let wait = 0;
  const side = (e: PointerEvent): -1 | 0 | 1 => {
    const box = canvas.getBoundingClientRect();
    const at = (e.clientX - box.left) / box.width;
    if (middle && at > 0.36 && at < 0.64) return 0;
    return at < 0.5 ? -1 : 1;
  };
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      finger = e.pointerId;
      const dir = side(e);
      canvas.focus({ preventScroll: true });
      // 手指剛落下時還不知道是要玩還是要捲頁，等 0.09 秒；滑鼠不用等
      if (e.pointerType === 'mouse') return go(dir);
      clearTimeout(wait);
      wait = window.setTimeout(() => ((wait = 0), finger === e.pointerId && go(dir)), 90);
    },
    { signal },
  );
  canvas.addEventListener('pointermove', (e) => e.pointerId === finger && !wait && !press && hand.dir && (hand.dir = side(e)), { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(
      type,
      (e) => {
        if (e.pointerId !== finger) return;
        finger = null;
        if (wait) {
          clearTimeout(wait);
          wait = 0;
          // 點很快：放開時才算，但一樣算一下
          if (type === 'pointerup') {
            go(side(e));
            window.setTimeout(() => finger === null && (hand.dir = 0), 60);
          }
          return;
        }
        hand.dir = 0;
      },
      { signal },
    );
  }

  const KEYS: Record<string, -1 | 0 | 1> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1, ...(middle ? { ArrowDown: 0, KeyS: 0, Space: 0 } : {}) };
  const down = new Set<string>();
  window.addEventListener(
    'keydown',
    (e) => {
      const dir = KEYS[e.code];
      if (dir === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as Element;
      // 焦點在程式碼、按鈕或輸入框上：方向鍵是它們的
      if (el !== canvas && el.closest?.('.code, a, button, input, textarea, select, summary, [contenteditable]')) return;
      const box = canvas.getBoundingClientRect();
      if (box.bottom < 60 || box.top > innerHeight - 60) return;
      if (dir === 0 && el !== canvas && !middle!()) return;
      e.preventDefault();
      if (e.repeat) return;
      down.add(e.code);
      go(dir);
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (!down.delete(e.code)) return;
      const left = [...down].at(-1);
      hand.dir = left ? KEYS[left] : 0;
    },
    { signal },
  );
  window.addEventListener('blur', () => (down.clear(), (hand.dir = 0)), { signal });
  return hand;
}

/**
 * 示範演到一半有人來碰，外殼會停在示範到的值。拖數字的從那裡接著拖就好，但點一下就反過來的字會整個相反：
 * 示範剛把 PPO 點成 DQN，照邀請句再點一下，又回到 PPO。所以在外殼接手以前，先把示範改的收回來。
 */
export function undoDemo(out: Out<any>, undo: () => void) {
  const root = out.el.closest('section');
  if (out.thumb || !root) return;
  // run() 比外殼的 takeOver 早註冊，同一個元素上就先輪到這裡
  for (const type of ['pointerdown', 'keydown'] as const) {
    root.addEventListener(type, () => 'touched' in root.dataset || undo(), { signal: out.signal, capture: true });
  }
}

/** 選單選到「你」之後，把鍵盤焦點交給圖，方向鍵才不會又去改選單 */
export const handOver = (out: Out<any>, stage: Stage) => {
  if (!out.thumb && document.activeElement?.closest('.code')) stage.canvas.focus({ preventScroll: true });
};
