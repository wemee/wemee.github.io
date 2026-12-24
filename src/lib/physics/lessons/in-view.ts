import { reducedMotion } from '@/lib/kit/juice';

/**
 * 捲到「機器的頂」和「判語的底」都看得到；裝不下就以機器為準。
 * 手機上按鍵在機器下面，不捲的話鈴會在畫面外面響。
 */
export function bringIntoView(top: Element, bottom: Element): void {
  const room = top.getBoundingClientRect().top - 6;
  const need = bottom.getBoundingClientRect().bottom + 12 - window.innerHeight;
  const by = Math.min(room, Math.max(0, need));
  if (Math.abs(by) > 4) window.scrollBy({ top: by, behavior: reducedMotion() ? 'auto' : 'smooth' });
}
