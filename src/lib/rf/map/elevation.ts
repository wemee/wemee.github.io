/** 沿著山徑走的高度剖面：里程（公里）對海拔。步程表和路線條在建置時畫成 SVG */
import { trail } from './basemap';
import { ROUTE, type PlaceId } from './places';
import { heightAt, type Spot } from './terrain';
import { walkHours } from './walk';

export interface Station {
  place: PlaceId;
  km: number;
  m: number;
  /** 從上一站走過來要幾小時（往下山的方向） */
  hours: number;
}

export interface Elevation {
  points: { km: number; m: number }[];
  stations: Station[];
  km: number;
}

let once: Elevation | undefined;

export function elevation(): Elevation {
  if (once) return once;
  const points: Elevation['points'] = [];
  const stations: Station[] = [];
  let km = 0;
  trail.forEach((leg, i) => {
    const spots: Spot[] = leg.map(([x, y]) => ({ x, y }));
    if (!i) stations.push({ place: ROUTE[0], km: 0, m: Math.round(heightAt(spots[0].x, spots[0].y)), hours: 0 });
    spots.forEach((p, k) => {
      if (k) km += Math.hypot(p.x - spots[k - 1].x, p.y - spots[k - 1].y);
      if (k || !i) points.push({ km, m: heightAt(p.x, p.y) });
    });
    const end = spots[spots.length - 1];
    stations.push({ place: ROUTE[i + 1], km, m: Math.round(heightAt(end.x, end.y)), hours: walkHours(spots) });
  });
  return (once = { points, stations, km });
}

export const formatHours = (h: number): string => {
  const min = Math.max(1, Math.round((h * 60) / 5) * 5);
  const [a, b] = [Math.floor(min / 60), min % 60];
  return a ? `${a} 小時${b ? ` ${b} 分` : ''}` : `${b} 分`;
};
