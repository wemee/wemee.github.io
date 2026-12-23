/**
 * 一張紙的內容：從 HTML 讀出文字、找字、匯出與匯入。
 * 不碰資料庫；DOM 只拿來解析，都在 <template> 裡做，不會載圖也不會跑程式。
 */

/** IndexedDB `WemeeQuickMemo` 裡的一筆。舊版只有前三個欄位，後加的一律選填 */
export interface Note {
  id: string;
  /** contenteditable 的 innerHTML，貼上的圖是 base64 */
  content: string;
  updatedAt: number;
  pinned?: boolean;
  /** 揉過又攤平的紙：摺痕的亂數種子 */
  creases?: number;
}

/** 列表上露出來的那一截。不含圖，幾百張也不佔記憶體 */
export interface Slip {
  id: string;
  title: string;
  /** 整張的文字，找字用 */
  text: string;
  images: number;
  updatedAt: number;
  pinned: boolean;
  creases?: number;
}

/* ------------------------------- 讀出文字 ------------------------------- */

const BLOCK = new Set(
  'ADDRESS ARTICLE ASIDE BLOCKQUOTE DD DIV DL DT FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN OL P PRE SECTION TABLE TBODY THEAD TFOOT TR UL'.split(' '),
);
const SKIP = new Set(['STYLE', 'SCRIPT', 'TEMPLATE', 'TITLE', 'HEAD', 'NOSCRIPT']);

export interface Flat {
  text: string;
  /** text 的 [at, at+len) 來自 node 的 [from, from+len) */
  runs: { node: Text; from: number; at: number; len: number }[];
}

/**
 * 照「看起來的樣子」讀成純文字：區塊換行、連續空白併成一個，並記得每個字原本在哪個節點，
 * 這樣找到的字才圈得回去。不用 innerText，因為它要先排版，幾百張紙會很慢。
 */
export function flatten(root: Node): Flat {
  let text = '';
  const runs: Flat['runs'] = [];
  const newline = () => {
    if (text && !text.endsWith('\n')) text += '\n';
  };
  const add = (node: Text, from: number, s: string) => {
    runs.push({ node, from, at: text.length, len: s.length });
    text += s;
  };
  const visit = (node: Node, pre: boolean) => {
    if (node.nodeType === 3) {
      const data = (node as Text).data;
      if (pre) return void (data && add(node as Text, 0, data));
      for (const m of data.matchAll(/[ \t\r\n\f]+|[^ \t\r\n\f]+/g)) {
        if (m[0].trimStart() || m[0].includes('\u00a0')) add(node as Text, m.index, m[0]);
        else if (text && !/[ \n]$/.test(text)) add(node as Text, m.index, ' ');
      }
      return;
    }
    const name = node.nodeName;
    if (SKIP.has(name)) return;
    if (name === 'BR') return void (text += '\n');
    const block = BLOCK.has(name);
    if (block) newline();
    if ((name === 'TD' || name === 'TH') && node.previousSibling) text += '\t';
    for (const child of node.childNodes) visit(child, pre || name === 'PRE');
    if (block) newline();
  };
  visit(root, false);
  return { text, runs };
}

export function parse(html: string): DocumentFragment {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
}

/** 純文字版，存成 .txt 與找字用。&nbsp; 換回一般空白，貼到程式碼裡才不會出事 */
export function textOf(html: string): string {
  return flatten(parse(html)).text.replace(/\u00a0/g, ' ').replace(/[ \n]+$/, '');
}

/** 一張圖動輒幾 MB，只想讀文字時先拿掉，不然每張都要解析一次 */
const lighten = (html: string) => html.replace(/(\ssrc=")data:[^"]*/gi, '$1');

/** contenteditable 清空後會留下 <br>、<div><br></div> 之類的殘骸，那也算空白 */
export function isBlank(html: string): boolean {
  return !html.replace(/<(?!img|hr|table|video|audio|svg)[^>]*>/gi, '').replace(/&nbsp;|\s/g, '');
}

export function toSlip({ id, content, updatedAt, pinned, creases }: Note): Slip {
  const text = textOf(lighten(content));
  const title = text.split('\n').find((line) => line.trim())?.trim() ?? '';
  return { id, title, text, images: content.match(/<img\b/gi)?.length ?? 0, updatedAt, pinned: !!pinned, creases };
}

