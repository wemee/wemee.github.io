/** 把一格程式碼印成 HTML 字串。伺服器先印好，沒有 JavaScript 也看得到，接手時版面也不會跳。 */
import { parseCode, type Line, type Piece, type Run } from './parse';
import { defaults, shown, stopOf, type Param, type Params } from './params';
import { tokenize } from './python';

export const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 說明句：反引號裡的是程式碼 */
export const sentence = (text: string) => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>');

export function renderCode(source: string, params: Params): string {
  const values = defaults(params);
  const lines = parseCode(source, params).map(splitTail);
  const ends = lines.filter((l) => l.tail && l.width <= SHORT).map((l) => l.width);
  const column = Math.max(0, ...ends) + 3;
  return lines.map(({ line, tail, width }) => renderLine(line, params, values, tail, width <= SHORT ? column - width : 2, width)).join('');
}

/** 390px 寬的手機一行放得下幾個字元 */
const PHONE = 38;
/** 中文字比等寬字母寬 */
export const columns = (s: string) => [...s].reduce((n, c) => n + (c > '\u2e7f' ? 1.67 : 1), 0);

/** 行尾註解要對齊的上限（字元）。比這長的行照 PEP 8 空兩格，不然短的都被它拖到最右邊 */
const SHORT = 44;

/** 把行尾註解和它前面的空白拆下來：寬螢幕排成一直線，窄螢幕整句換到下一行 */
function splitTail(line: Line): { line: Line; tail?: string; width: number } {
  const last = line.pieces.at(-1);
  const comment = last?.runs.at(-1);
  if (!last || last.wrap || comment?.kind !== 'com' || (line.pieces.length === 1 && last.runs.length === 1)) return { line, width: 0 };
  const pieces = [...line.pieces.slice(0, -1), { runs: last.runs.slice(0, -1).map((r, i, all) => (i === all.length - 1 && !r.slot ? { ...r, text: r.text.trimEnd() } : r)) }];
  // snip 前面的開關佔兩格
  const width = pieces.reduce((n, p) => n + (p.wrap ? 2 : 0) + p.runs.reduce((m, r) => m + r.text.length, 0), line.indent);
  return { line: { ...line, pieces }, tail: comment.text, width };
}

function renderLine(line: Line, params: Params, values: Record<string, any>, tail = '', gap = 0, width = 0): string {
  let body = line.pieces.map((p) => renderPiece(p, params, values)).join('');
  if (tail) {
    // 手機上放不進同一行的註解就收起來：換行印會把 Out 擠出第一屏
    const far = width + 2 + columns(tail) > PHONE ? ' far' : '';
    body += `<span class="gap${far}" style="--g:${gap}">  </span><span class="t-com tail${far}">${esc(tail)}</span>`;
  }
  return `<span class="ln${body ? '' : ' blank'}" style="--i:${line.indent}">${body || '&#8203;'}\n</span>`;
}

function renderPiece({ wrap, runs }: Piece, params: Params, values: Record<string, any>): string {
  const inner = runs.map((r) => renderRun(r, params, values)).join('');
  if (!wrap) return inner;
  const p = params[wrap];
  if (p.kind === 'call') {
    return `<button type="button" class="slot call" data-slot="${wrap}" aria-label="${esc(p.label)}"><i aria-hidden="true"></i>${inner}</button>`;
  }
  const on = values[wrap];
  // 手機一行放得下的片段就不要拆成兩行：整段換到下一行，才看得出是同一塊
  const whole = columns(runs.map((r) => (r.slot ? shown(params[r.slot], values[r.slot], values) : r.text)).join('')) + 4 < PHONE;
  return (
    `<span class="snip${whole ? ' whole' : ''}" data-snip="${wrap}"${on ? '' : ' data-off'}>` +
    `<button type="button" class="slot sw" role="switch" data-slot="${wrap}" aria-checked="${on}" aria-label="${esc(p.label)}"></button>` +
    `<span class="snip-code">${inner}</span></span>`
  );
}

function renderRun(run: Run, params: Params, values: Record<string, any>): string {
  if (run.slot) return renderSlot(run.slot, params[run.slot], values);
  const t = esc(run.text);
  return run.kind ? `<span class="t-${run.kind}">${t}</span>` : t;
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
