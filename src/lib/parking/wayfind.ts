/** 走回去：車在哪個方向、手機朝哪、倒車雷達要叫多快 */
import { haversineDistance, type Coords } from './geo';

const RAD = Math.PI / 180;
export const wrap = (degrees: number) => ((degrees % 360) + 360) % 360;
/** 從 from 轉到 to 最短的角度，-180～180 */
export const turn = (from: number, to: number) => ((to - from + 540) % 360 + 360) % 360 - 180;

/** 從 a 看 b 的方位：北 0、東 90 */
export function bearing(a: Coords, b: Coords): number {
  const lat1 = a.lat * RAD, lat2 = b.lat * RAD, d = (b.lng - a.lng) * RAD;
  return wrap(Math.atan2(Math.sin(d) * Math.cos(lat2), Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(d)) / RAD);
}

const WINDS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
export const windName = (degrees: number) => WINDS[Math.round(wrap(degrees) / 45) % 8];

/**
 * 手機朝哪（deviceorientationabsolute 的三個角度）。
 * 平放看上緣、立起來看背面；兩個向量相加，拿著斜斜的也不會在中間突然翻面。
 */
export function headingFrom(alpha: number, beta: number, gamma: number): number {
  const a = alpha * RAD, b = beta * RAD, c = gamma * RAD;
  const topEast = -Math.cos(b) * Math.sin(a), topNorth = Math.cos(a) * Math.cos(b);
  const backEast = -Math.cos(a) * Math.sin(c) - Math.sin(a) * Math.sin(b) * Math.cos(c);
  const backNorth = -Math.sin(a) * Math.sin(c) + Math.cos(a) * Math.sin(b) * Math.cos(c);
  return wrap(Math.atan2(topEast + backEast, topNorth + backNorth) / RAD);
}

const STEPS = { far: 80, near: 6, slow: 1500, fast: 120 };
/** 倒車雷達兩聲之間隔幾毫秒：走近一半，間隔就短一截 */
export function beepGap(meters: number): number {
  const t = Math.log(Math.min(STEPS.far, Math.max(STEPS.near, meters)) / STEPS.near) / Math.log(STEPS.far / STEPS.near);
  return Math.round(STEPS.fast * (STEPS.slow / STEPS.fast) ** t);
}

/** 多近算到了。兩邊的 GPS 都有誤差，誤差大的時候範圍也要大，但再大也不能說 30 公尺外是「到了」 */
export const arrivedWithin = (carAccuracy: number, myAccuracy: number) =>
  Math.min(20, Math.max(8, Math.max(carAccuracy, myAccuracy) * 0.7));

export interface Fix extends Coords {
  accuracy: number;
  /** 什麼時候拿到的。沒有時間的座標不能用 */
  at: number;
}

/** 沒有指南針時用走的方向猜：要走得比誤差遠才算數 */
export function createWalkHeading() {
  let anchor: Omit<Fix, 'at'> | null = null;
  return (fix: Omit<Fix, 'at'>): number | null => {
    if (!anchor) { anchor = fix; return null; }
    if (haversineDistance(anchor, fix) < Math.max(6, Math.min(15, fix.accuracy * 0.8))) return null;
    const way = bearing(anchor, fix);
    anchor = fix;
    return way;
  };
}
