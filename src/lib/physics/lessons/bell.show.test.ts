import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import type { Loop } from '@/lib/kit/loop';
import { grade, SHEET_LIMIT, type Sheet } from './bell';
import { mountBell } from './bell.show';

/** bell.astro 裡被程式抓來用的那些東西，沒有樣子，只有掛勾 */
const two = (make: (i: number) => string) => [0, 1].map(make).join('');
const PAGE = `<div id="bl-hall" data-mode="sheet" data-idle>
  <p>${two(() => '<i data-photon></i>')}</p>
  ${['a', 'b'].map((side) => `<section data-booth="${side}"><div data-dome></div>${two((i) => `<i data-say="${i}"></i><button data-cell="${i}"></button><div><b data-disc="${i}"></b><output data-deg></output></div>`)}<b data-circles></b></section>`).join('')}
  ${[0, 1, 2, 3].map((q) => `<div data-q="${q}"><i data-fill></i><p data-got></p></div>`).join('')}
  <div id="bl-bell"><i class="rays"></i><svg></svg></div><i data-pips="75"></i><i data-pips="25"></i>
  <div><i id="bl-flag"></i><i id="bl-puck"></i></div><i id="bl-mallet"></i>
  <div id="bl-nixie"><span></span><span></span><span></span></div>
  <div id="bl-keys"><button id="bl-go"></button><button id="bl-all"></button><button id="bl-best"></button><button id="bl-mode" aria-checked="false"></button></div>
  <p id="bl-told"></p><b id="bl-calc"></b><b id="bl-s"></b>
</div>`;

interface Work {
  loop: Loop;
  sheet: Sheet;
  state(): { mode: 'sheet' | 'photon'; playing: string | null; rate?: number };
}
const $ = <T extends HTMLElement = HTMLButtonElement>(q: string) => document.querySelector<T>(q)!;
const texts = (q: string) => [...document.querySelectorAll(q)].map((el) => el.textContent);
const cell = (n: number) => $(`[data-booth=${n < 2 ? 'a' : 'b'}] [data-cell="${n % 2}"]`);
const told = () => $('#bl-told').textContent!;
const QUESTION = ['都藍', '甲藍乙紅', '甲紅乙藍', '都紅'];

/** 開一間新的考場，時間用 wait 推 */
function open() {
  document.body.innerHTML = PAGE;
  mountBell($<HTMLElement>('#bl-hall'));
  const work = window.__work as Work;
  loops.push(work.loop);
  /** 一路看著：十六種全試的時候，四塊牌子講的一定是眼前那張便條紙（一張停 0.28 秒） */
  const wait = (seconds: number) => {
    for (let n = Math.round(seconds * 60); n > 0; n--) {
      work.loop.step();
      if (n % 7) continue;
      if (work.state().playing === 'all') expect(texts('[data-got]')).toEqual(grade(work.sheet).map((ok) => (ok ? '100%' : '0%')));
    }
  };
  const write = (sheet: number[]) => sheet.forEach((v, n) => { cell(n).click(); if (v) cell(n).click(); });
  return { work, wait, write };
}

/** 演完了：每個鍵都能按、便條紙點了會變、牌子和判語講同一件事 */
function settled({ work }: ReturnType<typeof open>) {
  expect(work.state().playing).toBeNull();
  for (const id of ['go', 'all', 'best', 'mode']) expect($(`#bl-${id}`).disabled).toBe(false);
  const got = texts('[data-got]');
  const full = [...work.sheet.a, ...work.sheet.b].every((v) => v !== null);
  if (work.state().mode === 'sheet' && full && got[0] !== '—') {
    expect(got).toEqual(grade(work.sheet).map((ok) => (ok ? '100%' : '0%')));
    const wrong = /「([^」]+)」(?:那題整題全錯|還是全錯|整題全錯)/.exec(told());
    if (wrong) expect(got[QUESTION.indexOf(wrong[1])]).toBe('0%');
  }
  for (const n of [0, 1, 2, 3]) {
    const before = JSON.stringify(work.sheet);
    cell(n).click();
    expect(JSON.stringify(work.sheet)).not.toBe(before);
    cell(n).click();
  }
}

