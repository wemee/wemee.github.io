/**
 * 一課解開了：綁一條「到此一通」、訊息往下走一段、給下一課的門。
 *   import { finish } from '@/components/rf/finish';
 *   finish('fresnel');                       // 文字用 story.ts 的 solved
 *   finish('fresnel', '桿子拔到 8 公尺就過了。');   // 或自己講一句，會接在前面
 * RfLayout 已經放好要用的面板。重複呼叫沒關係，布條會再甩一次。
 * 直排時面板疊在地圖下緣，接著玩（或按叉叉）就收到只剩下一課的門。
 */
import { reducedMotion } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { PLACES } from '@/lib/rf/map/places';
import { drawRibbon, RIBBON_COLORS } from '@/lib/rf/map/ribbon';
import { lessonOf, LESSONS, type LessonSlug } from '@/lib/rf/map/story';
import { trek } from '@/lib/rf/map/trek';

/** 看得到布條的最短時間：連按發話鍵的人，面板不要一出來就收掉 */
const LINGER = 1500;
let untie: (() => void) | undefined;

export function finish(slug: LessonSlug, line = ''): void {
  trek.finish(slug);
  const box = document.querySelector<HTMLElement>('#rf-finish');
  if (!box) return;
  const lesson = lessonOf(slug);
  box.querySelector('.line')!.textContent = [line, lesson.solved].filter(Boolean).join('');
  const first = box.hidden;
  box.hidden = false;
  untie?.();
  untie = tie(box.querySelector('canvas')!, slug);
  if (!first) return;
  tuckable(box);
  box.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/** 收起來的樣子只有直排才有（RfLayout 的 .is-tucked），攤開時面板不擋路，掛著這個 class 也沒差 */
function tuckable(box: HTMLElement) {
  const shown = performance.now();
  const abort = new AbortController();
  const tuck = () => {
    box.classList.add('is-tucked');
    abort.abort();
  };
  box.querySelector('.tuck')!.addEventListener('click', () => {
    tuck();
    // 叉叉不見了，焦點交給留下來的那顆
    box.querySelector<HTMLElement>('.rf-key')!.focus({ preventScroll: true });
  }, { signal: abort.signal });
  // 捲頁滑過地圖不算接著玩，要碰到控制項才算
  box.closest('.rf-stage')?.addEventListener('pointerdown', (e) => {
    const target = e.target as Element;
    if (!box.contains(target) && target.closest('button, a, [role=slider], input, select') && performance.now() - shown > LINGER) tuck();
  }, { signal: abort.signal });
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
    if (!w) {
      // 收起來了，等再看得到
      raf = seen ? requestAnimationFrame(draw) : 0;
      return;
    }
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