/** 釘住的在上面，其他照最後寫的時間 */
export const inOrder = (a: Slip, b: Slip): number => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt;

/* --------------------------------- 標題 --------------------------------- */

const PICTURE = new Set('IMG TABLE VIDEO SVG HR'.split(' '));

export interface Headline {
  text: string;
  /** 從哪個節點開始，量這一行左邊縮了多少用 */
  start: Text | null;
}

/**
 * 第一行：到使用者按 Enter 為止，不是畫面上折出來的那一行。
 * 裡面有圖或表格的當不了標題，回 null。每打一個字都會問一次，所以讀到行尾就停。
 */
export function headline(root: Node): Headline | null {
  let text = '';
  let start: Text | null = null;
  const visit = (node: Node, pre: boolean): 'end' | 'picture' | undefined => {
    if (node.nodeType === 3) {
      const { data } = node as Text;
      if (!start && !data.trim()) return;
      const end = pre ? data.indexOf('\n', start ? 0 : data.search(/\S/)) : -1;
      start ??= node as Text;
      text += end < 0 ? data : data.slice(0, end);
      return end < 0 ? undefined : 'end';
    }
    const name = node.nodeName.toUpperCase();
    if (SKIP.has(name)) return;
    const block = BLOCK.has(name);
    if (name === 'BR' || (block && start)) return 'end';
    if (PICTURE.has(name)) return 'picture';
    for (const child of node.childNodes) {
      const stop = visit(child, pre || name === 'PRE');
      if (stop) return stop;
    }
    return block && start ? 'end' : undefined;
  };
  return visit(root, false) === 'picture' ? null : { text: text.replace(/\s+/g, ' ').trim(), start };
}

/**
 * 標題寫不下就越寫越小，擠在同一行；小到跟內文一樣還擠不下，就不是標題了，回 null。
 * wide 是 1px 的字排起來多寬。
 */
export function titleSize(wide: number, room: number, big: number, body: number): number | null {
  const size = Math.min(big, Math.floor((room - 2) / wide));
  return size >= body ? size : null;
}

/* --------------------------------- 找字 --------------------------------- */

/** 一個字換一個字，長度不變，位置才對得回原文。大小寫、全形半形、臺台都當成一樣 */
function fold(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xff01 && c <= 0xff5e) c -= 0xfee0;
    else if (c === 0x3000 || c === 0xa0) c = 0x20;
    else if (c === 0x81fa) c = 0x53f0;
    const ch = String.fromCharCode(c);
    const low = ch.toLowerCase();
    out += low.length === 1 ? low : ch;
  }
  return out;
}

export type Hit = [start: number, end: number];

/** 空格隔開的每個詞都要有才算找到。回傳所有位置，沒找到回 null */
export function find(text: string, query: string): Hit[] | null {
  const words = [...new Set(fold(query).split(/\s+/).filter(Boolean))];
  if (!words.length) return [];
  const hay = fold(text);
  const hits: Hit[] = [];
  for (const word of words) {
    let at = hay.indexOf(word);
    if (at < 0) return null;
    for (; at >= 0; at = hay.indexOf(word, at + word.length)) hits.push([at, at + word.length]);
  }
  hits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Hit[] = [];
  for (const hit of hits) {
    const last = merged.at(-1);
    if (last && hit[0] <= last[1]) last[1] = Math.max(last[1], hit[1]);
    else merged.push([...hit]);
  }
  return merged;
}

/** 切成「有中／沒中」交錯的幾段，拿來畫螢光筆 */
export function split(text: string, hits: Hit[]): { s: string; hit: boolean }[] {
  const out: { s: string; hit: boolean }[] = [];
  let at = 0;
  for (const [from, to] of hits) {
    if (from > at) out.push({ s: text.slice(at, from), hit: false });
    out.push({ s: text.slice(from, to), hit: true });
    at = to;
  }
  if (at < text.length) out.push({ s: text.slice(at), hit: false });
  return out;
}

