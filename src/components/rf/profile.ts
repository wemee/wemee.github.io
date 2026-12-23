/**
 * 剖面圖（Profile.astro）。大小、解析度、字型晚到都自己處理，只管丟一條 sight 給它。
 *   const slice = mountProfile(document.querySelector('#slice')!, { from: '你', to: '山屋' });
 *   slice.show(sight(PLACES.you, PLACES.hut), { fresnel: true });
 * 兩端的名字會跟著課走；選項見 profile-view.ts。
 */
import { drawProfile, type ProfileOptions, type ProfileScale } from '@/lib/rf/map/profile-view';
import type { Sight } from '@/lib/rf/map/sight';

type Look = Omit<ProfileOptions, 'width' | 'height'>;

export function mountProfile(canvas: HTMLCanvasElement, base: Look = {}) {
  const ctx = canvas.getContext('2d')!;
  let last: { path: Sight; look: Look } | null = null;
  let scale: ProfileScale | null = null;
  const paint = () => {
    const [width, height] = [canvas.clientWidth, canvas.clientHeight];
    if (!last || !width || !height) return;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // 矮的時候邊也要窄一點，山才有地方長
    const pad = height < 100 ? { top: 17, bottom: 22, left: 12, right: 12 } : { top: 24, bottom: 20, left: 12, right: 12 };
    scale = drawProfile(ctx, last.path, { width, height, pad, ...last.look });
  };
  const watch = new ResizeObserver(paint);
  watch.observe(canvas);
  document.fonts?.load("13px 'Chocolate Classical Sans'", '擋路尖').then(paint);
  return {
    canvas,
    show(path: Sight, look: Look = {}) {
      last = { path, look: { ...base, ...look } };
      paint();
    },
    /** 公里、公尺和畫布上 px 的換算，要疊自己的東西時用；還沒畫過是 null */
    get scale() {
      return scale;
    },
    destroy: () => watch.disconnect(),
  };
}
