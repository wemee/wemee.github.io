/**
 * 太陽和月亮現在在哪個方向。公式是 The Astronomical Almanac 的低精度版：太陽差不到 0.02 度，月亮差不到 0.5 度。
 * 測試裡對過 JPL Horizons。高度沒有加大氣折射。
 */
import type { Spot, Vec } from './core';

const D = Math.PI / 180;
const s = (deg: number) => Math.sin(deg * D), c = (deg: number) => Math.cos(deg * D);
const days = (at: number) => at / 86400000 + 2440587.5 - 2451545;

/** 指向天體的單位向量：x 往（0,0），y 往東經 90，z 往北極。跟著地球轉，所以和經緯度同一套座標 */
function fixed(lon: number, lat: number, d: number): Vec {
  const e = 23.439 - 0.0000004 * d;
  const x = c(lat) * c(lon), y = c(e) * c(lat) * s(lon) - s(e) * s(lat), z = s(e) * c(lat) * s(lon) + c(e) * s(lat);
  const spin = 280.46061837 + 360.98564736629 * d;
  return [x * c(spin) + y * s(spin), y * c(spin) - x * s(spin), z];
}
const sunLon = (d: number) => { const g = 357.528 + 0.9856003 * d; return 280.46 + 0.9856474 * d + 1.915 * s(g) + 0.02 * s(2 * g); };
export function sunAt(at: number): Vec { const d = days(at); return fixed(sunLon(d), 0, d); }

function moonPlace(d: number) {
  const T = d / 36525;
  return {
    lon: 218.32 + 481267.881 * T + 6.29 * s(135 + 477198.87 * T) - 1.27 * s(259.3 - 413335.36 * T) + 0.66 * s(235.7 + 890534.22 * T) + 0.21 * s(269.9 + 954397.74 * T) - 0.19 * s(357.5 + 35999.05 * T) - 0.11 * s(186.5 + 966404.03 * T),
    lat: 5.13 * s(93.3 + 483202.02 * T) + 0.28 * s(228.2 + 960400.89 * T) - 0.28 * s(318.3 + 6003.15 * T) - 0.17 * s(217.6 - 407332.21 * T),
  };
}
export function moonAt(at: number): Vec { const d = days(at), m = moonPlace(d); return fixed(m.lon, m.lat, d); }
/** 月亮亮多少（0 新月～1 滿月），和是不是正在變胖 */
export function moonPhase(at: number): { lit: number; growing: boolean } {
  const d = days(at), m = moonPlace(d), away = (((m.lon - sunLon(d)) % 360) + 360) % 360;
  return { lit: (1 - Math.cos(away * D) * c(m.lat)) / 2, growing: away < 180 };
}

export interface Look { heading: number; alt: number }
/** 站在這裡，那個方向在哪：方位（真北順時針）和高度（負的就是在地板下面） */
export function lookAt(from: Spot, v: Vec, near = 0): Look {
  const up: Vec = [c(from.lat) * c(from.lon), c(from.lat) * s(from.lon), s(from.lat)];
  const east = -s(from.lon) * v[0] + c(from.lon) * v[1];
  const north = -s(from.lat) * c(from.lon) * v[0] - s(from.lat) * s(from.lon) * v[1] + c(from.lat) * v[2];
  const alt = Math.asin(Math.min(1, Math.max(-1, up[0] * v[0] + up[1] * v[1] + up[2] * v[2]))) / D;
  return { heading: (Math.atan2(east, north) / D + 360) % 360, alt: alt - near * c(alt) };
}
export const sunFrom = (from: Spot, at: number) => lookAt(from, sunAt(at));
/** 月亮很近，站在地面看會比從地心看低最多 0.95 度 */
export const moonFrom = (from: Spot, at: number) => lookAt(from, moonAt(at), 0.95);
/** 太陽上緣剛好碰到地平線（含折射） */
export const RISE = -0.833;

const formats = new Map<string, Intl.DateTimeFormat>();
/** 那個時區現在的時鐘 */
export function clock(at: number, zone = 'Asia/Taipei') {
  // 建一次很貴，拖太陽的時候每格要問十幾次
  let format = formats.get(zone);
  if (!format) formats.set(zone, (format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })));
  const p = Object.fromEntries(format.formatToParts(at).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  return { hour, minute: Number(p.minute), text: `${hour}:${p.minute}`, day: Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) / 86400000 };
}
/** 清晨、上午……：人講時間的方式 */
export const part = (hour: number) => (hour < 5 ? '半夜' : hour < 8 ? '清晨' : hour < 12 ? '上午' : hour < 14 ? '中午' : hour < 18 ? '下午' : hour < 23 ? '晚上' : '半夜');
/** 比起臺北的日期，那邊是哪一天 */
export function dayWord(there: number, here: number) { return there < here ? '昨天' : there > here ? '明天' : '今天'; }

export const CITIES: (Spot & { zone: string })[] = ([
  ['紐約', 40.7128, -74.006, 'America/New_York'], ['倫敦', 51.5074, -0.1278, 'Europe/London'], ['聖保羅', -23.5505, -46.6333, 'America/Sao_Paulo'],
  ['利馬', -12.0464, -77.0428, 'America/Lima'], ['開羅', 30.0444, 31.2357, 'Africa/Cairo'], ['開普敦', -33.9249, 18.4241, 'Africa/Johannesburg'],
  ['拉哥斯', 6.5244, 3.3792, 'Africa/Lagos'], ['洛杉磯', 34.0522, -118.2437, 'America/Los_Angeles'], ['檀香山', 21.3069, -157.8583, 'Pacific/Honolulu'],
  ['雪梨', -33.8688, 151.2093, 'Australia/Sydney'], ['東京', 35.6812, 139.7671, 'Asia/Tokyo'], ['杜拜', 25.2048, 55.2708, 'Asia/Dubai'],
  ['墨西哥城', 19.4326, -99.1332, 'America/Mexico_City'], ['巴黎', 48.8566, 2.3522, 'Europe/Paris'], ['布宜諾斯艾利斯', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'],
] as const).map(([name, lat, lon, zone]) => ({ name, lat, lon, zone }));
