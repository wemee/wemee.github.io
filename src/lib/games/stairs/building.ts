/**
 * 一棟樓：給門牌號碼（種子），每一塊踏板在哪、是什麼，事先就決定好了。
 * 只看種子和第幾塊，不看玩家做了什麼，所以你、張太太、拿到分享網址的朋友走的是同一座樓梯。
 *
 * 座標：x 0～400 是樓梯間的寬，y 往下增加，0 是頂樓的天空。
 */
import { createRng } from '@/lib/kit/rng';

export const SHAFT = 400;
/** 上下兩塊踏板的距離 */
export const GAP = 84;
export const BOARDS_PER_STOREY = 3;
export const STOREY = GAP * BOARDS_PER_STOREY;
/** 頂樓地板，也就是第 0 塊 */
export const ROOF_Y = 210;
/** 第幾層樓（0＝頂樓）是十八樓地獄，垃圾車在那裡 */
export const HELL = 23;

export type BoardKind = 'step' | 'bed' | 'box' | 'cactus' | 'treadmill' | 'lift';

export interface Board {
  /** 第幾塊，頂樓是 0 */
  row: number;
  kind: BoardKind;
  /** 左緣。會動的（lift）要用 boardX() */
  x: number;
  y: number;
  width: number;
  /** 跑步機往哪邊轉、車位先往哪邊移 */
  dir: 1 | -1;
}

/** 這種踏板從第幾塊開始出現；第一次出現一定在主路線上，旁邊的牆會貼告示 */
export const DEBUT: Record<Exclude<BoardKind, 'step'>, number> = {
  box: 4,
  bed: 7,
  cactus: 10,
  treadmill: 14,
  lift: 18,
};
const DEBUTS = Object.entries(DEBUT) as [BoardKind, number][];

/** 車位來回一趟幾步、移動多遠 */
const LIFT_STEPS = 260;
const LIFT_TRAVEL = 90;

/** 主路線上，踩空的人最多要橫移多遠才接得到下一塊（一格落差大約能橫移 80） */
const MAX_REACH = 58;

export const boardY = (row: number) => ROOF_Y + row * GAP;
export const storeyOf = (row: number) => Math.floor(boardY(row) / STOREY);

/** 第 t 步時踏板的左緣 */
export function boardX(board: Board, t: number): number {
  if (board.kind !== 'lift') return board.x;
  const p = (((t + board.row * 37) % LIFT_STEPS) + LIFT_STEPS) % LIFT_STEPS;
  const wave = p < LIFT_STEPS / 2 ? p / (LIFT_STEPS / 2) : 2 - p / (LIFT_STEPS / 2);
  // 頭尾慢中間快，換方向才不會像撞到牆
  const eased = wave * wave * (3 - 2 * wave);
  return board.x + board.dir * (eased - 0.5) * LIFT_TRAVEL;
}

/** 身高（判定用） */
export const BODY = 42;
/** 玻璃尖從天花板往下伸多少 */
export const GLASS = 28;
/** 開場鏡頭的位置：頂樓地板在畫面中間偏下 */
export const CAM_START = ROOF_Y - 330;

/** 樓上鄰居跺腳：天花板往下砸一截，停一下，再慢慢收回去。at 是開始砸的那一步 */
export interface Stomp {
  at: number;
  depth: number;
  hold: number;
}
/**
 * 一開場就砸一次：這時候跑再快的人也還在頂樓，玻璃停在頭頂上一點點，誰都不會受傷。
 * 「上面會壓下來，往下才活得了」不用寫說明，第一次好險也不用等。
 */
export const OPENING = { at: 26, hold: 66 };
/** 第二次砸到底的時候，玻璃停在第 6 塊踏板的人頭上，那是新手第十秒最常站的地方（掃過各種時間與深度，這組最常擦到頭） */
const SECOND = { at: 600, depth: 118 };
/** 砸之前先震這麼多步，讓人來得及跑 */
export const STOMP_WARN = 66;
export const STOMP_DROP = 7;
const STOMP_HOLD = 26;
const STOMP_RISE = 100;

export interface Building {
  seed: number;
  /** 這一排的踏板，第一塊是主路線，可能多一塊在旁邊 */
  row(n: number): readonly Board[];
  /** 第 n 次跺腳 */
  stomp(n: number): Stomp;
  /** 第 t 步時天花板比平常低多少 */
  sag(t: number): number;
  /** 快要砸下來了嗎：0 沒事，到 1 就砸 */
  rumble(t: number): number;
}

