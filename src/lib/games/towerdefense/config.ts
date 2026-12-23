/** 所有數字都在這裡。改了就跑 balance.test.ts，平衡是模擬出來的，不是憑感覺。 */
import type { AntKind, Disc, GuestKind, ItemKind, Point, RecipeId } from './types';

/** 桌面面積固定，長寬比跟著螢幕走：手機是直桌、桌機是橫桌，難度才一樣 */
const AREA = 460_000;
const ASPECT = { min: 0.58, max: 1.95 };

export interface Layout {
  w: number;
  h: number;
  cake: Disc;
  /** 盤子的半徑，這裡面不能放東西 */
  plate: number;
  /** 螞蟻爬上桌的地方，n 是朝桌外的方向 */
  gates: (Point & { n: Point })[];
  /** 本來就在桌上的東西：珍奶、遙控器 */
  props: { cup: Disc; remote: Disc[]; remoteAngle: number };
}

export function makeLayout(aspect: number): Layout {
  const ratio = Math.min(Math.max(aspect, ASPECT.min), ASPECT.max);
  const w = Math.round(Math.sqrt(AREA * ratio));
  const h = Math.round(AREA / w);
  const wide = w >= h;
  const at = (x: number, y: number): Point => ({ x: x * w, y: y * h });
  const gate = (x: number, y: number) => ({
    ...at(x, y),
    n: x === 0 ? { x: -1, y: 0 } : x === 1 ? { x: 1, y: 0 } : { x: 0, y: y === 0 ? -1 : 1 },
  });
  const remote = wide ? at(0.835, 0.27) : at(0.8, 0.83);
  const remoteAngle = wide ? 1.15 : -0.5;
  return {
    w,
    h,
    cake: { ...(wide ? at(0.56, 0.52) : at(0.52, 0.52)), r: 68 },
    plate: 98,
    gates: wide
      ? [gate(0, 0.3), gate(1, 0.72), gate(0.33, 0), gate(0, 0.86)]
      : [gate(0.24, 0), gate(1, 0.27), gate(0, 0.84), gate(0.86, 0)],
    props: {
      cup: { ...(wide ? at(0.4, 0.17) : at(0.19, 0.655)), r: 36 },
      remote: [-1, 0, 1].map((i) => ({
        x: remote.x + Math.cos(remoteAngle) * i * 34,
        y: remote.y + Math.sin(remoteAngle) * i * 34,
        r: 17,
      })),
      remoteAngle,
    },
  };
}

export const START_COINS = 70;
export const BREAK_SECONDS = 9;
export const FIRST_BREAK_SECONDS = 14;
/** 搬動之後要重新擺好的時間 */
export const SETTLE_SECONDS = 1.6;
export const SELL_RATE = 0.7;
/** 桌邊外這麼遠才算掉下去 */
export const EDGE = 6;
export const FALL_SECONDS = 6;
export const WET_SECONDS = 2;
/** 連鎖：兩次擊殺隔這麼久以內都算同一串 */
export const CHAIN_SECONDS = 0.5;

interface Tier {
  cost: number;
  range: number;
  damage?: number;
  every?: number;
}
export interface ItemDef {
  name: string;
  /** 一個動詞 */
  verb: string;
  hint: string;
  /** 佔桌面多大：螞蟻要繞開，別的東西也不能疊上來 */
  body: number;
  tiers: [Tier, Tier, Tier];
}

export const ITEMS: Record<ItemKind, ItemDef> = {
  soy: {
    name: '醬油',
    verb: '黏',
    hint: '踩到就走不快，而且會導電',
    body: 15,
    tiers: [
      { cost: 15, range: 62 },
      { cost: 18, range: 76 },
      { cost: 32, range: 90 },
    ],
  },
  zapper: {
    name: '電蚊拍',
    verb: '電',
    hint: '電一隻，會跳到旁邊那隻',
    body: 21,
    tiers: [
      { cost: 30, range: 88, damage: 3, every: 2.8 },
      { cost: 45, range: 98, damage: 7, every: 2.5 },
      { cost: 95, range: 110, damage: 16, every: 2.2 },
    ],
  },
  salt: {
    name: '鹽罐',
    verb: '灑',
    hint: '一直灑，老實可靠',
    body: 19,
    tiers: [
      { cost: 22, range: 92, damage: 0.9, every: 0.95 },
      { cost: 34, range: 98, damage: 1.4, every: 0.9 },
      { cost: 75, range: 106, damage: 2.3, every: 0.85 },
    ],
  },
  chili: {
    name: '辣椒',
    verb: '燒',
    hint: '辣到會跑更快，也會傳給旁邊的',
    body: 13,
    tiers: [
      { cost: 22, range: 40, damage: 1 },
      { cost: 32, range: 48, damage: 2.2 },
      { cost: 70, range: 56, damage: 5 },
    ],
  },
  sugar: {
    name: '方糖',
    verb: '引',
    hint: '先吃糖再吃蛋糕，每波補滿',
    body: 17,
    tiers: [
      { cost: 12, range: 105, damage: 12 },
      { cost: 18, range: 125, damage: 22 },
      { cost: 32, range: 145, damage: 40 },
    ],
  },
  fan: {
    name: '電風扇',
    verb: '吹',
    hint: '把牠們往桌邊吹回去',
    body: 20,
    tiers: [
      { cost: 25, range: 165, damage: 95, every: 4.2 },
      { cost: 32, range: 195, damage: 120, every: 3.8 },
      { cost: 65, range: 225, damage: 150, every: 3.4 },
    ],
  },
};
export const ITEM_KINDS = Object.keys(ITEMS) as ItemKind[];

