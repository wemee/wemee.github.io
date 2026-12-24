/**
 * 複製到剪貼簿，並讓人知道成功了。
 *   const stop = copyButton(button, () => output.value);
 *   if (await copy(text)) …            // 要自己畫回饋時
 */
import { say } from './say';

/** 字串、圖片 Blob（只有 PNG 每個瀏覽器都收），或同時給純文字與 HTML */
export type Copyable = string | Blob | { text: string; html: string };

export async function copy(value: Copyable | Promise<Blob>): Promise<boolean> {
  try {
    if (typeof value === 'string') {
      await navigator.clipboard.writeText(value);
    } else if (value instanceof Blob || value instanceof Promise) {
      // Safari 要在點擊的當下就建立 ClipboardItem，還沒算好的圖直接把 Promise 傳進來
      const type = value instanceof Blob ? value.type : 'image/png';
      await navigator.clipboard.write([new ClipboardItem({ [type]: value })]);
    } else {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([value.text], { type: 'text/plain' }),
          'text/html': new Blob([value.html], { type: 'text/html' }),
        }),
      ]);
    }
    return true;
  } catch {
    // LINE、Facebook 的內建瀏覽器常常不給用 Clipboard API，文字還有老方法
    return typeof value === 'string' && legacyCopy(value);
  }
}

function legacyCopy(text: string): boolean {
  const before = document.activeElement;
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  if (before instanceof HTMLElement) before.focus();
  return ok;
}

export interface CopyButtonOptions {
  done?: string;
  failed?: string;
  /** 幾毫秒後變回原本的字 */
  ms?: number;
}

/**
 * 按了就複製；成功時按鈕有 data-copied="yes"、失敗是 "no"，長相自己用 CSS 寫。
 * 按鈕裡有 [data-copy-label] 就只換那段字，不然換整顆（所以有圖示的要加）。
 */
export function copyButton(
  button: HTMLElement,
  value: () => Copyable | Promise<Blob>,
  { done = '已複製', failed = '複製不了，請手動選取', ms = 1600 }: CopyButtonOptions = {},
): () => void {
  const label = button.querySelector<HTMLElement>('[data-copy-label]') ?? button;
  let timer = 0;
  let idle: string | null = null;

  const click = async () => {
    const ok = await copy(value());
    clearTimeout(timer);
    if (idle === null) {
      idle = label.textContent;
      button.style.minWidth = `${button.offsetWidth}px`; // 換字時不要縮來縮去
    }
    button.dataset.copied = ok ? 'yes' : 'no';
    label.textContent = ok ? done : failed;
    say(label.textContent);
    timer = window.setTimeout(() => {
      label.textContent = idle;
      idle = null;
      delete button.dataset.copied;
      button.style.minWidth = '';
    }, ms);
  };
  button.addEventListener('click', click);
  return () => button.removeEventListener('click', click);
}
