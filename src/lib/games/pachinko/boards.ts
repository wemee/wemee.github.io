/**
 * 三台的盤面：釘子、門、洞的位置。
 * 進洞率不是寫死的，是釘子排出來的。店家調機台就是敲這幾根釘子；
 * 這裡的 life（中央洞上面那兩根「命釘」的間距）也是用模擬一點一點敲到和 spec 一致。
 */
import { CX, CY, type BoardSpec, type Pocket, type Segment, type Vec } from './physics';

const path = (points: Vec[], e?: number): Segment[] =>
  points.slice(1).map((b, i) => ({ a: points[i], b, e }));
const loop = (points: Vec[], e?: number) => path([...points, points[0]], e);
const mirror = (pins: Vec[]): Vec[] => pins.map(([x, y]) => [440 - x, y]);
/** 沿著外軌的一圈釘子，d 是離圓心多遠，角度 270 是正上方 */
const arc = (d: number, from: number, to: number, n: number): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((from + ((to - from) * i) / (n - 1)) * Math.PI) / 180;
    return [CX + Math.cos(a) * d, CY + Math.sin(a) * d];
  });
/** 洞的兩側是杯子，打到杯緣會彈開 */
const cup = ({ x, y, w }: Pocket, depth = 16): Segment[] => [
  { a: [x - w / 2 - 1, y], b: [x - w / 2 + 1, y + depth] },
  { a: [x + w / 2 + 1, y], b: [x + w / 2 - 1, y + depth] },
  { a: [x - w / 2 + 1, y + depth], b: [x + w / 2 - 1, y + depth] },
];

/** 右上角的橡皮，把打滿的珠子擋下來往右邊掉 */
const STOPPER: Segment[] = [{ a: [396, 108], b: [418, 122], e: 0.25 }];

/** 液晶與它的外框（數字機、混合機） */
export const SCREEN = { x: 112, y: 86, w: 216, h: 158 };
const HOUSING = loop([
  [104, 104], [124, 82], [220, 74], [316, 82], [336, 104], [336, 250], [104, 250],
], 0.3);
/** 液晶下面的舞台：從左邊滾進來的珠子在這裡晃，中間有個缺口，正下方就是中央洞 */
const STAGE = [
  ...path([[106, 270], [130, 279], [170, 285], [204, 288], [212.4, 291]], 0.2),
  ...path([[334, 270], [310, 279], [270, 285], [236, 288], [227.6, 291]], 0.2),
];

function screenBoard(life: number, extra: Partial<BoardSpec>): BoardSpec {
  const start: Pocket = { port: 'start', x: 220, y: 334, w: 15 };
  const left: Vec[] = [
    // 天釘：打過頭的珠子從這裡漏下來
    ...arc(192, 236, 264, 6),
    [92, 92], [72, 104], [101.6, 138], [101.6, 174], [101.6, 236],
    // 左邊的長廊
    [50, 126], [66, 120], [81, 126],
    [42, 150], [60, 142], [78, 152],
    [54, 172], [80, 180],
    [44, 206], [88, 214],
    [56, 238], [78, 246],
    // 往中央洞走的道釘
    [118, 336], [142, 344], [166, 350], [190, 354],
    [100, 354], [128, 364], [154, 372], [180, 376],
    [82, 326],
  ];
  const right: Vec[] = [
    ...arc(192, 276, 304, 6),
    [350, 112], [370, 122], [390, 136],
    [360, 144], [381, 152],
    [351, 166], [371, 174], [394, 172],
    [362, 190], [382, 198], [402, 206], [390, 222],
    [340.6, 206], [370, 222], [340.6, 240],
    [252, 354], [274, 344],
  ];
  return {
    pins: [...left, ...right, [220 - life, 321], [220 + life, 321], [220, 40]],
    fences: [
      [[52, 276], [92, 291]],
      [[112, 299], [188, 321]],
      [[330, 299], [252, 321]],
      [[423, 256], [398, 272]],
    ],
    walls: [...HOUSING, ...STAGE, ...STOPPER, ...cup(start)],
    pockets: [start],
    windmills: [{ x: 70, y: 200, r: 9 }],
    warp: { x: 104, top: 196, bottom: 201, path: [[108, 195], [110, 240], [112, 262]], seconds: 0.45 },
    devices: [],
    sweet: 0.25,
    right: 0.92,
    ...extra,
  };
}

const tulip = (x: number, y: number, wing: number): BoardSpec['devices'][number] => ({
  id: 'tulip',
  seconds: 0.12,
  pockets: [{ port: 'tulip', x, y: y + 2, w: 20 }],
  open: [
    { a: [x - 9, y + 8], b: [x - wing, y - 14], e: 0.1 },
    { a: [x + 9, y + 8], b: [x + wing, y - 14], e: 0.1 },
    { a: [x - 9, y + 8], b: [x + 9, y + 18] },
  ],
  closed: [
    { a: [x - 8, y + 14], b: [x, y - 6] },
    { a: [x + 8, y + 14], b: [x, y - 6] },
  ],
});

const attacker = (left: number, right: number, y: number): BoardSpec['devices'][number] => ({
  id: 'attacker',
  seconds: 0.2,
  pockets: [{ port: 'attacker', x: (left + right) / 2, y: y + 2, w: right - left }],
  open: [{ a: [left - 2, y + 10], b: [left - 2, y - 2] }],
  // 右端伸到軌道外面，珠子才不會卡在縫裡
  closed: [{ a: [left, y + 5], b: [right + 14, y - 4], e: 0.2 }],
});

