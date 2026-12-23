/** 測試用：jsdom 沒有 canvas、ResizeObserver、IntersectionObserver，補上剛好夠用的假貨。 */
export function fakeDom() {
  const noop = () => {};
  const ctx = (canvas: HTMLCanvasElement) =>
    new Proxy({ canvas } as Record<string | symbol, unknown>, {
      get(t, k) {
        if (k in t) return t[k];
        if (k === 'measureText') return (s: string) => ({ width: s.length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
        if (k === 'createImageData' || k === 'getImageData') {
          return (...a: number[]) => {
            const [w, h] = a.length > 2 ? a.slice(2) : a;
            return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
          };
        }
        if (typeof k === 'string' && /^create.*Gradient$|^createPattern$/.test(k)) return () => ({ addColorStop: noop });
        return noop;
      },
      set: (t, k, v) => ((t[k] = v), true),
    });
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    return ctx(this);
  } as never;
  // 每個元素都當成 800×400，畫圖的程式才不會除以零
  for (const [k, v] of Object.entries({ clientWidth: 800, clientHeight: 400, offsetWidth: 300, offsetHeight: 48 })) {
    Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => v });
  }
  class Observer {
    observe = noop;
    unobserve = noop;
    disconnect = noop;
  }
  Object.assign(globalThis, { ResizeObserver: Observer, IntersectionObserver: Observer });
  window.matchMedia ??= ((media: string) => ({ media, matches: false, addEventListener: noop, removeEventListener: noop })) as never;
  Range.prototype.getClientRects = () => [] as never;
  Object.assign(Element.prototype, { setPointerCapture: noop, releasePointerCapture: noop, hasPointerCapture: () => true, animate: () => ({}) });
}

/** jsdom 沒有版面：直接說這個元素畫在哪幾個框（折行就給好幾個） */
export function layOut(el: Element, ...boxes: [x: number, y: number, w: number, h: number][]) {
  const rects = boxes.map(([left, top, width, height]) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }));
  Object.assign(el, { getClientRects: () => rects, getBoundingClientRect: () => rects[0] });
}

/** 掛一格需要的 DOM，跟 LiveCell.astro 印的同一種 */
export function cellRoot(code: string, invite = ''): HTMLElement {
  const root = document.createElement('section');
  root.innerHTML = `<b data-count></b><button data-reset disabled></button><button data-mute></button>
    <div class="code">${code}</div><div data-out></div><pre data-trace hidden></pre><p data-say>${invite}</p>`;
  document.body.replaceChildren(root);
  return root;
}
