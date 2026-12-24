/** 琴鍵怎麼排。後半截十二個鍵一樣寬，才能和上面螢幕的音高軸（每個半音一樣寬）對齊；白鍵的前半截再往兩邊撐開。 */
export interface Key {
  midi: number;
  black: boolean;
  /** 佔整排的比例 */
  x: number;
  w: number;
}

const BLACK = new Set([1, 3, 6, 8, 10]);
const NAMES = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
export const nameOf = (midi: number) => NAMES[((midi % 12) + 12) % 12];

/** from、to 都包含；from 要是 Do 或 Fa，白鍵才切得整齊 */
export function keysOf(from: number, to: number): Key[] {
  const n = to - from + 1;
  const keys: Key[] = [];
  // Do～Mi 五格分三個白鍵、Fa～Si 七格分四個，和真的琴一樣
  for (let start = from; start <= to; ) {
    const [span, whites] = start % 12 === 0 ? [5, 3] : [7, 4];
    const group = Array.from({ length: Math.min(span, to - start + 1) }, (_, i) => start + i);
    const white = group.filter((m) => !BLACK.has(m % 12));
    const count = group.length === span ? whites : white.length;
    white.forEach((midi, i) => keys.push({ midi, black: false, x: (start - from + (group.length * i) / count) / n, w: group.length / count / n }));
    for (const midi of group) if (BLACK.has(midi % 12)) keys.push({ midi, black: true, x: (midi - from) / n, w: 1 / n });
    start += span;
  }
  return keys;
}
