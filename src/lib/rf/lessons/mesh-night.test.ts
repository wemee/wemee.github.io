import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RfMap } from '../map/map';
import { createNight } from './mesh-night';

// 結局的時間靠地圖的迴圈，地圖離開畫面就沒有人叫 tick()。這裡假裝捲頁，看它會不會黑在那裡
let box = { top: 52, height: 670 };
let observed: () => void = () => {};
const done = vi.fn();
const step = vi.fn();

function setup() {
  document.body.innerHTML = '<div class="rf-stage"><div id="map"></div><div id="tale" hidden><ol><li></li><li></li><li></li><li></li><li></li><li></li></ol><p class="final"><span class="when"></span><span class="answer"></span></p><button class="skip"></button></div></div>';
  const el = document.querySelector<HTMLElement>('#map')!;
  el.getBoundingClientRect = () => ({ ...box, bottom: box.top + box.height }) as DOMRect;
  const map = { el, touch() {}, loop: { step } } as unknown as RfMap;
  const night = createNight({ map, still: false, arrived() {}, replied() {}, done });
  return { night, stage: document.querySelector('.rf-stage')!, tale: document.querySelector<HTMLElement>('#tale')! };
}
const scrollTo = (y: number) => {
  box = { ...box, top: 52 - y };
  vi.stubGlobal('scrollY', y);
};
const run = (night: ReturnType<typeof createNight>, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) night.tick(1 / 60);
};

beforeEach(() => {
  vi.stubGlobal('innerHeight', 800);
  scrollTo(0);
  vi.stubGlobal('IntersectionObserver', class {
    constructor(f: () => void) {
      observed = f;
    }
    observe() {}
  });
  Element.prototype.scrollIntoView = vi.fn();
  done.mockClear();
  step.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('等訪客在地圖前面才演', () => {
  it('停著不動，2.6 秒後開始', () => {
    const { night } = setup();
    const go = vi.fn();
    night.wait(2.6, go);
    run(night, 2.4);
    expect(go).not.toHaveBeenCalled();
    run(night, 0.4);
    expect(go).toHaveBeenCalledOnce();
  });
  it('往下讀的時候不演，回來停下來再演', () => {
    const { night } = setup();
    const go = vi.fn();
    night.wait(2.6, go);
    run(night, 1.2);
    scrollTo(300);
    run(night, 10);
    expect(go).not.toHaveBeenCalled();
    scrollTo(0);
    run(night, 2);
    expect(go).not.toHaveBeenCalled();
    run(night, 1);
    expect(go).toHaveBeenCalledOnce();
  });
  it('又喊了一次就不演了', () => {
    const { night } = setup();
    const go = vi.fn();
    let ok = true;
    night.wait(2.6, go, () => ok);
    run(night, 1);
    ok = false;
    run(night, 5);
    expect(go).not.toHaveBeenCalled();
  });
});

describe('演到一半', () => {
  it('地圖一口氣被捲走，迴圈停了也會天亮', () => {
    const { night, stage, tale } = setup();
    night.start();
    run(night, 5);
    expect(stage.classList.contains('is-night')).toBe(true);
    expect(night.dark).toBeGreaterThan(0.9);
    scrollTo(1400);
    observed();
    expect(stage.classList.contains('is-night')).toBe(false);
    expect(tale.hidden).toBe(true);
    expect(night.on).toBe(false);
    expect(night.dark).toBe(0);
    expect(step).toHaveBeenCalledWith(0);
    expect(done).toHaveBeenCalledExactlyOnceWith(false);
  });
  it('只動了一點點就繼續演，演完天會亮', () => {
    const { night, stage } = setup();
    night.start();
    run(night, 5);
    scrollTo(150);
    observed();
    expect(night.on).toBe(true);
    run(night, 25);
    expect(done).toHaveBeenCalledExactlyOnceWith(true);
    expect(stage.classList.contains('is-night')).toBe(false);
    expect(night.dark).toBeLessThan(0.05);
  });
});
