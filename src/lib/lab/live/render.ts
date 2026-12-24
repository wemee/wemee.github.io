/** 把一格程式碼印成 HTML 字串。伺服器先印好，沒有 JavaScript 也看得到，接手時版面也不會跳。 */
import { parseCode, type Line, type Run } from './parse';
import { defaults, shown, stopOf, type Param, type Params } from './params';
import { tokenize, type TokenKind } from './python';

export const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 說明句：反引號裡的是程式碼 */
export const sentence = (text: string) => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>');

export function renderCode(source: string, params: Params): string {
  const values = defaults(params);
  const lines = parseCode(source, params).map((line) => splitTail(line, params, values));
  const gaps = align(lines.map((l) => (l.tail ? l.most : null)));
  return lines.map(({ line, tail, width, most }, i) => renderLine(line, params, values, tail, gaps[i] + most - width, width)).join('');
}

/** 390px 寬的手機一行放得下幾個字元 */
const PHONE = 38;
/** 中文字比等寬字母寬 */
export const columns = (s: string) => [...s].reduce((n, c) => n + (c > '\u2e7f' ? 1.67 : 1), 0);

/** 行尾註解要對齊的話，前面最多空幾格。再遠就看不出是在說哪一行了 */
const FAR = 14;

/**
 * 行尾註解前面各空幾格。widths 是每一行程式碼的寬度，沒有註解的行是 null。
 * 相鄰的幾行對成一條線；長度差太多的分開對，不讓一行長的把別人的註解都拖到最右邊。
 */
export function align(widths: (number | null)[]): number[] {
  const gaps = widths.map(() => 0);
  let block: number[] = [];
  const settle = () => {
    for (let left = block; left.length; ) {
      const column = Math.max(...left.map((k) => widths[k]!)) + 2;
      for (const k of left) if (column - widths[k]! <= FAR) gaps[k] = column - widths[k]!;
      left = left.filter((k) => !gaps[k]);
    }
    block = [];
  };
  widths.forEach((w, k) => (w === null ? settle() : block.push(k)));
  settle();
  return gaps;
}

/** 把行尾註解和它前面的空白拆下來：寬螢幕排成一直線，窄螢幕收起來 */
function splitTail(line: Line, params: Params, values: Record<string, any>): { line: Line; tail?: string; width: number; most: number } {
  const last = line.pieces.at(-1);
  const comment = last?.runs.at(-1);
  if (!last || last.wrap || comment?.kind !== 'com' || (line.pieces.length === 1 && last.runs.length === 1)) return { line, width: 0, most: 0 };
  const pieces = [...line.pieces.slice(0, -1), { runs: last.runs.slice(0, -1).map((r, i, all) => (i === all.length - 1 && !r.slot ? { ...r, text: r.text.trimEnd() } : r)) }];
  // snip 前面的開關佔兩格
  const width = pieces.reduce((n, p) => n + (p.wrap ? 2 : 0) + p.runs.reduce((m, r) => m + r.text.length, 0), line.indent);
  // 數字變到最長的時候要多幾格：先留好，拖的時候註解才不會跟著跑
  const grow = pieces.flatMap((p) => p.runs).reduce((n, r) => n + (r.slot ? longest(params[r.slot], values) - r.text.length : 0), 0);
  return { line: { ...line, pieces }, tail: comment.text, width, most: width + Math.max(0, grow) };
}
const longest = (p: Param, values: Record<string, any>) => (p.kind === 'num' ? Math.max(...[p.stops[0], p.stops.at(-1)!, p.value].map((v) => p.show(v, values).length)) : shown(p, p.value, values).length);

