/** 一段一段接著演的動作：每個 yield 等一格，回來的是過了幾秒 */
export type Script = Generator<void, void, number>;

export function* pause(seconds: number): Script {
  for (let t = 0; t < seconds; ) t += yield;
}
/** 不要動畫的人直接看到結果，一格都不等 */
export function* tween(seconds: number, calm: boolean, set: (k: number) => void): Script {
  if (!calm) for (let t = 0; t < seconds; ) { t += yield; set(Math.min(1, t / seconds)); }
  else set(1);
}
