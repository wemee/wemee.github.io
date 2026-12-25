/**
 * 561「法庭」的規矩：誰上台、出一題會拍到什麼、敲槌之後怎麼說。沒有 DOM。
 * 一題就是一趟散步：從 1 號家門出發，每一步把門牌乘 a（除以 n 取餘數），走 n − 1 步。質數一定回到家。
 */
import { question } from '@/lib/math/numbers/checks';
import { isPrime } from '@/lib/math/numbers/prime';

/** old：只拍最後有沒有回到家（費馬）。new：多一台攝影機，拍他怎麼進門（Miller–Rabin） */
export type Way = 'old' | 'new';

export interface Shot {
  a: bigint;
  n: bigint;
  way: Way;
  /** 拍到的幾張照片：走到第幾步、站在幾號。每張的步數是前一張的兩倍 */
  stops: { step: bigint; at: bigint }[];
  /** 前面還有照片，沒全放上來 */
  more: boolean;
  /** 從前門進來、本來就在家　／　走完不在家　／　翻窗進來 */
  end: 'home' | 'lost' | 'window';
}

/** 一次最多放幾張照片，再多手機放不下 */
const PHOTOS = 4;

export function shoot(a: bigint, n: bigint, way: Way): Shot {
  const { steps, fermat, leak } = question(a, n);
  const home = steps.indexOf(1n);
  const last = way === 'old' || home < 0 ? steps.length - 1 : home;
  const all = steps.slice(0, last + 1).map((at, i) => ({ at, step: (n - 1n) >> BigInt(steps.length - 1 - i) }));
  const keep = way === 'old' ? 1 : PHOTOS;
  return { a, n, way, stops: all.slice(-keep), more: way === 'new' && all.length > keep, end: !fermat ? 'lost' : way === 'new' && leak ? 'window' : 'home' };
}

const common = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a; };
/** 從翻窗的地方撬開：那個門牌減 1，和 n 的公因數一定不是 1 也不是 n */
export const pry = (s: Shot): bigint => common(s.stops.at(-2)!.at - 1n, s.n);

/** 假的撐過 k 題，機會最多幾分之一。題目要隨便抽的才算數 */
export const odds = (k: number): number => 4 ** k;

export interface Case { n: bigint; way: Way; big?: boolean }

/** 固定的五案。561 上來兩次，第二次多一台攝影機 */
export const DOCKET: readonly Case[] = [
  { n: 119n, way: 'old' },
  { n: 113n, way: 'old' },
  { n: 341n, way: 'old' },
  { n: 561n, way: 'old' },
  { n: 561n, way: 'new' },
];
/** 訪客剛好踩到 3、11、17 的倍數，561 沒騙到人，換這個上：四個現成的題目它都騙得過 */
export const STAND_IN = 29341n;
/** 現成的題目，每一案都一樣，不偷換 */
export const ASKS: readonly bigint[] = [2n, 5n, 7n, 10n];

type Roll = (below: number) => number;
const roll: Roll = (below) => Math.floor(Math.random() * below);
/** 24 位的亂數範圍：兩種都從這裡挑，光看長相分不出來 */
const LOW = 112_000_000_000;

/** 大案子：一半是質數，一半是最會騙新問法的那種合數 (2m + 1)(4m + 1)，m 是奇數，隨便抽一題剛好四分之一騙得過 */
export function bigOne(rng: Roll = roll): { n: bigint; factors: bigint[] } {
  const fake = rng(2) === 1;
  for (let m = BigInt(LOW + rng(LOW)) | 1n; ; m += 2n) {
    const p = 2n * m + 1n, q = 4n * m + 1n, near = p * q + 4n;
    if (fake) { if (isPrime(p) !== 'no' && isPrime(q) !== 'no') return { n: p * q, factors: [p, q] }; }
    else if (isPrime(near) !== 'no') return { n: near, factors: [near] };
  }
}

/** 2 到 n − 2 隨便一個 */
export const draw = (n: bigint, rng: Roll = roll): bigint => {
  let x = 0n;
  for (let i = 0; i < 6; i++) x = x * 1_000_000n + BigInt(rng(1_000_000));
  return 2n + (x % (n - 3n));
};

/** 太長的門牌只留尾巴 */
export const plate = (x: bigint): string => { const s = String(x); return s.length > 6 ? `…${s.slice(-4)}` : s; };

/* ------------------------------------------------ 旁邊的人說的話 */

