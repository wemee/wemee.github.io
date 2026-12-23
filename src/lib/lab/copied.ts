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

/** 連續 least 個字以上和原文一模一樣才算抄。短的可能只是剛好 */
export function findCopies(text: string[], least = 6): Copy {
  const source = Array<number>(text.length).fill(-1);
  for (let i = 0; i < text.length; ) {
    if ('，。？\n'.includes(text[i])) {
      i++; // 不從標點開始比，免得只抄到一個句號
      continue;
    }
    let at = -1;
    let long = 0;
    // 從這裡開始，最長能在原文裡找到多長
    while (i + long < text.length) {
      const found = CORPUS.indexOf(text.slice(i, i + long + 1).join(''));
      if (found < 0) break;
      at = found;
      long++;
    }
    if (long >= least) for (let k = 0; k < long; k++) source[i + k] = LINE_OF[at + k];
    i += long >= least ? long : 1;
  }
  const real = text.map((c, i) => [c, source[i]] as const).filter(([c]) => c !== '\n');
  return { source, share: real.length ? real.filter(([, s]) => s >= 0).length / real.length : 0 };
}