export const SOY_SLOW = [0.5, 0.42, 0.35];
/** 沾了醬油的螞蟻被電、被鹽灑、被火燒，傷害乘這個 */
export const WET_BONUS = { zap: 1.7, salt: 2.8, burn: 1.8 };
/** 圍著同一份糖的螞蟻擠成一圈，嘴裡有東西躲不掉。鴻門宴：一隻通電整圈都通；圍爐：一起辣得更兇 */
export const FEAST = { near: 26, zap: 2.5, burn: 2 };
/** 煽風點火：辣椒在風裡、或就在電風扇旁邊（RECIPES.bellows.near），火會被吹旺。heat 傷害乘多少，reach 火傳多遠 */
export const BELLOWS = { heat: 2.6, reach: 22 };
/** 乾的螞蟻之間，電弧跳多遠、跳幾次 */
export const ARC = { reach: 27, jumps: [2, 3, 4] };
export const HOP_SECONDS = 0.035;
export const SALT_SPLASH = 27;
export const BURN = { seconds: 3.2, reach: 14, panic: 1.35 };
export const FAN_HALF_ANGLE = 0.5;
/** 電蚊拍、旁邊有辣椒的電風扇會等一等，人多再出手；等太久（秒）就先出手再說 */
export const PATIENCE = { crowd: 5, zapper: 1.1, fan: 1.3 };
export const NIBBLE_SECONDS = 1.8;

interface AntDef {
  name: string;
  hp: number;
  speed: number;
  /** 一次搬幾塊 */
  bite: number;
  biteSeconds: number;
  coins: number;
  /** 每次受傷先扣掉這麼多 */
  armor: number;
  r: number;
  /** 被風吹動的程度 */
  light: number;
}
export const ANTS: Record<AntKind, AntDef> = {
  worker: { name: '工蟻', hp: 2.8, speed: 54, bite: 1, biteSeconds: 0.7, coins: 1, armor: 0, r: 7, light: 1 },
  fire: { name: '紅火蟻', hp: 2.2, speed: 92, bite: 1, biteSeconds: 0.5, coins: 1, armor: 0, r: 6, light: 1 },
  soldier: { name: '兵蟻', hp: 16, speed: 40, bite: 2, biteSeconds: 1, coins: 5, armor: 0.6, r: 11, light: 0.45 },
  roach: { name: '蟑螂', hp: 60, speed: 190, bite: 4, biteSeconds: 1.4, coins: 25, armor: 0.6, r: 20, light: 0.15 },
};

/** 第 n 波的血量倍率。前面緩、後面陡：新手有時間學，高手也一定會輸 */
export const toughness = (n: number) => Math.exp(0.07 * (n - 1) + 0.0036 * (n - 1) ** 2);

export const HAND = { warn: 1.6, reach: 2.4, grab: 0.7, back: 0.7, hp: 5, take: 3 };
export const GECKO = { speed: 130, sit: 13, every: 0.75, range: 120 };
export const SLIPPER = { r: 48, damage: 40, delay: 0.16 };
/** 第幾波開始會有客人，之後每隔幾波 */
export const GUESTS: { first: number; every: number; order: GuestKind[] } = {
  first: 4,
  every: 3,
  order: ['hand', 'roach', 'gecko'],
};

/** near：兩樣東西擺多近才湊得起來，拖的時候會連一條線提示 */
export const RECIPES: Record<RecipeId, { name: string; of: [ItemKind, ItemKind]; near: number; say: string }> = {
  conduct: { name: '導電', of: ['soy', 'zapper'], near: 110, say: '整灘醬油一起通電' },
  sizzle: { name: '醬爆', of: ['soy', 'chili'], near: 90, say: '黏住的一起燒' },
  pickle: { name: '醃漬', of: ['soy', 'salt'], near: 110, say: '鹽巴黏在身上' },
  trap: { name: '鴻門宴', of: ['sugar', 'zapper'], near: 85, say: '圍一圈，一起通電' },
  hotpot: { name: '圍爐', of: ['sugar', 'chili'], near: 65, say: '圍著吃，一起辣' },
  bellows: { name: '煽風點火', of: ['fan', 'chili'], near: 85, say: '風一吹，火燒更旺' },
};
export const RECIPE_IDS = Object.keys(RECIPES) as RecipeId[];
