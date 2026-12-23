/**
 * 標籤帶與小卡片的斷行：先在標點後面斷；一句太長才在詞和詞之間斷，不會斷在詞的中間。
 * 回傳的每一段後面放一個 <wbr>，外面的 CSS 是 word-break: keep-all（見 Phrases.astro）。
 */
const PAUSE = /[，。、！？；：…]/;
const OPEN = /[「『（《]/;
const CLOSE = /[」』）》，。、！？；：…]/;
/** 這些字黏在前面那個詞後面，放到下一行開頭會很怪 */
const TAIL = /^[的了嗎呢吧著裡器星]$/;

/** long：一句超過幾個字才准在句子中間斷 */
export function phrases(text: string, long = 12): string[] {
  const sentences: string[] = [];
  for (const char of text) {
    const last = sentences.at(-1);
    // 標點後面斷，但「。」後面緊跟著「」」時要一起
    if (last === undefined || (PAUSE.test(last.at(-1)!) && !CLOSE.test(char)) || (/[」』）》]/.test(last.at(-1)!) && PAUSE.test(last.at(-2) ?? '') && !CLOSE.test(char))) sentences.push(char);
    else sentences[sentences.length - 1] += char;
  }
  return sentences.flatMap((s) => (s.length > long ? words(s) : [s]));
}

function words(sentence: string): string[] {
  const out: string[] = [];
  let hold = '';
  let quoted = false;
  for (const { segment, isWordLike } of new Intl.Segmenter('zh-TW', { granularity: 'word' }).segment(sentence)) {
    // 引號裡的話不拆開
    if (OPEN.test(segment)) quoted = true;
    else if (/[」』）》]/.test(segment)) quoted = false;
    if (quoted) {
      hold += segment;
      continue;
    }
    const tail = CLOSE.test(segment) || (TAIL.test(segment) && !hold);
    if (tail && out.length && !hold) out[out.length - 1] += segment;
    else if (tail || (isWordLike && segment.length === 1)) {
      // 單獨一個字不成詞，跟後面的黏在一起：等＋一＋整片
      hold += segment;
      if (CLOSE.test(segment)) {
        // 「牆，」只有一個字，跟著前面走，不要自己跑到下一行
        if (hold.length < 3 && out.length) out[out.length - 1] += hold;
        else out.push(hold);
        hold = '';
      }
    } else {
      out.push(hold + segment);
      hold = '';
    }
  }
  if (hold) out.length ? (out[out.length - 1] += hold) : out.push(hold);
  return out;
}
