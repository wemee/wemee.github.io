import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineCell, PyError } from './cell';
import { cellRoot, fakeDom } from './fakeDom';
import { mountCell } from './mount';
import { call, defaults, flag, num, pick, settle, snip, stopOf, text } from './params';
import { parseCode, plain } from './parse';
import { renderCode } from './render';

fakeDom();

const params = {
  n: num(16, { values: [4, 8, 16, 32], label: 'n' }),
  lr: num(0.1, { min: 0, max: 1, step: 0.1, label: 'lr' }),
  on: flag(true, { label: 'on' }),
  kind: pick('a', ['a', 'b', 'c'], { label: 'kind' }),
  name: text('sin(x)', { label: 'name', max: 8 }),
  scale: snip(true, { label: 'scale' }),
  step: call({ label: 'step' }),
};
const code = `
  x = f([[n]], lr=[[lr]], ok=[[on]])  # 註解
  if x:
      y = x[[scale| * [[n]] ** -0.5]]
  plt.[[kind]]("[[name]]")
  [[step|loss.backward()]]
`;

describe('params', () => {
  it('小數刻度不會累積誤差，印出來的位數跟著 step 走', () => {
    expect(params.lr.stops).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]);
    expect(params.lr.show(0.3, {})).toBe('0.3');
  });
  it('亂給的值會收成合法的值', () => {
    expect(settle(params.n, 999)).toBe(32);
    expect(settle(params.n, 11)).toBe(8);
    expect(settle(params.kind, 'zzz')).toBe('a');
    expect(settle(params.name, 'a"b\\c\nd-------')).toBe('abcd----');
    expect(stopOf(params.n, 16)).toBe(2);
  });
  it('預設值不在刻度上就直接報錯', () => {
    expect(() => num(5, { values: [4, 8], label: 'x' })).toThrow(/不在刻度上/);
  });
});

describe('parse', () => {
  it('印回純文字，拿掉的片段就不見', () => {
    const lines = plain(code, params).split('\n');
    expect(lines[0]).toBe('x = f(16, lr=0.1, ok=True)  # 註解');
    expect(lines[2]).toBe('    y = x * 16 ** -0.5');
    expect(lines[3]).toBe('plt.a("sin(x)")');
    expect(plain(code, params, { ...defaults(params), scale: false }).split('\n')[2]).toBe('    y = x');
  });
  it('整行都是 snip，拿掉就是註解掉', () => {
    const p = { mask: snip(true, { label: 'mask' }) };
    expect(plain('[[mask|a = a.masked_fill(t == 0)]]  # 遮住', p, { mask: false })).toBe('# a = a.masked_fill(t == 0)  # 遮住');
  });
  it('索引裡的 ] 不會被當成標記的結尾', () => {
    const p = { i: num(2, { min: 0, max: 9, label: 'i' }) };
    expect(plain('axes[[[i]]].plot(x)', p)).toBe('axes[2].plot(x)');
  });
  it('名字打錯、忘了用、忘了關，都在建置時就擋下來', () => {
    expect(() => parseCode('[[nope]]', {})).toThrow(/nope/);
    expect(() => parseCode('x = 1', { n: params.n })).toThrow(/沒有出現/);
    expect(() => parseCode('[[scale|abc', { scale: params.scale })).toThrow(/沒有用/);
  });
});

describe('render', () => {
  const html = renderCode(code, params);
  it('每個可以動的地方都有角色與名字', () => {
    const box = document.createElement('div');
    box.innerHTML = html;
    const slots = [...box.querySelectorAll('[data-slot]')];
    expect(slots.map((s) => s.getAttribute('data-slot'))).toEqual(['n', 'lr', 'on', 'scale', 'n', 'kind', 'name', 'step']);
    for (const s of slots) expect(s.getAttribute('aria-label')).toBeTruthy();
    expect(box.querySelector('[data-slot=lr]')!.getAttribute('aria-valuetext')).toBe('0.1');
  });
  it('行尾註解排成一直線，太長的那行不拖累別人', () => {
    const box = document.createElement('div');
    box.innerHTML = renderCode(`ab = 1  # 一\nabcdef = 1      # 二\n${'x'.repeat(60)}  # 三`, {});
    const gaps = [...box.querySelectorAll<HTMLElement>('.gap')].map((g) => g.style.getPropertyValue('--g'));
    expect(gaps).toEqual(['7', '3', '2']);
  });
});

