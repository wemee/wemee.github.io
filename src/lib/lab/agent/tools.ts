/**
 * AI Agent 那一軌的小工具。跟 notebook 裡同名的函式做一樣的事，而且真的在訪客的瀏覽器裡跑：
 * 模型說的話是錄好的，這幾支不是。
 */

/** 從模型吐的字裡抓出工具名和參數。Python 的 \w 認得中文字，JS 的不認得，所以寫成 \p{L} */
export function parseAction(text: string): { name: string | null; args: Record<string, unknown> } {
  const name = /Action:\s*([A-Za-z_][\p{L}\p{N}_]*)/u.exec(text)?.[1] ?? null;
  if (!name) return { name: null, args: {} };
  const raw = /Action Input:\s*(\{.*\})/s.exec(text)?.[1];
  try {
    return { name, args: raw ? JSON.parse(raw) : {} };
  } catch {
    return { name, args: {} };
  }
}

/** 只留到第一個動作為止。後面的都是模型自己接著編的 */
export const oneStep = (text: string) => /^[\s\S]*?Action:[^\n]*(?:\s*Action Input:[^\n]*)?/.exec(text)?.[0] ?? text;

/** 台北現在時間，格式跟 strftime("%Y-%m-%d %H:%M:%S") 一樣 */
export const taipeiTime = (ms = Date.now()) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');

/** Python 的整數沒有上限、除法一定變小數，所以兩種數字分開算 */
type Num = bigint | number;
const pyStr = (v: Num): string => {
  if (typeof v === 'bigint') return String(v);
  if (Number.isInteger(v) && Math.abs(v) < 1e16) return `${v}.0`;
  // 位數很多或很小時 Python 比較早換成科學記號，而且指數至少寫兩位：3.3e-07
  const s = Math.abs(v) >= 1e16 || (v !== 0 && Math.abs(v) < 1e-4) ? v.toExponential() : String(v);
  return s.replace(/e([+-])(\d)$/, 'e$10$2');
};

/** notebook 的 calculator：先擋掉奇怪的字，再照 Python 的規則算。算錯時回傳錯誤訊息，不會丟例外 */
export function calculator(expression: string): string {
  if (!/^[0-9+\-*/(). %]+$/.test(expression)) return '錯誤：只接受數字與 + - * / ( ) . %';
  const tokens = expression.match(/\d+\.?\d*|\.\d+|\*\*|\/\/|[+\-*/%()]/g) ?? [];
  let at = 0;
  const take = (...ops: string[]) => (ops.includes(tokens[at]) ? tokens[at++] : null);
  const both = (a: Num, b: Num, whole: (x: bigint, y: bigint) => bigint, real: (x: number, y: number) => number): Num =>
    typeof a === 'bigint' && typeof b === 'bigint' ? whole(a, b) : real(Number(a), Number(b));
  const floor = (a: Num, b: Num): Num => {
    if (!Number(b)) throw new Error('division by zero');
    return both(a, b, (x, y) => (x - (((x % y) + y) % y)) / y, (x, y) => Math.floor(x / y));
  };
  const sum = (): Num => {
    let v = term();
    for (let op; (op = take('+', '-')); ) {
      const r = term();
      v = op === '+' ? both(v, r, (x, y) => x + y, (x, y) => x + y) : both(v, r, (x, y) => x - y, (x, y) => x - y);
    }
    return v;
  };
  const term = (): Num => {
    let v = unary();
    for (let op; (op = take('*', '/', '//', '%')); ) {
      const r = unary();
      if (op !== '*' && !Number(r)) throw new Error('division by zero');
      if (op === '*') v = both(v, r, (x, y) => x * y, (x, y) => x * y);
      else if (op === '/') v = Number(v) / Number(r);
      else if (op === '//') v = floor(v, r);
      else v = both(v, r, (x, y) => ((x % y) + y) % y, (x, y) => ((x % y) + y) % y);
    }
    return v;
  };
  const unary = (): Num => {
    const op = take('+', '-');
    if (!op) return power();
    const v = unary();
    return op === '-' ? -v : v;
  };
  const power = (): Num => {
    const base = atom();
    if (!take('**')) return base;
    const e = unary();
    return both(base, e, (x, y) => (y < 0n ? (Number(x) ** Number(y) as never) : x ** y), (x, y) => x ** y);
  };
  const atom = (): Num => {
    if (take('(')) {
      const v = sum();
      if (!take(')')) throw new Error('invalid syntax');
      return v;
    }
    const t = tokens[at++];
    if (!t || !/[\d.]/.test(t)) throw new Error('invalid syntax');
    return t.includes('.') ? Number(t) : BigInt(t);
  };
  try {
    const v = sum();
    if (at < tokens.length) throw new Error('invalid syntax');
    return pyStr(v);
  } catch (e) {
    return `錯誤：${(e as Error).message}`;
  }
}

/** len() 數的是碼位，表情符號也算一個 */
export const wordCount = (text: string) => `${[...text].length} 個字元`;

/** notebook 第 04 課的 route：找到工具就跑，出錯就把錯誤訊息當成結果交回去。訊息跟 Python 一樣 */
export function route(name: string, args: Record<string, unknown>): string {
  const tools: Record<string, [string | null, (v: string) => string]> = {
    get_current_time: [null, () => taipeiTime()],
    calculator: ['expression', calculator],
    word_count: ['text', wordCount],
  };
  const tool = tools[name];
  if (!tool) return `沒有名為 ${name} 的工具。可用的是：${Object.keys(tools).join(', ')}`;
  const [want, run] = tool;
  const extra = Object.keys(args).find((k) => k !== want);
  if (extra) return `參數錯誤：${name}() got an unexpected keyword argument '${extra}'`;
  if (want && !(want in args)) return `參數錯誤：${name}() missing 1 required positional argument: '${want}'`;
  return run(want ? String(args[want]) : '');
}

/** 一句話裡最後一個數字。「4 × 3 = 12」是 12 */
export function lastNumber(said: string): number | null {
  const all = said.match(/-?\d[\d,]*(?:\.\d+)?/g);
  return all ? Number(all.at(-1)!.replace(/,/g, '')) : null;
}

/** 一句話裡講的是幾點。講不出來回傳 null；沒說上午下午的「10點」就當它說 24 小時制 */
export function readTime(said: string): { h: number; m: number } | null {
  const t = said.replace(/(\d)\s*(?:時|點|點鐘)\s*(\d{1,2})\s*分?/g, '$1:$2 ').replace(/(\d{1,2})\s*[點時]/g, '$1:00');
  const hit = /(上午|早上|凌晨|下午|晚上|傍晚|中午)?\s*(\d{1,2})\s*[:：]\s*(\d{1,2})/.exec(t);
  if (!hit) return null;
  let h = Number(hit[2]);
  const m = Number(hit[3]);
  if (/下午|晚上|傍晚/.test(hit[1] ?? '') && h < 12) h += 12;
  if (/PM/i.test(said) && h < 12) h += 12;
  if (/晚上|凌晨/.test(hit[1] ?? '') && h === 12) h = 0;
  return h < 24 && m < 60 ? { h, m } : null;
}

/** 鐘給對了，它還是唸錯。只講到幾點、沒講幾分的，不算錯 */
export function misread(said: string, clock: string): boolean {
  const at = readTime(said);
  if (!at) return false;
  const [h, m] = clock.slice(11).split(':').map(Number);
  return at.h !== h || (at.m !== m && !/點(?!\d)/.test(said));
}
