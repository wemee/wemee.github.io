import { NAMES, TERMS } from './terms';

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

/* ---------------------------------------------------------------- 換行
   大字的行斷錯地方，整本書就像沒校對過。規則只有兩層：
   一、先在標點後面換行：標題切成一段一段的 inline-block，放得下就不會從中間折。
   二、一段還是太長，才在詞與詞之間折（<wbr> 加上 word-break: keep-all）。
   文字一個都不動，拿掉標籤就是原文。 */

/** 段落的切點：標點之後、括號之前。引號裡面不切；「一、」「1. 」不自成一段；小數點、網址裡的冒號不算 */
const PHRASE =
  /(?:^(?:[一二三四五六七八九十]+、|\d+\.\s))?(?:「[^」]*」|.)+?(?:[，、：；！？]+[）」]*\s*|(?<=[\u4e00-\u9fff」])[,:;!?]+\s*|[,:;!?]+(?=[\s\u4e00-\u9fff「])\s*|——|\s+(?=\()|(?=（)|$)/g;
export const phrases = (text: string): string[] => text.match(PHRASE) ?? [text];

/** 單獨成詞、不能放在行首的字：黏住前面 */
const TAIL = new Set('的了嗎呢吧著過們上下裡中內外後前時地得到完掉死平開起來去出性化端層式型度率法器者力感論版鍵檔量值點盤史刃群素次');
/** 單獨成詞、不能留在行尾的字：黏住後面 */
const HEAD = new Set('不沒很最把被讓跟與和從在是它你我他就也都先再只能會要該可才更越用為對向給有這那一兩三每同');

const segmenter = new Intl.Segmenter('zh-Hant', { granularity: 'word' });
const KNOWN = new RegExp(`(${[...TERMS].sort((a, b) => b.length - a.length).join('|')})`);

/** 把一串中文切成可以各自成行的小塊。沒有一塊只有一個字，也不會用虛詞開頭或結尾 */
export function chunks(run: string): string[] {
  const words = run.split(KNOWN).flatMap((part, i) => (i % 2 ? [part] : [...segmenter.segment(part)].map((w) => w.segment)));
  const out: string[] = [];
  let open = false;
  for (const word of words) {
    if (out.length && (open || TAIL.has(word))) out[out.length - 1] += word;
    else out.push(word);
    open = HEAD.has(word) || out.at(-1)!.length === 1;
  }
  if (out.length > 1 && open) out.splice(-2, 2, out.at(-2)! + out.at(-1)!);
  return out;
}

/** 可以折的位置、專名裡不能折的空白，先各用一個控制字元記著，最後才換成標籤 */
const FOLD = '\u0001';
const JOIN = '\u0002';
const NAME = new RegExp(NAMES.join('|'), 'g');
const keep = (text: string) => `<span class="keep">${text}</span>`;

/** 一段純文字（已跳脫）裡可以折的位置。數字、虛詞和它旁邊的外文是一體的：「Phaser 3」「用 2008 年的」「與 Antigravity」 */
const foldText = (text: string): string =>
  text
    .replace(/[\u4e00-\u9fff]{3,}/g, (run) => chunks(run).join(FOLD))
    .replace(/「[^」]{1,24}」/g, (q) => (q.replaceAll(FOLD, '').length <= 12 ? q.replaceAll(FOLD, '') : q))
    .replace(NAME, (name) => name.replaceAll(' ', JOIN))
    .replace(/[^\s\u0001]{1,8}\([一二三四五六七八九十上中下]\)[:：]?/g, keep)
    .replace(/(?<![^\s」\u0001])[不把被讓跟與和從在是用] ?「[^」]{1,9}」/g, keep)
    .replace(
      /(?<![^\s\u0001（(：:、，])(?:(?:[^\s\u0001（(：:、，]{1,8} )?\d[\w.～°]*(?: (?:軌道|[KM]B|MHz|[年月日個種篇次課堂波行點秒天碼])[^\s\u0001]*)?(?: 的[^\s\u0001]*)?|[不把被讓跟與和從到在是用] [\w.\u0002]+(?: \d[\w.]*)?|[\w.%\u0002]{1,16} 的[^\s\u0001「]*)/g,
      (part) => (/[ \u0002]/.test(part) ? keep(part) : part),
    )
    .replace(/\w+(?:\u0002\w+)+/g, keep)
    .replaceAll(JOIN, ' ')
    .replaceAll(FOLD, '<wbr>');

const escape = (text: string) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** 純文字：只標出詞與詞之間 */
export const breakable = (text: string): string => foldText(escape(text));

/** 純文字：先分段，段裡再標。開頭的空白留在外面，才不會變成縮排 */
export const phraseHtml = (text: string): string => {
  const words = text.trimStart();
  return text.slice(0, text.length - words.length) + (words && phrases(words).map((p) => `<span>${breakable(p)}</span>`).join(''));
};

/** 內文小標題（已經是 HTML，可能夾著 <code>）：同樣的兩層。整句包在 <strong> 裡的，進到裡面去分 */
export function headingHtml(html: string): string {
  const wrapped = /^<(strong|em)>((?:(?!<\/?\1\b).)*)<\/\1>$/.exec(html);
  if (wrapped) return `<${wrapped[1]}>${headingHtml(wrapped[2]!)}</${wrapped[1]}>`;

  const done: string[] = [];
  let line = '';
  let depth = 0;
  for (const [piece, tag] of html.matchAll(/(<[^>]*>)|[^<]+/g)) {
    if (tag) {
      depth += tag.startsWith('</') ? -1 : 1;
      line += tag;
    } else if (depth) line += piece;
    else phrases(piece).forEach((p, i) => {
      if (i) {
        done.push(line);
        line = '';
      }
      line += foldText(p);
    });
  }
  return [...done, line].map((p) => `<span>${p}</span>`).join('');
}

/** 看起來有多寬（全形字算 1，半形字算 0.55），用來挑標題字級 */
export const widthOf = (text: string): number =>
  [...text].reduce((n, ch) => n + (/[\u2e80-\u9fff\uff00-\uffef—《》「」]/.test(ch) ? 1 : 0.55), 0);
