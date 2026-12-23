/** 畫某一幀出錯時，記下來、把畫布復原、跳過這一幀。迴圈不能跟著停，下一幀或下次改大小就會好 */
export function steady<A extends unknown[]>(ctx: CanvasRenderingContext2D, draw: (...args: A) => void) {
  let last = '';
  return (...args: A) => {
    const base = ctx.getTransform();
    try {
      draw(...args);
    } catch (error) {
      // 沒還完的 save 和裁切要一起清掉
      ctx.reset?.();
      ctx.setTransform(base);
      // 同一個錯每秒會來 60 次，印一次就好
      if (String(error) !== last) console.error('這一幀畫不出來', error);
      last = String(error);
    }
  };
}
