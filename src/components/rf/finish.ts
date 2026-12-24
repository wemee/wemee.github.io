/**
 * 一課解開了：綁一條「到此一通」、訊息往下走一段、給下一課的門。
 *   import { finish, tuck } from '@/components/rf/finish';
 *   finish('fresnel');                                     // 文字用 story.ts 的 solved
 *   finish('fresnel', '桿子拔到 8 公尺就過了。');              // 自己講一句，接在 solved 前面
 *   finish('fresnel', '沒有桿子也過了。', { whole: true });   // 整句換掉
 *   finish('fresnel', '', { scroll: false });              // 不要把布條捲進畫面
 *   tuck();                                                // 收到只剩下一課的門
 * RfLayout 已經放好要用的面板。重複呼叫沒關係，布條會再甩一次。
 * 碰到控制項（或按叉叉）就算接著玩，面板自己會收起來，之後不會再彈出來。
 */
import { reducedMotion } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { PLACES } from '@/lib/rf/map/places';
import { drawRibbon, RIBBON_COLORS } from '@/lib/rf/map/ribbon';
import { lessonOf, LESSONS, neighbours, type LessonSlug } from '@/lib/rf/map/story';
import { trek } from '@/lib/rf/map/trek';

/** 看得到布條的最短時間：連按發話鍵的人，面板不要一出來就收掉 */
const LINGER = 1500;
let untie: (() => void) | undefined;
const panel = () => document.querySelector<HTMLElement>('#rf-finish');

export function finish(slug: LessonSlug, line = '', { whole = false, scroll = true } = {}): void {
  trek.finish(slug);
  const box = panel();
  if (!box) return;
  box.querySelector('.line')!.textContent = whole ? line : line + lessonOf(slug).solved;
  // 首頁要六課都解開才演得出那一段，還沒走完就不要先答應
  if (!neighbours(slug).next && trek.streak === LESSONS.length) box.querySelector('.rf-key')!.textContent = '回整張地圖，看訊息走完全程';
  const first = box.hidden;
  box.hidden = false;
  untie?.();
  untie = tie(box.querySelector('canvas')!, slug);
  if (!first) return;
  tuckable(box);
  if (scroll) box.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/** 收到只剩下一課的門。布條還沒掛出來的時候叫，什麼都不會發生 */
export function tuck(): void {
  const box = panel();
  if (box && !box.hidden) box.classList.add('is-tucked');
}

function tuckable(box: HTMLElement) {
  const shown = performance.now();
  box.querySelector('.tuck')!.addEventListener('click', () => {
    tuck();
    // 叉叉不見了，焦點交給留下來的那顆
    box.querySelector<HTMLElement>('.rf-key')!.focus({ preventScroll: true });
  });
  // 捲頁滑過地圖不算接著玩，要碰到控制項才算
  const play = ({ target }: Event) => {
    const el = target as Element;
    if (!box.contains(el) && el.closest('button, a, [role=slider], input, select') && performance.now() - shown > LINGER) tuck();
  };
  const stage = box.closest('.rf-stage');
  stage?.addEventListener('pointerdown', play);
  stage?.addEventListener('keydown', (e) => (e as KeyboardEvent).key.startsWith('Arrow') && play(e));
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
      // 收起來了，零寬畫不了。等再看得到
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
