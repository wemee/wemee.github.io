/**
 * 牆後面住的三戶，每拉一次鐵門換一組。圖是從各作品自己的 1200×750 直的裁一條，
 * at 是要對準哪裡（%），slim 是手機那條更窄的。改了要重跑 scripts/home-doors.mjs。
 */
export const TRIOS: { id: string; at: number; slim: number }[][] = [
  [{ id: 'tactics', at: 42, slim: 25 }, { id: 'nbody', at: 50, slim: 50 }, { id: 'maze', at: 30, slim: 30 }],
  [{ id: 'stairs', at: 40, slim: 60 }, { id: 'pachinko', at: 26, slim: 22 }, { id: 'oracle', at: 50, slim: 50 }],
  [{ id: 'snake', at: 50, slim: 50 }, { id: 'id-photo', at: 24, slim: 11 }, { id: 'tetris', at: 50, slim: 35 }],
  [{ id: 'artillery', at: 20, slim: 7 }, { id: 'collision', at: 50, slim: 27 }, { id: 'phaser-demo', at: 50, slim: 37 }],
];