/** 紙頭露出的第二行：平常是標題的下一行；找字時換成有中的那一行，前面太長就從附近切 */
export function snippet(slip: Slip, query: string): { s: string; hit: boolean }[] {
  const lines = slip.text.split('\n').map((l) => l.trim()).filter(Boolean);
  const rest = lines.slice(1);
  if (!query.trim()) return rest.length ? [{ s: rest[0].slice(0, 60), hit: false }] : [];
  const words = query.trim().split(/\s+/);
  const any = (line: string) => words.map((w) => find(line, w)).filter((h): h is Hit[] => !!h).flat().sort((a, b) => a[0] - b[0]);
  // 標題露得出來的那幾個字已經有中，就不用再找
  const line = any(lines[0]?.slice(0, 14) ?? '').length && rest.length ? (rest.find((l) => any(l).length) ?? rest[0]) : lines.find((l) => any(l).length) ?? '';
  const first = any(line)[0]?.[0] ?? 0;
  const from = first > 8 ? first - 5 : 0;
  const cut = (from ? '…' : '') + line.slice(from, from + 60);
  return split(cut, any(cut));
}

/* ------------------------------ 帶走與拿回來 ------------------------------ */

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const MARK = 'wemee-notepad';

/** 純文字變成紙上的樣子。有定位字元或連續空白的（程式碼、對齊好的表）整塊照原樣放 */
export function fromText(text: string): string {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (/\t| {2}|^ /m.test(clean)) return `<pre>${escape(clean)}</pre>`;
  return clean.split('\n').map((line) => `<div>${escape(line) || '<br>'}</div>`).join('');
}

/**
 * 一張或整疊存成一個 HTML：任何瀏覽器都打得開來看，丟回記事本也能原樣放回去。
 * 不用 JSON，因為十年後使用者手上只有這個檔案，要自己讀得懂。
 */
export function toFile(notes: Note[], now: Date): string {
  const title = notes.length === 1 ? toSlip(notes[0]).title || '一張筆記' : `記事本，${notes.length} 張`;
  const sheets = notes.map((n) => {
    const extra = (n.pinned ? ' data-pinned' : '') + (n.creases ? ` data-creases="${n.creases}"` : '');
    // 檔案裡沒有程式可以量寬度，所以夠短的才放大，免得標題折行時一大一小
    const first = headline(parse(lighten(n.content)));
    const titled = first && first.text.length <= 14 ? ' class="titled"' : '';
    return `<article${titled} data-id="${escape(n.id).replace(/"/g, '&quot;')}" data-updated="${n.updatedAt}"${extra}>${n.content}</article>`;
  });
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="generator" content="${MARK} 1">
<title>${escape(title)}</title>
<style>
body { max-width: 42em; margin: 2em auto; padding: 0 1em; font: 18px/1.8 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif; color: #1c2a66; }
article { margin: 0 0 2em; padding: 1.5em 2em; background: #ffe98f; }
article.titled::first-line { font-size: 1.4em; font-weight: 800; }
article :is([style], font):not(img) { color: inherit !important; background: none !important; font-size: inherit !important; }
img { max-width: 100%; }
pre { white-space: pre-wrap; font: inherit; }
</style>
</head>
<body>
<!-- 從 https://wemee.github.io/tools/notepad/ 帶走，${now.toISOString()}。把這個檔案丟回那一頁，就能原樣放回去。 -->
${sheets.join('\n')}
</body>
</html>
`;
}

/** 是自己存的檔才讀得回來；別人的 HTML 回 null。內容還沒清過，放上紙之前要過 safe() */
export function fromFile(html: string): Note[] | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (!doc.querySelector(`meta[name=generator][content^="${MARK}"]`)) return null;
  return [...doc.querySelectorAll<HTMLElement>('body > article[data-id]')].map((el) => ({
    id: el.dataset.id!,
    content: el.innerHTML,
    updatedAt: Number(el.dataset.updated) || Date.now(),
    ...('pinned' in el.dataset && { pinned: true }),
    ...(Number(el.dataset.creases) && { creases: Number(el.dataset.creases) }),
  }));
}

/** 舊的 .txt 很多是 Big5。先當 UTF-8 嚴格讀，讀不通再換 */
export function decode(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(data);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(data);
  for (const encoding of ['utf-8', 'big5']) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(data);
    } catch {
      // 換下一種
    }
  }
  return new TextDecoder().decode(data);
}

/** 標題拿來當檔名，去掉 Windows 不收的字 */
export function safeName(title: string): string {
  return title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).replace(/[. ]+$/, '') || '筆記';
}
