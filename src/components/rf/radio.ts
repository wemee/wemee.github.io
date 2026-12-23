/**
 * 黃色無線電（Radio.astro）的控制。
 *   const radio = mountRadio(document.querySelector('#radio')!, {
 *     min: 920, max: 925.2, value: 920.2, step: 0.02,
 *     show: (v) => [v.toFixed(2), 'MHz'],
 *     onTune: (v, done) => {…},      // done：放手或按鍵
 *     onPush: (down) => {…},
 *   });
 *   radio.meter(0.6); radio.say('……'); radio.hearing(true); radio.turnTo(923, 600);
 */
import { ease, reducedMotion } from '@/lib/kit/juice';
import { mountMuteButton, sound } from '@/lib/kit/sound';

export interface RadioOptions {
  min: number;
  max: number;
  value: number;
  step?: number;
  /** 從頭轉到尾幾圈，預設 2。整數圈的頭尾指針在同一個角度，格數少的給 0.75，指針在哪就是哪一格 */
  turns?: number;
  /** 螢幕上的大數字和單位 */
  show(value: number): [big: string, unit?: string];
  /** done：放手、按鍵、或自動轉到定位 */
  onTune?(value: number, done: boolean): void;
  onChannel?(index: number): void;
  onPush?(down: boolean): void;
}

export function mountRadio(el: HTMLElement, o: RadioOptions) {
  const { min, max, step = (max - min) / 100, turns = 2 } = o;
  const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s);
  const knob = $('.knob')!;
  const said = $('.said')!;
  const spoken = $('[role=status]')!;
  const bars = [...el.querySelectorAll<HTMLElement>('.meter i')];
  bars.forEach((b, i) => b.style.setProperty('--i', String(i)));
  const channels = [...el.querySelectorAll<HTMLButtonElement>('[data-channel]')];
  let value = o.value;
  let notch = Math.round(value / step);
  let raf = 0;

  knob.setAttribute('aria-valuemin', String(min));
  knob.setAttribute('aria-valuemax', String(max));

  const paint = () => {
    const [big, unit = ''] = o.show(value);
    $('.big')!.textContent = big;
    $('.unit')!.textContent = unit;
    knob.style.setProperty('--turn', `${((value - min) / (max - min)) * turns * 360 - 140}deg`);
    knob.setAttribute('aria-valuenow', String(Math.round(value * 1000) / 1000));
    knob.setAttribute('aria-valuetext', `${big} ${unit}`);
  };
  const set = (next: number, done: boolean, quiet = false) => {
    value = Math.min(max, Math.max(min, next));
    const at = Math.round(value / step);
    // 每過一格喀一聲；轉很快的時候聲音引擎自己會限流
    if (at !== notch && !quiet) sound.click({ freq: 2600, gain: 0.05, id: 'knob', gap: 28 });
    notch = at;
    paint();
    o.onTune?.(value, done);
  };
  const stop = () => cancelAnimationFrame(raf);

  // 旋鈕：量手指繞中心轉了幾度；靠近中心時角度會亂跳，改看上下左右
  let last: { a: number; x: number; y: number } | null = null;
  const where = (e: PointerEvent) => {
    const r = knob.getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2;
    const y = e.clientY - r.top - r.height / 2;
    return { a: (Math.atan2(y, x) * 180) / Math.PI, x, y, near: Math.hypot(x, y) < r.width * 0.16 };
  };
  knob.addEventListener('pointerdown', (e) => {
    stop();
    last = where(e);
    try {
      knob.setPointerCapture(e.pointerId);
    } catch {
      // 指標已經放開
    }
  });
  knob.addEventListener('pointermove', (e) => {
    if (!last) return;
    const p = where(e);
    let turn = p.near ? (p.x - last.x) * 1.4 : p.a - last.a;
    if (turn > 180) turn -= 360;
    if (turn < -180) turn += 360;
    last = p;
    set(value + (turn / 360 / turns) * (max - min), false);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    knob.addEventListener(type, () => {
      if (!last) return;
      last = null;
      set(value, true);
    });
  }
  let rest = 0;
  knob.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      stop();
      set(value + Math.sign(e.deltaY || e.deltaX) * step * Math.min(6, 1 + Math.abs(e.deltaY) / 20), false);
      clearTimeout(rest);
      rest = window.setTimeout(() => set(value, true), 260);
    },
    { passive: false },
  );
  knob.addEventListener('keydown', (e) => {
    const big = e.shiftKey ? 10 : 1;
    const d = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: step * 10, PageDown: -step * 10 }[e.key];
    if (d === undefined && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    stop();
    set(d === undefined ? (e.key === 'Home' ? min : max) : value + d * big, true);
  });

  channels.forEach((b, i) => b.addEventListener('click', () => (stop(), sound.click(), o.onChannel?.(i))));

  const push = $<HTMLButtonElement>('.push');
  if (push && o.onPush) {
    let down = false;
    const press = (on: boolean) => {
      if (on === down) return;
      down = on;
      push.classList.toggle('is-down', on);
      sound.click({ freq: on ? 900 : 700, gain: 0.18 });
      o.onPush!(on);
    };
    push.addEventListener('pointerdown', (e) => {
      try {
        push.setPointerCapture(e.pointerId);
      } catch {
        // 指標已經放開
      }
      press(true);
    });
    for (const type of ['pointerup', 'pointercancel'] as const) push.addEventListener(type, () => press(false));
    push.addEventListener('keydown', (e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), e.repeat || press(true)));
    push.addEventListener('keyup', (e) => (e.key === ' ' || e.key === 'Enter') && press(false));
    push.addEventListener('blur', () => press(false));
  }
  mountMuteButton($<HTMLButtonElement>('.mute')!);
  paint();

  return {
    el,
    get value() {
      return value;
    },
    /** 直接跳到某個值，不出聲、不呼叫 onTune */
    set value(v: number) {
      value = v;
      notch = Math.round(v / step);
      paint();
    },
    /** 旋鈕自己轉過去 */
    turnTo(to: number, ms = 700) {
      stop();
      if (reducedMotion() || !ms) return set(to, true, true);
      const from = value;
      const t0 = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        set(from + (to - from) * ease.inOutQuad(t), t === 1);
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    },
    /** 螢幕上的話。aloud 是要念給螢幕閱讀器的版本，不給就不念 */
    say(text: string, aloud?: string) {
      said.textContent = text;
      if (aloud !== undefined && spoken.textContent !== aloud) spoken.textContent = aloud;
    },
    /** 訊號強度 0～1 */
    meter(level: number) {
      bars.forEach((b, i) => b.classList.toggle('on', level * bars.length > i + 0.3));
    },
    /** 收到人聲：螢幕背光變橘 */
    hearing(on: boolean) {
      el.classList.toggle('is-hearing', on);
    },
    channel(index: number | null) {
      channels.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    },
    destroy: stop,
  };
}

export type Radio = ReturnType<typeof mountRadio>;
