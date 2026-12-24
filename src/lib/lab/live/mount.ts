/**
 * 讓一格程式碼活起來：把伺服器印好的 HTML 接上操作、重算、示範。
 *   const cell = mountCell(root, def, { onRun: () => run(id) });
 */
import { ease, mountMuteButton, reducedMotion, sound } from '@/lib/kit';
import { PyError, type CellDef, type DemoStep } from './cell';
import { nearest, REACH } from './hit';
import { createOut } from './out';
import { defaults, settle, shown, stopOf, type NumParam, type Params, type PickParam } from './params';
import { columns, esc } from './render';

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
  /** 等於訪客自己動手：示範會先停、動過的先放回去 */
  set(name: string, value: any): void;
  reset(): void;
  /** 按在這一點（視窗座標）會算誰的。檢查腳本量觸控範圍用 */
  at(x: number, y: number, touch: boolean): HTMLElement | null;
  /** 從頭示範一次；回傳的 Promise 在演完或被打斷時結束 */
  demo(): Promise<void>;
  /** 停掉示範，還沒開始的也不演了 */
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
  const changed = new Set<string>(Object.keys(params));
  /** 剛按了復原，還沒再碰：那句話要回到邀請，不能拿「值變回來了」當成發現 */
  let restored = false;
  /** 示範動過、還沒收回去的名字 */
  const borrowed = new Set<string>();
  let raf = 0;
  let turn = 0;

  /* ---------- 執行 ---------- */

  const body = $('[data-out]')!;
  const trace = $('[data-trace]');
  const { out, wake } = createOut({
    body,
    sayEl: $('[data-say]'),
    invite: def.invite,
    values: () => values,
    set: (name, value) => put(name, value, true),
    light: (name) => $$('[data-slot]').forEach((el) => el.toggleAttribute('data-lit', el.dataset.slot === name)),
    touched: () => 'touched' in root.dataset && !restored,
    hand: () => (restored = false),
    hold: (on) => (holding = on),
    ran: () => {
      root.dataset.touched = '';
      restored = false;
      acted ||= 'ran';
      commitSoon();
    },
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
      out.say(e.say); // 上一個結論已經不算數了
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

  /** 有註解的行：黃字變長幾格，註解前面就少空幾格，才不會跟著跑。room 是兩邊加起來的寬度 */
  const slotWidth = (line: HTMLElement) =>
    [...line.querySelectorAll<HTMLElement>('.slot:is(.num, .flag, .pick, .text)')].reduce((n, el) => n + columns(el.dataset.value ?? el.textContent!), 0);
  const tails = $$('.ln > .gap').map((gap) => {
    const line = gap.parentElement!;
    return { gap, line, room: Number(gap.style.getPropertyValue('--g')) + slotWidth(line) };
  });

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
    for (const { gap, line, room } of tails) gap.style.setProperty('--g', String(Math.max(2, room - slotWidth(line))));
    // 示範改的不算，沒什麼好復原的
    $('[data-reset]')?.toggleAttribute('disabled', !dirty() || !('touched' in root.dataset));
  };

  const dirty = () => Object.entries(params).some(([k, p]) => values[k] !== p.value);

  /** 值真的變了才回傳 true。byUser：要出聲、要算一次執行 */
  function put(name: string, value: any, byUser: boolean): boolean {
    const p = params[name];
    const next = settle(p, value);
    // 示範剛好停在他要的地方：值沒變，但這是他選的，一樣要有結論、算執行一次
    if (next === values[name] && !(byUser && borrowed.has(name))) return false;
    values = { ...values, [name]: next };
    changed.add(name);
    if (byUser) {
      root.dataset.touched = '';
      restored = false;
      borrowed.delete(name);
      acted = 'put';
    } else borrowed.add(name);
    print();
    schedule();
    if (byUser) {
      tick(name);
      commitSoon();
    }
    return true;
  }

  /**
   * 把示範動過的放回預設值，馬上重算：接著的這一下要算在原來的樣子上。
   * 不然示範剛把一行點掉，訪客照邀請句去點，反而是點回來。keep 是他正抓著的數字，從示範停的地方接著拖。
   */
  function giveBack(keep?: string): boolean {
    const names = [...borrowed].filter((name) => name !== keep);
    if (!names.length) return false;
    values = { ...values };
    for (const name of names) {
      values[name] = params[name].value;
      changed.add(name);
      borrowed.delete(name);
    }
    restored = true;
    print();
    cancelAnimationFrame(raf);
    compute();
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

  /* ---------- 刻度：拖的時候出現在旁邊，告訴你從哪到哪。只給看，放手就收，永遠不擋住別的字 ---------- */

  const code = $('.code');
  const rail = document.createElement('div');
  rail.className = 'rail';
  rail.hidden = true;
  rail.setAttribute('aria-hidden', 'true');
  rail.innerHTML = '<b></b><span class="track"><i></i></span>';
  code?.append(rail);
  const track = rail.querySelector<HTMLElement>('.track')!;

  const numOf = (el: HTMLElement) => params[el.dataset.slot!] as NumParam;
  const syncRail = (el: HTMLElement) => {
    const p = numOf(el);
    const v = values[el.dataset.slot!];
    rail.querySelector('b')!.textContent = p.show(v, values);
    rail.querySelector('i')!.style.left = `${(stopOf(p, v) / Math.max(1, p.stops.length - 1)) * 100}%`;
    track.style.setProperty('--n', String(p.stops.length <= 32 ? p.stops.length - 1 : 0));
  };
  /** el 那一行的字寫到哪裡（折行的話只看同一列） */
  const lineEnd = (el: HTMLElement, slot: DOMRect) => {
    const words = document.createRange();
    words.selectNodeContents(el.closest('.ln')!);
    return Math.max(slot.right, ...[...words.getClientRects()].filter((r) => r.top < slot.bottom && r.bottom > slot.top).map((r) => r.right));
  };

  const openRail = (el: HTMLElement, touch: boolean) => {
    rail.hidden = false;
    delete rail.dataset.beside;
    syncRail(el);
    const host = code!.getBoundingClientRect();
    const slot = el.getBoundingClientRect();
    const width = rail.offsetWidth;
    const edge = document.documentElement.clientWidth - 8;
    let left = Math.max(8, Math.min(slot.left + slot.width / 2 - width / 2, edge - width));
    let top = slot.bottom + 8;
    if (touch) {
      // 手指會擋住數字和它下面，所以放上面，值也印在上面
      if (slot.top > rail.offsetHeight + 24) top = slot.top - rail.offsetHeight - 18;
    } else {
      // 滑鼠不擋東西：放在這一行的字尾，什麼都不會蓋到。先留好數字變到最長的位置
      const p = numOf(el);
      const now = el.textContent!.length || 1;
      const most = Math.max(now, ...[p.stops[0], p.stops[p.stops.length - 1]].map((v) => p.show(v, values).length));
      const end = lineEnd(el, slot) + (slot.width / now) * (most - now) + 22;
      if (end + width <= Math.min(edge, host.right)) {
        rail.dataset.beside = ''; // 數字就在旁邊，不必再印一次；跟這一行一樣高，不壓到上下兩行
        left = end;
        top = slot.top + (slot.height - rail.offsetHeight) / 2;
      }
    }
    rail.style.left = `${left - host.left}px`;
    rail.style.top = `${top - host.top}px`;
  };

  /* ---------- 誰被點到 ---------- */

  const inMenu = (e: Event) => !!(e.target as Element).closest('.menu');
  let reach = REACH.mouse;
  const find = ({ clientX, clientY }: { clientX: number; clientY: number }): HTMLElement | null =>
    nearest(
      clientX,
      clientY,
      $$('.code [data-slot]').map((el) => ({ id: el, rects: boxOf(el).getClientRects(), inner: !el.matches('.sw') && !!el.closest('.snip') })),
      reach,
    );

  const step = (el: HTMLElement, by: number) => {
    const p = numOf(el);
    const name = el.dataset.slot!;
    const last = p.stops.length - 1;
    return put(name, p.stops[Math.max(0, Math.min(last, stopOf(p, values[name]) + by))], true);
  };

  const aimAt = (e: PointerEvent) => {
    reach = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
    return find(e);
  };

  /** 按下去時瞄準的那個。放開時還在它附近才算點到 */
  let aim: HTMLElement | null = null;
  /** 接手的這一下：示範動過的放回去以後字會換位置，所以先記住他按的是誰、按在哪 */
  let first: { el: HTMLElement | null; x: number; y: number } | null = null;
  /** 這一次按著的時候有沒有真的動到東西 */
  let acted: '' | 'put' | 'ran' = '';
  /** back 是手勢被瀏覽器收回時要回到的那一格 */
  let grab: { id: number; el: HTMLElement; x: number; from: number; back: number; left: number; right: number; moved: boolean } | null = null;
  /** 手抖這麼多 px 以內算點，不算拖 */
  const SLOP = 4;

  on(code, 'pointerdown', (e) => {
    if (e.button !== 0 || grab || inMenu(e)) return;
    aim = first ? first.el : aimAt(e);
    if (!aim || params[aim.dataset.slot!].kind === 'text') return;
    const el = aim;
    // 不要選到旁邊的字；而且按在字外面一點點，焦點也要給它
    e.preventDefault();
    el.focus({ preventScroll: true });
    code!.toggleAttribute('data-hand', true);
    if (params[el.dataset.slot!].kind !== 'num') return;
    code!.setPointerCapture(e.pointerId);
    const p = numOf(el);
    const last = p.stops.length - 1;
    const from = stopOf(p, values[el.dataset.slot!]);
    const length = Math.max(110, Math.min(300, last * 28));
    const f = last ? from / last : 0;
    // 數字靠近螢幕邊時，剩下的路要壓縮，不然手機上永遠拖不到最大
    const room = (want: number, have: number) => Math.max(1, Math.min(want, Math.max(have - 10, 24)));
    grab = {
      id: e.pointerId,
      el,
      x: e.clientX,
      from,
      back: borrowed.has(el.dataset.slot!) ? stopOf(p, p.value) : from,
      left: room(length * f, e.clientX),
      right: room(length * (1 - f), document.documentElement.clientWidth - e.clientX),
      moved: false,
    };
    holding = true;
    el.toggleAttribute('data-held', true);
  });

  on(code, 'pointermove', (e) => {
    if (!grab) {
      if (e.pointerType !== 'mouse') return;
      reach = REACH.mouse;
      return near(inMenu(e) ? null : find(e));
    }
    if (e.pointerId !== grab.id) return;
    const { el, from } = grab;
    let dx = e.clientX - grab.x;
    if (!grab.moved) {
      if (Math.abs(dx) < SLOP) return;
      grab.moved = true;
      grab.x += Math.sign(dx) * SLOP; // 不要一動就先跳一格
      dx = e.clientX - grab.x;
      root.dataset.grabbing = '';
      openRail(el, e.pointerType !== 'mouse');
      if (borrowed.size) put(el.dataset.slot!, values[el.dataset.slot!], true);
    }
    const p = numOf(el);
    const last = p.stops.length - 1;
    const at = dx < 0 ? from + (dx / grab.left) * from : from + (dx / grab.right) * (last - from);
    put(el.dataset.slot!, p.stops[Math.round(Math.max(0, Math.min(last, at)))], true);
    syncRail(el);
  });

  const release = (e: PointerEvent) => {
    if (!grab || e.pointerId !== grab.id) return;
    const { el, back, moved } = grab;
    grab = null;
    holding = false;
    rail.hidden = true;
    delete root.dataset.grabbing;
    el.toggleAttribute('data-held', false);
    const p = numOf(el);
    const box = el.getBoundingClientRect();
    // 抓著示範停在半路的數字卻沒有拖：也放回去，從原來的值算起
    if (!moved) giveBack();
    // 手指其實是要捲頁：剛才那幾 px 不算
    if (e.type !== 'pointerup') return void (moved && put(el.dataset.slot!, p.stops[back], true));
    if (moved) return;
    // 沒拖，只是點一下：點左半邊減一格、右半邊加一格，跟拖的方向一樣。已經到底就往回走
    const by = e.clientX < box.left + box.width / 2 ? -1 : 1;
    if (!step(el, by)) step(el, -by);
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) on(code, type, release);

  // 用手按的不畫焦點框，那會蓋住旁邊的括號；一碰鍵盤就畫回來
  for (const type of ['keydown', 'focusin'] as const) on(code, type, () => code!.toggleAttribute('data-hand', false));

  /** 滑鼠還沒按，先讓它知道會點到誰 */
  const near = (el: HTMLElement | null) => {
    $$('[data-near]').forEach((other) => other.toggleAttribute('data-near', other === el));
    el?.toggleAttribute('data-near', true);
    code!.style.cursor = el ? { num: 'ew-resize', text: 'text' }[params[el.dataset.slot!].kind as string] ?? 'pointer' : '';
  };
  on(code, 'pointerleave', () => near(null));

  on(code, 'click', (e) => {
    if (inMenu(e)) return;
    const stayed = !!first && Math.hypot(e.clientX - first.x, e.clientY - first.y) < REACH.touch;
    // 鍵盤按的沒有座標（detail 是 0），直接看焦點在誰身上
    const el = e.detail === 0 ? (e.target as Element).closest<HTMLElement>('[data-slot]') : stayed || find(e) === aim ? aim : null;
    if (el !== menuFor) closeMenu();
    if (!el) return;
    const name = el.dataset.slot!;
    switch (params[name].kind) {
      case 'flag':
      case 'snip':
        return void put(name, !values[name], true);
      case 'call':
        put(name, values[name] + 1, true);
        return void el.animate?.([{ filter: 'brightness(1.8)' }, { filter: 'none' }], 260);
      case 'pick':
        return choose(el);
      case 'text':
        return el.focus();
    }
  });

  /* ---------- 各種格子 ---------- */

  const bindNum = (el: HTMLElement) => {
    const last = numOf(el).stops.length - 1;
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

  const turnTo = (el: HTMLElement, by: number) => {
    const name = el.dataset.slot!;
    const { options: all } = params[name] as PickParam;
    put(name, all[(all.indexOf(values[name]) + by + all.length) % all.length], true);
    fillMenu();
  };
  const choose = (el: HTMLElement) => {
    if ((params[el.dataset.slot!] as PickParam).options.length === 2) return turnTo(el, 1);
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
  };
  // Safari 點按鈕不會給焦點，也就不會有 blur：點到外面要自己關
  document.addEventListener('pointerdown', (e) => menuFor && !code!.contains(e.target as Node) && closeMenu(), { signal });

  const bindPick = (el: HTMLElement) => {
    el.setAttribute('role', 'combobox');
    el.setAttribute('aria-controls', menu.id);
    on(el, 'blur', closeMenu);
    on(el, 'keydown', (e) => {
      const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (e.key === 'Escape') return closeMenu();
      if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      turnTo(el, by);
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
      // 注音選字的 Enter 不是打完了。Safari 送來時 isComposing 已經是 false，只剩 229 認得出來
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' || e.key === 'Escape') el.blur();
    });
  };

  for (const el of $$('[data-slot]')) {
    const { kind } = params[el.dataset.slot!];
    if (kind === 'num') bindNum(el);
    else if (kind === 'pick') bindPick(el);
    else if (kind === 'text') bindText(el as HTMLInputElement);
  }

  const reset = () => {
    for (const [k, p] of Object.entries(params)) if (values[k] !== p.value) changed.add(k);
    values = defaults(params) as Record<string, any>;
    borrowed.clear();
    restored = true;
    print();
    out.say(null); // 算得慢的課，舊結論不要多留那一兩秒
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
  ghost.hidden = true;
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
    ghost.hidden = options.thumb ?? false;
    const [left, right] = [ghost.offsetLeft, ghost.offsetLeft + ghost.offsetWidth];
    const place = (el: HTMLElement, dx = 0) => {
      const host = root.getBoundingClientRect();
      const slot = el.getBoundingClientRect();
      // 不可以跑到畫面外：手機的整頁會被它撐寬
      const x = Math.max(-left - host.left, Math.min(slot.left - host.left + slot.width * 0.6 + dx, document.documentElement.clientWidth - host.left - right));
      ghost.style.translate = `${x}px ${slot.top - host.top + slot.height * 0.55}px`;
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
    if (alive && dirty()) reset();
    if (alive && options.replay) await sleep(900);
    playing = null;
    if (alive && options.replay) return demo();
    // 淡出之後整個收掉，不然手機轉成直的，它還留在橫的那個位置
    setTimeout(() => playing || (ghost.hidden = true), 400);
  }

  /** 一碰就換手。示範動過的先放回去，再算這一下；拖數字的從示範停的地方接著拖 */
  let waiting = 0;
  const takeOver = (e?: Event) => {
    stop();
    first = null;
    clearTimeout(waiting);
    if ('touched' in root.dataset) return void (restored = false);
    const at = e?.type === 'pointerdown' ? (e as PointerEvent) : null;
    const pressed = at && !inMenu(at) && code?.contains(at.target as Node) ? aimAt(at) : null;
    // 圖上的把手也是示範停在哪就從哪接著拖，放開才知道他有沒有真的拖
    const handle = at && (at.target as Element).closest('canvas[data-drag]') && [...borrowed].every((name) => params[name].kind === 'num');
    const held = pressed && params[pressed.dataset.slot!].kind === 'num' ? pressed.dataset.slot : undefined;
    const gave = !handle && giveBack(held);
    if (gave && at) first = { el: pressed, x: at.clientX, y: at.clientY };
    if (!gave) restored = false;
    acted = '';
    root.dataset.touched = '';
    print();
  };

  /** 按著圖的手放開了：有拖就接著玩，只是點一下、或其實要捲頁，就回到開頭 */
  const letGo = (e: Event) => {
    if (!borrowed.size || grab) return;
    clearTimeout(waiting);
    if (e.type === 'pointercancel') return void giveBack();
    // 手指點一下，click 會晚一點才到
    waiting = window.setTimeout(() => {
      if (!acted) return void giveBack();
      // 他動的是圖，不是值：示範停在這裡的那句話還沒說過
      if (acted === 'ran') {
        borrowed.forEach((name) => changed.add(name));
        schedule();
      }
      borrowed.clear();
    }, 120);
  };

  let begin = 0;
  if (!options.thumb) {
    for (const type of ['pointerdown', 'keydown'] as const) root.addEventListener(type, takeOver, { signal, capture: true });
    for (const type of ['pointerup', 'pointercancel'] as const) root.addEventListener(type, letGo, { signal });
    if (!reducedMotion()) {
      const seen = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          seen.disconnect();
          begin = window.setTimeout(() => signal.aborted || 'touched' in root.dataset || void demo(), 900);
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
    set(name, value) {
      takeOver();
      put(name, value, true);
    },
    reset,
    at(clientX, clientY, touch) {
      reach = touch ? REACH.touch : REACH.mouse;
      return find({ clientX, clientY });
    },
    demo,
    stop() {
      clearTimeout(begin);
      stop();
    },
    destroy() {
      stop();
      cancelAnimationFrame(raf);
      for (const timer of [settleTimer, waiting, begin]) clearTimeout(timer);
      abort.abort();
      rail.remove();
      menu.remove();
      ghost.remove();
      body.replaceChildren();
    },
  };
}

/** 這個可以動的地方在畫面上佔哪裡：片段是整段字，打字的格子是外面那層 */
const boxOf = (el: HTMLElement): HTMLElement => (el.matches('.sw, input') ? el.parentElement! : el);

/** 一行程式現在的字：文字格的值在 input 裡，textContent 拿不到 */
function codeText(line: HTMLElement): string {
  const copy = line.cloneNode(true) as HTMLElement;
  copy.querySelectorAll<HTMLElement>('.slot.text').forEach((el) => (el.textContent = el.dataset.value ?? ''));
  return (copy.textContent ?? '').trimEnd();
}
