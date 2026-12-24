/**
 * 旋鈕、撥桿、按鈕、指示燈的接線。畫面在 src/components/physics/ 的同名零件。
 *   const gap = knob('gap', (v) => rebuild(v));      gap.value;  gap.value = 0.3（不會觸發 callback）
 *   const power = toggle('power', (on) => …);        power.on = true;  power.disabled = true
 *   const go = button('go', () => …);                go.lit = true;  go.disabled = true
 *   const ok = lamp('ok');                            ok.on = true;  ok.blink()
 */
import { sound } from '@/lib/kit/sound';
import { onDrag } from '@/lib/kit/input';
import { reducedMotion } from '@/lib/kit/juice';
import { angleOf, clamp, ratioOf, snap, SWEEP, valueOf, type KnobRange } from './dial';
import { find } from './dom';
import { writeNumber } from './numeral';

export interface Knob {
  /** 設值只動畫面，不會呼叫 callback */
  value: number;
  readonly el: HTMLElement;
  disabled: boolean;
}

export function knob(target: string | HTMLElement, onTurn?: (value: number) => void): Knob {
  const el = find(target);
  const { min, max, step, scale, unit = '', digits } = el.dataset;
  const range: KnobRange = { min: Number(min), max: Number(max), step: Number(step), scale: scale === 'log' ? 'log' : 'linear' };
  const out = el.closest('[data-ph-knob]')?.querySelector<HTMLElement>('[data-out] > span');
  // 行程再細也只分 40 格來響，不然會變成一片雜音
  const notches = Math.min(40, Math.round((range.max - range.min) / range.step));
  let value = Number(el.getAttribute('aria-valuenow'));
  let notch = Math.round(ratioOf(range, value) * notches);

  const show = (next: number) => {
    value = snap(range, next);
    const text = value.toFixed(Number(digits));
    el.style.setProperty('--turn', `${angleOf(range, value)}deg`);
    el.setAttribute('aria-valuenow', String(value));
    el.setAttribute('aria-valuetext', text + unit);
    if (out) writeNumber(out, text);
  };
  const turn = (next: number) => {
    const before = value;
    show(next);
    if (value === before) return;
    const now = Math.round(ratioOf(range, value) * notches);
    if (now !== notch) sound.click({ id: 'ph-knob', gap: 18, freq: now === 0 || now === notches ? 900 : 2300 + (now % 2) * 260, gain: 0.09 });
    notch = now;
    onTurn?.(value);
  };

  // 抓邊緣是「轉」，抓正中間沒有角度可言，就當成往右往上推
  let ratio = 0;
  let before = 0;
  let rim = false;
  let angle = 0;
  const where = (p: { x: number; y: number }) => {
    const r = el.offsetWidth / 2;
    return { angle: (Math.atan2(p.x - r, r - p.y) * 180) / Math.PI, far: Math.hypot(p.x - r, p.y - r) / r };
  };
  onDrag(el, {
    start(p) {
      if (knobApi.disabled) return false;
      // 焦點要拿過來滾輪才會動，但用手抓的不必畫焦點框，會蓋掉刻度
      el.dataset.held = '';
      el.focus({ preventScroll: true });
      ratio = ratioOf(range, value);
      before = value;
      const w = where(p);
      // 按在下面刻的字上也算抓著，但離軸太遠，用推的比較順
      rim = w.far > 0.42 && p.y < el.offsetHeight * 1.3;
      angle = w.angle;
    },
    move(p) {
      if (rim) {
        const w = where(p);
        if (w.far < 0.15) return;
        ratio += ((((w.angle - angle + 540) % 360) - 180) / SWEEP);
        angle = w.angle;
      } else {
        ratio += (p.dx - p.dy) / 220;
      }
      // 轉過頭最多欠半圈，往回轉才不會覺得卡住
      ratio = clamp(ratio, -0.12, 1.12);
      turn(valueOf(range, ratio));
    },
    end(p) {
      // 只點一下沒有轉：抖一下，看得出這顆是用轉的
      if (value !== before || Math.hypot(p.x - p.startX, p.y - p.startY) > 6 || reducedMotion()) return;
      el.querySelector('.spin')?.animate({ rotate: ['0deg', '11deg', '-8deg', '4deg', '0deg'] }, { duration: 340, easing: 'ease-out' });
      sound.click({ id: 'ph-knob', gap: 18, freq: 2300, gain: 0.06 });
    },
  });

  // 只有拿在手上（有焦點）才吃滾輪，不然捲頁時滑過去就被轉掉
  el.addEventListener('wheel', (event) => {
    if (document.activeElement !== el || knobApi.disabled) return;
    event.preventDefault();
    nudge(event.deltaY < 0 || event.deltaX > 0 ? 1 : -1, 1);
  }, { passive: false });

  /** log 刻度的一格是固定倍數，用行程的 1/60 */
  const nudge = (direction: number, times: number) => {
    if (range.scale !== 'log') return turn(value + direction * times * range.step);
    const moved = valueOf(range, ratioOf(range, value) + (direction * times) / 60);
    turn(snap(range, moved) === value ? value + direction * range.step : moved);
  };
  el.addEventListener('keydown', (event) => {
    if (knobApi.disabled) return;
    const big = Math.max(1, Math.round((range.max - range.min) / range.step / 10));
    const act: Record<string, () => void> = {
      ArrowUp: () => nudge(1, 1), ArrowRight: () => nudge(1, 1),
      ArrowDown: () => nudge(-1, 1), ArrowLeft: () => nudge(-1, 1),
      PageUp: () => nudge(1, range.scale === 'log' ? 6 : big), PageDown: () => nudge(-1, range.scale === 'log' ? 6 : big),
      Home: () => turn(range.min), End: () => turn(range.max),
    };
    if (!act[event.key]) return;
    event.preventDefault();
    delete el.dataset.held;
    act[event.key]();
  });
  el.addEventListener('blur', () => delete el.dataset.held);

  const knobApi: Knob = {
    el,
    get value() {
      return value;
    },
    set value(v) {
      show(v);
      notch = Math.round(ratioOf(range, value) * notches);
    },
    get disabled() {
      return el.getAttribute('aria-disabled') === 'true';
    },
    set disabled(off) {
      el.setAttribute('aria-disabled', String(off));
    },
  };
  return knobApi;
}

