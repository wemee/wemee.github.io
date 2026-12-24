/** 拿一段字去和 25 首唐詩比對：哪幾個字是照抄的、抄自誰。 */
import { CORPUS } from './corpus';

/** 語料一行一首，順序相同 */
export const POEMS: [author: string, title: string][] = [
  ['李白', '靜夜思'],
  ['孟浩然', '春曉'],
  ['王之渙', '登鸛雀樓'],
  ['王維', '相思'],
  ['王維', '鹿柴'],
  ['柳宗元', '江雪'],
  ['賈島', '尋隱者不遇'],
  ['王維', '鳥鳴澗'],
  ['王維', '雜詩'],
  ['王維', '竹里館'],
  ['王維', '山中送別'],
  ['杜甫', '八陣圖'],
  ['陳子昂', '登幽州臺歌'],
  ['王翰', '涼州詞'],
  ['王昌齡', '出塞'],
  ['李白', '早發白帝城'],
  ['李白', '黃鶴樓送孟浩然之廣陵'],
  ['張繼', '楓橋夜泊'],
  ['王維', '九月九日憶山東兄弟'],
  ['李白', '望廬山瀑布'],
  ['杜甫', '春望'],
  ['杜甫', '江南逢李龜年'],
  ['王維', '渭城曲'],
  ['杜牧', '清明'],
  ['高適', '別董大'],
];

const LINE_OF: number[] = [];
{
  let line = 0;
  for (const c of CORPUS) {
    LINE_OF.push(line);
    if (c === '\n') line++;
  }
}

export interface Copy {
  /** 每個字抄自第幾首；-1 是沒抄 */
  source: number[];
  /** 照抄的字佔幾成（換行不算） */
  share: number;
}

const STOPS = '，。？\n';

/**
 * 連續 least 個字以上和原文一模一樣才算抄。短的可能只是剛好。
 * 接縫的一兩個字常常兩邊都對得上：「黃河入海流。欲飲琵琶…」的「欲」，前一首的下一句也是它開頭。
 * 所以一段的頭尾只搆到隔壁句一兩個字時，那一兩個字不算。
 */
export function findCopies(text: string[], least = 6): Copy {
  const stop = (i: number) => STOPS.includes(text[i]);
  const runs: { from: number; to: number; at: number }[] = [];
  let reach = 0;
  for (let i = 0; i < text.length; i++) {
    if (stop(i)) continue; // 不從標點開始比，免得只抄到一個句號
    let at = -1;
    let to = i;
    // 從這裡開始，最長能在原文裡找到多長
    while (to < text.length) {
      const found = CORPUS.indexOf(text.slice(i, to + 1).join(''));
      if (found < 0) break;
      at = found;
      to++;
    }
    if (to - i < least || to <= reach) continue; // 太短，或只是上一段的尾巴
    reach = to;
    let from = i;
    for (const k of [1, 2]) if (i > 0 && stop(i + k)) from = i + k + 1;
    if (to < text.length) for (const k of [2, 3]) if (!stop(to - 1) && stop(to - k)) to -= k - 1;
    runs.push({ from, to, at: at + from - i });
  }

  const source = Array<number>(text.length).fill(-1);
  // 短的先寫，重疊的地方最後留給長的
  runs.sort((p, q) => p.to - p.from - (q.to - q.from));
  for (const r of runs) for (let i = r.from; i < r.to; i++) source[i] = LINE_OF[r.at + i - r.from];
  const real = source.filter((_, i) => text[i] !== '\n');
  return { source, share: real.length ? real.filter((s) => s >= 0).length / real.length : 0 };
}