function renderLine(line: Line, params: Params, values: Record<string, any>, tail = '', gap = 0, width = 0): string {
  let body = '';
  let bits: Bit[] = [];
  for (const { wrap, runs } of line.pieces) {
    const inner = runs.map((r) => bit(r, params, values));
    if (!wrap) {
      bits.push(...inner);
      continue;
    }
    const p = params[wrap];
    // 片段兩頭的空白放到外面：包在裡面的話，折行時會被瀏覽器吃掉（ani =FuncAnimation）
    const code = runs.map((r) => r.text).join('');
    const [before, after] = [code.length - code.trimStart().length, code.length - code.trimEnd().length];
    if (inner.length && before) inner[0] = cut(inner[0], before);
    if (inner.length && after) inner[inner.length - 1] = cut(inner[inner.length - 1], 0, after);
    // 手機一行放得下的片段就不要拆成兩行：整段換到下一行，才看得出是同一塊
    const whole = p.kind === 'call' || columns(runs.map((r) => (r.slot ? shown(params[r.slot], values[r.slot], values) : r.text)).join('')) + 4 < PHONE;
    const html = wrapped(wrap, p, values[wrap], fold(inner), whole);
    if (before) bits.push({ text: ' '.repeat(before) });
    if (whole) bits.push({ text: `--${code.trim()}`, html }); // 前面的開關佔兩格
    else {
      body += fold(bits) + html;
      bits = [];
    }
    if (after) bits.push({ text: ' '.repeat(after) });
  }
  body += fold(bits);
  if (tail) {
    // 手機上放不進同一行的註解就收起來：換行印會把 Out 擠出第一屏
    const far = width + 2 + columns(tail) > PHONE ? ' far' : '';
    body += `<span class="gap${far}" style="--g:${gap}">  </span><span class="t-com tail${far}">${esc(tail)}</span>`;
  }
  return `<span class="ln${body ? '' : ' blank'}" style="--i:${line.indent}">${body || '&#8203;'}\n</span>`;
}

const wrapped = (name: string, p: Param, on: boolean, inner: string, whole: boolean) =>
  p.kind === 'call'
    ? `<button type="button" class="slot call" data-slot="${name}" aria-label="${esc(p.label)}"><i aria-hidden="true"></i>${inner}</button>`
    : `<span class="snip${whole ? ' whole' : ''}" data-snip="${name}"${on ? '' : ' data-off'}>` +
      `<button type="button" class="slot sw" role="switch" data-slot="${name}" aria-checked="${on}" aria-label="${esc(p.label)}"></button>` +
      `<span class="snip-code">${inner}</span></span>`;

/* ---------- 折行 ---------- */

/** 一小段字。html 有值就是一個不能從中間切開的東西：黃字、整塊的片段，這時 text 只拿來量寬度 */
interface Bit {
  text: string;
  kind?: TokenKind;
  html?: string;
}
const bit = (run: Run, params: Params, values: Record<string, any>): Bit =>
  run.slot ? { text: run.text, html: renderSlot(run.slot, params[run.slot], values) } : { text: run.text, kind: run.kind };
const cut = (b: Bit, head: number, tail = 0): Bit => (b.html ? b : { ...b, text: b.text.slice(head, b.text.length - tail) });

/** 比這長的一塊（字元）就不硬包：手機一行放不下，包起來反而多折一行 */
const BLOCK = 34;
/** 括號裡面比這短就不為它換行：y.to( ⏎ device) 不如整個搬下去 */
const INSIDE = 8;

/**
 * 印出一串字，決定哪裡可以折：空白後面、呼叫的左括號後面、下一個 .method 前面。
 * 瀏覽器在黃字的左右兩邊都願意折，會變成「max_depth= ⏎ 2」「[8 ⏎ ]」，所以兩個折點之間有黃字的就包成一塊（.keep）。
 */