export interface Toggle {
  /** 設值只動畫面，不會呼叫 callback */
  on: boolean;
  readonly el: HTMLButtonElement;
  disabled: boolean;
}

/** 撥桿的兩段聲音：彈簧過中點的「喀」，接點撞上去的「噠」 */
export function clack(on: boolean, gain = 1) {
  sound.click({ id: 'ph-clack', gap: 60, freq: on ? 1500 : 1150, gain: 0.2 * gain });
  sound.thud({ id: 'ph-clack2', gap: 60, freq: on ? 230 : 170, gain: 0.32 * gain, release: 0.07, delay: 0.028 });
}

export function toggle(target: string | HTMLButtonElement, onFlip?: (on: boolean) => void): Toggle {
  const el = find<HTMLButtonElement>(target);
  const set = (on: boolean) => el.setAttribute('aria-checked', String(on));
  el.addEventListener('click', () => {
    api.on = !api.on;
    clack(api.on);
    onFlip?.(api.on);
  });
  const api: Toggle = {
    el,
    get on() {
      return el.getAttribute('aria-checked') === 'true';
    },
    set on(on) {
      set(on);
    },
    get disabled() {
      return el.disabled;
    },
    set disabled(off) {
      el.disabled = off;
    },
  };
  return api;
}

export interface Button {
  readonly el: HTMLButtonElement;
  /** 按鍵裡的燈 */
  lit: boolean;
  disabled: boolean;
  /** 改按鍵上的字 */
  text: string;
}

export function button(target: string | HTMLButtonElement, onPress: () => void): Button {
  const el = find<HTMLButtonElement>(target);
  const label = el.querySelector<HTMLElement>('[data-text]') ?? el;
  el.addEventListener('click', () => {
    sound.thud({ id: 'ph-button', freq: 190, gain: 0.35, release: 0.06 });
    sound.click({ id: 'ph-button2', freq: 900, gain: 0.12, delay: 0.02 });
    onPress();
  });
  return {
    el,
    get lit() {
      return 'lit' in el.dataset;
    },
    set lit(on) {
      el.toggleAttribute('data-lit', on);
    },
    get disabled() {
      return el.disabled;
    },
    set disabled(off) {
      el.disabled = off;
    },
    get text() {
      return label.textContent ?? '';
    },
    set text(text) {
      label.textContent = text;
    },
  };
}

export interface Lamp {
  on: boolean;
  /** 閃 ms 毫秒後熄掉 */
  blink(ms?: number): void;
}

export function lamp(target: string | HTMLElement): Lamp {
  const el = find(target);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (on: boolean) => el.toggleAttribute('data-on', on);
  return {
    get on() {
      return el.hasAttribute('data-on');
    },
    set on(on) {
      clearTimeout(timer);
      set(on);
    },
    blink(ms = 160) {
      clearTimeout(timer);
      set(true);
      timer = setTimeout(() => set(false), ms);
    },
  };
}
