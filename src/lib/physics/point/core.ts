/**
 * 從家裡筆直指向遠方：往哪個方位、往地板下幾度。地球當正球（半徑 6371 公里），和真的差不到 0.3 度。
 * 計分只看往下幾度：那靠重力，很準；方位靠羅盤，手機殼有磁鐵就歪了，只當參考。
 */
export const EARTH = 6371;
export interface Spot { name: string; lat: number; lon: number }
export type Vec = [number, number, number];

const D = Math.PI / 180;
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** 各縣市政府附近，臺北用臺北車站。差幾公里不影響答案 */
export const HOMES: Spot[] = ([
  ['臺北市', 25.0478, 121.517], ['新北市', 25.0143, 121.4672], ['基隆市', 25.1283, 121.7419], ['桃園市', 24.9937, 121.301],
  ['新竹市', 24.8069, 120.9687], ['新竹縣', 24.827, 121.0129], ['苗栗縣', 24.5649, 120.8208], ['臺中市', 24.1369, 120.685],
  ['彰化縣', 24.0755, 120.5448], ['南投縣', 23.9026, 120.6905], ['雲林縣', 23.6992, 120.5263], ['嘉義市', 23.4791, 120.4413],
  ['嘉義縣', 23.4589, 120.293], ['臺南市', 22.9971, 120.2126], ['高雄市', 22.6397, 120.3021], ['屏東縣', 22.669, 120.4862],
  ['宜蘭縣', 24.7305, 121.7631], ['花蓮縣', 23.9927, 121.6014], ['臺東縣', 22.7933, 121.1231], ['澎湖縣', 23.57, 119.5664],
  ['金門縣', 24.4368, 118.3186], ['連江縣', 26.1578, 119.9519],
] as const).map(([name, lat, lon]) => ({ name, lat, lon }));

/** 照最短的路飛紐約，會不會先穿過北韓。用國界圖一個縣市一個縣市算過：本島都會，澎湖、金門、連江在西邊，直接進中國東北 */
export const overKorea = (home: Spot) => home.lon > 120;

export type Goal = '紐約' | '東京' | '倫敦' | '南極點' | '地球正對面';
const PLACES: Record<Exclude<Goal, '地球正對面'>, [number, number]> = {
  紐約: [40.7128, -74.006], 東京: [35.6812, 139.7671], 倫敦: [51.5074, -0.1278], 南極點: [-90, 0],
};

export function goalSpot(goal: Goal, home: Spot): Spot {
  if (goal === '地球正對面') return { name: goal, lat: -home.lat, lon: home.lon > 0 ? home.lon - 180 : home.lon + 180 };
  return { name: goal, lat: PLACES[goal][0], lon: PLACES[goal][1] };
}

export interface Way {
  /** 沿著地面的距離，公里 */
  km: number;
  /** 方位，真北起順時針 */
  heading: number;
  /** 往地板下幾度 */
  dip: number;
  /** 直線最深的地方離地面多少公里 */
  deepest: number;
}
export function way(from: Spot, to: Spot): Way {
  const a = from.lat * D, b = to.lat * D, l = (to.lon - from.lon) * D;
  const east = Math.sin(l) * Math.cos(b);
  const north = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(l);
  const flat = Math.hypot(east, north);
  const arc = Math.atan2(flat, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(l));
  // 正對面往哪邊都一樣遠，隨便挑一個；挑正東，剖面上看得到澳洲
  const heading = flat < 1e-6 ? 90 : (Math.atan2(east, north) / D + 360) % 360;
  // 圓的弦切角：繞地球走了幾度，手就往下那個的一半
  return { km: arc * EARTH, heading, dip: arc / 2 / D, deepest: EARTH * (1 - Math.cos(arc / 2)) };
}

/** 往下指 dip 度，會從多遠的地面穿出來（沿地面，公里） */
export const exitKm = (dip: number) => 2 * dip * D * EARTH;
/** 沿著那個方向直直走 km 公里之後離地面多高（負的就是還在地底） */
export const heightAt = (dip: number, km: number) => Math.sqrt(EARTH ** 2 + km ** 2 - 2 * EARTH * km * Math.sin(dip * D)) - EARTH;
export const chordKm = (dip: number) => 2 * EARTH * Math.sin(dip * D);

/** 剖面用的三個方向：右手邊是要去的方位、上面是家、朝著看的人 */
export function frame(home: Spot, heading: number): { right: Vec; up: Vec; near: Vec } {
  const a = home.lat * D, o = home.lon * D, h = heading * D;
  const up: Vec = [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)];
  const north: Vec = [-Math.sin(a) * Math.cos(o), -Math.sin(a) * Math.sin(o), Math.cos(a)];
  const east: Vec = [-Math.sin(o), Math.cos(o), 0];
  const right = north.map((n, i) => n * Math.cos(h) + east[i] * Math.sin(h)) as Vec;
  const near: Vec = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
  return { right, up, near };
}

// ── 手機當手指 ──

/** 手機長邊（上緣那頭）往下幾度。只用重力，羅盤壞了也準 */
export function phoneDip(down: readonly number[]): number {
  const g = Math.hypot(down[0], down[1], down[2]);
  return g ? Math.asin(clamp(down[1] / g, -1, 1)) / D : 0;
}

/**
 * 手機長邊指向的方位，順時針。用旋轉矩陣 Z(alpha)·X(beta)·Y(gamma) 把長邊 (0,1,0) 轉到地面座標：
 * 東 = −sin(alpha)·cos(beta)，北 = cos(alpha)·cos(beta)。gamma 不影響長邊，所以手腕怎麼轉都不跳。
 * 幾乎垂直時長邊沒有方位可言，回 null。
 */
export function phoneHeading(alpha: number, beta: number): number | null {
  const flat = Math.cos(beta * D);
  if (Math.abs(flat) < 0.17) return null;
  return (Math.atan2(-Math.sin(alpha * D) * flat, Math.cos(alpha * D) * flat) / D + 360) % 360;
}

/** a 轉到 b 要往右幾度（−180～180） */
export const turn = (a: number, b: number) => ((b - a + 540) % 360) - 180;

/** 臺灣的磁北偏西大約 5 度；羅盤只拿來提示，抓個大概就好 */
const MAGNETIC = -5;

/**
 * 方位。Android 的 absolute alpha 直接對著磁北；iPhone 的 alpha 從哪裡起算不一定，
 * 要靠 webkitCompassHeading 對準，而那個數字只有手機放得夠平時才可靠，所以平的時候記下差多少，斜的時候照用。
 */
export function createCompass() {
  let offset: number | null = null;
  return (e: { alpha: number | null; beta: number | null; absolute?: boolean; webkitCompassHeading?: number }): number | null => {
    if (e.alpha == null || e.beta == null) return null;
    const raw = phoneHeading(e.alpha, e.beta);
    if (raw === null) return null;
    if (e.webkitCompassHeading != null && e.webkitCompassHeading >= 0) {
      if (Math.abs(e.beta) < 35) {
        const now = turn(raw, e.webkitCompassHeading);
        offset = offset === null ? now : offset + turn(offset, now) * 0.2;
      }
    } else if (e.absolute) offset = 0;
    return offset === null ? null : (raw + offset + MAGNETIC + 720) % 360;
  };
}
