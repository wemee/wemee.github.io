/**
 * 程式碼裡「可以動的地方」。每種都是一個純物件，畫面在 render.ts，操作在 mount.ts。
 *   num    拖的數字        num(16, { min: 4, max: 256 })、num(16, { values: [4, 8, 16] })
 *   flag   點的 True/False  flag(true)
 *   pick   選的字          pick('plot', ['plot', 'scatter'])
 *   text   打的字串        text('sin(x)', { max: 16 })
 *   snip   可以拿掉的一段   snip(true)，那段程式碼寫在標記裡：[[scale|* head_size ** -0.5]]
 *   call   可以按的一段     call()，值是按過幾次：[[step|loss.backward()]]
 * 每一種都要有 label，那是螢幕報讀器唸的名字。
 */

/** all 是這一格目前所有的值：有時候要印的字跟別的參數有關 */
type Show<V> = (value: V, all: Record<string, any>) => string;

interface Base<V> {
  value: V;
  label: string;
}

export interface NumParam extends Base<number> {
  kind: 'num';
  /** 由小到大的刻度。拖曳、鍵盤、點一下都只認「第幾格」，所以對數或跳著走的值不用特別處理 */
  stops: number[];
  show: Show<number>;
}
export interface FlagParam extends Base<boolean> {
  kind: 'flag';
}
export interface PickParam<O extends string = string> extends Base<O> {
  kind: 'pick';
  options: readonly O[];
  show: Show<O>;
}
export interface TextParam extends Base<string> {
  kind: 'text';
  max: number;
}
export interface SnipParam extends Base<boolean> {
  kind: 'snip';
}
export interface CallParam extends Base<number> {
  kind: 'call';
}

export type Param = NumParam | FlagParam | PickParam<any> | TextParam | SnipParam | CallParam;
export type Params = Record<string, Param>;
export type Values<P extends Params> = { [K in keyof P]: P[K]['value'] };

type NumRange = { min: number; max: number; step?: number } | { values: number[] };
type NumOptions = NumRange & {
  label: string;
  /** 固定印幾位小數；不給就跟著 step 走 */
  digits?: number;
  show?: Show<number>;
};

const decimals = (n: number) => (String(n).split('.')[1] ?? '').length;

export function num(value: number, options: NumOptions): NumParam {
  let stops: number[];
  let digits = options.digits;
  if ('values' in options) {
    stops = [...options.values].sort((a, b) => a - b);
    digits ??= Math.max(...stops.map(decimals));
  } else {
    const { min, max, step = 1 } = options;
    digits ??= Math.max(decimals(step), decimals(min));
    const n = Math.round((max - min) / step);
    // 用乘的再修整，不要一路加上去，不然 0.1 加十次不會是 1
    stops = Array.from({ length: n + 1 }, (_, i) => Number((min + i * step).toFixed(10)));
  }
  if (!stops.includes(value)) throw new Error(`num：預設值 ${value} 不在刻度上（${stops[0]}～${stops.at(-1)}）`);
  const d = digits;
  return { kind: 'num', value, label: options.label, stops, show: options.show ?? ((v) => v.toFixed(d)) };
}

export const flag = (value: boolean, options: { label: string }): FlagParam => ({ kind: 'flag', value, ...options });

export function pick<const O extends string>(
  value: NoInfer<O>,
  options: readonly O[],
  rest: { label: string; show?: Show<O> },
): PickParam<O> {
  if (!options.includes(value)) throw new Error(`pick：預設值 ${value} 不在選項裡`);
  return { kind: 'pick', value, options, label: rest.label, show: rest.show ?? ((v) => v) };
}

export const text = (value: string, options: { label: string; max?: number }): TextParam => ({
  kind: 'text',
  value,
  max: 24,
  ...options,
});

export const snip = (value: boolean, options: { label: string }): SnipParam => ({ kind: 'snip', value, ...options });

export const call = (options: { label: string }): CallParam => ({ kind: 'call', value: 0, ...options });

export const defaults = <P extends Params>(params: P): Values<P> =>
  Object.fromEntries(Object.entries(params).map(([k, p]) => [k, p.value])) as Values<P>;

/** 這個參數現在在程式碼裡長什麼樣子（snip、call 的字寫在標記裡，不歸這裡管） */
export function shown(p: Param, value: any, all: Record<string, any>): string {
  switch (p.kind) {
    case 'num':
    case 'pick':
      return p.show(value as never, all);
    case 'flag':
      return value ? 'True' : 'False';
    case 'text':
      return value;
    default:
      return '';
  }
}

/** 把亂七八糟的值收成合法的值：超出範圍的夾回來，落在刻度中間的吸過去 */
export function settle(p: Param, value: any): any {
  switch (p.kind) {
    case 'num':
      return p.stops[stopOf(p, Number(value))];
    case 'pick':
      return p.options.includes(value) ? value : p.value;
    case 'text':
      return [...String(value).replace(/[\n"\\]/g, '')].slice(0, p.max).join('');
    case 'call':
      return Math.max(0, Math.round(Number(value) || 0));
    default:
      return Boolean(value);
  }
}

/** 離這個值最近的是第幾格 */
export function stopOf(p: NumParam, value: number): number {
  let best = 0;
  for (let i = 1; i < p.stops.length; i++) {
    if (Math.abs(p.stops[i] - value) < Math.abs(p.stops[best] - value)) best = i;
  }
  return best;
}
