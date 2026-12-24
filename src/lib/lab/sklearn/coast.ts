/** 把一格一格的分類結果描成海岸線：沿著邊界走一圈，再把轉角磨圓。 */

/** labels 是 rows×cols（第 0 列在最上面）。回傳第 k 類的外框，座標單位是「格」 */
export function coast(labels: ArrayLike<number>, cols: number, rows: number, k: number, smooth = 2): [number, number][][] {
  const inside = (r: number, c: number) => r >= 0 && r < rows && c >= 0 && c < cols && labels[r * cols + c] === k;
  const W = cols + 1;
  /** 角的編號 → 從這裡出發的邊。陸地永遠在右手邊，所以一定繞得回來 */
  const next = new Map<number, number[]>();
  const add = (r1: number, c1: number, r2: number, c2: number) => {
    const from = r1 * W + c1;
    const to = r2 * W + c2;
    const list = next.get(from);
    if (list) list.push(to);
    else next.set(from, [to]);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!inside(r, c)) continue;
      if (!inside(r - 1, c)) add(r, c, r, c + 1);
      if (!inside(r, c + 1)) add(r, c + 1, r + 1, c + 1);
      if (!inside(r + 1, c)) add(r + 1, c + 1, r + 1, c);
      if (!inside(r, c - 1)) add(r + 1, c, r, c);
    }
  }
  const loops: [number, number][][] = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const loop: [number, number][] = [];
      let at = start;
      let before = -1;
      do {
        const list = next.get(at)!;
        // 兩塊地只有角碰角：往右轉，讓它們各自成一塊
        let pick = 0;
        if (list.length > 1 && before >= 0) {
          const dir = at - before;
          const right = dir === 1 ? W : dir === W ? -1 : dir === -1 ? -W : 1;
          pick = Math.max(0, list.findIndex((to) => to - at === right));
        }
        const to = list.splice(pick, 1)[0];
        // 用每條邊的中點，45 度的岸就不會是樓梯
        loop.push([((at % W) + (to % W)) / 2, (Math.floor(at / W) + Math.floor(to / W)) / 2]);
        before = at;
        at = to;
      } while (at !== start);
      loops.push(loop);
    }
  }
  return loops.map((loop) => {
    let p = loop;
    for (let n = 0; n < smooth; n++) p = p.flatMap(([x, y], i) => {
      const [a, b] = p[(i + 1) % p.length];
      return [[x * 0.75 + a * 0.25, y * 0.75 + b * 0.25], [x * 0.25 + a * 0.75, y * 0.25 + b * 0.75]] as [number, number][];
    });
    return p;
  });
}

/** 把海岸線走成目前的路徑，接著就能 fill／stroke／clip */
export function trace(ctx: CanvasRenderingContext2D, loops: [number, number][][], x0: number, y0: number, cell: number): void {
  ctx.beginPath();
  for (const loop of loops) {
    loop.forEach(([x, y], i) => (i ? ctx.lineTo(x0 + x * cell, y0 + y * cell) : ctx.moveTo(x0 + x * cell, y0 + y * cell)));
    ctx.closePath();
  }
}
