/**
 * 「補這裡，就是我了」：替某個數字想一筆，補上去網路最可能改口說它。
 * 先用梯度猜哪裡有用，再真的畫畫看、真的重算一次，所以提示說會變幾成就是幾成。
 */
import { BOARD, ink, look, toBoard, type Sight, type Stroke } from './ink';
import { SIDE, type Net } from './net';
import { percent, rank } from './words';

export interface Hint {
  /** 補完之後替誰拉到票 */
  to: number;
  stroke: Stroke;
  /** 照著補完，to 會有多少把握 */
  sure: number;
  /** 照著補完，會不會改口說 to */
  flips: boolean;
}

/** 四個方向，單位是 28×28 的格 */
const WAYS = [
  [1, 0],
  [0, 1],
  [0.71, 0.71],
  [0.71, -0.71],
];
const LENGTHS = [0, 3, 6, 9];

/** 梯度覺得有用的幾筆，好的在前面，彼此不重疊 */
export function candidates({ pixels, crop }: Sight, pull: Float32Array, count = 14): Stroke[] {
  // 一筆大約蓋到 3×3 格；已經有墨的地方再塗也不會更白
  const gain = new Float32Array(SIDE * SIDE);
  for (let r = 1; r < SIDE - 1; r++)
    for (let c = 1; c < SIDE - 1; c++)
      for (let y = r - 1; y <= r + 1; y++)
        for (let x = c - 1; x <= c + 1; x++) gain[r * SIDE + c] += (pull[y * SIDE + x] * (1 - pixels[y * SIDE + x])) / 3;

  const inside = (c: number, r: number) => {
    const [x, y] = toBoard(crop, c, r);
    return x > 12 && y > 12 && x < BOARD - 12 && y < BOARD - 12;
  };
  const found: { score: number; from: [number, number]; to: [number, number] }[] = [];
  for (let r = 4; r < 24; r++)
    for (let c = 4; c < 24; c++)
      for (const length of LENGTHS)
        for (const [dx, dy] of length ? WAYS : WAYS.slice(0, 1)) {
          const end: [number, number] = [c + dx * length, r + dy * length];
          if (end[0] > 23.5 || end[1] > 23.5 || end[1] < 4 || !inside(c, r) || !inside(...end)) continue;
          let score = 0;
          for (let s = 0; s <= length; s++) score += gain[Math.round(r + dy * s) * SIDE + Math.round(c + dx * s)];
          if (score > 0) found.push({ score, from: [c, r], to: end });
        }
  found.sort((a, b) => b.score - a.score);

  const picked: typeof found = [];
  for (const one of found) {
    const close = (o: (typeof found)[number]) =>
      Math.hypot(o.from[0] - one.from[0], o.from[1] - one.from[1]) + Math.hypot(o.to[0] - one.to[0], o.to[1] - one.to[1]) < 4;
    if (!picked.some(close)) picked.push(one);
    if (picked.length === count) break;
  }
  return picked.map(({ from, to }) => [...toBoard(crop, ...from), ...toBoard(crop, ...to)]);
}

type Ctx = CanvasRenderingContext2D;

/**
 * to 給數字就替它想；給 null 就是「誰都好，能讓它改口就行」，會同時替前三名想。
 * 每試一筆就 yield 一次，呼叫的人可以分散到好幾格畫面，不會卡住粉筆。
 */
export function* suggest(net: Net, board: Ctx, scratch: Ctx, small: Ctx, to: number | null): Generator<undefined, Hint | null> {
  const now = look(board, small);
  if (!now) return null;
  const odds = net.run(now.pixels);
  const order = rank(odds);
  const lead = order[0];
  const list =
    to === null
      ? order.slice(1, 4).flatMap((rival) => candidates(now, net.pull(rival, lead), 7))
      : candidates(now, net.pull(to, to === lead ? order[1] : lead), 14);
  yield;

  const attempt = (stroke: Stroke): Hint => {
    scratch.drawImage(board.canvas, 0, 0);
    ink(scratch, stroke);
    const after = net.run(look(scratch, small)!.pixels);
    const [first, second] = rank(after);
    const mine = to ?? (first === lead ? second : first);
    return { to: mine, stroke, sure: after[mine], flips: first === mine };
  };
  let best: Hint | null = null;
  for (const stroke of list) {
    const hint = attempt(stroke);
    // 能翻盤的最好；都能翻盤就看把握
    if (!best || hint.sure + (hint.flips ? 1 : 0) > best.sure + (best.flips ? 1 : 0)) best = hint;
    yield;
  }
  // 補得越少越好笑，但它要一樣理直氣壯：頭尾各切一段試試，還喊得一樣大聲就用短的（98% 以上是「一定是」）
  const floor = Math.min(best?.sure ?? 0, 0.98);
  for (let again = best?.flips ?? false; again; ) {
    again = false;
    const [ax, ay, bx, by] = best!.stroke;
    if (Math.hypot(bx - ax, by - ay) < 24) break;
    const at = (t: number) => [ax + (bx - ax) * t, ay + (by - ay) * t];
    for (const stroke of [[...at(0), ...at(0.7)], [...at(0.3), ...at(1)]]) {
      const hint = attempt(stroke);
      yield;
      if (!hint.flips || hint.to !== best!.to || hint.sure < floor) continue;
      best = hint;
      again = true;
      break;
    }
  }
  // 補完還是 0% 就別伸手了
  return best && best.sure > odds[best.to] && percent(best.sure) !== '0%' ? best : null;
}
