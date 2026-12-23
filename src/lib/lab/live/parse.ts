/**
 * 程式碼文字 → 一行一行的片段。
 *   [[rows]]                     放一個參數（num／flag／pick／text）
 *   [[scale|* head_size ** -0.5]]  snip 或 call：這段字本身就是可以拿掉、可以按的東西
 * snip 裡面可以再放別的標記，也可以跨好幾行。
 */
import { defaults, shown, type Params } from './params';
import { tokenize, type TokenKind } from './python';

/** 一小段同樣長相的字。slot 有值就是可以動的地方 */
export interface Run {
  text: string;
  kind?: TokenKind;
  slot?: string;
}
/** 一段 snip／call 或普通的字 */
export interface Piece {
  /** 包住這幾段的 snip／call 名字 */
  wrap?: string;
  runs: Run[];
}
export interface Line {
  indent: number;
  pieces: Piece[];
  /** 整行都包在同一個 snip 裡：拿掉就是整行註解掉 */
  whole?: string;
}

const NAME = /\[\[([A-Za-z_]\w*)(\]\]|\|)/y;

export function parseCode(source: string, params: Params): Line[] {
  const values = defaults(params);
  const code = dedent(source);

  // 先攤平成一個字一格，記下每個字屬於誰；最後再照行切開、把相同的併回去
  let text = '';
  const slots: (string | undefined)[] = [];
  const wraps: (string | undefined)[] = [];
  const used = new Set<string>();

  const push = (s: string, slot?: string, wrap?: string) => {
    for (const ch of s) for (let k = 0; k < ch.length; k++) (slots.push(slot), wraps.push(wrap));
    text += s;
  };

  let i = 0;
  const walk = (wrap?: string) => {
    while (i < code.length) {
      // ']]]' 的第一個 ] 是程式碼自己的
      if (wrap && code.startsWith(']]', i) && code[i + 2] !== ']') return void (i += 2);
      NAME.lastIndex = i;
      const m = NAME.exec(code);
      if (!m) {
        push(code[i++], undefined, wrap);
        continue;
      }
      const [, name, close] = m;
      const p = params[name];
      if (!p) throw new Error(`程式碼裡有 [[${name}]]，但 params 沒有這個名字`);
      used.add(name);
      i += m[0].length;
      const wrapper = p.kind === 'snip' || p.kind === 'call';
      if (close === '|') {
        if (!wrapper) throw new Error(`[[${name}|…]] 只有 snip 和 call 可以這樣寫`);
        if (wrap) throw new Error(`[[${name}|…]] 不能放在 [[${wrap}|…]] 裡面`);
        walk(name);
      } else {
        if (wrapper) throw new Error(`[[${name}]] 是 ${p.kind}，要把程式碼寫進去：[[${name}|…]]`);
        // 空字串也要佔一個位置，不然那個格子會消失
        push(shown(p, p.value, values) || '\u200b', name, wrap);
      }
    }
    if (wrap) throw new Error(`[[${wrap}|… 沒有用 ]] 關起來`);
  };
  walk();
  for (const name of Object.keys(params)) if (!used.has(name)) throw new Error(`params 的 ${name} 沒有出現在程式碼裡`);

  const kinds: (TokenKind | undefined)[] = new Array(text.length);
  for (const t of tokenize(text)) kinds.fill(t.kind, t.start, t.end);

  const lines: Line[] = [];
  let at = 0;
  for (const row of text.split('\n')) {
    const indent = row.length - row.trimStart().length;
    const pieces: Piece[] = [];
    for (let k = at + indent; k < at + row.length; k++) {
      let piece = pieces.at(-1);
      if (!piece || piece.wrap !== wraps[k]) pieces.push((piece = { wrap: wraps[k], runs: [] }));
      const run = piece.runs.at(-1);
      if (run && run.slot === slots[k] && (run.slot || run.kind === kinds[k])) run.text += text[k];
      else piece.runs.push({ text: text[k], kind: slots[k] ? undefined : kinds[k], slot: slots[k] });
    }
    const first = pieces[0]?.wrap;
    // 後面跟著的註解不算，那行還是「整行」
    const rest = pieces.slice(1).flatMap((p) => p.runs).filter((r) => r.text.trim());
    const whole = first && params[first].kind === 'snip' && rest.every((r) => r.kind === 'com') ? first : undefined;
    lines.push({ indent, pieces, whole });
    at += row.length + 1;
  }
  return lines;
}

function dedent(source: string): string {
  const rows = source.replace(/^\s*\n/, '').trimEnd().split('\n');
  const pad = Math.min(...rows.filter((r) => r.trim()).map((r) => r.length - r.trimStart().length));
  return rows.map((r) => r.slice(pad)).join('\n');
}

/** 現在這格程式碼的純文字（複製、測試用） */
export function plain(source: string, params: Params, values: Record<string, any> = defaults(params)): string {
  return parseCode(source, params)
    .map((line) => {
      const body = line.pieces
        .map((piece) => {
          if (piece.wrap && params[piece.wrap].kind === 'snip' && !values[piece.wrap] && !line.whole) return '';
          return piece.runs.map((r) => (r.slot ? shown(params[r.slot], values[r.slot], values) : r.text)).join('');
        })
        .join('');
      return ' '.repeat(line.indent) + (line.whole && !values[line.whole] ? '# ' : '') + body;
    })
    .join('\n');
}
