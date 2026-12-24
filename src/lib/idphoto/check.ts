/** 退件官：照著規格一項一項看，回一句人話。看不出來的就不要裝懂。 */
import { headRange, type Measure, type Side } from './fit';
import type { Backdrop, Line } from './head';
import type { Spec } from './specs';

export interface Verdict {
  id: 'head' | 'place' | 'tilt' | 'turned' | 'mouth' | 'edge' | 'backdrop' | 'sharp';
  ok: boolean;
  /** 不到退件的程度，但值得看一眼 */
  soft?: boolean;
  /** 線是猜的，要使用者看過才算數 */
  ask?: Line;
  say: string;
}

const cm = (mm: number) => (Math.round(mm) / 10).toFixed(1);

export interface Facts {
  measure: Measure | null;
  /** 框超出原圖幾公釐 */
  spill: number;
  /** 頭擺到最好的位置，框還是會從這幾邊超出去：照片拍太近，重新對齊也沒用 */
  tight?: Side[];
  dpi: number;
  backdrop: Backdrop | null;
  /** 哪條線還只是猜的 */
  guessed?: Line | null;
  /** 上下唇中間的縫佔額頭到下巴多少；看不出來是 null */
  lips?: number | null;
  /** 臉轉開多少 */
  turned?: number;
}

/** 上下唇的縫：這個以上一定看得到牙齒／可能看得到，提醒就好／這個以下是閉的。其他分不出來，就不講 */
const TEETH = 0.056;
const MAYBE = 0.036;
const CLOSED = 0.016;
/** 轉頭轉到這裡，另一邊的耳朵就看不到了 */
const TURNED = 0.18;
/** 正面照都在這以下，超過就提醒 */
const ASKEW = 0.115;
/** 兩側被東西佔掉這麼多就提醒。50 張國會官方肖像裡，素色背景的都在 0.02 以下，背後有旗子的多半超過 */
const CLUTTER = 0.06;
const ROOM: Record<Side, string> = { top: '頭上', right: '兩旁', bottom: '下巴下面', left: '兩旁' };
const BUSY = '背景有東西，或影子太重。';

/** 排在前面的先講 */
export function inspect(spec: Spec, { measure: m, spill, tight = [], dpi, backdrop, guessed = null, lips = null, turned = 0 }: Facts): Verdict[] {
  const out: Verdict[] = [];
  if (m) {
    const [min, max] = headRange(spec);
    const rule = spec.head ? '規定' : '建議';
    const small = m.head < min - 0.05;
    const big = m.head > max + 0.05;
    const inside = !small && !big;
    if (inside && guessed) out.push({ id: 'head', ok: false, soft: true, ask: guessed, say: guessed === 'chin' ? '下巴用猜的，線對嗎？' : '頭頂用猜的，線對嗎？' });
    else out.push({
      id: 'head',
      ok: inside,
      soft: !spec.head,
      // 差不到 0.05 公分時，兩個數字寫出來會一樣
      say: inside
        ? `頭 ${cm(m.head)} 公分`
        : cm(m.head) === cm(small ? min : max)
          ? `頭太${small ? '小' : '大'}，比${rule}的 ${cm(m.head)} 公分${small ? '少' : '多'}一點點。`
          : small ? `頭太小，才 ${cm(m.head)} 公分。${rule}至少 ${cm(min)}。` : `頭太大，${cm(m.head)} 公分。${rule}最多 ${cm(max)}。`,
    });
    const nearTop = m.top < (spec.top?.[0] ?? 1);
    const lowTop = spec.top ? m.top > spec.top[1] : m.bottom < 1.5;
    const eyes = spec.eyes && (m.eyes < spec.eyes[0] ? '眼睛太低，往上一點。' : m.eyes > spec.eyes[1] ? '眼睛太高，往下一點。' : '');
    const aside = Math.abs(m.aside) > spec.w * 0.06;
    out.push({
      id: 'place',
      ok: !nearTop && !lowTop && !eyes && !aside,
      say: nearTop ? '頭頂快撞到上緣了，往下一點。' : lowTop ? '下巴太低，往上一點。' : eyes || (aside ? `人偏${m.aside > 0 ? '右' : '左'}了，往${m.aside > 0 ? '左' : '右'}一點。` : '有在中間'),
    });
    const tilt = Math.round(Math.abs(m.tilt));
    out.push({ id: 'tilt', ok: tilt < 5, say: tilt < 5 ? '頭是正的' : `頭歪了 ${tilt} 度。` });
  }
  if (turned > ASKEW) out.push({ id: 'turned', ok: false, soft: turned <= TURNED, say: turned > TURNED ? '臉沒有正對鏡頭。' : '臉好像沒正對鏡頭。' });
  if (spec.shut && lips !== null && (lips > MAYBE || lips < CLOSED))
    out.push({ id: 'mouth', ok: lips < CLOSED, soft: lips <= TEETH, say: lips < CLOSED ? '嘴巴有閉' : lips <= TEETH ? '嘴巴好像沒閉，露牙齒會被退。' : '嘴巴沒閉，露牙齒會被退。' });
  const room = [...new Set(tight.map((side) => ROOM[side]))].join('和');
  out.push({ id: 'edge', ok: spill < 0.3, say: spill < 0.3 ? '沒有超出照片' : room ? `照片拍太近，換一張${room}留多一點的。` : '框跑出照片外了，會印出白邊。' });
  // 沖印機用 300，但眼睛分得出來的是 250 以下；差一點點就叫人重拍是白忙
  const sharp = Math.round(dpi);
  out.push({
    id: 'sharp',
    ok: sharp >= 250,
    soft: sharp >= 200,
    say: sharp >= 250 ? `畫質夠，${sharp} DPI` : sharp >= 200 ? `照片有點小，${sharp} DPI。還能印，近看會軟。` : `照片太小，只有 ${sharp} DPI，會糊。`,
  });
  if (backdrop && spec.backdrop) {
    const { light, tint, spread, plain, clutter } = backdrop;
    const pale = light >= (spec.backdrop === 'white' ? 200 : 165) && tint <= (spec.backdrop === 'white' ? 26 : 60);
    const say = plain < 0.3 || spread > 60 ? BUSY : spec.backdrop === 'plain' || pale ? '' : spec.backdrop === 'light' ? '背景太深，要白的或淺色的。' : light < 200 ? '背景不夠白。' : '背景有顏色，要白的。';
    const beside = !say && clutter > CLUTTER;
    out.push({ id: 'backdrop', ok: !say && !beside, soft: beside, say: say || (beside ? '你旁邊好像有東西。背景要乾淨。' : { white: '背景夠白', light: '背景夠淺', plain: '背景是素的' }[spec.backdrop]) });
  }
  return out;
}

/** 最該先講的那一句；都過了回 null */
export const worst = (list: Verdict[]): Verdict | null => list.find((v) => !v.ok && !v.soft) ?? list.find((v) => !v.ok) ?? null;