export const digipachiBoard = (life = 8.84, wing = 24.2, door = 327): BoardSpec =>
  screenBoard(life, {
    devices: [tulip(371, 284, wing), attacker(door, 380, 350)],
  });

/** 混合機和數字機是同一片釘子，多了一個輪子：大口開著等 V 時，珠子會順著管子滾到輪頂 */
export const mixBoard = (life = 8.84, wing = 24.2, door = 327): BoardSpec => ({
  ...digipachiBoard(life, wing, door),
  wheel: { x: 284, y: 390, r: 18, period: 1.313, v: 0.78 },
  chute: { path: [[338, 352], [330, 366], [306, 369], [284, 372]], seconds: 0.55 },
});

/**
 * 羽根機：中間是一隻張得開翅膀的藍鵲。翅膀合著是屋頂，張開是漏斗。
 * 肚子兩邊的地板平常有漏洞，多半的珠子會漏掉；大當時漏洞蓋起來，全部送到底下的輪子上。
 * 輪子有一個缺口寫著 V，珠子掉到輪頂時缺口剛好在上面才算。
 */
export function hanemonoBoard(gap = 7.47, lip = 0.9): BoardSpec {
  const side: Pocket = { port: 'chucker', x: 104, y: 322, w: 15 };
  const other: Pocket = { port: 'chucker', x: 336, y: 322, w: 15 };
  const middle: Pocket = { port: 'chucker', x: 220, y: 348, w: 15 };
  const half: Vec[] = [
    ...arc(192, 226, 262, 7),
    [66, 108], [86, 100], [106, 96], [126, 92],
    [52, 128], [74, 126], [96, 118],
    [42, 152], [62, 148], [84, 142], [106, 140],
    [54, 172], [76, 166], [98, 164], [120, 160], [142, 166],
    [44, 198], [88, 188], [110, 184], [132, 188],
    [100, 208], [122, 212], [146, 206],
    [50, 224], [112, 234], [136, 236], [156, 228],
    [44, 252], [64, 246], [86, 254], [106, 260], [128, 260], [150, 256], [172, 250],
    [160, 280], [182, 276],
    [104 - gap, 308], [104 + gap, 308],
    [140, 330], [162, 340], [184, 350], [148, 356], [170, 366], [128, 350],
    [76, 322], [84, 344], [106, 358], [126, 372], [150, 382], [186, 380],
  ];
  // 肚子的地板從 (167,194) 斜到 (203,220)，漏洞佔了大半，只在中央留一圈 lip 寬的邊
  const floor = (t: number): Vec => [167 + 36 * t, 194 + 26 * t];
  const flip = ([x, y]: Vec): Vec => [440 - x, y];
  const from = floor(0.06);
  const to = floor(1 - lip / 44.4);
  return {
    // (220,203) 是肚子裡的分流釘
    pins: [...half, ...mirror(half), [220, 40], [220, 203], [220 - gap, 334], [220 + gap, 334]],
    fences: [
      [[44, 282], [74, 296]],
      [[396, 282], [366, 296]],
      [[134, 304], [150, 298]],
      [[306, 304], [290, 298]],
      [[166, 304], [190, 319]],
      [[274, 304], [250, 319]],
    ],
    walls: [
      // 頭
      ...path([[206, 108], [212, 94], [220, 90], [228, 94], [234, 108]]),
      // 肚子的內壁
      ...path([[170, 150], [167, 194], from], 0.3),
      ...path([to, [203, 220], [192, 232], [192, 264], [220, 282]], 0.3),
      ...path([[270, 150], [273, 194], flip(from)], 0.3),
      ...path([flip(to), [237, 220], [248, 232], [248, 264], [220, 282]], 0.3),
      // 外殼，外面的珠子碰不到肚子裡的地板
      ...path([[167, 194], [176, 214], [192, 232]]),
      ...path([[273, 194], [264, 214], [248, 232]]),
      ...STOPPER,
      ...cup(side), ...cup(other), ...cup(middle),
    ],
    pockets: [
      side, middle, other,
      // 地板蓋起來的那一刻，已經在地板底下的
      { port: 'drain', x: 190, y: 220, w: 20 }, { port: 'drain', x: 250, y: 220, w: 20 },
    ],
    sensor: { port: 'belly', x: 220, y: 172, w: 100 },
    windmills: [{ x: 72, y: 206, r: 9 }, { x: 368, y: 206, r: 9 }],
    wheel: { x: 220, y: 250, r: 21, period: 1.937, v: 0.0876 },
    devices: [
      {
        id: 'wings',
        seconds: 0.12,
        open: [{ a: [170, 150], b: [122, 112], e: 0.15 }, { a: [270, 150], b: [318, 112], e: 0.15 }],
        closed: [{ a: [170, 150], b: [213, 107] }, { a: [270, 150], b: [227, 107] }],
      },
      {
        id: 'drain',
        seconds: 0.2,
        pockets: [
          { port: 'drain', x: (182 + to[0]) / 2, y: 213, w: to[0] - 178 },
          { port: 'drain', x: 440 - (182 + to[0]) / 2, y: 213, w: to[0] - 178 },
        ],
        open: [],
        closed: [{ a: from, b: to, e: 0.2 }, { a: flip(from), b: flip(to), e: 0.2 }],
      },
    ],
    sweet: 0.48,
  };
}
