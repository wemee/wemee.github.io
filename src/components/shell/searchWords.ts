/**
 * Pagefind 找不到一個詞時不會說沒有，而是退到開頭的字去比：「紅燒牛肉麵」剩「紅」，
 * 「阿里山的日出」剩「的」「日」「出」，結果滿滿一頁都不相干。這裡把虛詞拿掉、再把那種結果濾掉。
 */

const FILLER = new Set('的了是在和與嗎呢吧啊');

// Pagefind 自己也用 Intl.Segmenter 斷詞；沒有它的舊瀏覽器就只照空白切
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : undefined;

/** 去掉單獨成詞的虛詞（「目的」的「的」不算）。全是虛詞就變成空字串。 */
export function dropFiller(query: string): string {
  if (!segmenter) return query.trim();
  const kept = [...segmenter.segment(query)].map(({ segment }) => (FILLER.has(segment) ? ' ' : segment));
  return kept.join('').replace(/\s+/g, ' ').trim();
}

/** 斷成詞；連著的單字併回一個詞，「日出」才不會被拆成「有日也有出」就算數 */
function wordsOf(query: string): string[] {
  const words: string[] = [];
  for (const run of query.toLowerCase().split(/\s+/)) {
    let gluing = false;
    for (const s of segmenter?.segment(run) ?? [{ segment: run, isWordLike: true }]) {
      const single = s.isWordLike === true && s.segment.length === 1;
      if (single && gluing) words[words.length - 1] += s.segment;
      else if (s.isWordLike) words.push(s.segment);
      gluing = single;
    }
  }
  return words;
}

/** 這一頁的文字真的有查詢的一半以上嗎。詞可以只對到開頭，但中文至少兩個字、英文至少三個。 */
export function reallyMatches(query: string, text: string): boolean {
  const haystack = text.toLowerCase();
  let hit = 0;
  let total = 0;
  for (const word of wordsOf(query)) {
    total += word.length;
    const least = Math.min(word.length, /^[a-z0-9]/.test(word) ? 3 : 2);
    for (let n = word.length; n >= least; n--) {
      if (!haystack.includes(word.slice(0, n))) continue;
      hit += n;
      break;
    }
  }
  return hit > 0 && hit * 2 >= total;
}
