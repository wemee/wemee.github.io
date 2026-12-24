/** 真的把格子掛起來操作：鍵盤什麼時候算在玩、示範演到一半來點會怎樣、報讀的字跟不跟得上 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CellDef } from '../live/cell';
import { cellRoot, fakeDom, layOut } from '../live/fakeDom';
import { mountCell } from '../live/mount';
import { renderCode } from '../live/render';
import sb3 from '../cells/rl/from-scratch/04-stable-baselines3';
import pg from '../cells/rl/from-scratch/05-policy-gradient';
import hill from '../cells/rl/from-scratch/06-reward-shaping';
import env from '../cells/rl/from-scratch/07-custom-env';
import { TRICKS } from './tricks';

fakeDom();

let clean = () => {};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  vi.stubGlobal('fetch', () => new Promise(() => {}));
});
afterEach(() => {
  clean();
  vi.useRealTimers();
});

const mount = (def: CellDef<any>) => {
  const root = cellRoot(renderCode(def.code, def.params));
  const cell = mountCell(root, def);
  const canvas = root.querySelector('canvas')!;
  layOut(canvas, [0, 300, 800, 400]);
  clean = () => cell.destroy();
  /** 按一個鍵，回傳瀏覽器還會不會照常處理（捲頁） */
  const press = (code: string, on: Element = document.body) => {
    const e = new KeyboardEvent('keydown', { code, key: code === 'Space' ? ' ' : code, bubbles: true, cancelable: true });
    on.dispatchEvent(e);
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    vi.advanceTimersByTime(20);
    return !e.defaultPrevented;
  };
  const slot = (name: string) => root.querySelector<HTMLElement>(`[data-slot=${name}]`)!;
  /** 像手指一樣點一下：按下、過一格畫面、放開 */
  const tap = async (name: string) => {
    const el = slot(name);
    const box = el.closest('.snip') ?? el;
    layOut(box, [100, 100, 60, 27]);
    const fire = (type: string) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 130, clientY: 113, pointerType: 'touch', pointerId: 1, detail: 1 }));
    fire('pointerdown');
    await vi.advanceTimersByTimeAsync(80);
    fire('pointerup');
    fire('click');
    await vi.advanceTimersByTimeAsync(20);
  };
  return { root, cell, canvas, press, tap, slot };
};

describe('捲頁的鍵', () => {
  const SCROLL = ['Space', 'ArrowDown', 'KeyS'];

  it('07：什麼都沒點就按空白鍵、下鍵，頁面照常捲，不會被拉進遊戲', () => {
    const { cell, press } = mount(env);
    for (const code of [...SCROLL, ...SCROLL]) expect(press(code), code).toBe(true);
    expect(cell.values.who).toBe('policy');
  });
  it('07：焦點在圖上，或已經換你玩，這幾個鍵才是「不動」', () => {
    const { cell, canvas, press } = mount(env);
    expect(press('Space', canvas)).toBe(false);
    expect(cell.values.who).toBe('you');
    for (const code of SCROLL) expect(press(code), code).toBe(false);
  });
  it('07：左右鍵不會捲頁，隨時可以接手', () => {
    const { cell, press } = mount(env);
    expect(press('ArrowLeft')).toBe(false);
    expect(cell.values.who).toBe('you');
  });
  it('06：沒有「不動」的遊戲，永遠不吃這幾個鍵', () => {
    const { canvas, press } = mount(hill);
    for (const code of SCROLL) expect(press(code, canvas), code).toBe(true);
  });
});

describe('示範演到一半，照邀請句點下去', () => {
  // 示範 0.52 秒時動手、3.9 秒時收回去：動手前、剛動完、快收回去前各點一次，結果都要跟邀請句說的一樣
  const WHEN = [300, 900, 3500];
  for (const [name, def, key, want] of [
    ['04 把 PPO 點成 DQN', sb3, 'algo', 'DQN'],
    ['07 點掉 fruit_x', env, 'x', false],
  ] as const)
    it(name, async () => {
      let shown = 0;
      for (const ms of WHEN) {
        const { cell, tap } = mount(def);
        void cell.demo();
        await vi.advanceTimersByTimeAsync(ms);
        if (cell.values[key] === want) shown++;
        await tap(key);
        expect(cell.values[key], `示範開始 ${ms} 毫秒後點`).toBe(want);
        // 示範停了，不會再自己改回去
        await vi.advanceTimersByTimeAsync(700);
        expect(cell.values[key]).toBe(want);
        cell.destroy();
      }
      expect(shown, '至少有幾次要真的點在示範改過的時候').toBe(2);
    });
});

describe('05 報讀的字', () => {
  it('每換一個動作就換一句；你按下去的那一刻，誇到的就是它說的那個', () => {
    const { canvas, slot, root } = mount(pg);
    const label = () => canvas.getAttribute('aria-label')!;
    const now = () => TRICKS.find((t) => new RegExp(`企鵝(在表演|做完)${t}`).test(label()))!;
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      seen.add(now());
      vi.advanceTimersByTime(700);
    }
    expect(seen.size).toBeGreaterThan(1);
    const doing = now();
    slot('yes').click();
    vi.advanceTimersByTime(20);
    expect(root.querySelector('[data-say]')!.textContent).toMatch(new RegExp(`^${doing}的機率`));
  });
});
