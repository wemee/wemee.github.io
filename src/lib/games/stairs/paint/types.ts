import type { Pen } from './pen';

/** 貼在樓梯間牆上的告示。每一幀畫，才能蓋在車位的鐵鍊上面、又在踏板和人的後面 */
export interface WallNote {
  x: number;
  y: number;
  lines: string[];
  /** 倒過來貼 */
  flip?: boolean;
  /** 管委會的綠底招牌，不是手寫的紙 */
  sign?: boolean;
  /** 手機看不到兩邊房間，換個地方貼 */
  narrow?: { x: number; y: number };
}

export type Outside = 'dusk' | 'late' | 'street' | 'earth' | 'sea' | 'deep' | 'space' | 'none';

/**
 * 一層樓的畫。y 從這一層的頂往下 0～252，樓板在 240。
 * shaft 用樓梯間的座標（x 0～400）；left、right 是兩邊的房間（x 0～300）。
 * wide 給沒有房間的樓層用：從 x -700 畫到 1100，樓梯間也包在裡面。
 * 前面幾個只畫一次、存成點陣圖；live 每一幀都畫，near 是鏡頭離這層多近（0 剛進畫面，1 到中間）。
 */
export interface StoreyArt {
  outside: Outside;
  shaft?(p: Pen): void;
  left?(p: Pen): void;
  right?(p: Pen): void;
  wide?(p: Pen): void;
  note?: WallNote;
  live?(p: Pen, t: number, near: number, look: { x: number; y: number }): void;
}