function fold(bits: Bit[]): string {
  const flat = bits.flatMap((b) => (b.html ? [{ ch: SLOT, b }] : [...b.text].map((ch) => ({ ch, b }))));
  const at = (i: number) => flat[i]?.ch ?? '';
  const quoted = (i: number) => flat[i]?.b.kind === 'str' || flat[i]?.b.kind === 'com';
  const space = (i: number) => at(i - 1) === ' ' && at(i) !== ' ';
  const method = (i: number) => at(i) === '.' && !quoted(i) && /[)\]]/.test(at(i - 1)) && /[A-Za-z_\uffff]/.test(at(i + 1));
  const inside = (i: number) => {
    if (at(i - 1) !== '(' || quoted(i - 1) || !/\w/.test(at(i - 2))) return false;
    let end = i + 1;
    while (end < flat.length && !space(end) && !method(end)) end++;
    return wide(i, end) >= INSIDE;
  };
  const wide = (from: number, to: number) => flat.slice(from, to).reduce((n, c) => n + (c.b.html ? columns(c.b.text) : columns(c.ch)), 0);

  let html = '';
  for (let from = 0; from < flat.length; ) {
    let to = from + 1;
    while (to < flat.length && !space(to) && !method(to) && !inside(to)) to++;
    const chunk = flat.slice(from, to);
    const word = chunk.map((c) => c.ch).join('').trimEnd();
    // 減號後面、等號和括號中間、兩個括號中間，瀏覽器也會折：[A-Za- ⏎ z]、figsize= ⏎ (11, 4)、most_common(1) ⏎ [0]
    const splits = word.length > 1 && (word.includes(SLOT) || /-.|=[([]|[)\]][([]/.test(word));
    const keep = splits && !/[\u2e80-\ufffe]/.test(word) && wide(from, from + word.length) <= BLOCK;
    if (from && !space(from)) html += '<wbr>';
    html += keep ? `<span class="keep">${ink(chunk.slice(0, word.length))}</span>${ink(chunk.slice(word.length))}` : ink(chunk);
    from = to;
  }
  return html;
}
/** 一個黃字在 fold 裡佔的那一格 */
const SLOT = '\uffff';

/** 同一段的字併回去上色 */
function ink(chars: { ch: string; b: Bit }[]): string {
  let html = '';
  for (let i = 0; i < chars.length; ) {
    const { b } = chars[i];
    let j = i;
    let text = '';
    while (j < chars.length && chars[j].b === b) text += chars[j++].ch;
    html += b.html ?? (b.kind ? `<span class="t-${b.kind}">${esc(text)}</span>` : esc(text));
    i = j;
  }
  return html;
}

function renderSlot(name: string, p: Param, values: Record<string, any>): string {
  const label = `aria-label="${esc(p.label)}"`;
  const now = esc(shown(p, values[name], values));
  switch (p.kind) {
    case 'num':
      return `<span class="slot num" role="slider" tabindex="0" data-slot="${name}" ${label} ${numAria(p, values[name], now)}>${now}</span>`;
    case 'flag':
      return `<button type="button" class="slot flag" role="switch" data-slot="${name}" ${label} aria-checked="${values[name]}">${now}</button>`;
    case 'pick':
      return `<button type="button" class="slot pick" data-slot="${name}" ${label} aria-haspopup="listbox" aria-expanded="false">${now}</button>`;
    case 'text':
      return `<span class="slot text" data-value="${now}"><input data-slot="${name}" ${label} value="${now}" maxlength="${p.max}" size="1" spellcheck="false" autocomplete="off" autocapitalize="off" enterkeyhint="done" /></span>`;
    default:
      return '';
  }
}

/** aria-valuenow 用「第幾格」：對數刻度或跳著走的值，用真的數字報讀器會算錯進度 */
const numAria = (p: Param & { kind: 'num' }, value: number, now: string) =>
  `aria-valuemin="0" aria-valuemax="${p.stops.length - 1}" aria-valuenow="${stopOf(p, value)}" aria-valuetext="${now}"`;

/** 普通的 Python（不能動的），給「整本 notebook 的程式」用 */
export function highlight(code: string): string {
  let html = '';
  let at = 0;
  for (const t of tokenize(code)) {
    html += `${esc(code.slice(at, t.start))}<span class="t-${t.kind}">${esc(code.slice(t.start, t.end))}</span>`;
    at = t.end;
  }
  return html + esc(code.slice(at));
}
