/**
 * 《我看看就好》的共同語言：規則、畫面、流程三邊都只透過這裡的型別說話。
 * 座標一律是格子（x 往右、y 往下，整數＝格子正中央）；一步固定 1/60 秒。
 */

/** 0 上、1 左、2 下、3 右。數字就是店員在岔路平手時的優先順序（和 1980 年的規則一樣） */
export type Dir = 0 | 1 | 2 | 3;
export const STEP: readonly { x: number; y: number }[] = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }];

/** 肉乾姐（紅）、麻糬妹（粉）、鮮乳哥（藍）、柳丁弟（橘） */
export type ClerkId = 'jerky' | 'mochi' | 'milk' | 'orange';
/** 口令：盯著他、堵前面、包另一頭、遠追近閃 */
export type Order = 'chase' | 'ahead' | 'flank' | 'shy';

/** counter＝還在服務台、leaving＝走出來、work＝照口令、stall＝回自己的攤位、scared＝被殺價嚇到、ask＝「我去問店長」跑回服務台 */
export type Mood = 'counter' | 'leaving' | 'work' | 'stall' | 'scared' | 'ask';

export interface Spot { x: number; y: number }

export interface Clerk extends Spot {
  id: ClerkId;
  order: Order;
  mood: Mood;
  dir: Dir;
  /** 現在瞄準的那一格，可能在牆裡或地圖外（那就是牠笨的地方，照實畫） */
  target: Spot;
  /** 包另一頭用：從誰身上拉線、線的中點在哪；其他口令是 null */
  via: { from: Spot; mid: Spot } | null;
  /** 照這條規則接下來會走的格子，最多 12 格，看穿時畫在地上 */
  path: Spot[];
}

export interface Shopper extends Spot {
  dir: Dir;
  moving: boolean;
  /** 剛吃到東西，正在嚼（0～1，1＝剛咬下） */
  chew: number;
  /** 0～1，這一層吃了多少，越吃越圓 */
  full: number;
}

export type Scene = 'day' | 'sale' | 'closing';
export type Phase = 'ready' | 'play' | 'caught' | 'cleared' | 'over';

/** 一張地圖。rows：# 櫥櫃、. 試吃、o 折價券、T 電梯（左右相通）、S 客人起點、- 服務台的門、H 服務台裡面、空白＝走道沒東西 */
export interface Floor {
  id: string;
  rows: readonly string[];
  /** 四個攤位各在哪個角落（店員回去顧攤時瞄準的格子） */
  stalls: Record<ClerkId, Spot>;
}

/** 畫面需要知道的一切；純資料，可以存起來回放 */
export interface Frame {
  tick: number;
  phase: Phase;
  scene: Scene;
  /** 每格剩什麼：0 沒有、1 試吃、2 折價券；索引 y * 寬 + x */
  food: Uint8Array;
  left: number;
  total: number;
  shopper: Shopper;
  clerks: Clerk[];
  /** 殺價還剩幾秒，0＝沒有 */
  haggle: number;
  /** 限時特賣，沒有就是 null */
  special: (Spot & { kind: number; left: number }) | null;
  /** 店員正在「回去顧攤」的時段 */
  resting: boolean;
}

export type GameEvent =
  | { type: 'eat'; at: Spot }
  | { type: 'coupon'; at: Spot }
  /** 殺價成功：第幾個（1～4），他去問店長了 */
  | { type: 'deal'; at: Spot; clerk: ClerkId; count: number }
  /** 被攔下來，只好買一份 */
  | { type: 'caught'; at: Spot; clerk: ClerkId }
  | { type: 'special'; at: Spot; kind: number; points: number }
  | { type: 'special-out'; at: Spot; kind: number }
  /** 全體一起掉頭（顧攤與出動交替、殺價開始） */
  | { type: 'turn'; to: 'work' | 'stall' | 'scared' }
  /** 瞄準規則害他走錯：因為瞄的不是你本人，這個岔路他選了離你比較遠的一邊 */
  | { type: 'fooled'; clerk: ClerkId; at: Spot }
  | { type: 'cleared' };

export interface Look {
  /** 看穿的程度 0～1，可以停在中間 */
  xray: number;
  /** 鏡頭推近：看哪一格、幾倍；null＝看全場 */
  focus: (Spot & { zoom: number }) | null;
  /** 看穿時只亮這幾個店員的線；null＝全部 */
  only: ClerkId[] | null;
}

/** 畫面。拿到 Frame 就畫，不記得任何規則 */
export interface View {
  readonly canvas: HTMLCanvasElement;
  load(floor: Floor, scene: Scene): void;
  /** 位置畫 before→now 之間的 alpha；dt 是真實秒數，給動畫與特效 */
  draw(before: Frame, now: Frame, alpha: number, dt: number, look: Look): void;
  /** 一次性的特效；規則事件直接丟進來 */
  play(event: GameEvent): void;
  /** 格子（加離地高度，單位格）→ 舞台上的 CSS px，給對話泡泡定位 */
  project(x: number, y: number, height?: number): { x: number; y: number };
  /** 把迷宮留在這個範圍裡（CSS px），其他地方給介面 */
  frame(inset: { top: number; right: number; bottom: number; left: number }): void;
  resize(): void;
  destroy(): void;
}