describe('mount', () => {
  const frames: FrameRequestCallback[] = [];
  const flush = () => frames.splice(0).forEach((f) => f(performance.now()));
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    frames.length = 0;
  });

  const setup = () => {
    const seen: any[] = [];
    let ran = 0;
    const def = defineCell({
      ask: '?',
      code,
      params,
      run: (out) => (v, changed) => {
        seen.push([{ ...v }, changed]);
        if (v.n === 32) throw new PyError('ValueError', 'n 太大', 'x = f(');
        out.say(`n 是 ${v.n}`);
      },
    });
    const root = cellRoot(renderCode(code, params));
    const cell = mountCell(root, def, { onRun: () => ++ran });
    const slot = (name: string) => root.querySelector<HTMLElement>(`[data-slot=${name}]`)!;
    const key = (name: string, k: string) => slot(name).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    return { cell, root, slot, key, seen, runs: () => ran };
  };

  it('方向鍵改數字，同名的兩處一起變，Out 重算一次', () => {
    const { root, key, seen } = setup();
    key('n', 'ArrowLeft');
    key('n', 'ArrowLeft');
    flush();
    expect([...root.querySelectorAll('[data-slot=n]')].map((e) => e.textContent)).toEqual(['4', '4']);
    expect(seen).toHaveLength(2);
    expect(seen[1][1]).toEqual(['n']);
  });

  it('停手 0.3 秒才算執行一次，連續拖不會跳號', () => {
    const { key, root, runs } = setup();
    for (let i = 0; i < 8; i++) key('lr', 'ArrowRight');
    expect(runs()).toBe(0);
    vi.advanceTimersByTime(400);
    expect(runs()).toBe(1);
    expect(root.querySelector('[data-count]')!.textContent).toBe('1');
  });

  it('碰過才說結論，碰過才能復原，復原就回到原本的值', () => {
    const { cell, key, root } = setup();
    const say = root.querySelector('[data-say]')!;
    const reset = root.querySelector<HTMLButtonElement>('[data-reset]')!;
    expect(say.textContent).toBe('');
    key('n', 'ArrowLeft');
    flush();
    expect(say.textContent).toBe('n 是 8');
    expect(reset.disabled).toBe(false);
    reset.click();
    expect(cell.values).toEqual(defaults(params));
    expect(reset.disabled).toBe(true);
  });

  it('點 True 變 False、點片段拿掉、打字照算、按一下加一', () => {
    const { cell, slot, root } = setup();
    slot('on').click();
    slot('scale').click();
    slot('step').click();
    const input = slot('name') as HTMLInputElement;
    input.value = 'cos(x)';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(cell.values).toMatchObject({ on: false, scale: false, step: 1, name: 'cos(x)' });
    expect(root.querySelector('.snip')!.hasAttribute('data-off')).toBe(true);
    expect(input.parentElement!.dataset.value).toBe('cos(x)');
  });

  it('三個以上的選項開選單，選了就關', () => {
    const { cell, slot, root } = setup();
    slot('kind').click();
    const menu = root.querySelector<HTMLElement>('[role=listbox]')!;
    expect(menu.hidden).toBe(false);
    menu.querySelector<HTMLElement>('[data-value=c]')!.click();
    expect(cell.values.kind).toBe('c');
    expect(menu.hidden).toBe(true);
  });

  it('PyError 印成 traceback，指出那一行；改回來就消失', () => {
    const { cell, root } = setup();
    const trace = root.querySelector<HTMLElement>('[data-trace]')!;
    cell.set('n', 32);
    flush();
    expect(trace.hidden).toBe(false);
    expect(trace.textContent).toContain('----> x = f(32, lr=0.1');
    expect(trace.textContent).toContain('ValueError: n 太大');
    cell.set('n', 16);
    flush();
    expect(trace.hidden).toBe(true);
  });
});
