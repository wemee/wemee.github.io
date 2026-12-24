/**
 * 公式 ↔ 圖的連動。整頁共用一個「現在亮著的部分」：
 *   - HTML 裡任何 data-part="h" 的東西（公式的項、句子裡的字、按鈕）被滑過、focus、點到，就亮 h
 *   - 圖上用 part: 'h' 畫的筆畫，滑鼠碰到也亮 h
 * 兩邊都聽同一個訊號，所以不必自己接線。
 */
type Listener = (part: string | null) => void;

const listeners = new Set<Listener>();
let hovered: string | null = null;
/** 點過就釘住，手機沒有 hover、也讓人可以把手移開慢慢看 */
let pinned: string | null = null;
/** 正被抓著的。拖出圖外、滑過別的字，都不會換 */
let held: string | null = null;
let shown: string | null = null;

export const litPart = (): string | null => shown;

function update() {
  const next = held ?? hovered ?? pinned;
  if (next === shown) return;
  shown = next;
  for (const el of document.querySelectorAll<HTMLElement>('[data-part]')) el.classList.toggle('lit', el.dataset.part === shown);
  for (const fn of listeners) fn(shown);
}

/** 暫時亮著；null 就回到釘住的那個（或全暗） */
export function light(part: string | null): void {
  hovered = part;
  update();
}

/** 拖著的時候亮著，放手給 null。抓點給了 part 就會自己叫 */
export function hold(part: string | null): void {
  held = part;
  update();
}

/** 一直亮著，再叫一次同一個就關掉。教學要「現在看這裡」的時候用 */
export function pin(part: string | null): void {
  pinned = part === pinned ? null : part;
  update();
}

/** 有些課一亮，上面筆記裡的字就跟著換、多一行，公式會從手底下跑掉。捲回來，讓正在指的那一項留在原地 */
function steady(el: Element, act: () => void): void {
  const before = el.getBoundingClientRect().top;
  act();
  const off = el.getBoundingClientRect().top - before;
  if (Math.abs(off) > 1) scrollBy({ top: off, behavior: 'instant' });
}

export function onLight(fn: Listener): () => void {
  listeners.add(fn);
  fn(shown);
  return () => listeners.delete(fn);
}

/** 掛一次就好，MathLayout 已經做了。之後才長出來的 data-part 也有效 */
export function linkParts(root: Document | HTMLElement = document): () => void {
  const abort = new AbortController();
  const on = (type: string, fn: (event: any) => void) => root.addEventListener(type, fn, { signal: abort.signal });
  const partOf = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('[data-part]')?.dataset.part ?? null;

  on('pointerover', (e: PointerEvent) => e.pointerType === 'mouse' && partOf(e.target) && steady(e.target as Element, () => light(partOf(e.target))));
  on('pointerout', (e: PointerEvent) => e.pointerType === 'mouse' && partOf(e.target) && light(partOf(e.relatedTarget)));
  on('focusin', (e: FocusEvent) => partOf(e.target) && (e.target as Element).matches(':focus-visible') && light(partOf(e.target)));
  on('focusout', (e: FocusEvent) => partOf(e.target) && light(null));
  on('click', (e: MouseEvent) => {
    const part = partOf(e.target);
    // 紙自己處理點擊（要先看點到哪一筆），這裡只管文字與公式
    if ((e.target as Element).closest?.('[data-stage]')) return;
    if (part) steady(e.target as Element, () => pin(part));
    else if (pinned) pin(null);
  });
  on('keydown', (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if ((e.key === 'Enter' || e.key === ' ') && el.dataset?.part && el.getAttribute('role') === 'button') {
      e.preventDefault();
      pin(el.dataset.part);
    }
    if (e.key === 'Escape') {
      pinned = null;
      light(null);
    }
  });
  return () => abort.abort();
}