export function opening({ n, way, big }: Case, index: number): string {
  if (big) return '大的來了，24 位。題目隨便抽，抽到你敢判為止。';
  if (n === 561n) return way === 'new' ? `又是 561。這次多一台攝影機拍他進門，質數只走前門 ${n - 1n}。` : '561 上台，看起來很老實。';
  if (n === STAND_IN && way === 'old') return `換一個更會裝的，${n}。`;
  if (n === 341n && way === 'old') return '341 上台，一直在拉大衣。挑個數字考他。';
  if (index === 0) return `${n} 說自己是質數。挑個數字考他。`;
  return way === 'new' ? `${n} 上台。質數走完會回到 1 號家，而且只走前門 ${plate(n - 1n)}。` : `${n} 上台，挑個數字考他。`;
}

/** 一題演完之後說的。k 是大案子連續過了幾題；again：同一個人前面已經過了別題 */
export function report(s: Shot, k = 0, again = false): string {
  if (s.end === 'lost') return `質數走完一定回到 1 號家。他停在 ${plate(s.stops.at(-1)!.at)} 號，露餡了。`;
  if (s.end === 'window') return `他從 ${plate(s.stops.at(-2)!.at)} 號翻窗回家！質數只走前門 ${plate(s.n - 1n)}，露餡了。`;
  if (k) return `過了。假的要撐過 ${k} 題，機會最多 1/${odds(k).toLocaleString('en-US')}。再抽，還是判？`;
  if (again && s.n !== 561n) return '又過了。';
  if (again && s.way === 'old') return '又回到 1 號家。題題都過，要放人嗎？';
  if (s.way === 'old') return `走了 ${s.n - 1n} 步，回到 1 號家。過了，只是還沒抓到。`;
  if (s.n === 561n) return '兩台攝影機都沒抓到。558 題裡他只騙得過 8 題，被你挑到了。所以電腦會多問幾題。';
  return s.stops.length < 2 ? '第一張照片他就在家了。過了，只是還沒抓到。' : '他乖乖從前門回家。過了，只是還沒抓到。';
}

export interface Trial extends Case {
  /** 大衣底下的人，重複的重複列。只有一個就是質數 */
  factors: readonly bigint[];
  shots: readonly Shot[];
}

const HEADS = ['', '一', '兩', '三', '四', '五', '六', '七', '八', '九', '十'];
const heads = (k: number): string => `${HEADS[k] ?? ` ${k} `}個人`;

/** 大衣掉下來時說的。guilty：你判他是冒牌貨 */
export function verdict({ n, way, big, factors, shots }: Trial, guilty: boolean): string {
  const caught = shots.find((s) => s.end !== 'home'), asked = shots.length;
  if (factors.length === 1) {
    if (guilty) return `冤枉啊。大衣裡就他一個人，${big ? '他' : `${n} `}真的是質數。`;
    if (big) return asked ? `燈亮了，真的是質數。你問 ${asked} 題${asked < 20 ? '就敢判，電腦會問幾十題' : '才判，跟電腦一樣小心'}。` : '燈亮了，真的是質數。可是你一題都沒問，膽子很大。';
    return `燈亮了，大衣裡就他一個人。${n} 真的是質數。`;
  }
  const list = factors.join(' × ');
  const who = big || list.length > 24 ? heads(factors.length) : `${heads(factors.length)}：${list}`;
  if (!guilty) {
    if (caught) return `他明明露餡了，你還放他走。大衣裡是${who}。`;
    if (big) return asked ? `被騙了，大衣裡是${who}。撐過 ${asked} 題的機會最多 1/${odds(asked).toLocaleString('en-US')}，給你碰上了。` : `一題都沒問就放人？大衣裡是${who}。`;
    if (!asked) return `一題都沒問就放人？大衣裡是${who}。`;
    if (n === 561n && way === 'old') return `被騙了！大衣裡是${who}。你問的每一題，他都答得跟質數一樣。`;
    const better = ASKS.find((a) => a < n - 1n && shoot(a, n, way).end !== 'home');
    return better ? `被騙了，大衣裡是${who}。拿 ${better} 考他，馬上露餡。` : `被騙了，大衣裡是${who}。`;
  }
  if (!caught) return `猜對了，大衣裡是${who}。可是你沒有證據，下次別這樣判。`;
  if (caught.end === 'window' && !big && list.length <= 24) return `${caught.stops.at(-2)!.at} − 1 和 ${n} 的公因數是 ${pry(caught)}，從這裡一撬就散：${list}。`;
  if (n === 561n && way === 'old') return `運氣真好，${caught.a} 剛好踩到他的面具。大衣裡是${who}。`;
  return `抓到了，大衣裡是${who}。`;
}
