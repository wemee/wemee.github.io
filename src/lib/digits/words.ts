/** 黑板上和數字嘴裡說的話。粉筆字型只下載這裡用得到的字，所以粉筆寫的都要放進 CHALK_TEXT */
import { STROKE_WIDTH, thickness, type Crop, type Stroke } from './ink';

/** 由大到小排好的數字 */
export const rank = (odds: ArrayLike<number>): number[] =>
  Array.from(odds, (_, i) => i).sort((a, b) => odds[b] - odds[a]);

export const percent = (p: number) => `${p >= 0.995 ? (p >= 0.9995 ? 100 : 99) : Math.round(p * 100)}%`;

/** 最有把握的那個怎麼喊。越沒把握越心虛，但一定會喊 */
export function shout(odds: ArrayLike<number>): string {
  const [a, b] = rank(odds);
  const p = odds[a];
  if (p >= 0.98) return `${a}！一定是 ${a}！`;
  if (p >= 0.85) return `是 ${a}。`;
  if (p >= 0.6) return `${a} 吧。`;
  if (p >= 0.4) return `${a}……還是 ${b}？`;
  return `好啦，${a}。`;
}

const cells = (n: number) => (n < 9.95 ? n.toFixed(1) : String(Math.round(n)));

/** 它為什麼會看成這樣。只講看得見的事：縮放把你的字怎麼了 */
export function why(crop: Crop | null, strokes: Stroke[], odds: ArrayLike<number> | null): string {
  if (!crop || !odds) return '你寫的字會先縮成這麼小，它才看得到。';
  const thick = thickness(crop);
  if (crop.ink.w <= STROKE_WIDTH + 2 && crop.ink.h <= STROKE_WIDTH + 2) return '一個點，放大就變成一團。';
  if (strays(strokes, crop)) return '旁邊那一點也算進去，為了塞下它，整個字縮小了。';
  if (crop.ink.w > crop.ink.h * 1.5) return '寫太寬，為了塞進去，整個字縮小了。';
  if (thick >= 2.6) return `寫得小，它會先放大，線變成 ${cells(thick)} 格粗，洞都糊掉了。`;
  if (thick <= 1.25) return `寫得大，縮下去線只剩 ${cells(thick)} 格，快看不見了。`;
  if (odds[rank(odds)[0]] < 0.5) return '沒有一個過半。它不能說「不知道」，只好挑一個。';
  return `線有 ${cells(thick)} 格粗。筆順、你是誰，它都不知道。`;
}

/** 有沒有一筆離大家很遠、又很小（故意點在角落那種） */
function strays(strokes: Stroke[], crop: Crop): boolean {
  if (strokes.length < 2) return false;
  const boxes = strokes.map((s) => {
    const xs = s.filter((_, i) => i % 2 === 0);
    const ys = s.filter((_, i) => i % 2 === 1);
    return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
  });
  const area = (list: typeof boxes) => {
    const w = Math.max(...list.map((b) => b.r)) - Math.min(...list.map((b) => b.l));
    const h = Math.max(...list.map((b) => b.b)) - Math.min(...list.map((b) => b.t));
    return Math.max(w, h);
  };
  const whole = area(boxes);
  return whole < crop.size && boxes.some((b, i) => Math.max(b.r - b.l, b.b - b.t) < whole * 0.2 && area(boxes.filter((_, j) => j !== i)) < whole * 0.72);
}

export const LINES = {
  loading: '模型還在路上，414 KB。',
  broken: '模型載不下來。重新整理再試一次。',
  first: '它認得這個 4。',
  flipped: '補一撇，它就改口了。',
  heart: '你畫愛心，它也會喊一個數字。',
  never: '它只有十個答案，沒有「不知道」。',
  slash: '工程師寫 0，中間會劃一槓。',
  yours: '換你',
  empty: '寫在中間。它們會盯著。',
  small: '寫大一點，它們看不清楚。',
  blank: '這張找不到字。白紙黑字，拍近一點。',
  cantOpen: '這張打不開，換一張。',
  all: '十個都騙到了。',
  sight: '它看到的',
  sightNote: '28×28 格，就這樣',
  book: '它的錯題本',
  poster: '存成一張圖',
  claim: '這明明是',
  mine: '那是我！',
  here: '補這裡！',
  start: '先補這裡',
} as const;

export const ask = (n: number, all: boolean) => (all ? [`再寫一個 ${n}，`, '要它更肯定。'] : [`寫一個 ${n}，`, '讓它認錯。']);
export const knew = (n: number) => `它認得這個 ${n}。`;
export const fell = (said: number, n: number) => `它說 ${said}。可是你寫的是 ${n} 吧？`;
export const bribe = (n: number, sure: number, flips: boolean) =>
  flips ? `照著補，它會改口說 ${n}，${percent(sure)}。` : `照著補，${n} 會多一點把握，到 ${percent(sure)}。`;
export const hopeless = (n: number) => `${n} 自己也覺得沒希望。`;
export const copied = (n: number) => `照片抄過來了。不是 ${n}？到錯題本點對的那格。`;
export const caught = (said: number, sure: number) => `收進錯題本：它說 ${said}，${percent(sure)}。`;
export const better = (before: number, now: number) => `上次 ${percent(before)}，這次 ${percent(now)}，錯得更肯定了。`;
/** 存圖上面喊錯的那個，底下補一句 */
export const truth = (sure: number, n: number) => `${percent(sure)}。其實是 ${n}。`;
export const same = (before: number) => `上次它有 ${percent(before)}，那次比較丟臉，留著。`;

const samples = [ask(0, false), ask(0, true), knew(0), fell(0, 0), bribe(0, 0.5, true), bribe(0, 0.5, false), hopeless(0), caught(0, 1), copied(0), better(0, 1), same(0)].flat();
/** 數字嘴裡喊的，用粗黑體 */
export const SHOUT_TEXT = [...new Set(`0123456789%！。，？……一定是吧還好啦其實${LINES.mine}${LINES.here}${LINES.start}`)].join('');
/** why() 會說的每一句 */
const reasons = '你寫的字會先縮成這麼小，它才看得到。一個點，放大就變成一團。旁邊那一點也算進去，為了塞下它，整個字縮小了。寫太寬，為了塞進去，整個字縮小了。寫得小，它會先放大，線變成格粗，洞都糊掉了。寫得大，縮下去線只剩格，快看不見了。沒有一個過半。它不能說「不知道」，只好挑一個。線有格粗。筆順、你是誰，它都不知道。我寫它說';
export const CHALK_TEXT = [...new Set([...Object.values(LINES), ...samples, reasons, '0123456789.%×，。！？'].join(''))].join('');
