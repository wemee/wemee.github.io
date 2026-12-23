/** 只夠上色用的 Python 斷詞。回傳的 token 互不重疊、照順序，沒列到的字就是普通的字。 */

export type TokenKind = 'com' | 'str' | 'num' | 'kw' | 'fn' | 'cls' | 'op';
export interface Token {
  start: number;
  end: number;
  kind: TokenKind;
}

const KEYWORDS = new Set(
  'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield True False None self'.split(' '),
);

const RULES: [TokenKind, RegExp][] = [
  ['com', /#[^\n]*/y],
  ['str', /[rbfu]{0,2}(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')/iy],
  ['num', /\b(?:\d[\d_]*\.?[\d_]*(?:e[+-]?\d+)?|\.\d+)\b/iy],
  ['op', /[+\-*/%=<>!&|^~@:]+/y],
  ['kw', /[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*/y],
];

export function tokenize(code: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  scan: while (i < code.length) {
    for (const [kind, rule] of RULES) {
      rule.lastIndex = i;
      const m = rule.exec(code);
      if (!m) continue;
      const end = i + m[0].length;
      if (kind !== 'kw') out.push({ start: i, end, kind });
      else if (KEYWORDS.has(m[0])) out.push({ start: i, end, kind: 'kw' });
      else if (/^\s*\(/.test(code.slice(end, end + 3))) out.push({ start: i, end, kind: /^[A-Z][a-z]/.test(m[0]) ? 'cls' : 'fn' });
      i = end;
      continue scan;
    }
    i++;
  }
  return out;
}
