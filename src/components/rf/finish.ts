/**
 * 一課解開了：綁一條「到此一通」、訊息往下走一段、給下一課的門。
 *   import { finish } from '@/components/rf/finish';
 *   finish('fresnel');                       // 文字用 story.ts 的 solved
 *   finish('fresnel', '桿子拔到 8 公尺就過了。');   // 或自己講一句，會接在前面
 * RfLayout 已經放好要用的面板。重複呼叫沒關係，布條會再甩一次。
 */
import { reducedMotion } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { PLACES } from '@/lib/rf/map/places';
import { drawRibbon, RIBBON_COLORS } from '@/lib/rf/map/ribbon';
import { lessonOf, LESSONS, type LessonSlug } from '@/lib/rf/map/story';
import { trek } from '@/lib/rf/map/trek';

export function finish(slug: LessonSlug, line = ''): void {
  trek.finish(slug);
  const box = document.querySelector<HTMLElement>('#rf-finish');
  if (!box) return;
  const lesson = lessonOf(slug);
  box.querySelector('.line')!.textContent = [line, lesson.solved].filter(Boolean).join('');
  if (box.hidden) holdMap(box.closest<HTMLElement>('.rf-stage'));
  box.hidden = false;
  tie(box.querySelector('canvas')!, slug);
  box.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/** 直排時布條插在地圖和儀器中間。地圖停在原來的高度，不要為了讓位縮水；轉了方向才重算 */
function holdMap(stage: HTMLElement | null) {
  const map = stage?.querySelector('.rf-map');
  if (!stage || !map) return;
  stage.style.setProperty('--rf-map', `${map.clientHeight}px`);
  const wide = innerWidth;
  const free = () => {
    if (innerWidth === wide) return;
    stage.style.removeProperty('--rf-map');
    removeEventListener('resize', free);
  };
  addEventListener('resize', free);
}

/** 在一張 canvas 上綁布條並一直飄；離開畫面就停 */
export function tie(canvas: HTMLCanvasElement, slug: LessonSlug, { fly = true } = {}): () => void {
  const index = LESSONS.findIndex((l) => l.slug === slug);
  const ctx = canvas.getContext('2d')!;
  const date = trek.done(slug)?.slice(5).replace('-', '.') ?? '';
  const still = reducedMotion();
  const t0 = performance.now();
  let raf = 0;
  let seen = true;
  if (fly) {
    sound.noise({ attack: 0.05, release: 0.28, gain: 0.16, filter: { type: 'bandpass', freq: 900, to: 2600 } });
    sound.thud({ delay: 0.36, freq: 210, gain: 0.3, release: 0.1 });
    sound.chord(['D5', 'A5'], { delay: 0.5, strum: 0.11, gain: 0.22, type: 'triangle' });
  }
  const draw = (now: number) => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const t = (now - t0) / 1000;
    drawRibbon(ctx, {
      x: w * 0.42,
      y: h * 0.12,
      width: h * 0.125,
      text: '到此一通',
      small: `${PLACES[lessonOf(slug).place].name}${date}`,
      color: RIBBON_COLORS[index],
      time: still ? 0 : t,
      tied: still || !fly ? 1 : Math.min(1, t / 0.75),
    });
    if (!still && seen) raf = requestAnimationFrame(draw);
  };
  const watch = new IntersectionObserver(([e]) => {
    if (e.isIntersecting === seen) return;
    seen = e.isIntersecting;
    if (seen) raf = requestAnimationFrame(draw);
  });
  watch.observe(canvas);
  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    watch.disconnect();
  };
}
