/**
 * 一格會動的程式碼（LiveCell）的定義。怎麼寫、有哪些零件見 src/components/lab/README.md。
 * 這個檔案在伺服器端也會被載入，所以 run 以外的地方不可以碰 DOM。
 */
import type { Params, Values } from './params';
import type { Out } from './out';

/** 示範拖曳的一步：把 set 慢慢變成 to，停 hold 毫秒 */
export interface DemoStep<P extends Params> {
  set: keyof P & string;
  to: Values<P>[keyof P];
  /** 花多久拖過去，預設 1100 */
  ms?: number;
  hold?: number;
}

export interface CellDef<P extends Params = Params> {
  /** 這堂課的問題，一句人話。第一屏最大的字，14 個字以內手機上就只佔一行 */
  ask: string;
  /** 還沒發現什麼之前，程式碼下面那一行放這個：請人做第一個動作。`反引號` 會變成程式碼的字 */
  invite: string;
  /** 十二行以內，要是 notebook 裡真有的行。可以動的地方寫成 [[名字]] */
  code: string;
  params: P;
  /**
   * Out。掛上去時叫一次，在裡面把畫面搭好；回傳的函式會在每次值改變時被叫。
   * changed 是跟上一次比，值變了的名字；剛掛上那次是全部。
   * 要算很久就回傳 Promise，超過 100ms 提示字元會變成 In [*]。
   */
  run(out: Out<P>): (values: Values<P>, changed: (keyof P & string)[]) => unknown;
  /** 沒人碰的時候自己示範的動作；不給就把第一個數字輕輕拖一下。給 [] 就不示範 */
  demo?: DemoStep<P>[];
  /** Out 底下的小字：凡是簡化、預先算好、預先錄好的都要老實寫 */
  note?: string;
  /** 這堂課留下的問題，會變成通往下一課的那一句 */
  leaves?: string;
  /** Out 在桌機上大概多高（px），用來先把位置留好，縮圖也照這個比例切。預設 340 */
  height?: number;
}

export const defineCell = <P extends Params>(def: CellDef<P>): CellDef<P> => def;

/** Python 的錯誤。在 run 回傳的函式裡丟，Out 會印出 traceback。at 是出錯那行裡的一段字，say 是那句人話 */
export class PyError extends Error {
  constructor(
    readonly type: string,
    message: string,
    readonly at: string,
    readonly say: string | null = null,
  ) {
    super(message);
  }
}
