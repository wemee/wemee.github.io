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
  /** 手上提著幾個紙袋（被攔下幾次） */
  bags?: number;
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
  /** 這一次殺價總共幾秒，畫面才知道何時算「快結束」 */
  haggleFull: number;
  /** 正被誰攔著；只有 caught（或最後一次攔下的 over）時有 */
  caughtBy: ClerkId | null;
  /** 限時特賣，沒有就是 null。kind：0 紅豆麵包、1 布丁、2 炸蝦、3 哈密瓜 */
  special: (Spot & { kind: number; left: number }) | null;
  /** 店員正在「回去顧攤」的時段 */
  resting: boolean;
}

/** 規則實際吐出來的畫面：多了計分板要的東西，畫面只認得 Frame 也行 */
export interface PlayFrame extends Frame {
  /** 第幾層，從 0 起算；三層走完再回到第一層，所以會一直往上加 */
  level: number;
  /** 錢包裡還有幾張百元鈔 */
  bills: number;
  /** 一共省下幾元 */
  score: number;
}

/**
 * 看穿之後的四招：
 * yield＝迎面走向堵前面的人，他讓開；shoo＝走近遠追近閃的人，他跑回攤位；
 * lure＝包另一頭的人被同事的位置帶去反方向；train＝兩個以上排成一串跟在後面三秒
 */
export type TrickId = 'yield' | 'shoo' | 'lure' | 'train';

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
  /** 使出一招了；clerks 是中招的人（train 會有兩個以上，從離你最近的排起） */
  | { type: 'trick'; id: TrickId; clerks: ClerkId[] }
  /** 殺價只剩最後兩秒 */
  | { type: 'hurry' }
  | { type: 'cleared' };

export interface Look {
  /** 看穿的程度 0～1，可以停在中間。0～0.75 是五排燈由左到右一排一排熄，最後那一段線才亮起來 */
  xray: number;
  /** 鏡頭推近：看哪一格、幾倍；null＝看全場 */
  focus: (Spot & { zoom: number }) | null;
  /** 看穿時只亮這幾個店員的線；null＝全部 */
  only: ClerkId[] | null;
  /** 這一格直接到位，不要過場（換場、跳時間用） */
  cut?: boolean;
}

/** 介面佔掉的四邊（CSS px） */
export interface Inset { top: number; right: number; bottom: number; left: number }

/** 瞄到畫面外面的店員：假人站不進來，介面照這個在邊緣內側貼一張指路的牌子 */
export interface Beyond { id: ClerkId; /** CSS px */ x: number; y: number; /** 往哪邊出去（弧度，0 往右、順時針） */ angle: number }

/** 畫面。拿到 Frame 就畫，不記得任何規則 */
export interface View {
  readonly canvas: HTMLCanvasElement;
  /** 字體與貼圖都好了；之前 draw 不會畫東西 */
  readonly ready: Promise<void>;
  /** 會同步烤光照，主執行緒停一下（桌機約 0.15 秒）。要在轉場蓋住畫面時才叫 */
  load(floor: Floor, scene: Scene): void;
  /** 位置畫 before→now 之間的 alpha；dt 是真實秒數，給動畫與特效。不在 now.clerks 裡的店員就不在場上 */
  draw(before: Frame, now: Frame, alpha: number, dt: number, look: Look): void;
  /** 一次性的特效；規則事件直接丟進來 */
  play(event: GameEvent): void;
  /** 格子（加離地高度，單位格）→ 舞台上的 CSS px，給對話泡泡定位 */
  project(x: number, y: number, height?: number): { x: number; y: number };
  /** 把迷宮留在這個範圍裡（CSS px），其他地方給介面 */
  frame(inset: Inset): void;
  /** 推近到剛好把這幾個人都放進 inset 以外的範圍，最多 most 倍；放不下就少推一點，推不了回 null。直接給 Look.focus */
  embrace(people: readonly Spot[], inset: Inset, most: number): Look['focus'];
  /** 上一次 draw 時，誰瞄到畫面外面去了 */
  readonly beyond: readonly Beyond[];
  /** 店員的大頭照（透明底 PNG data URL），給早會、收據用；畫過第一幀才拍得到，之前回空字串 */
  portrait(id: ClerkId): string;
  resize(): void;
  destroy(): void;
}
