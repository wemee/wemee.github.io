/** 示範演到一半被碰：結果要和「打開就照邀請句做」一樣。另外兩件：折行、跟順序有關的那幾句話。都用真的課來測 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CellDef } from './live/cell';
import { cellRoot, fakeDom, layOut } from './live/fakeDom';
import { mountCell } from './live/mount';
import { renderCode, sentence } from './live/render';
import { wrapWell } from './steady';
import cleaning from './cells/ds/data-analysis/02-data-cleaning';
import eda from './cells/ds/data-analysis/03-eda';
import features from './cells/ds/data-analysis/05-feature-engineering';
import testing from './cells/ds/data-analysis/06-statistical-testing';
import model from './cells/ds/data-analysis/07-analysis-to-model';
import project from './cells/ds/data-analysis/08-project';

fakeDom();

describe('示範途中接手', () => {
  let frames: FrameRequestCallback[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => {});
  });
  /** 讓時間走 ms 毫秒，每 100 毫秒一幀 */
  const pass = async (ms: number) => {
    for (let t = 0; t < ms; t += 100) {
      await vi.advanceTimersByTimeAsync(100);
      frames.splice(0).forEach((f) => f(performance.now()));
    }
  };

  const open = (def: CellDef<any>) => {
    const root = cellRoot(renderCode(def.code, def.params), sentence(def.invite));
    const cell = mountCell(root, def);
    const slots = [...root.querySelectorAll<HTMLElement>('.code [data-slot]')];
    slots.forEach((el, i) => layOut(el.matches('.sw') ? el.parentElement! : el, [i * 100, 0, 40, 27]));
    const x = (name: string) => slots.findIndex((el) => el.dataset.slot === name) * 100;
    const fire = (type: string, at: number, target: Element = root.querySelector('.code')!) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: at, clientY: 13, pointerType: 'mouse', pointerId: 1, detail: 1 }));
    return {
      cell,
      root,
      fire,
      x,
      say: () => root.querySelector('[data-say]')!.textContent,
      tap: (name: string, side = 10) => ['pointerdown', 'pointerup', 'click'].forEach((type) => fire(type, x(name) + side)),
    };
  };

  /** 示範還沒動手、剛動完、停著給人看、快收了 */
  const moments = [300, 700, 1200, 2500, 3300];
  const cases: [string, CellDef<any>, string, unknown, RegExp][] = [
    ['02 點 drop_duplicates()', cleaning, 'drop', true, /116 個人不見了/],
    ['03 點 columns', eda, 'cols', true, /0\.97/],
    ['07 點 sex', model, 'sex', '1', /10% 變成 62%/],
    ['08 點 "fare"', project, 'fare', false, /只少猜對 7 個人/],
    // 牌子要動畫跑起來才發，這裡只看數字變成 1
    ['06 點 range 裡的 0', testing, 'times', 1, /./],
  ];
  it.each(cases)('%s，什麼時候點結果都一樣', async (_, def, name, want, said) => {
    for (const ms of moments) {
      // 數字點左半邊是減、右半邊是加；開關點哪裡都一樣
      for (const side of name === 'times' ? [5, 35] : [20]) {
        const it = open(def);
        void it.cell.demo();
        await pass(ms);
        it.tap(name, side);
        await pass(100);
        expect(it.cell.values, `第 ${ms} 毫秒`).toEqual({ ...Object.fromEntries(Object.entries(def.params).map(([k, p]: any) => [k, p.value])), [name]: want });
        expect(it.say(), `第 ${ms} 毫秒`).toMatch(said);
        it.cell.destroy();
      }
    }
  });

  it('抓著示範正在拖的數字，就從那裡接著拖；只是要捲頁就回到開頭', async () => {
    const it = open(features);
    void it.cell.demo();
    await pass(1500);
    const from = it.cell.values.hi;
    expect(from).toBeLessThan(11);
    it.fire('pointerdown', it.x('hi') + 20);
    it.fire('pointermove', it.x('hi') + 26);
    it.fire('pointerup', it.x('hi') + 26);
    expect(it.cell.values.hi).toBe(from);
    it.cell.destroy();

    const again = open(features);
    void again.cell.demo();
    await pass(1500);
    again.fire('pointerdown', 300, again.root.querySelector('canvas')!);
    again.fire('pointercancel', 300, again.root.querySelector('canvas')!);
    expect(again.cell.values.hi).toBe(11);
    // 不是操作，不算執行過
    expect(again.root.querySelector('[data-count]')!.textContent).toBe('');
    again.cell.destroy();
  });

  it('08 那 23 個人只介紹一次，之後每一下都說少猜對幾個', async () => {
    const it = open(project);
    const said: string[] = [];
    for (const name of ['age', 'family', 'age', 'pclass', 'family', 'age', 'pclass', 'age']) {
      it.tap(name, 20);
      await pass(100);
      said.push(it.say()!);
    }
    expect(said.filter((s) => s.includes('23 個人'))).toHaveLength(1);
    const after = said.slice(said.findIndex((s) => s.includes('23 個人')) + 1);
    expect(after.length).toBeGreaterThan(1);
    for (const s of after) expect(s).toMatch(/猜對/);
    it.cell.destroy();
  });

  it('碰過以後就不再放回去', async () => {
    const it = open(project);
    it.tap('sex');
    await pass(100);
    it.tap('fare');
    expect(it.cell.values).toMatchObject({ sex: false, fare: false });
    it.cell.destroy();
  });
});

describe('折行', () => {
  const lines = (def: CellDef<any>) => {
    const code = document.createElement('div');
    code.innerHTML = renderCode(def.code, def.params);
    const before = code.textContent;
    wrapWell(code);
    expect(code.textContent).toBe(before);
    code.querySelectorAll('wbr').forEach((el) => el.replaceWith('|'));
    return code;
  };
  it('一長串的呼叫，在左括號後面和 .method 前面可以折', () => {
    expect(lines(cleaning).textContent).toContain('clean["age"]|.fillna(|clean["age"]|.median())');
    expect(lines(project).textContent).toContain('RandomForestClassifier(|n_estimators=200');
  });
  it('數字跟著它的名字，黃色方塊跟著它的字', () => {
    const together = (def: CellDef<any>) => [...lines(def).querySelectorAll('.slot:not(.sw)')].map((el) => el.parentElement!.textContent);
    expect(together(model)).toEqual(['pclass=3,', 'sex=0,', 'age=28,', 'fare=8,', 'family_size=1)']);
    expect(together(eda)).toEqual(['index="sex",']);
    expect(lines(eda).querySelector<HTMLElement>('.snip')!.style.whiteSpace).toBe('nowrap');
  });
});
