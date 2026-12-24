/**
 * 輸了：墨從對面潑過來。這裡只算每一點的墨什麼時候到，不碰畫布。
 *
 * 頁面上有些字（導覽列、靜音鈕）會跟著反白，墨就一定要蓋得到它們。字排在哪裡跟著視窗寬度變，墨的邊又是亂的，
 * 碰巧蓋到不算數，所以由頁面量好交進來（soak），墨自己往那邊多流一條。
 */
import { clamp, ease } from '@/lib/kit/juice';
import type { Layout } from './layout';
import { smooth, texAt } from './ink';

export interface Box { x: number; y: number; w: number; h: number }

/** 潑完之後，墨到 when 等於多少的地方 */
export const reach = (tall: boolean): number => (tall ? 0.62 : 0.3);
export const reachAt = (tall: boolean, age: number): number => ease.outCubic(clamp((age - 0.5) / 2.6, 0, 1)) * (reach(tall) + 0.12) - 0.12;

/** soak 裡最晚濕的地方。要比 reach 早一截，濕透了才不會只沾到毛邊 */
const SOAKED = 0.16;

/** 墨什麼時候會到 (x, y)：離對面多遠，加上幾層雜訊，邊緣才會有指頭和毛邊 */
export function floodMap(l: Layout, soak: readonly Box[] = []): (x: number, y: number) => number {
  const { width: W, floor: F, tall, man } = l;
  const [wide, thin] = tall ? [0.26, 0.17] : [0.42, 0.24];
  const pour = (x: number, y: number) => {
    const near = tall ? y / F : 1 - x / W;
    const finger = tall ? texAt(x * 3.4, y * 0.5 + 60) : texAt(x * 0.5 + 60, y * 3.4);
    const ragged = (texAt(x * 0.9 + 400, y * 0.9) - 0.5) * wide + (finger - 0.5) * thin + (texAt(x * 2.3 + 60, y * 2.3 + 700) - 0.5) * 0.1 + (texAt(x * 6, y * 6 + 900) - 0.5) * 0.03;
    // 下緣收在桌面上方，不淹到結算的字
    return near + ragged + 1.4 * smooth(F * 0.8, F + man * 0.7, y + (texAt(x * 1.6, 33) - 0.5) * man * 2.6);
  };
  const run = (b: Box, x: number, y: number) => {
    const dx = Math.max(b.x - x, 0, x - b.x - b.w);
    const dy = Math.max(b.y - y, 0, y - b.y - b.h);
    const far = Math.hypot(dx, dy);
    if (far > man * 5) return Infinity;
    const along = tall ? 0.5 : clamp((W - x) / Math.max(1, W - b.x), 0, 1);
    // 越靠近來處墨越厚，到尾巴只剩薄薄一條；下緣有幾道往下滴
    const thick = 0.25 + 2.6 * (1 - along) ** 1.3 + (dy > dx ? 2.4 * smooth(0.54, 0.74, texAt(x * 2.6 + 90, y * 0.22 + 640)) : 0);
    const spill = man * (thick * (0.35 + 1.3 * texAt(x * 1.5 + 210, y * 1.5)) + (texAt(x * 7, y * 7 + 300) - 0.5) * 0.3);
    return SOAKED * along + (texAt(x * 0.7 + 30, y * 3.6) - 0.5) * 0.09 + Math.max(0, far - Math.max(4, spill)) * 0.02;
  };
  return (x, y) => soak.reduce((soonest, b) => Math.min(soonest, run(b, x, y)), pour(x, y));
}
