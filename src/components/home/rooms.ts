/**
 * 樓下那棟公寓住了誰。加一間：這裡加一行，想要會動就再加 rooms/<id>.ts（作法見 README.md）。
 * 陣列順序就是手機往下捲的順序；桌機照 side 分到樓梯的左邊（大間）和右邊（小間）。
 */
export interface RoomDef {
  /** works.ts 的 id，標題和連結都從那裡來 */
  id: string;
  side: 'left' | 'right' | 'stairs';
  /** 桌機幾格高（一格約 10px）；兩邊加起來不用一樣，plan() 會攤平 */
  high: number;
  /** 手機這一間（連門牌）幾 px 高 */
  phone: number;
  /** 門牌上請人動手的那一句 */
  hint: string;
  /** 門牌的底色、字色、標題用哪一套字（Rooms.astro 的 .face-*） */
  bg: string;
  ink: string;
  face?: 'black' | 'hand' | 'brush' | 'serif' | 'round' | 'fat';
  /** 門牌掛哪裡：預設在下面；top 在上面；side 直的貼在左邊 */
  plate?: 'top' | 'side';
}

export const ROOMS: RoomDef[] = [
  { id: 'nbody', side: 'left', high: 45, phone: 400, hint: '手伸進去攪一下。', bg: '#070d13', ink: '#f3ead8', face: 'hand' },
  { id: 'id-photo', side: 'right', high: 44, phone: 430, hint: '按下去，他就會擺好臉。', bg: '#efece4', ink: '#1c1a2b', face: 'black' },
  { id: 'office-smash', side: 'left', high: 44, phone: 380, hint: '哪裡不順眼，點哪裡。', bg: '#e2321f', ink: '#fff', face: 'black' },
  { id: 'digit-recognition', side: 'right', high: 44, phone: 440, hint: '點一下，讓它改口。', bg: '#24362f', ink: '#f6f4ea', face: 'hand' },
  { id: 'sudoku', side: 'right', high: 42, phone: 440, hint: '點一格，鉛筆幫你寫。', bg: '#eae5d6', ink: '#1f1d1a', face: 'serif', plate: 'top' },
  { id: 'stairs', side: 'stairs', high: 0, phone: 0, hint: '你往下捲，他就跑。', bg: '#ffe680', ink: '#1d1829', face: 'black' },
  { id: 'artillery', side: 'left', high: 42, phone: 380, hint: '點哪裡，打哪裡。', bg: '#2a1020', ink: '#ffe9c4', face: 'serif', plate: 'side' },
  { id: 'calculus-slope-tangent', side: 'left', high: 41, phone: 390, hint: '點牠一下，看鏡片裡面。', bg: '#fbfcfe', ink: '#1f3a6e', face: 'hand' },
  { id: 'snake', side: 'right', high: 42, phone: 440, hint: '點地板，牠就過去。', bg: '#8e3026', ink: '#ead9b2', face: 'round' },
  { id: 'phaser-demo', side: 'right', high: 40, phone: 380, hint: '把中間那條線拉過去。', bg: '#e5006e', ink: '#fff', face: 'fat' },
  { id: 'collision', side: 'right', high: 26, phone: 260, hint: '推大的那塊，數它們撞幾下。', bg: '#d6d9d4', ink: '#22262a', face: 'black' },
  { id: 'tactics', side: 'left', high: 44, phone: 400, hint: '點一下，讓他們自己打自己。', bg: '#a81a0b', ink: '#ffe08a', face: 'brush', plate: 'top' },
  { id: 'tetris', side: 'right', high: 48, phone: 460, hint: '溝留好了，點一下叫長條來。', bg: '#ebdfc3', ink: '#1a1613', face: 'black', plate: 'top' },
  { id: 'fractal', side: 'left', high: 61, phone: 540, hint: '點一下，再掉進去一層。', bg: '#1c1a2b', ink: '#ffc61a', face: 'round' },
  { id: 'rf', side: 'left', high: 47, phone: 430, hint: '點哪裡，哪裡就有人喊。', bg: '#1f4a3a', ink: '#f6efdd', face: 'round' },
  { id: 'maze', side: 'right', high: 42, phone: 400, hint: '點一下地，水從那裡灌進去。', bg: '#8f3a24', ink: '#ffe4d2', face: 'round' },
  { id: 'traffic', side: 'left', high: 44, phone: 420, hint: '點一台車，讓它踩一下煞車。', bg: '#0b0c0f', ink: '#ffb52e', face: 'black' },
  { id: 'pachinko', side: 'right', high: 44, phone: 440, hint: '手放上去，就看穿牠了。', bg: '#a81410', ink: '#ffd75a', face: 'black' },
  { id: 'oracle', side: 'left', high: 46, phone: 440, hint: '你動，它就看你。', bg: '#14110d', ink: '#d9a441', face: 'brush' },
];

export interface Seat {
  id: string;
  column: 1 | 2 | 3;
  row: number;
  span: number;
}

/** 桌機每一間從第幾格開始、佔幾格。兩邊一定同高：矮的那邊把差的格數平均攤給每一間 */
export function plan(rooms: Pick<RoomDef, 'id' | 'side' | 'high'>[]): { seats: Seat[]; rows: number } {
  const sides = (['left', 'right'] as const).map((side) => rooms.filter((r) => r.side === side));
  const rows = Math.max(...sides.map((list) => list.reduce((n, r) => n + r.high, 0)));
  const seats: Seat[] = [];
  sides.forEach((list, k) => {
    const short = rows - list.reduce((n, r) => n + r.high, 0);
    let row = 1;
    list.forEach(({ id, high }, i) => {
      const span = high + Math.floor(((i + 1) * short) / list.length) - Math.floor((i * short) / list.length);
      seats.push({ id, column: k ? 3 : 1, row, span });
      row += span;
    });
  });
  for (const { id, side } of rooms) if (side === 'stairs') seats.push({ id, column: 2, row: 1, span: rows });
  return { seats, rows };
}
