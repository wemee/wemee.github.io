/**
 * 讓一格程式碼活起來：把伺服器印好的 HTML 接上操作、重算、示範。
 *   const cell = mountCell(root, def, { onRun: () => run(id) });
 */
import { ease, mountMuteButton, reducedMotion, sound } from '@/lib/kit';
import { PyError, type CellDef, type DemoStep } from './cell';
import { createOut } from './out';
import { defaults, settle, shown, stopOf, type NumParam, type Params } from './params';
import { esc } from './render';

export interface MountOptions {
  /** 使用者動過、而且停手了：回傳新的執行編號 */
  onRun?(): number;
  /** 示範一直重播，直到有人碰（首頁用） */
  replay?: boolean;
  /** 目錄縮圖：只有 Out，不能操作 */
  thumb?: boolean;
}

export interface LiveCell {
  readonly values: Record<string, any>;
  set(name: string, value: any): void;
  reset(): void;
  /** 從頭示範一次；回傳的 Promise 在演完或被打斷時結束 */
  demo(): Promise<void>;
  stop(): void;
  destroy(): void;
}

export function mountCell(root: HTMLElement, def: CellDef<any>, options: MountOptions = {}): LiveCell {
  const params: Params = def.params;
  const abort = new AbortController();
  const { signal } = abort;
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q);
  const $$ = <T extends HTMLElement>(q: string) => [...root.querySelectorAll<T>(q)];
  const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | null, type: K, fn: (e: HTMLElementEventMap[K]) => void) =>
    el?.addEventListener(type, fn, { signal });

  let values = defaults(params) as Record<string, any>;
  let changed = new Set<string>(Object.keys(params));
  let raf = 0;
  let turn = 0;

  /* ---------- 執行 ---------- */

  const body = $('[data-out]')!;
  const trace = $('[data-trace]');
  const { out, wake } = createOut({
    body,
    sayEl: $('[data-say]'),
    values: () => values,
    set: (name, value) => put(name, value, true),
    light: (name) => $$('[data-slot]').forEach((el) => el.toggleAttribute('data-lit', el.dataset.slot === name)),
    touched: () => 'touched' in root.dataset,
    thumb: !!options.thumb,
    signal,
  });
  const update = def.run(out as any);

  const star = (busy: boolean) => root.toggleAttribute('data-busy', busy);

  const compute = () => {
    raf = 0;
    const mine = ++turn;
    const names = [...changed];
    changed.clear();
    const fail = (e: unknown) => {
      if (!(e instanceof PyError)) throw e;
      showTrace(e);
    };
    try {
      const result = update({ ...values }, names);
      trace?.toggleAttribute('hidden', true);
      body.toggleAttribute('data-failed', false);
      if (result instanceof Promise) {
        const timer = setTimeout(() => star(true), 100);
        result.catch(fail).finally(() => {
          clearTimeout(timer);
          if (mine !== turn) return;
          star(false);
          wake();
        });
      }
    } catch (e) {
      fail(e);
    }
    wake();
  };
  const schedule = () => (raf ||= requestAnimationFrame(compute));

  function showTrace(e: PyError) {
    if (!trace) return;
    const line = $$('.ln')
      .map((el) => codeText(el))
      .find((t) => t.includes(e.at));
    trace.innerHTML = `<b>${esc(e.type)}</b><span>Traceback (most recent call last)</span>\n<i>----&gt;</i> ${esc(line?.trim() ?? e.at)}\n\n<b>${esc(e.type)}</b>: ${esc(e.message)}`;
    trace.hidden = false;
    body.toggleAttribute('data-failed', true);
  }

  /* ---------- 改值 ---------- */

  /** 印到程式碼上 */
  const print = () => {
    for (const el of $$('[data-slot]')) {
      const name = el.dataset.slot!;
      const p = params[name];
      const v = values[name];
      const now = shown(p, v, values);
      if (p.kind === 'text') {
        const input = el as HTMLInputElement;
        input.parentElement!.dataset.value = now;
        if (input.value !== now) input.value = now;
      } else if (p.kind === 'snip') {
        el.setAttribute('aria-checked', String(v));
        el.closest('.snip')!.toggleAttribute('data-off', !v);
        el.closest('.ln')!.toggleAttribute('data-off', !v);
      } else if (p.kind !== 'call') {
        if (el.textContent !== now) el.textContent = now;
        if (p.kind === 'flag') el.setAttribute('aria-checked', String(v));
        if (p.kind === 'num') {
          el.setAttribute('aria-valuenow', String(stopOf(p, v)));
          el.setAttribute('aria-valuetext', now);
        }
      }
    }
    // 示範改的不算，沒什麼好復原的
    $('[data-reset]')?.toggleAttribute('disabled', !dirty() || !('touched' in root.dataset));
  };

  const dirty = () => Object.entries(params).some(([k, p]) => values[k] !== p.value);

  /** 值真的變了才回傳 true。byUser：要出聲、要算一次執行 */
  function put(name: string, value: any, byUser: boolean): boolean {
    const p = params[name];
    const next = settle(p, value);
    if (next === values[name]) return false;
    values = { ...values, [name]: next };
    changed.add(name);
    if (byUser) root.dataset.touched = '';
    print();
    schedule();
    if (byUser) {
      tick(name);
      commitSoon();
    }
    return true;
  }

  // 拖過一格「嗒」一聲，越大的值音越高；其他的是開關聲
  const tick = (name: string) => {
    const p = params[name];
    if (p.kind === 'text') return;
    const at = p.kind === 'num' ? stopOf(p, values[name]) / Math.max(1, p.stops.length - 1) : values[name] === false ? 0 : 0.6;
    sound.tone({ freq: 520 + at * 900, type: 'triangle', attack: 0.001, release: p.kind === 'num' ? 0.03 : 0.07, gain: 0.05, id: 'lab-tick' });
  };

  /* 停手 0.3 秒才算執行了一次，不然拖一下就跳幾十號 */
  let settleTimer = 0;
  let holding = false;
  const commitSoon = () => {
    clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      if (holding) return commitSoon();
      const n = options.onRun?.();
      if (n === undefined) return;
      $$('[data-count]').forEach((el) => (el.textContent = String(n)));
      root.toggleAttribute('data-ran', false);
      void root.offsetWidth; // 讓跳號的動畫每次都重播
      root.toggleAttribute('data-ran', true);
      sound.tone({ freq: 196, type: 'sine', attack: 0.002, release: 0.09, gain: 0.05, id: 'lab-run' });
    }, 300);
  };

  /* ---------- 滑軌：抓著數字時出現在旁邊，也能點 ± ---------- */

  const code = $('.code');
  const rail = document.createElement('div');
  rail.className = 'rail';
  rail.hidden = true;
  rail.setAttribute('aria-hidden', 'true'); // 鍵盤與報讀器直接操作數字本身，這裡是給手指和滑鼠的
  rail.innerHTML = '<button type="button" tabindex="-1">−</button><span class="track"><i></i><em></em></span><button type="button" tabindex="-1">+</button>';
  code?.append(rail);
  const track = rail.querySelector<HTMLElement>('.track')!;
  const knob = rail.querySelector('i')!;
  const bubble = rail.querySelector('em')!;
  let railFor: HTMLElement | null = null;

  const numOf = (el: HTMLElement) => params[el.dataset.slot!] as NumParam;
  const syncRail = () => {
    if (!railFor) return;
    const p = numOf(railFor);
    const v = values[railFor.dataset.slot!];
    const f = stopOf(p, v) / Math.max(1, p.stops.length - 1);
    knob.style.left = bubble.style.left = `${f * 100}%`;
    bubble.textContent = p.show(v, values);
    track.style.setProperty('--n', String(p.stops.length <= 32 ? p.stops.length - 1 : 0));
  };
  const openRail = (el: HTMLElement) => {
    railFor = el;
    rail.hidden = false;
    syncRail();
    const host = code!.getBoundingClientRect();
    const slot = el.getBoundingClientRect();
    const width = rail.offsetWidth;
    // 夾在畫面裡，不要讓 + 跑出手機右邊
    const left = Math.max(8, Math.min(slot.left + slot.width / 2 - width / 2, document.documentElement.clientWidth - width - 8));
    rail.style.left = `${left - host.left + code!.scrollLeft}px`;
    // 手指會擋住下面，所以觸控時放上面
    const above = matchMedia('(pointer: coarse)').matches;
    rail.toggleAttribute('data-above', above);
    rail.style.top = `${(above ? slot.top - rail.offsetHeight - 10 : slot.bottom + 8) - host.top}px`;
  };
  const closeRail = () => {
    railFor = null;
    rail.hidden = true;
  };

  const step = (el: HTMLElement, by: number) => {
    const p = numOf(el);
    const name = el.dataset.slot!;
    put(name, p.stops[Math.max(0, Math.min(p.stops.length - 1, stopOf(p, values[name]) + by))], true);
    syncRail();
  };

  const [minus, plus] = rail.querySelectorAll('button');
  rail.addEventListener('pointerdown', (e) => e.preventDefault(), { signal }); // 焦點留在數字上
  on(minus, 'click', () => railFor && step(railFor, -1));
  on(plus, 'click', () => railFor && step(railFor, 1));
  const slide = (e: PointerEvent) => {
    if (!railFor) return;
    const p = numOf(railFor);
    const box = track.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
    put(railFor.dataset.slot!, p.stops[Math.round(f * (p.stops.length - 1))], true);
    syncRail();
  };
  on(track, 'pointerdown', (e) => {
    track.setPointerCapture(e.pointerId);
    holding = true;
    slide(e);
  });
  on(track, 'pointermove', (e) => holding && track.hasPointerCapture(e.pointerId) && slide(e));
  for (const type of ['pointerup', 'pointercancel'] as const) on(track, type, () => (holding = false));

  /* ---------- 各種格子 ---------- */

  const bindNum = (el: HTMLElement) => {
    const name = el.dataset.slot!;
    const p = numOf(el);
    const last = p.stops.length - 1;
    let grab: { id: number; x: number; from: number; left: number; right: number } | null = null;

    on(el, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      const from = stopOf(p, values[name]);
      const length = Math.max(110, Math.min(300, last * 28));
      const f = last ? from / last : 0;
      // 數字靠近螢幕邊時，剩下的路要壓縮，不然手機上永遠拖不到最大
      const room = (want: number, have: number) => Math.max(1, Math.min(want, Math.max(have - 10, 64)));
      grab = {
        id: e.pointerId,
        x: e.clientX,
        from,
        left: room(length * f, e.clientX),
        right: room(length * (1 - f), document.documentElement.clientWidth - e.clientX),
      };
      holding = true;
      root.dataset.grabbing = '';
      openRail(el);
    });
    on(el, 'pointermove', (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      const dx = e.clientX - grab.x;
      const at = dx < 0 ? grab.from + (dx / grab.left) * grab.from : grab.from + (dx / grab.right) * (last - grab.from);
      put(name, p.stops[Math.round(Math.max(0, Math.min(last, at)))], true);
      syncRail();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      on(el, type, () => {
        grab = null;
        holding = false;
        delete root.dataset.grabbing;
      });
    }
    on(el, 'focus', () => openRail(el));
    on(el, 'blur', closeRail);
    on(el, 'keydown', (e) => {
      const page = Math.max(1, Math.round(last / 10));
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: page, PageDown: -page, Home: -last, End: last }[e.key];
      if (e.key === 'Escape') return el.blur();
      if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      step(el, by);
    });
  };

  /* 三個以上的選項才開選單；兩個就直接對調 */
  const menu = document.createElement('ul');
  menu.className = 'menu';
  menu.id = `lab-menu-${Math.random().toString(36).slice(2, 8)}`;
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;
  code?.append(menu);
  let menuFor: HTMLElement | null = null;
  const closeMenu = () => {
    menuFor?.setAttribute('aria-expanded', 'false');
    menuFor?.removeAttribute('aria-activedescendant');
    menuFor = null;
    menu.hidden = true;
  };
  const fillMenu = () => {
    if (!menuFor) return;
    const name = menuFor.dataset.slot!;
    const p = params[name];
    if (p.kind !== 'pick') return;
    menu.innerHTML = p.options
      .map(
        (o, i) =>
          `<li role="option" id="${menu.id}-${i}" data-value="${esc(o)}" aria-selected="${o === values[name]}">${esc(p.show(o, { ...values, [name]: o }))}</li>`,
      )
      .join('');
    menuFor.setAttribute('aria-activedescendant', `${menu.id}-${p.options.indexOf(values[name])}`);
  };
  menu.addEventListener('pointerdown', (e) => e.preventDefault(), { signal });
  on(menu, 'click', (e) => {
    const li = (e.target as HTMLElement).closest('li');
    if (li && menuFor) put(menuFor.dataset.slot!, li.dataset.value, true);
    closeMenu();
  });

  const bindPick = (el: HTMLElement) => {
    const name = el.dataset.slot!;
    const p = params[name];
    if (p.kind !== 'pick') return;
    el.setAttribute('role', 'combobox');
    el.setAttribute('aria-controls', menu.id);
    const turnTo = (by: number) => {
      const n = p.options.length;
      put(name, p.options[(p.options.indexOf(values[name]) + by + n) % n], true);
      fillMenu();
    };
    on(el, 'click', () => {
      if (p.options.length === 2) return turnTo(1);
      if (menuFor === el) return closeMenu();
      menuFor = el;
      el.setAttribute('aria-expanded', 'true');
      menu.hidden = false;
      fillMenu();
      const host = code!.getBoundingClientRect();
      const slot = el.getBoundingClientRect();
      const left = Math.max(8, Math.min(slot.left - 12, document.documentElement.clientWidth - menu.offsetWidth - 8));
      menu.style.left = `${left - host.left}px`;
      menu.style.top = `${slot.bottom - host.top + 6}px`;
    });
    on(el, 'blur', closeMenu);
    on(el, 'keydown', (e) => {
      const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (e.key === 'Escape') return closeMenu();
      if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      turnTo(by);
    });
  };

  const bindText = (el: HTMLInputElement) => {
    const name = el.dataset.slot!;
    // 注音還在組字時只把格子撐開，不要拿半成品去算
    on(el, 'input', (e) => {
      if ((e as InputEvent).isComposing) el.parentElement!.dataset.value = el.value;
      else put(name, el.value, true);
    });
    on(el, 'compositionend', () => put(name, el.value, true));
    on(el, 'keydown', (e) => {
      if ((e.key === 'Enter' && !e.isComposing) || e.key === 'Escape') el.blur();
    });
  };

  for (const el of $$('[data-slot]')) {
    const name = el.dataset.slot!;
    switch (params[name].kind) {
      case 'num':
        bindNum(el);
        break;
      case 'pick':
        bindPick(el);
        break;
      case 'text':
        bindText(el as HTMLInputElement);
        break;
      case 'call':
        on(el, 'click', () => {
          put(name, values[name] + 1, true);
          el.animate?.([{ filter: 'brightness(1.8)' }, { filter: 'none' }], 260);
        });
        break;
      default:
        on(el, 'click', () => put(name, !values[name], true));
    }
  }

  const reset = () => {
    values = defaults(params) as Record<string, any>;
    Object.keys(params).forEach((k) => changed.add(k));
    print();
    syncRail();
    schedule();
  };
  on($('[data-reset]'), 'click', reset);
  const mute = $<HTMLButtonElement>('[data-mute]');
  if (mute) signal.addEventListener('abort', mountMuteButton(mute));

  /* ---------- 示範 ---------- */

  const ghost = document.createElement('div');
  ghost.className = 'ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.innerHTML =
    '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M5 2.5v17l4.6-4.3 2.9 6.6 3-1.3-2.9-6.5 6.3-.5z" fill="#fff" stroke="#00212b" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  if (!options.thumb) root.append(ghost);

  let playing: { cancel(): void } | null = null;
  const stop = () => playing?.cancel();

  const plan = (): DemoStep<any>[] => {
    if (def.demo) return def.demo as DemoStep<any>[];
    const first = Object.entries(params).find(([, p]) => p.kind === 'num') as [string, NumParam] | undefined;
    if (!first) return [];
    const [name, p] = first;
    const i = stopOf(p, p.value);
    const far = Math.max(1, Math.round(p.stops.length / 4));
    return [{ set: name, to: p.stops[i + far < p.stops.length ? i + far : Math.max(0, i - far)], hold: 500 }, { set: name, to: p.value }];
  };

  async function demo(): Promise<void> {
    const steps = plan();
    if (playing || !steps.length) return;
    let alive = true;
    let wakeUp = () => {};
    playing = {
      cancel() {
        alive = false;
        wakeUp();
      },
    };
    const sleep = (ms: number) => new Promise<void>((done) => ((wakeUp = done), setTimeout(done, ms)));
    const tween = (ms: number, frame: (t: number) => void) =>
      new Promise<void>((done) => {
        const from = performance.now();
        const go = (now: number) => {
          if (!alive) return done();
          const t = Math.min(1, (now - from) / ms);
          frame(t);
          if (t < 1) requestAnimationFrame(go);
          else done();
        };
        requestAnimationFrame(go);
      });
    const place = (el: HTMLElement, dx = 0) => {
      const host = root.getBoundingClientRect();
      const slot = el.getBoundingClientRect();
      ghost.style.translate = `${slot.left - host.left + slot.width * 0.6 + dx}px ${slot.top - host.top + slot.height * 0.55}px`;
    };

    ghost.toggleAttribute('data-on', true);
    for (const { set, to, ms = 1100, hold = 250 } of steps) {
      if (!alive) break;
      const el = options.thumb ? null : $(`[data-slot="${String(set)}"]`);
      const p = params[set as string];
      if (el) {
        place(el);
        await sleep(520);
        if (!alive) break;
        ghost.toggleAttribute('data-down', true);
        el.toggleAttribute('data-lit', true);
      }
      if (p.kind === 'num') {
        const a = stopOf(p, values[set as string]);
        const b = stopOf(p, to as number);
        const reach = Math.sign(b - a) * Math.min(150, Math.abs(b - a) * 28);
        await tween(ms, (t) => {
          const k = ease.inOutQuad(t);
          put(set as string, p.stops[Math.round(a + (b - a) * k)], false);
          if (el) place(el, reach * k);
        });
      } else {
        put(set as string, to, false);
        await sleep(180);
      }
      ghost.toggleAttribute('data-down', false);
      el?.toggleAttribute('data-lit', false);
      if (alive) await sleep(hold);
    }
    ghost.toggleAttribute('data-on', false);
    ghost.toggleAttribute('data-down', false);
    $$('[data-lit]').forEach((el) => el.toggleAttribute('data-lit', false));
    playing = null;
    if (!alive) return;
    if (dirty()) reset();
    if (options.replay) {
      await sleep(900);
      if (alive) return demo();
    }
  }

  if (!options.thumb) {
    // 一碰就換手：值停在示範到的地方，從那裡接著拖
    const takeOver = () => {
      stop();
      if ('touched' in root.dataset) return;
      root.dataset.touched = '';
      print();
    };
    root.addEventListener('pointerdown', takeOver, { signal, capture: true });
    root.addEventListener('keydown', takeOver, { signal, capture: true });
    if (!reducedMotion()) {
      const seen = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          seen.disconnect();
          setTimeout(() => signal.aborted || 'touched' in root.dataset || void demo(), 900);
        },
        { threshold: 0.4 },
      );
      seen.observe(root);
      signal.addEventListener('abort', () => seen.disconnect());
    }
  }

  print();
  compute();
  root.dataset.ready = '';

  return {
    get values() {
      return values;
    },
    set: (name, value) => void put(name, value, true),
    reset,
    demo,
    stop,
    destroy() {
      stop();
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
      abort.abort();
      rail.remove();
      menu.remove();
      ghost.remove();
      body.replaceChildren();
    },
  };
}

/** 一行程式現在的字：文字格的值在 input 裡，textContent 拿不到 */
function codeText(line: HTMLElement): string {
  const copy = line.cloneNode(true) as HTMLElement;
  copy.querySelectorAll<HTMLElement>('.slot.text').forEach((el) => (el.textContent = el.dataset.value ?? ''));
  return (copy.textContent ?? '').trimEnd();
}
