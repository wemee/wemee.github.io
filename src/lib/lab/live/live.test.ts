import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineCell, PyError } from './cell';
import { cellRoot, fakeDom, layOut } from './fakeDom';
import { nearest, REACH } from './hit';
import { mountCell } from './mount';
import { call, defaults, flag, num, pick, settle, snip, stopOf, text } from './params';
import { parseCode, plain } from './parse';
import { renderCode, sentence } from './render';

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

describe('點到哪裡算誰的', () => {
  const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });
  it('沒抓準就給最近的那個，太遠就誰都不是', () => {
    const zones = [
      { id: 'rows', rects: [box(100, 0, 28, 27)] },
      { id: 'cols', rects: [box(146, 0, 28, 27)] },
    ];
    expect(nearest(110, 10, zones, REACH.touch)).toBe('rows');
    expect(nearest(134, 10, zones, REACH.touch)).toBe('rows');
    expect(nearest(140, 10, zones, REACH.touch)).toBe('cols');
    expect(nearest(110, -20, zones, REACH.touch)).toBe('rows');
    expect(nearest(110, 60, zones, REACH.touch)).toBeNull();
    expect(nearest(134, 10, zones, 3)).toBeNull();
  });
  it('折成兩行的片段，兩行都算；包在裡面的數字先', () => {
    const zones = [
      { id: 'scale', rects: [box(280, 100, 40, 27), box(34, 127, 170, 27)] },
      { id: 'n', rects: [box(60, 127, 20, 27)], inner: true },
    ];
    expect(nearest(300, 110, zones, REACH.touch)).toBe('scale');
    expect(nearest(180, 140, zones, REACH.touch)).toBe('scale');
    expect(nearest(70, 140, zones, REACH.touch)).toBe('n');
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
      invite: '拖 `n` 看看',
      code,
      params,
      run: (out) => (v, changed) => {
        seen.push([{ ...v }, changed]);
        if (v.n === 32) throw new PyError('ValueError', 'n 太大', 'x = f(');
        out.say(`n 是 ${v.n}`);
      },
    });
    const root = cellRoot(renderCode(code, params), sentence(def.invite));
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
    expect(say.hasAttribute('data-on')).toBe(false);
    key('n', 'ArrowLeft');
    flush();
    expect(say.textContent).toBe('n 是 8');
    expect(reset.disabled).toBe(false);
    reset.click();
    expect(cell.values).toEqual(defaults(params));
    expect(reset.disabled).toBe(true);
  });

  it('復原後回到邀請句，changed 只有真的變回去的那幾個；再動一下才有結論', () => {
    const { key, root, seen } = setup();
    const say = root.querySelector('[data-say]')!;
    key('n', 'ArrowLeft');
    flush();
    root.querySelector<HTMLButtonElement>('[data-reset]')!.click();
    flush();
    expect(seen.at(-1)).toEqual([defaults(params), ['n']]);
    expect(say.textContent).toBe('拖 n 看看');
    expect(say.hasAttribute('data-on')).toBe(false);
    key('n', 'ArrowLeft');
    flush();
    expect(say.textContent).toBe('n 是 8');
  });

  it('手指點完圖，過 1 秒 hover 收到 null；滑鼠離開、改成捲頁就馬上收到', () => {
    const seen: (string | null)[] = [];
    const def = defineCell({
      ask: '?',
      invite: '?',
      code: 'x = 1',
      params: {},
      run: (out) => {
        out.canvas({ height: 100, label: '圖' }, () => {}).hover((p) => seen.push(p && 'p'));
        return () => {};
      },
    });
    const root = cellRoot(renderCode(def.code, def.params));
    const cell = mountCell(root, def);
    const canvas = root.querySelector('canvas')!;
    const fire = (type: string, pointerType: string) => canvas.dispatchEvent(new PointerEvent(type, { pointerType, pointerId: 1 }));
    fire('pointerdown', 'touch');
    fire('pointerleave', 'touch');
    vi.advanceTimersByTime(900);
    expect(seen).toEqual(['p']);
    vi.advanceTimersByTime(200);
    expect(seen).toEqual(['p', null]);
    // 一秒內又點一下，要從新的那次重新算
    fire('pointerdown', 'touch');
    fire('pointerleave', 'touch');
    vi.advanceTimersByTime(600);
    fire('pointerdown', 'touch');
    vi.advanceTimersByTime(900);
    expect(seen.slice(2)).toEqual(['p', 'p']);
    fire('pointercancel', 'touch');
    expect(seen.at(-1)).toBeNull();
    fire('pointermove', 'mouse');
    fire('pointerleave', 'mouse');
    expect(seen.slice(-2)).toEqual(['p', null]);
    cell.destroy();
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

  describe('用指標操作', () => {
    /** 三樣東西排好位置：scale 折成兩行，n（第一個）和 lr 在上面並排 */
    const placed = () => {
      const it = setup();
      it.root.querySelectorAll('[data-slot]').forEach((el) => layOut(el, [0, 900, 10, 10]));
      layOut(it.slot('n'), [100, 0, 28, 27]);
      layOut(it.slot('lr'), [146, 0, 28, 27]);
      layOut(it.root.querySelector('.snip')!, [280, 100, 40, 27], [34, 127, 170, 27]);
      const target = it.root.querySelector('.snip-code')!;
      const fire = (type: string, x: number, y = 13) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 1, detail: 1 }));
      const tap = (x: number, y: number) => (fire('pointerdown', x, y), fire('pointerup', x, y), fire('click', x, y));
      return { ...it, fire, tap };
    };

    it('片段點文字會拿掉，再點同一段文字就放回來，折行的兩行都一樣', () => {
      const { cell, tap } = placed();
      for (const [x, y] of [[300, 110], [180, 140]]) {
        tap(x, y);
        expect(cell.values.scale).toBe(false);
        tap(x, y);
        expect(cell.values.scale).toBe(true);
      }
    });

    it('拖完放手，刻度就收起來；接著拖隔壁，改到的是隔壁', () => {
      const { cell, fire, root } = placed();
      const rail = root.querySelector<HTMLElement>('.rail')!;
      const drag = (x: number, dx: number) => {
        fire('pointerdown', x);
        fire('pointermove', x + dx / 2);
        fire('pointermove', x + dx);
        expect(rail.hidden).toBe(false);
        fire('pointerup', x + dx);
        expect(rail.hidden).toBe(true);
      };
      drag(110, 60);
      expect(cell.values.n).toBe(32);
      expect(cell.values.lr).toBe(0.1);
      drag(160, 60);
      expect(cell.values.n).toBe(32);
      expect(cell.values.lr).toBeGreaterThan(0.1);
    });

    it('只點不拖：右半邊加一格，左半邊減一格，到底就往回', () => {
      const { cell, tap } = placed();
      tap(125, 13);
      expect(cell.values.n).toBe(32);
      tap(125, 13);
      expect(cell.values.n).toBe(16);
      tap(101, 13);
      expect(cell.values.n).toBe(8);
    });

    it('其實是要捲頁（瀏覽器收回手勢），值要還回去', () => {
      const { cell, fire } = placed();
      fire('pointerdown', 110);
      fire('pointermove', 150);
      expect(cell.values.n).toBe(32);
      fire('pointercancel', 150);
      expect(cell.values.n).toBe(16);
    });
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
    // 上一個結論不能留在錯誤旁邊
    expect(root.querySelector('[data-say]')!.textContent).toBe('拖 n 看看');
    cell.set('n', 16);
    flush();
    expect(trace.hidden).toBe(true);
  });
});
