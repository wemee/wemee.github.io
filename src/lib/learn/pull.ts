/**
 * 抓線的手。滑鼠一按就算抓到；線直著垂下來的時候（手機），手指要往旁邊走了才算，直著滑是在捲頁。
 * kit 的 onDrag 按下去當場就要決定，抓了就擋掉捲頁；這條線從手機畫面最上面貫穿到最下面，那樣會有一整條捲不動。
 */

/** 手指走多遠才看得出是要捲頁還是要拉線 */
const SLOP = 8;

export interface Pull {
  /** 現在抓線要往旁邊拉嗎（線是直的）。不是的話，手指也是一按就抓到 */
  sideways(): boolean;
  take(event: PointerEvent): void;
  move(event: PointerEvent): void;
  /** 點一下就放開、沒有拉的話，tap 會夾在 take 和 release 中間 */
  tap(): void;
  release(): void;
}

export function onPull(el: HTMLElement, { sideways, take, move, tap, release }: Pull): void {
  let finger: { id: number; x: number; y: number; held: boolean } | null = null;

  const hold = (event: PointerEvent) => {
    finger!.held = true;
    // 觸控本來就會跟著同一個元素走，滑鼠要自己抓住，拖出去才不會斷
    if (event.pointerType === 'mouse') el.setPointerCapture?.(event.pointerId);
    take(event);
  };

  el.addEventListener('pointerdown', (event) => {
    if (finger || event.button !== 0) return;
    finger = { id: event.pointerId, x: event.clientX, y: event.clientY, held: false };
    if (event.pointerType === 'mouse' || !sideways()) hold(event);
  });

  el.addEventListener('pointermove', (event) => {
    if (event.pointerId !== finger?.id) return;
    if (!finger.held) {
      const across = Math.abs(event.clientX - finger.x);
      const along = Math.abs(event.clientY - finger.y);
      if (Math.max(across, along) < SLOP) return;
      // 在捲頁：這根手指後來怎麼走都不關線的事
      if (across <= along) return void (finger = null);
      hold(event);
    }
    move(event);
  });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    el.addEventListener(type, (event) => {
      if (event.pointerId !== finger?.id) return;
      const { held, x, y } = finger;
      finger = null;
      const tapped = type === 'pointerup' && Math.hypot(event.clientX - x, event.clientY - y) < SLOP;
      if (!held && !tapped) return;
      if (!held) take(event);
      if (tapped) tap();
      release();
    });
  }

  // 已經抓著線了，手往下偏一點也不要變成捲頁（iOS 光靠 touch-action 擋不住）
  el.addEventListener('touchmove', (event) => finger?.held && event.cancelable && event.preventDefault(), { passive: false });
}
