/** 真的丟手機那段：端平才開始、拋的時候整片鎖住、撿起來按住才看重播 */
import { keepAwake, sound } from '@/lib/kit';
import { askMotion, onMotion } from '@/lib/kit/motion';
import { readThrow, type Sample, type Throw } from './core';

/** 手端著一定會抖，也不會剛好水平：太嚴的話真的手機永遠過不了這一關（實機試過） */
const LEVEL = { tilt: 30, spin: 60, hold: 700 };

/** 水平泡泡：看得到自己差多少，端住的時候外圈會走滿 */
const BUBBLE = `<svg viewBox="-60 -60 120 120" width="150" height="150" fill="none" stroke="#3a1a16" stroke-width="3" aria-hidden="true">
  <circle r="54" opacity=".25"/><circle r="27" stroke-dasharray="5 5"/>
  <circle data-ring r="54" stroke="#c4342b" stroke-width="7" pathLength="1" stroke-dasharray="0 1" transform="rotate(-90)"/>
  <circle data-dot r="13" fill="#3a1a16" stroke="none"/>
  <path data-up d="M0 34V-34M-24-10 0-34 24-10" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export function mountPhone(show: (got: Throw) => void) {
  const open = document.querySelector<HTMLButtonElement>('[data-throw]')!;
  const answer = document.querySelector<HTMLElement>('[data-answer]')!;
  const lock = document.querySelector<HTMLDialogElement>('.lock')!;
  const word = lock.querySelector<HTMLElement>('strong')!;
  const small = lock.querySelector<HTMLElement>('small')!;
  const hold = lock.querySelector<HTMLButtonElement>('button')!;

  const gauge = document.createElement('div');
  gauge.innerHTML = BUBBLE;
  lock.prepend(gauge);
  const ring = gauge.querySelector<SVGElement>('[data-ring]')!;
  const dot = gauge.querySelector<SVGElement>('[data-dot]')!;
  const up = gauge.querySelector<SVGElement>('[data-up]')!;

  open.addEventListener('click', async () => {
    answer.textContent = '';
    open.disabled = true;
    const ok = await askMotion();
    open.disabled = false;
    if (ok !== 'ok') {
      answer.textContent = ok === 'denied' ? '沒有拿到動作感測的權限，重新整理再按一次「允許」。' : '這台沒有陀螺儀，拿遙控器試吧。';
      return;
    }
    run();
  });

  function run() {
    let samples: Sample[] = [];
    let state: 'level' | 'go' | 'got' = 'level';
    let flatSince = 0;
    let quietSince = 0;
    let got: Throw | null = null;
    let timer = 0;
    const awake = keepAwake();
    const screenLock = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };

    const set = (next: typeof state, big: string, note: string) => {
      state = next;
      lock.dataset.state = next;
      word.textContent = big;
      small.textContent = note;
      hold.textContent = next === 'got' ? '按住看重播' : '按住離開';
      gauge.hidden = next === 'got';
      up.style.display = next === 'go' ? '' : 'none';
      dot.style.display = next === 'level' ? '' : 'none';
      ring.setAttribute('stroke-dasharray', next === 'go' ? '1 0' : '0 1');
    };
    const close = () => {
      stop();
      awake();
      clearTimeout(timer);
      lock.removeEventListener('touchmove', still);
      lock.removeEventListener('cancel', still);
      lock.removeEventListener('touchend', still);
      lock.close();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (got) show(got);
    };
    const still = (e: Event) => e.preventDefault();
    lock.addEventListener('touchmove', still, { passive: false });
    lock.addEventListener('cancel', still);
    // 滑過去、掌心壓到都不算，要按滿 0.7 秒。放手才關，不然那一下會點到底下的頁面
    let full = false;
    const letGo = () => { hold.classList.remove('on'); clearTimeout(timer); };
    hold.onpointerdown = () => {
      full = false;
      hold.classList.add('on');
      timer = window.setTimeout(() => { full = true; hold.textContent = '放開'; }, 700);
    };
    hold.onpointerup = () => { letGo(); if (full) timer = window.setTimeout(close, 60); };
    hold.onpointerleave = hold.onpointercancel = () => { if (!full) letGo(); };
    lock.addEventListener('touchend', still, { passive: false });
    hold.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') close(); };
    hold.oncontextmenu = still;

    lock.showModal();
    lock.requestFullscreen?.().then(() => screenLock.lock?.('portrait')).catch(() => {});
    set('level', '端平', '手機平放在手掌上，螢幕朝上');

    let calm = 0;
    const stop = onMotion((m) => {
      if (state === 'got') return;
      const speed = Math.hypot(...m.spin);
      if (state === 'level') {
        // 只看重力有沒有穿過螢幕，不分正反面
        const g = Math.hypot(...m.down) || 1;
        const tilt = (Math.acos(Math.min(1, Math.abs(m.down[2]) / g)) * 180) / Math.PI;
        calm += (speed - calm) * 0.2;
        // 泡泡往高的那邊跑，內圈就是過關的範圍
        const k = Math.min(1, tilt / (LEVEL.tilt * 2)) * 54;
        const flat = Math.hypot(m.down[0], m.down[1]) || 1;
        dot.setAttribute('cx', String((-m.down[0] / flat) * k));
        dot.setAttribute('cy', String((m.down[1] / flat) * k));
        if (tilt > LEVEL.tilt || calm > LEVEL.spin) flatSince = 0;
        else flatSince ||= m.time;
        const held = flatSince ? (m.time - flatSince) / LEVEL.hold : 0;
        ring.setAttribute('stroke-dasharray', `${Math.min(1, Math.max(0, held))} 1`);
        if (held > 1) {
          samples = [];
          quietSince = 0;
          sound.tone({ freq: 880, release: 0.25, gain: 0.25 });
          set('go', '往前翻！', '掉在棉被上，拋三十公分');
        }
        return;
      }
      samples.push({ time: m.time, spin: m.spin });
      if (samples.length > 600) samples.splice(0, 200);
      const flew = samples.some((s) => Math.hypot(...s.spin) > 200);
      if (speed > 120) quietSince = 0;
      else if (!quietSince) quietSince = m.time;
      if (flew && quietSince && m.time - quietSince > 350) {
        got = readThrow(samples);
        if (!got) set('level', '沒翻起來', '端平，再甩一次');
        else if (got.track.time > 1.1) { got = null; set('level', '太高了', '三十公分就好，端平再來'); }
        else set('got', '接到了', '撿起來');
        // 剛掉下來本來就是平的，等人撿起來看過字再開始數
        flatSince = m.time + 1500;
        calm = 0;
      }
    });
  }
}
