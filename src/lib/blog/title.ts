/**
 * 把長標題拆成書名頁的三層：小字的卷名、大字的主標、接在下面的副標。
 * 只決定大小與換行，一個字都不改：四段接起來永遠等於原標題。
 */
export interface TitleParts {
  /** 「跟 AI Agent 一起寫程式(一):」「[AI 演進史 Part 1] 」這種卷名 */
  lead: string;
  main: string;
  /** 主標與副標之間的冒號。分兩行之後就不必畫出來，但文字要留著給複製與朗讀 */
  colon: string;
  sub: string;
}

const LEAD = /^(\[[^\]]+\]\s*|【[^】]+】|.+?[（(][一二三四五六七八九十上中下][）)][：:])/;
const BREAK = /(?<main>.+?)(?:(?<colon>[：:]\s*)|(?<=[！？])(?=.)|(?=——)|(?= — ))(?<sub>.+)/;

export function splitTitle(title: string): TitleParts {
  const lead = LEAD.exec(title)?.[0] ?? '';
  const rest = title.slice(lead.length);
  const m = BREAK.exec(rest)?.groups;
  return m
    ? { lead, main: m.main!, colon: m.colon ?? '', sub: m.sub! }
    : { lead, main: rest, colon: '', sub: '' };
}

/** 換行先挑標點後面。整句還是太長時，才在句子裡找詞與詞之間折（wordBreaks） */
export const phrases = (text: string): string[] => text.match(/.+?(?:[，、,：:；！？]+\s*|——|$)/g) ?? [text];

/** 「不／等於」「陷阱／的」：這幾個字單獨留在行尾或行首都難看，黏住隔壁的詞 */
const STICKY = /(?<=^|>)[不沒很最把被讓跟與從的]<wbr>|<wbr>[的了嗎呢著](?=<|$)/g;

const segmenter = new Intl.Segmenter('zh-Hant', { granularity: 'word' });

/** 大字的行不能斷在詞中間（「無故塞／車」）。在詞與詞之間放 <wbr>，配合 word-break: keep-all；文字不變 */
export const wordBreaks = (html: string): string =>
  html.replace(/(<[^>]*>)|[\u4e00-\u9fff]{3,}/g, (all, tag?: string) =>
    tag ?? [...segmenter.segment(all)].map((s) => s.segment).join('<wbr>').replace(STICKY, (m) => m.replace('<wbr>', '')));

const escape = (text: string) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** 純文字版：先跳脫再加換行點。短的引號「自動出兵」是一個整體，裡面不折 */
export const breakable = (text: string): string =>
  wordBreaks(escape(text)).replace(/「[^」]{1,24}」/g, (q) => (q.replaceAll('<wbr>', '').length <= 9 ? q.replaceAll('<wbr>', '') : q));

/** 標題的完整 HTML：一段一個 <span>（inline-block），先在標點換行，段落裡再折 */
export const phraseHtml = (text: string): string => phrases(text).map((p) => `<span>${breakable(p)}</span>`).join('');

/** 看起來有多寬（全形字算 1，半形字算 0.55），用來挑標題字級 */
export const widthOf = (text: string): number =>
  [...text].reduce((n, ch) => n + (/[\u2e80-\u9fff\uff00-\uffef—《》「」]/.test(ch) ? 1 : 0.55), 0);
