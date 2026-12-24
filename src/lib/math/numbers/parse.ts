/**
 * 把人打的、貼的東西讀成整數。
 *   '1920×1080'、'12, 18、30'、'16:9'、從試算表貼來的一整欄 → 好幾個
 *   '1,920'（整段只有這樣）→ 1920；'2^67-1' → 算出來
 */
export interface Read {
  numbers: bigint[];
  /** 看不懂的部分，原樣 */
  bad: string[];
  /** '120,180' 可能是十二萬，也可能是兩個數。先當成一個，這裡放「另一種讀法」 */
  other?: bigint[];
}

/** 算出來超過這麼多位就不收：BigInt 還算得動，但是紙上寫不下 */
export const MAX_DIGITS = 2000;

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const THOUSANDS = /^-?\d{1,3}(,\d{3})+$/;
/** x 和 * 夾在數字中間當乘號看，也就是「這兩個數」 */
const BREAK = /[\s,、;:|/×✕xX*~·&]+|[及和與跟、]+/;

/** 全形轉半形、上標轉成 ^、各種減號統一 */
function clean(text: string): string {
  return text
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (s) => `^${[...s].map((c) => SUPER.indexOf(c)).join('')}`)
    .normalize('NFKC')
    .replace(/[−–—]/g, '-')
    .replace(/\*\*/g, '^')
    .replace(/_/g, '')
    .replace(/\s*\^\s*/g, '^')
    // '2^67 - 1' 是一個數；'12 -18' 是兩個
    .replace(/(\^\d+)\s*([+-])\s*(\d+)/g, '$1$2$3')
    .trim();
}

function one(token: string): bigint | null {
  const m = /^\+?(-?\d+)(?:\^(\d+)([+-]\d+)?)?$/.exec(token);
  if (!m || m[1].length > MAX_DIGITS) return null;
  const base = BigInt(m[1]);
  if (!m[2]) return base;
  if (m[2].length > 6 || m[1].length * Number(m[2]) > MAX_DIGITS * 4) return null;
  const value = base ** BigInt(m[2]) + BigInt(m[3] ?? 0);
  return String(value).length > MAX_DIGITS ? null : value;
}

export function readNumbers(text: string): Read {
  const tidy = clean(text);
  if (!tidy) return { numbers: [], bad: [] };
  if (THOUSANDS.test(tidy)) return { numbers: [BigInt(tidy.replace(/,/g, ''))], bad: [], other: tidy.split(',').map(BigInt) };
  let tokens = tidy.split(/[\s、;:|/×✕xX*~·&及和與跟]+/).filter(Boolean);
  // '1,920 × 1,080'：每一段都剛好是三位一撇，而且已經有別的東西隔開，那一撇就不是分隔
  const commas = tokens.filter((t) => t.includes(','));
  if (tokens.length > 1 && commas.length && commas.every((t) => THOUSANDS.test(t))) tokens = tokens.map((t) => t.replace(/,/g, ''));
  else tokens = tidy.split(BREAK).filter(Boolean);
  const read: Read = { numbers: [], bad: [] };
  for (const token of tokens) {
    const n = one(token);
    if (n === null) read.bad.push(token);
    else read.numbers.push(n);
  }
  return read;
}

/** 正在打字的那一格是不是打完了：最後是空白、逗號、乘號 */
export const wantsNext = (text: string): boolean => /\S/.test(text) && /[\s,、;×✕xX*]$/.test(text.normalize('NFKC'));

const UP = [...SUPER];
const sup = (n: number) => String(n).split('').map((d) => UP[Number(d)]).join('');

/** 2³ × 3² × 5 */
export const product = (factors: readonly { prime: bigint; power: number }[]): string =>
  factors.map((f) => `${f.prime}${f.power > 1 ? sup(f.power) : ''}`).join(' × ');
