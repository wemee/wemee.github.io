/**
 * ds 八堂課共用，每一格的 run 第一行叫 steady(out)。補兩件骨架（mount.ts、render.ts、lab.css）還沒做的事：
 *   1. 示範演到一半被碰，先把示範動過的值放回去，再套用這一下。
 *      不然示範剛好先把 sex 拿掉了，訪客照邀請句去點，得到的是相反的結果。
 *   2. 程式碼折行折在看得懂的地方：黃色方塊跟著它的字走，數字跟著它的名字走，不把一個字拆成兩行。
 * 骨架改好以後，這個檔案和那八行 steady(out) 就可以刪掉。
 */
import type { Out } from './live/out';

export function steady(out: Out<any>) {
  const root = out.el.closest<HTMLElement>('section');
  if (!root || out.thumb) return;
  wrapWell(root.querySelector<HTMLElement>('.code')!);
  rewind(out, root);
}

function rewind(out: Out<any>, root: HTMLElement) {
  const { signal } = out;
  const start = { ...out.values };
  const undo = root.querySelector<HTMLButtonElement>('[data-reset]')!;
  const moved = () => Object.keys(start).filter((k) => out.values[k] !== start[k]);
  // 等於替他按一次「復原」：不出聲，也不算執行過
  const back = () => {
    if (!moved().length) return;
    undo.disabled = false;
    undo.click();
  };

  /** 這一下按下去之前，有沒有人碰過 */
  let first = false;
  root.addEventListener('pointerdown', () => (first = !('touched' in root.dataset)), { signal, capture: true });
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (!first || !moved().length) return;
      const held = root.querySelector('[data-held]');
      const onlyNumbers = moved().every((k) => typeof start[k] === 'number');
      if (!onlyNumbers || !(held || e.target instanceof HTMLCanvasElement)) return back();
      // 示範動的是數字，而且手正抓著它（或圖上的把手）：拖就從那裡接著拖；只是點一下、或其實要捲頁，才放回去
      const up = (e: PointerEvent) => {
        root.removeEventListener('pointerup', up, true);
        root.removeEventListener('pointercancel', up, true);
        if (!('grabbing' in root.dataset) && (held || e.type === 'pointercancel')) back();
      };
      root.addEventListener('pointerup', up, { signal, capture: true });
      root.addEventListener('pointercancel', up, { signal, capture: true });
    },
    { signal },
  );
  root.addEventListener('keydown', () => 'touched' in root.dataset || back(), { signal, capture: true });
}

const nowrap = (el: HTMLElement) => ((el.style.whiteSpace = 'nowrap'), el);

export function wrapWell(code: HTMLElement) {
  // 太長的片段放不進一行，那種還是讓它折
  for (const el of code.querySelectorAll<HTMLElement>('.snip.whole')) nowrap(el).style.display = 'inline-block';

  // age=28, 和 index="sex", 包成一塊：等號、引號、逗號都不落單
  for (const op of code.querySelectorAll<HTMLElement>('.t-op')) {
    const name = op.previousSibling;
    const word = op.textContent === '=' && name instanceof Text && /\w+$/.exec(name.data);
    if (!word) continue;
    const block = nowrap(document.createElement('span'));
    const tail = (name as Text).splitText(word.index);
    tail.before(block);
    block.append(tail, op);
    while (block.nextSibling instanceof HTMLElement && !block.nextSibling.matches('.gap, .tail, .snip')) block.append(block.nextSibling);
    const after = block.nextSibling;
    const rest = after instanceof Text ? /^[\w.]*[([,)\]:]*/.exec(after.data)![0].length : 0;
    if (rest) {
      (after as Text).splitText(rest);
      block.append(after!);
    }
  }

  // 一長串沒有空格的呼叫：左括號後面、下一個 .method 前面可以折
  const walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walk.nextNode()) texts.push(walk.currentNode as Text);
  for (const text of texts) {
    if (text.parentElement!.closest('.slot, .tail, .t-str')) continue;
    if (text.data.endsWith('(') && text.nextSibling) text.after(document.createElement('wbr'));
    const parts = text.data
      .replace(/\((?=[^)])/g, '(\0')
      .replace(/([)\]])(?=\.)/g, '$1\0')
      .split('\0');
    if (parts.length > 1) text.replaceWith(...parts.flatMap((p, i) => (i ? [document.createElement('wbr'), p] : [p])));
  }
}
