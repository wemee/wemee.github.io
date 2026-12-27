/**
 * 坦克攻堡的規則數字與座標換算。要調手感只改 RULES。
 *
 * 一切都是整數格子、固定節拍（一秒 20 拍），不看畫面更新率，同樣的輸入必定得到同樣的結果。
 */
export const TICKS = 20;

export const RULES = {
  /** 奇數，主堡才能剛好在正中間 */
  size: 21,
  /** 走一格幾拍（每秒 5 格） */
  move: 4,
  /** 原地轉向幾拍；輕點一下方向鍵就只轉身、不前進 */
  turn: 2,
  /** 砲彈幾拍飛一格（每秒 10 格） */
  shell: 2,
  /** 裝填，以及 90 秒之後的裝填 */
  reload: 20,
  reloadFast: 10,
  brickHp: 2,
  baseHp: 6,
  /** 草叢裡的坦克：對方離這麼近才看得到，開砲後會露餡這麼久 */
  sight: 2,
  reveal: 20,
  /** 真人接手隊友後無敵多久 */
  shield: 2 * TICKS,
  fastAt: 90 * TICKS,
  bombAt: 120 * TICKS,
  endAt: 180 * TICKS,
  /** 紅圈亮多久才落彈；炸 3×3 */
  bombWarn: 30,
  /** 轟炸間隔：從第一個數字慢慢縮到第二個 */
  bombEvery: [36, 7],
  /** 出生點（自己的角度看，主堡在最下排正中間） */
  spawns: [3, 6, 14, 17],
} as const;

/** 主堡的規矩。頁面上可以換著玩，每一種各練了一個 AI（ml-training/tank-rl） */
export interface Law {
  baseHp: number;
  /** 主堡兩側是鋼牆，只有正面打得進去 */
  gate: boolean;
  /** 主堡打不打得壞；false 就只能打光對手 */
  siege: boolean;
}
export const LAWS = {
  first: { baseHp: RULES.baseHp, gate: false, siege: true },
  thick: { baseHp: 15, gate: false, siege: true },
  gate: { baseHp: RULES.baseHp, gate: true, siege: true },
  hunt: { baseHp: RULES.baseHp, gate: false, siege: false },
} satisfies Record<string, Law>;
export type LawName = keyof typeof LAWS;
/** 平常玩的規矩。最早是 first，練出來的 AI 發現一開場衝去拆主堡最划算，才把兩側換成鋼牆 */
export const HOUSE: LawName = 'gate';

export const N = RULES.size;
export const MID = (N - 1) / 2;

export const enum Cell { Empty, Brick, Steel, Grass, Base }

/** 0 上、1 右、2 下、3 左 */
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

export const at = (x: number, y: number) => y * N + x;
export const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;

/** 一台坦克一拍的動作：0～9，方向（0 不動、1 上、2 右、3 下、4 左）× 2 ＋ 開不開砲 */
export type Action = number;
export const action = (dir: number | null, fire = false): Action => (dir === null ? 0 : dir + 1) * 2 + Number(fire);

/**
 * 每隊看出去都是「我家在正下方」：兩隊用上下翻，四隊用轉的。
 * 之後一個 AI 腦就能開任何一隊，所以規則、地圖、測試都走同一組換算。
 */
export type Teams = 2 | 4;

/** 自己的角度 → 場上 */
export function toWorld(teams: Teams, team: number, x: number, y: number): [number, number] {
  if (teams === 2) return team === 0 ? [x, y] : [x, N - 1 - y];
  for (let i = 0; i < team; i++) [x, y] = [N - 1 - y, x];
  return [x, y];
}

/** 場上 → 自己的角度 */
export function toLocal(teams: Teams, team: number, x: number, y: number): [number, number] {
  return teams === 2 ? toWorld(2, team, x, y) : toWorld(4, (4 - team) % 4, x, y);
}

export function dirToWorld(teams: Teams, team: number, dir: number): number {
  if (teams === 4) return (dir + team) % 4;
  return team === 1 && dir % 2 === 0 ? 2 - dir : dir;
}