let loops: Loop[] = [];
beforeEach(() => {
  history.replaceState(null, '', '?debug');
  class Watch { observe() {} disconnect() {} }
  vi.stubGlobal('ResizeObserver', Watch);
  vi.stubGlobal('IntersectionObserver', Watch);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('scrollBy', () => {});
  Element.prototype.animate = () => ({ cancel() {} }) as unknown as Animation;
});
afterEach(() => {
  loops.forEach((loop) => loop.destroy());
  loops = [];
  vi.unstubAllGlobals();
});

describe('考場', () => {
  it('寫滿、開考、考完：七成五，判語講的那題就是牌子上 0% 的那題', () => {
    const show = open();
    show.wait(2);
    show.write([0, 1, 1, 0]);
    $('#bl-go').click();
    expect($('#bl-go').disabled).toBe(true);
    show.wait(8);
    expect(show.work.state().rate).toBe(SHEET_LIMIT);
    expect(told()).toMatch(/^七成五，差一口氣。/);
    settled(show);
  });

  it('考到一半按「十六種全試」：那一場不算，全試照樣從頭敲到尾，小抄還給人家', () => {
    // 第一場 7.4 秒演完：慢慢考的前三題、愈考愈快、槌子舉起來（6.4）、砝碼在飛（6.9）都要試到
    for (const when of [0, 0.9, 2.2, 2.8, 6.4, 6.9]) {
      const show = open();
      show.write([0, 1, 1, 0]);
      $('#bl-go').click();
      show.wait(when);
      expect(show.work.state().playing).toBe('exam');
      $('#bl-all').click();
      expect(show.work.state().playing).toBe('all');
      show.wait(5);
      expect(show.work.sheet).toEqual({ a: [0, 1], b: [1, 0] });
      expect([...document.querySelectorAll('[data-pips]')].map((el) => el.children.length)).toEqual([8, 8]);
      expect(told()).toMatch(/^八張七成五、八張兩成五/);
      settled(show);
    }
  });

  it('考到一半換光子、換回來，不會有上一場的判語冒出來', () => {
    for (const when of [0.1, 2.5, 6.4, 6.9]) {
      const show = open();
      show.write([0, 0, 0, 0]);
      $('#bl-go').click();
      show.wait(when);
      $('#bl-mode').click();
      const said = told();
      show.wait(8);
      expect(told()).toBe(said);
      expect(show.work.state().rate).toBeUndefined();
      settled(show);
    }
  });

  it('考試中便條紙和「轉回最高的」是鎖著的，考完就開', () => {
    const show = open();
    $('#bl-mode').click();
    $('#bl-go').click();
    show.wait(1);
    expect($('#bl-best').disabled).toBe(true);
    expect(cell(0).disabled).toBe(true);
    show.wait(8);
    expect(told()).toMatch(/%/);
    settled(show);
  });

  it('隨便亂按也不會卡死', () => {
    const rng = createRng(21);
    const keys = ['#bl-go', '#bl-all', '#bl-all', '#bl-best', '#bl-mode'];
    for (let round = 0; round < 5; round++) {
      const show = open();
      for (let n = 0; n < 14; n++) {
        if (rng.chance(0.4)) cell(rng.int(0, 3)).click();
        else $(keys[rng.int(0, keys.length - 1)]).click();
        show.wait(rng.next() * 1.6);
      }
      show.wait(8);
      settled(show);
    }
  });

  it('看過十六種全試之後，不再叫人去按它', () => {
    const show = open();
    show.write([0, 0, 0, 0]);
    for (let n = 0; n < 3; n++) { $('#bl-go').click(); show.wait(n ? 4.5 : 8); }
    expect(told()).toContain('十六種全試給你看');
    $('#bl-all').click();
    show.wait(5);
    $('#bl-go').click();
    show.wait(4.5);
    expect(told()).toContain('換一對光子');
    expect(told()).not.toContain('補補看');
  });
});
