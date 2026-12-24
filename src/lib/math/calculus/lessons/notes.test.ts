/** 紙邊的筆記：照提示做，它就要寫出來。兩課都從頁面讀出有哪幾則，一則都不能漏 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 不畫的 canvas；減少動態效果打開，動畫直接到終點 */
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: (_, k) => (k === 'getImageData' ? () => ({ data: [] }) : () => {}), set: () => true })) as never;
class Watch { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', Watch);
vi.stubGlobal('IntersectionObserver', Watch);
vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 700, width: 900, height: 700 }) as DOMRect;
for (const [k, v] of [['clientWidth', 900], ['clientHeight', 700]] as const) Object.defineProperty(HTMLElement.prototype, k, { get: () => v });
HTMLElement.prototype.animate = (() => ({})) as never;

const tone = vi.fn();
vi.mock('@/lib/kit', async (original) => {
  const kit = await original<typeof import('@/lib/kit')>();
  return { ...kit, sound: { ...kit.sound, tone, noise() {}, click() {}, pluck() {}, thud() {}, chord() {} } };
});

const pageOf = (name: string) => readFileSync(`src/pages/math/calculus/${name}.astro`, 'utf8');
/** 頁面上有 id 的筆記 */
const idsOf = (page: string) => [...page.matchAll(/<Note id="([\w-]+)"/g)].map((m) => m[1]);
const notes = (page: string) => idsOf(page).map((id) => `<div data-note="${id}"><button class="note-hint"></button></div>`).join('');
const quizHtml = `<section data-quiz="test"><ol>${'<li data-goal><span class="sr"></span></li>'.repeat(2)}</ol><p class="quiz-say"></p></section>`;
const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const shown = () => [...document.querySelectorAll<HTMLElement>('[data-note].shown')].map((el) => el.dataset.note);
const press = (el: HTMLElement, key: string, times = 1) => {
  for (let i = 0; i < times; i++) el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
};
const grip = (label: string) => $(`[role="slider"][aria-label^="${label}"]`);
/** 喵了幾聲 */
const meows = () => tone.mock.calls.filter(([o]) => o.id === 'meow').length;
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  tone.mockClear();
});

describe('第 1 課', () => {
  const page = pageOf('slope-tangent');
  const open = async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="stage" data-stage>
      <b data-zoom></b><p class="both"><b data-left></b><b data-right></b></p>${'<i data-cell></i>'.repeat(6)}<p data-said></p>
      <div class="stage-tools"><button data-spook hidden></button><button data-circle></button></div></div></div>${notes(page)}${quizHtml}`;
    history.replaceState(null, '', '?debug');
    const { mountCat } = await import('./slope-tangent.mount');
    mountCat($('#stage'));
    return (window as never as { __work: { move(x: number): void; turn(d: number): void; s: { fur: number }; EARS: { sharp: number }; FLATS: number[] } }).__work;
  };
  const circle = async () => {
    $('[data-circle]').click();
    await wait(3000);
    return $('[data-said]').textContent;
  };

  it('轉、填滿、過關、嚇貓：每一則都寫得出來', async () => {
    const w = await open();
    // 減少動態的時候，示範停在放大三萬倍；先轉回 1 倍，再一格一格放大
    w.turn(-9);
    press(grip('鏡框'), 'ArrowRight', 30);
    expect($('[data-zoom]').textContent).toBe('1,000');
    expect(shown()).toEqual(['straight']);
    press(grip('鏡框'), 'ArrowRight', 20);
    expect(shown()).toEqual(['straight', 'limit']);
    w.move(w.FLATS[2]);
    expect(await circle()).toContain('不會滑下去');
    w.move(w.EARS.sharp);
    expect(await circle()).toContain('都是尖的');
    await wait(1500);
    expect($('[data-spook]').hidden).toBe(false);

    $('[data-spook]').click();
    await wait();
    expect(w.s.fur).toBe(1);
    expect(shown().sort()).toEqual(idsOf(page).sort());
    expect(meows()).toBe(1);
    expect($('[data-said]').textContent).toContain('一樣毛');

    // 毛豎著的時候，平地、尖耳朵、地板都一樣量不出來
    for (const x of [...w.FLATS, w.EARS.sharp, -4.3]) {
      w.move(x);
      expect(await circle()).toContain('量不出斜率');
    }
    $('[data-spook]').click();
    await wait();
    expect(w.s.fur).toBe(0);
    w.move(w.FLATS[1]);
    expect(await circle()).toContain('不會滑下去');
    $('[data-spook]').click();
    await wait();
    expect(w.s.fur).toBe(1);
  });

  it('還沒過關就點筆記的提示：貓只嚇一次，圈哪裡都不算答對', async () => {
    const w = await open();
    const { reveal } = await import('@/lib/math/paper');
    reveal('fur');
    await wait();
    expect(w.s.fur).toBe(1);
    expect(meows()).toBe(1);
    w.move(w.FLATS[2]);
    expect(await circle()).toContain('先摸摸牠');
    expect(document.querySelectorAll('[data-goal].done')).toHaveLength(0);
  });
});

describe('第 2 課', () => {
  const page = pageOf('chain-rule');
  const open = async () => {
    document.body.innerHTML = `<div data-sheet><div data-margin></div><div id="stage" data-stage><b data-fy></b><b data-gz></b><b data-all></b></div></div>
      <div data-sheet><div id="weave" data-stage><p data-said></p>${['f', 'g'].map((n) => `<button data-machine="${n}"><span></span></button>`).join('')}</div></div>${notes(page)}${quizHtml}`;
    const [{ mountTrain }, { mountWeave }] = [await import('./chain-rule.mount'), await import('./chain-weave.mount')];
    mountTrain($('#stage'));
    return mountWeave($('#weave'));
  };

  it('搖一圈、捏歪、推到翻面：每一則都寫得出來', async () => {
    const weave = await open();
    press(grip('第一顆齒輪'), 'ArrowRight', 36);
    expect(shown()).toEqual(['laps']);
    press(grip('第二顆齒輪'), 'ArrowRight', 3);
    expect(shown()).toEqual(['laps', 'bent']);
    // 一格 0.05：從 1 往左推到剛過 0，帶子變藍的那一格就要寫出來
    while (weave.look.x > 0.03) {
      expect(shown()).not.toContain('flip');
      press(grip('x 尺'), 'ArrowLeft');
    }
    press(grip('x 尺'), 'ArrowLeft', 2);
    expect(weave.look.x).toBeLessThan(0);
    expect(shown().sort()).toEqual(idsOf(page).sort());
  });

  it('換函數換到變藍也算翻面；往右推過 g 的山頂也算', async () => {
    await open();
    $('[data-machine="g"]').click();
    $('[data-machine="g"]').click();
    await wait();
    expect(shown()).toEqual(['flip']);

    vi.resetModules();
    const weave = await open();
    while (weave.look.x < 1.3) press(grip('x 尺'), 'ArrowRight');
    expect(shown()).toEqual(['flip']);
  });
});
