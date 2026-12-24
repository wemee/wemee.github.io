/**
 * 把一張圖寫進網址。寫的不是筆跡，就是那一串圓：每個圓的轉速、大小、起點，6 個字一個。
 * 放在 # 後面，瀏覽器不會把它送到伺服器。
 */
import type { Pt } from '../paper/pen';
import { Trace, chainOf, same, type Chain, type Circle } from './circles';
import { N, runs, sizeOf } from './path';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VERSION = 'a';
/** 再多，網址會長到有些聊天軟體不認得 */
const MOST = 120;
/** 格數的上限，畫面再大也不會超過 */
const FAR = 32;

/** 一個整數寫成 chars 個字 */
const put = (v: number, chars: number): string => {
  let out = '';
  for (let i = chars - 1; i >= 0; i--) out += ABC[Math.floor(v / 64 ** i) % 64];
  return out;
};
/** −1～1 → 0～4095 */
const pack = (v: number) => Math.min(Math.max(Math.round((v + 1) * 2047.5), 0), 4095);
const unpack = (v: number) => v / 2047.5 - 1;

/** 會寄出去幾個圓 */
export const sent = (chain: Chain): number => Math.min(same(chain), MOST);
/** 寄來的這張有幾個圓；其他的都是 0 */
export const received = (chain: Chain): number => chain.circles.filter((c) => c.r > 1e-6).length;

export function encode(chain: Chain): string {
  const circles = chain.circles.slice(0, sent(chain));
  const top = circles[0]?.r || 1;
  const spans = runs(chain.loop.down);
  const lifted = chain.loop.down.some((d) => !d) ? spans.slice(0, 63) : [];
  return [
    VERSION,
    put(pack(chain.center[0] / FAR), 2),
    put(pack(chain.center[1] / FAR), 2),
    put(pack(top / FAR), 2),
    put(lifted.length, 1),
    ...lifted.map(([a, b]) => put(a, 2) + put(b, 2)),
    ...circles.map((c) => put(c.f + N / 2, 2) + put(pack(c.re / top), 2) + put(pack(c.im / top), 2)),
  ].join('');
}

/** 看不懂的網址回 null，不要讓整頁壞掉 */
export function decode(text: string): Chain | null {
  if (text[0] !== VERSION || !/^[\w-]+$/.test(text)) return null;
  let at = 1;
  const get = (chars: number) => {
    let v = 0;
    for (let i = 0; i < chars; i++) v = v * 64 + ABC.indexOf(text[at++] ?? 'A');
    return v;
  };
  const center: Pt = [unpack(get(2)) * FAR, unpack(get(2)) * FAR];
  const top = unpack(get(2)) * FAR;
  const lifts = Array.from({ length: get(1) }, () => [get(2), get(2)] as const);
  if ((text.length - at) % 6 || text.length === at || top <= 0) return null;
  const circles: Circle[] = [];
  while (at < text.length) {
    const f = get(2) - N / 2;
    const [re, im] = [unpack(get(2)) * top, unpack(get(2)) * top];
    if (!f || Math.abs(f) > N / 2) return null;
    circles.push({ f, re, im, r: Math.hypot(re, im) });
  }
  const down = Array.from({ length: N }, (_, i) => !lifts.length || lifts.some(([a, b]) => i >= a && i <= b));
  const rough: Chain = { center, circles, loop: { points: Array.from({ length: N }, () => center), down }, wrong: [], worst: [], size: 0 };
  return chainOf({ points: new Trace(rough).to(circles.length).points.map(([x, y]): Pt => [x, y]), down });
}

/** 手機畫的在大螢幕看會太小，反過來會跑出紙外：放大縮小到剛好放得進這張紙 */
export function refit(chain: Chain, box: { x: readonly [number, number]; y: readonly [number, number] }): Chain {
  const { points, down } = chain.loop;
  const { x, y } = sizeOf(points.filter((_, i) => down[i]));
  const k = Math.min((box.x[1] - box.x[0]) / (x[1] - x[0] || 1), (box.y[1] - box.y[0]) / (y[1] - y[0] || 1), 3);
  const [cx, cy] = [(box.x[0] + box.x[1]) / 2 - ((x[0] + x[1]) / 2) * k, (box.y[0] + box.y[1]) / 2 - ((y[0] + y[1]) / 2) * k];
  return chainOf({ points: points.map(([a, b]): Pt => [a * k + cx, b * k + cy]), down });
}
