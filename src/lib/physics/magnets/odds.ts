/**
 * 隨便挑一個地方放手，再往隨便一個方向歪一點點放一次，換磁鐵的機會。
 * 用這一頁自己的模型抽六萬個起點量出來的；測試會重抽一次對答案。
 */
export const ODDS = [
  { name: '1 公分', by: 0.1, chance: 0.52 },
  { name: '1 公釐', by: 0.01, chance: 0.31 },
  { name: '0.1 公釐', by: 0.001, chance: 0.11 },
  { name: '0.01 公釐', by: 1e-4, chance: 0.025 },
  { name: '0.001 公釐', by: 1e-5, chance: 0.004 },
] as const;
