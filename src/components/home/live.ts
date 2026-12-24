/** 房間快捲到才載它的程式，畫出第一格才蓋掉原本的圖。減少動態的人先看圖，點了那一間才動 */
import { reducedMotion } from '@/lib/kit/juice';
import type { Room } from './room';

const files = import.meta.glob<{ mount(box: HTMLElement): Room | Promise<Room> }>('./rooms/*.ts');
/** 離多遠開始準備 */
const NEAR = '500px 0px';

/** 開房（編譯 shader、烤底圖）要幾十毫秒，挑瀏覽器有空的時候做 */
const idle = () => new Promise<unknown>((go) => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 500 }) : setTimeout(go, 60)));

export function openRooms(root: HTMLElement) {
  const boxes = [...root.querySelectorAll<HTMLElement>('[data-room]')].filter((box) => files[`./rooms/${box.dataset.room}.ts`]);
  const live = new Map<Element, { room: Room; stage: HTMLElement }>();
  const wanted = new Set<Element>();
  // 一次只開一間，捲得快時主執行緒才不會一口氣編譯好幾支 shader
  let queue = Promise.resolve();

  const open = (box: HTMLElement) => {
    wanted.add(box);
    queue = queue.then(async () => {
      if (live.has(box) || !wanted.has(box)) return;
      // 每次開房都給一個新的框，收掉的時候連同上面的事件一起丟
      const stage = document.createElement('div');
      stage.className = 'stage';
      try {
        const { mount } = await files[`./rooms/${box.dataset.room}.ts`]();
        await idle();
        if (!wanted.has(box)) return;
        box.append(stage);
        live.set(box, { room: await mount(stage), stage });
        await new Promise(requestAnimationFrame);
        box.dataset.live = '';
      } catch (error) {
        // 一間壞了就留著圖，不要連累隔壁
        stage.remove();
        console.error(`房間 ${box.dataset.room} 開不起來`, error);
      }
    });
  };
  const close = (box: HTMLElement) => {
    wanted.delete(box);
    const { room, stage } = live.get(box) ?? {};
    if (!room?.destroy) return;
    room.destroy();
    stage!.remove();
    live.delete(box);
    delete box.dataset.live;
  };

  if (reducedMotion()) {
    for (const box of boxes) box.addEventListener('click', () => open(box));
    return;
  }
  const watcher = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) (isIntersecting ? open : close)(target as HTMLElement);
  }, { rootMargin: NEAR });
  // 開場打磚塊的時候不搶網路和主執行緒，動了捲軸才開始準備（從 /#all 進來的已經捲過了）
  const start = () => boxes.forEach((box) => watcher.observe(box));
  if (scrollY > 0) start();
  else addEventListener('scroll', start, { once: true, passive: true });
}
