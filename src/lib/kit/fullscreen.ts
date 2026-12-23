/**
 * 全螢幕、轉向提示、螢幕常亮。
 *   const full = createFullscreen(gameBox, { onChange: (on) => button.setAttribute('aria-pressed', String(on)) });
 *   button.onclick = () => full.toggle();          // iPhone 沒有這個 API，會改用固定定位填滿
 *   const off = watchOrientation('landscape', (wrong) => (hint.hidden = !wrong));
 *   const release = keepAwake();
 */

export interface FullscreenOptions {
  onChange?(active: boolean): void;
  /** 進全螢幕時順便鎖成橫的（只有 Android 做得到） */
  landscape?: boolean;
}

export interface Fullscreen {
  readonly active: boolean;
  enter(): Promise<void>;
  exit(): Promise<void>;
  toggle(): Promise<void>;
  destroy(): void;
}

/** 填滿用的替代樣式。祖先有 transform 或 filter 時 fixed 會失準，遊戲容器別放在那種元素裡 */
const FILL = {
  position: 'fixed',
  top: '0',
  left: '0',
  width: '100%',
  height: '100%',
  'max-width': 'none',
  'max-height': 'none',
  margin: '0',
  'z-index': '2147483000',
};

export function createFullscreen(
  el: HTMLElement,
  { onChange, landscape = false }: FullscreenOptions = {},
): Fullscreen {
  const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?(): void };
  const node = el as HTMLElement & { webkitRequestFullscreen?(): void };
  let restore: (() => void) | null = null;
  let active = false;

  const nativeActive = () => (doc.fullscreenElement ?? doc.webkitFullscreenElement) === el;
  const sync = () => {
    const now = nativeActive() || restore !== null;
    if (now === active) return;
    active = now;
    onChange?.(active);
  };
  const fill = () => {
    const root = document.documentElement;
    const before = Object.keys(FILL).map((name) => [name, el.style.getPropertyValue(name)] as const);
    const overflow = root.style.overflow;
    for (const [name, value] of Object.entries(FILL)) el.style.setProperty(name, value);
    root.style.overflow = 'hidden';
    restore = () => {
      for (const [name, value] of before) el.style.setProperty(name, value);
      root.style.overflow = overflow;
      restore = null;
    };
  };

  const abort = new AbortController();
  const { signal } = abort;
  document.addEventListener('fullscreenchange', sync, { signal });
  document.addEventListener('webkitfullscreenchange', sync, { signal });
  // 真的全螢幕瀏覽器自己會處理 Esc，填滿的版本要自己來
  document.addEventListener('keydown', (event) => event.key === 'Escape' && restore && full.exit(), { signal });

  const full: Fullscreen = {
    get active() {
      return active;
    },
    async enter() {
      if (active) return;
      try {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (node.webkitRequestFullscreen) node.webkitRequestFullscreen();
        else fill();
      } catch {
        fill();
      }
      sync();
      if (landscape) {
        const orientation = screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> };
        // 做不到的裝置靠 watchOrientation 請使用者自己轉
        await orientation?.lock?.('landscape').catch(() => {});
      }
    },
    async exit() {
      restore?.();
      if (nativeActive()) {
        if (doc.exitFullscreen) await doc.exitFullscreen().catch(() => {});
        else doc.webkitExitFullscreen?.();
      }
      sync();
    },
    toggle: () => (active ? full.exit() : full.enter()),
    destroy() {
      full.exit();
      abort.abort();
    },
  };
  return full;
}

/** 觸控裝置拿錯方向時 wrong 是 true。會先用現在的狀態叫一次；桌機永遠是 false */
export function watchOrientation(
  want: 'landscape' | 'portrait',
  show: (wrong: boolean) => void,
): () => void {
  const other = want === 'landscape' ? 'portrait' : 'landscape';
  const query = matchMedia(`(orientation: ${other}) and (pointer: coarse)`);
  const update = () => show(query.matches);
  update();
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}

/** 讓螢幕不要自動變暗，直到呼叫回傳的函式。不支援或被拒絕（低電量）就當作沒這回事 */
export function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let released = false;
  const acquire = async () => {
    if (document.hidden) return;
    try {
      const got = await navigator.wakeLock?.request('screen');
      if (released) got?.release();
      else lock = got ?? null;
    } catch {
      // 失敗就讓螢幕照系統設定變暗，不影響玩
    }
  };
  // 切走分頁時瀏覽器會自動收回，回來要重新拿
  document.addEventListener('visibilitychange', acquire);
  acquire();
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', acquire);
    lock?.release().catch(() => {});
  };
}
