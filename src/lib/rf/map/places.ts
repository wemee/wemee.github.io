/**
 * 歸零山一帶的地名。山是虛構的，地名就是訊號的故事：山頂歸零、山屋剩一格、登山口滿格。
 * 高度一律用 heightAt 現算，不要另外寫死。
 */
import { distanceKm } from './sight';
import { heightAt, type Spot } from './terrain';

export type PlaceKind = 'peak' | 'saddle' | 'hut' | 'cliff' | 'forest' | 'trailhead' | 'you' | 'stream';

export interface Place extends Spot {
  name: string;
  kind: PlaceKind;
}

const list = {
  // 路線上的六個點，由高到低
  you: { x: 5.38, y: 1.34, name: '稜線', kind: 'you' },
  saddle: { x: 6.5, y: 1.38, name: '喘氣鞍部', kind: 'saddle' },
  hut: { x: 6.38, y: 3.28, name: '一格山屋', kind: 'hut' },
  cliff: { x: 6.4, y: 5.2, name: '回音壁', kind: 'cliff' },
  forest: { x: 7.0, y: 6.6, name: '沙沙林', kind: 'forest' },
  trailhead: { x: 8.5, y: 6.94, name: '滿格登山口', kind: 'trailhead' },

  // 山頭
  zero: { x: 5.0, y: 1.22, name: '歸零山', kind: 'peak' },
  blocker: { x: 6.9, y: 3.86, name: '擋路尖', kind: 'peak' },
  another: { x: 7.96, y: 5.3, name: '還有一座', kind: 'peak' },
  flight: { x: 7.16, y: 1.44, name: '飛航山', kind: 'peak' },
  offline: { x: 3.26, y: 1.72, name: '斷訊山', kind: 'peak' },
  spinner: { x: 10.0, y: 1.56, name: '轉圈山', kind: 'peak' },
  roaming: { x: 12.1, y: 1.06, name: '漫遊山', kind: 'peak' },

  // 溪
  unread: { x: 5.7, y: 4.62, name: '未讀溪', kind: 'stream' },
  read: { x: 8.42, y: 3.9, name: '已讀溪', kind: 'stream' },
  noReply: { x: 2.9, y: 4.6, name: '不回溪', kind: 'stream' },
} satisfies Record<string, Place>;

export type PlaceId = keyof typeof list;
export const PLACES: Record<PlaceId, Place> = list;

/** 六課走的路線，由稜線往下 */
export const ROUTE = ['you', 'saddle', 'hut', 'cliff', 'forest', 'trailhead'] as const satisfies PlaceId[];

export const PEAKS = (Object.keys(list) as PlaceId[]).filter((id) => list[id].kind === 'peak');

export const heightOf = (id: PlaceId): number => Math.round(heightAt(list[id].x, list[id].y));

/** 這個位置算哪座山的範圍；附近沒有有名字的山就回 undefined */
export function mountainNear(p: Spot, withinKm = 0.75): Place | undefined {
  let best: Place | undefined;
  let least = withinKm;
  for (const id of PEAKS) {
    const d = distanceKm(p, list[id]);
    if (d < least) [best, least] = [list[id], d];
  }
  return best;
}