export function createBuilding(seed: number): Building {
  const rng = createRng(seed);
  const rows: Board[][] = [];

  const pickKind = (row: number, before: BoardKind): BoardKind => {
    const debut = DEBUTS.find(([, first]) => first === row);
    if (debut) return debut[0];
    const open = DEBUTS.filter(([, first]) => row > first).map(([kind]) => kind);
    // 越往下，正常的踏板越少
    const plain = Math.max(0.42, 0.72 - row * 0.005);
    if (!open.length || rng.chance(plain)) return 'step';
    const kind = rng.pick(open);
    // 連兩塊紙箱或床墊沒有喘息的地方；仙人掌要隔更遠，不然血回不來
    if (kind === before && kind !== 'treadmill') return 'step';
    if (kind === 'cactus' && rows.slice(-3).some(([b]) => b.kind === 'cactus')) return 'step';
    return kind;
  };

  const make = (row: number, kind: BoardKind, x: number, width: number): Board => {
    // 車位會左右移，先留出它的行程
    const room = kind === 'lift' ? LIFT_TRAVEL / 2 : 0;
    return {
      row,
      kind,
      x: Math.min(Math.max(x, 6 + room), SHAFT - 6 - room - width),
      y: boardY(row),
      width,
      dir: rng.chance(0.5) ? 1 : -1,
    };
  };

  const build = (row: number): Board[] => {
    // 頂樓：半邊是地板，半邊是樓梯口
    if (row === 0) return [{ row, kind: 'step', x: -40, y: ROOF_Y, width: 270, dir: 1 }];

    const above = rows[row - 1][0];
    const kind = pickKind(row, above.kind);
    const tight = Math.min(row / 70, 1);
    const width = Math.round(kind === 'lift' ? 104 : rng.range(96 - 24 * tight, 128 - 34 * tight));
    // 上一塊的左右緣往外各 MAX_REACH，新的一塊至少要有一邊伸進這個範圍
    const from = Math.max(above.x - MAX_REACH - width, 6);
    const to = Math.min(above.x + above.width + MAX_REACH, SHAFT - 6 - width);
    // 第一塊就在樓梯口正下方：手指一直壓著往右衝的人也接得到，不會一開場就摔到遮雨棚
    if (row === 1) return [make(row, 'step', rng.range(234, 246), 118)];
    let x = rng.range(from, to);
    // 正下方完全蓋住的話，踩空也是走路，沒有驚險；抽到就換一次
    const covered = Math.min(x + width, above.x + above.width) - Math.max(x, above.x);
    if (covered > above.width * 0.6) x = rng.range(from, to);
    const main = make(row, kind, x, width);

    const side: Board[] = [];
    if (row > 2 && rng.chance(0.34)) {
      const w = Math.round(rng.range(70, 96));
      const left = main.x - 60 - w;
      const right = main.x + main.width + 60;
      const fits = [left > 6 && 'left', right + w < SHAFT - 6 && 'right'].filter(Boolean);
      if (kind !== 'lift' && fits.length) {
        const at = rng.pick(fits) === 'left' ? rng.range(6, left) : rng.range(right, SHAFT - 6 - w);
        const other = rng.chance(0.45) && row > DEBUT.cactus ? 'cactus' : pickKind(row + 0.5, 'cactus');
        if (other !== 'lift') side.push(make(row, other, at, w));
      }
    }
    return [main, ...side];
  };

  // 跺腳另外用一串亂數，排樓梯的時候才不會互相影響
  const beat = createRng(seed ^ 0x9e3779b9);
  const stomps: Stomp[] = [];
  const stomp = (n: number): Stomp => {
    while (stomps.length <= n) {
      const k = stomps.length;
      if (k === 0) {
        const gap = Math.round(beat.range(17, 29));
        stomps.push({ ...OPENING, depth: ROOF_Y - BODY - GLASS - CAM_START - gap });
        continue;
      }
      const rest = beat.range(8.5, 13) * Math.max(0.55, 1.05 - k * 0.05) * 60;
      stomps.push({
        at: k === 1 ? SECOND.at : Math.round(stomps[k - 1].at + rest),
        depth: Math.min(SECOND.depth + (k - 1) * 8, 150),
        hold: STOMP_HOLD,
      });
    }
    return stomps[n];
  };
  /** 第 t 步輪到哪一次（包含還沒砸、正在搖的那一次） */
  const current = (t: number): Stomp => {
    let n = 0;
    while (t >= stomp(n).at + STOMP_DROP + stomp(n).hold + STOMP_RISE) n++;
    return stomp(n);
  };

  return {
    seed,
    row(n) {
      while (rows.length <= n) rows.push(build(rows.length));
      return rows[n];
    },
    stomp,
    sag(t) {
      const { at, depth, hold } = current(t);
      const p = t - at;
      if (p <= 0) return 0;
      if (p < STOMP_DROP) return depth * (p / STOMP_DROP) ** 2;
      if (p < STOMP_DROP + hold) return depth;
      const back = (p - STOMP_DROP - hold) / STOMP_RISE;
      return depth * (1 - back * back * (3 - 2 * back));
    },
    rumble(t) {
      const { at } = current(t);
      const warn = Math.min(STOMP_WARN, at);
      return t < at && t > at - warn ? 1 - (at - t) / warn : 0;
    },
  };
}

/** 門牌號碼：網址上的 ?no=，也是種子。五位數，拆成「巷」和「號」 */
export const randomNo = () => 10000 + Math.floor(Math.random() * 90000);
export const parseNo = (text: string | null) => (text && /^[1-9]\d{4}$/.test(text) ? Number(text) : null);
/** 73042 → 730 巷 42 號 */
export const address = (no: number) => `${Math.floor(no / 100)} 巷 ${(no % 100) + 1} 號`;

/** 樓層名稱。0 是頂樓，1～5 是 5F～1F，6 以後是地下 */
export function storeyName(storey: number): string {
  if (storey <= 0) return '頂樓';
  if (storey <= 5) return `${6 - storey}F`;
  return `B${storey - 5}`;
}
