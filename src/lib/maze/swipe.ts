/**
 * 滑動選路。滑一下不管滑多長都只算一次；手指不放、換個方向，才算下一次。
 * 只吃座標，不碰 DOM，swipe.test.ts 才能拿各種長短、歪斜的滑法來試。
 */
import { E, N, S, W, type Dir } from './maze';

/** 滑幾 px 就算數，不等放手 */
const FIRST = 18;
/** 不放手換方向，要離開原本那條線多遠才算 */
const TURN = 24;

export function createSwipe(steer: (d: Dir) => void) {
  let ax = 0, ay = 0;
  let last: Dir | 0 = 0;
  return {
    start(x: number, y: number) {
      ax = x;
      ay = y;
      last = 0;
    },
    move(x: number, y: number) {
      // 順著同一個方向滑的時候，起算點跟著手指走。拇指畫出來是弧線，偏移只要沒有前進得多就一起跟上，不當成轉彎
      const along = last === E ? x - ax : last === W ? ax - x : last === S ? y - ay : last === N ? ay - y : 0;
      if (along > 0) {
        const follow = (from: number, to: number) => from + Math.min(Math.max(to - from, -along), along);
        ax = follow(ax, x);
        ay = follow(ay, y);
      }
      const dx = x - ax, dy = y - ay;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < (last ? TURN : FIRST)) return;
      const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? E : W) : dy > 0 ? S : N;
      ax = x;
      ay = y;
      last = d;
      steer(d);
    },
  };
}
