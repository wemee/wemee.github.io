export interface Point {
  x: number;
  y: number;
}
export interface Disc extends Point {
  r: number;
}

export type ItemKind = 'soy' | 'zapper' | 'salt' | 'chili' | 'sugar' | 'fan';
export type AntKind = 'worker' | 'fire' | 'soldier' | 'roach';
export type GuestKind = 'hand' | 'roach' | 'gecko';
export type RecipeId = 'conduct' | 'sizzle' | 'pickle' | 'trap' | 'hotpot' | 'bellows';
export type Cause = 'zap' | 'salt' | 'burn' | 'slam' | 'gecko';

export interface Item extends Point {
  id: number;
  kind: ItemKind;
  /** 0、1、2 */
  level: number;
  /** 到下一次動作還要幾秒（電蚊拍是充電，方糖沒用到） */
  cool: number;
  /** 剛擺好、剛搬動、被蟑螂撞倒：這個時間之前不動作 */
  offUntil: number;
  /** 被撞倒的（畫面要躺平） */
  toppled: boolean;
  spent: number;
  /** 電風扇吹的方向，永遠背對蛋糕 */
  angle: number;
  /** 方糖還剩幾口 */
  bites: number;
  /** 電蚊拍、電風扇可以出手之後，第一隻走進範圍的時間 */
  eager: number;
}

/** in 往蛋糕、bite 正在咬、out 扛著走、lured 往方糖、nibble 吃方糖、fetch 撿掉在桌上的屑 */
export type AntState = 'in' | 'bite' | 'out' | 'lured' | 'nibble' | 'fetch';

export interface Ant extends Point {
  id: number;
  kind: AntKind;
  /** 上一步的位置，畫面插值用 */
  px: number;
  py: number;
  /** 頭的方向 */
  a: number;
  gate: number;
  state: AntState;
  hp: number;
  max: number;
  /** 被風吹的速度 */
  vx: number;
  vy: number;
  /** 沾到醬油，到這個時間才乾 */
  wetUntil: number;
  /** 正踩在第幾號醬油裡，0 是沒有 */
  puddle: number;
  burnUntil: number;
  burnDps: number;
  /** 誰弄的：被哪一灘醬油沾濕、被哪一堆辣椒點著、火被哪一台電風扇吹旺（0 是沒有） */
  wetBy: number;
  litBy: number;
  fannedBy: number;
  /** 正在咬、正在吃的倒數 */
  timer: number;
  /** 目標：蛋糕第幾塊、方糖 id、蛋糕屑 id，看 state */
  target: number;
  /** 吃過方糖，到這個時間之前不再上當 */
  fedUntil: number;
  carry: number[];
  /** 走過的距離，畫腳步用 */
  walked: number;
  /** 蟑螂：飛起來了 */
  flying: boolean;
  /** 被吹下桌過一次，學乖了 */
  helmet: boolean;
  /** 風吹得動多少。每被吹一次就抓得更緊，電風扇才不能永遠把牠們擋在外面 */
  loose: number;
}

export interface Piece extends Point {
  id: number;
  ring: number;
  /** 起訖角度與內外半徑，畫蛋糕用 */
  a0: number;
  a1: number;
  r0: number;
  r1: number;
  /** cake 還在盤子上、table 掉在桌上、carried 被扛著、gone 已經被搬走 */
  state: 'cake' | 'table' | 'carried' | 'gone';
}

export interface Crumb extends Point {
  /** 就是 Piece 的 id */
  id: number;
}

export interface Hand extends Point {
  /** 從桌邊哪裡伸進來 */
  from: Point;
  /** warn 影子、reach 伸、grab 抓、back 縮 */
  state: 'warn' | 'reach' | 'grab' | 'back';
  timer: number;
  /** 伸出來多少 0～1 */
  reach: number;
  /** 再打幾下就縮 */
  hp: number;
  carry: number[];
}

export interface Gecko extends Point {
  from: Point;
  spot: Point;
  a: number;
  state: 'enter' | 'sit' | 'leave';
  timer: number;
  /** 吐舌頭的倒數 */
  cool: number;
  walked: number;
  eaten: number;
}

export interface Group {
  kind: AntKind;
  count: number;
  gate: number;
  /** 這一波開始後幾秒出來 */
  at: number;
  /** 前後兩隻隔幾秒 */
  gap: number;
}

export interface Wave {
  n: number;
  groups: Group[];
  guest: GuestKind | null;
}

export type GameEvent =
  | { type: 'wave'; n: number; guest: GuestKind | null }
  | { type: 'clear'; n: number; bonus: number }
  | { type: 'place' | 'move' | 'upgrade' | 'sell' | 'ready'; item: Item }
  | { type: 'zap'; from: Point; to: Point; /** 第幾隻、這一串總共幾隻 */ n: number; total: number; wet: boolean; item: Item; ant: number }
  | { type: 'live'; /** 通電的醬油和方糖 */ items: number[]; total: number }
  | { type: 'charge'; item: Item }
  | { type: 'salt'; item: Item; to: Point }
  | { type: 'saltHit'; at: Point; r: number }
  | { type: 'gust'; item: Item; fire: boolean }
  | { type: 'ignite'; ant: Ant }
  | { type: 'nibble'; ant: Ant; item: Item }
  | { type: 'bite'; at: Point; piece: Piece }
  | { type: 'drop'; at: Point; piece: number }
  | { type: 'pickup'; ant: Ant }
  | { type: 'rescue'; at: Point; piece: Piece; auto: boolean }
  | { type: 'steal'; at: Point; count: number }
  | { type: 'die'; ant: Ant; cause: Cause; coins: number }
  | { type: 'fall'; ant: Ant }
  | { type: 'chain'; n: number; at: Point; bonus: number }
  | { type: 'chainEnd'; n: number }
  | { type: 'recipe'; id: RecipeId; at: Point }
  | { type: 'guest'; kind: GuestKind; at: Point }
  | { type: 'slap'; hand: Hand; left: number }
  | { type: 'tongue'; gecko: Gecko; to: Point }
  | { type: 'topple'; item: Item }
  | { type: 'takeoff'; ant: Ant }
  | { type: 'slam'; at: Point; hits: number; cake: number }
  | { type: 'over'; wave: number };
