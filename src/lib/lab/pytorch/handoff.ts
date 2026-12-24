/**
 * 示範和使用者交接的幾件事。共用的 live/mount.ts 只認「程式碼上的值變了」，這裡補它看不到的部分。
 */
import type { Out } from '../live/out';

const cellOf = (out: Out<any>) => out.el.closest<HTMLElement>('.cell');
const resetOf = (out: Out<any>) => cellOf(out)?.querySelector<HTMLButtonElement>('[data-reset]');

/** 有人碰過這一格了沒 */
export const touched = (out: Out<any>) => 'touched' in (cellOf(out)?.dataset ?? {});

/**
 * 按下去的那一刻，在 mount.ts 把示範動過的放回去之前叫一次。
 * 放回去以後圖上的東西會換位子，等放開才找，找到的就是別張；所以按下時先記住他看到的是誰。
 */
export const onPress = (out: Out<any>, fn: (e: PointerEvent) => void) =>
  cellOf(out)?.addEventListener('pointerdown', fn, { capture: true, signal: out.signal });

/** 按「復原」時，在圖上動過的東西也要一起放回去；共用的那顆只管程式碼上的值 */
export const onReset = (out: Out<any>, fn: () => void) => resetOf(out)?.addEventListener('click', fn, { signal: out.signal });

/**
 * 沒人碰的時候在圖上演一段（程式碼上的示範用 def.demo）。時機跟共用的示範一樣：看得到就演一次，縮圖是指到才演。
 * act 每一幀收到演了幾秒；回傳 false 就結束。有人碰就收到 null，自己把手上的東西放下。
 */
export function attract(out: Out<any>, act: (seconds: number | null, dt: number) => void | false) {
  if (out.reduced) return;
  let playing = false;
  const play = () => {
    if (playing || out.signal.aborted || touched(out)) return;
    playing = true;
    const from = performance.now();
    let last = from;
    const frame = (now: number) => {
      const stop = out.signal.aborted || touched(out);
      if (stop) act(null, 0);
      if (stop || act((now - from) / 1000, Math.min(0.05, Math.max(0, now - last) / 1000)) === false) return void (playing = false);
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  const watch = (el: Element, options: IntersectionObserverInit, seen: () => void) => {
    const eye = new IntersectionObserver(([entry]) => entry.isIntersecting && seen(), options);
    eye.observe(el);
    out.signal.addEventListener('abort', () => eye.disconnect());
    return eye;
  };
  const cell = cellOf(out);
  if (cell) {
    const eye = watch(cell, { threshold: 0.4 }, () => (eye.disconnect(), setTimeout(play, 900)));
    return;
  }
  const row = out.el.closest('a');
  if (!row) return;
  if (!matchMedia('(hover: hover)').matches) return void watch(out.el, { rootMargin: '-35% 0px' }, play);
  for (const type of ['pointerenter', 'focus'] as const) row.addEventListener(type, play, { signal: out.signal });
}
