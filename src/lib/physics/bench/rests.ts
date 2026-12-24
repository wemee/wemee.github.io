/**
 * 演到一半要停一下，用這個等，不要用 setTimeout。
 * 捲走或切分頁的時候 loop 會停，等的人也跟著停，回來從原地接下去；setTimeout 的時間照走，
 * 回來時聲音、球、判語會全部擠在同一刻。
 *   const rests = createRests();
 *   createLoop({ update(dt) { rests.tick(dt); … } });      // 或 crt.draw((beam, dt) => rests.tick(dt))
 *   await rests.rest(0.5);
 */
export interface Rests {
  /** 每一步叫一次，時間到的就叫醒 */
  tick(dt: number): void;
  rest(seconds: number): Promise<void>;
}

export function createRests(): Rests {
  let naps: { left: number; wake: () => void }[] = [];
  return {
    tick(dt) {
      for (const nap of naps) if ((nap.left -= dt) <= 0) nap.wake();
      naps = naps.filter((nap) => nap.left > 0);
    },
    rest: (seconds) => new Promise((wake) => void naps.push({ left: seconds, wake })),
  };
}
