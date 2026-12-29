/** 第一幕：指。問 → 指（手指在畫面上，或拿手機當手指）→ 拉遠、切開 → 差幾度。 */
import { sound } from '@/lib/kit';
import { askMotion, onMotion } from '@/lib/kit/motion';
import { chordKm, clamp, createCompass, exitKm, heightAt, phoneDip, turn } from './core';
import type { View } from './scene';
import type { Act, Btn, Stage } from './stage';

type Phase = 'ask' | 'hold' | 'hunt' | 'found' | 'fly' | 'show';
const FLY = 6.3;
const round100 = (km: number) => (Math.round(km / 100) * 100).toLocaleString('en-US');

export function createPoint(st: Stage, root: HTMLElement): Act & { readonly phase: Phase; readonly view: View; fly(mine: number): void; show(): void } {
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const finger = $<HTMLButtonElement>('.finger'), order = $('.order'), live = $('.live'), arrow = $('.arrow'), box = $('.stage');
  const { scene, calm, touch } = st;
  /** 問過才知道有沒有感測器；問了沒有就不再提 */
  let canPhone = touch && 'DeviceMotionEvent' in window;
  let phoneMode = false, byHand = false, aimed = false, dragging = false;
  let phase: Phase = 'ask', t = 0, said = '', pinged = false;
  const view: View = { zoom: 0, cut: 0, arm: 12, lost: true, mine: null, friend: null, mineLen: 0, trueLen: 0, pin: 0, probe: null, time: 0 };
  const asked = Number(new URLSearchParams(location.hash.slice(1)).get('p') ?? NaN);
  const friend = Number.isFinite(asked) ? clamp(asked, -90, 90) : null;

  const miss = (dip: number) => Math.abs(dip - st.way.dip);
  function setPhase(p: Phase) {
    phase = p; root.dataset.phase = p;
    finger.hidden = !['hold', 'hunt', 'found'].includes(p);
    st.look({ side: p === 'fly' || p === 'show', night: (view.zoom > 0.5 || scene.dark) && finger.hidden });
  }
  function resize() { const r = st.room(); scene.insets(r.top, r.bottom); }

  // ── 問 ──
  const B = {
    phone: (): Btn => ({ id: 'phone', text: '用手機指', run: () => void startPhone() }),
    screen: (): Btn => ({ id: 'screen', text: '在畫面上指', ghost: true, run: () => (phoneMode ? leavePhone() : onScreen()) }),
    lock: (): Btn => ({ id: 'lock', text: '就是那邊', off: !aimed, run: () => aimed && fly(view.arm) }),
  };
  function enter() {
    scene.setGoal(st.home, st.way, '紐約'); scene.light(st.now());
    aimed = false; t = 0; pinged = false;
    Object.assign(view, { zoom: 0, cut: 0, lost: true, mine: null, friend, mineLen: 0, trueLen: 0, pin: 0, probe: null });
    st.title('紐約在哪邊？');
    if (phoneMode) return hold();
    setPhase('ask');
    if (canPhone && !byHand) st.words({ say: friend === null ? '手機當手指，站著坐著都行。' : '朋友指這邊。你呢？', acts: [B.phone(), B.screen()] });
    else onScreen();
    resize();
  }
  function onScreen() {
    phoneMode = false; byHand = true;
    if (phase !== 'ask') setPhase('ask');
    st.words({ say: friend !== null && !aimed ? '朋友指這邊。你呢？' : touch ? '人已經轉對方向了，拖他的手。' : '人已經轉對方向了。手往哪指？點一下就算。', acts: touch ? [B.lock()] : [] });
    resize();
  }
  function aim(dip: number) {
    view.arm = dip; view.lost = false;
    if (!aimed) { aimed = true; if (touch) onScreen(); }
    box.setAttribute('aria-valuenow', String(Math.round(-dip)));
  }

  // ── 答案 ──
  function fly(mine: number) {
    st.mine = mine;
    Object.assign(view, { mine, arm: mine, lost: false });
    st.words({});
    setPhase('fly'); t = 0; said = '';
    sound.sweep(300, 1500, 0.35, { gain: 0.2 });
    sound.noise({ attack: 1.2, hold: 0.6, release: 1.2, gain: 0.16, delay: 0.4, filter: { freq: 1800, to: 160 } });
  }
  /** 每句只說一次 */
  function tell(text: string, noise?: () => void) { if (said === text) return; said = text; st.tell({ say: text }); noise?.(); }
  function flying() {
    const mine = view.mine!, step = (a: number, b: number) => (calm ? +(t >= a) : clamp((t - a) / (b - a), 0, 1));
    const ease = (x: number) => x * x * (3 - 2 * x);
    view.mineLen = step(0, 0.35);
    view.zoom = calm ? 1 : step(0.4, 3);
    view.pin = step(3.2, 3.4);
    view.cut = ease(step(3.9, 4.6));
    view.trueLen = ease(step(4.5, 5.6));
    view.arm = mine + (st.way.dip - mine) * ease(step(4.4, 5));
    st.look({ side: true, night: view.zoom > 0.5 || scene.dark });
    if (t > 1.5 && t < 4.4) tell(mine > 0.5 ? `你指的，從 ${round100(exitKm(mine))} 公里外穿出地面。` : '你指的那條線，飛進太空了。');
    if (t > 3.2 && !pinged) { pinged = true; sound.pluck('G4'); }
    if (t > 4.4) tell('紐約在地板下面。', () => {
      sound.tone({ freq: 70, to: 130, type: 'sawtooth', attack: 0.1, hold: 0.7, release: 0.3, gain: 0.22, filter: { freq: 500 } });
      sound.chord(['C4', 'G4', 'C5', 'E5'], { strum: 0.05, delay: 1.15, release: 1.2 });
      navigator.vibrate?.(60);
    });
    if (t >= FLY) show();
  }
  function show() {
    if (phase !== 'fly') return;
    t = FLY + 9; pinged = false;
    Object.assign(view, { mineLen: 1, zoom: 1, pin: 1, cut: 1, trueLen: 1, arm: st.way.dip });
    setPhase('show');
    const d = miss(st.mine!), f = friend === null ? null : miss(friend);
    st.words({
      big: d < 2 ? '全中' : `差 ${Math.round(d)} 度`,
      say: f === null ? `紐約往下 ${Math.round(st.way.dip)} 度。` : `朋友差 ${Math.round(f)} 度。${Math.round(d) < Math.round(f) ? '你贏了。' : Math.round(d) > Math.round(f) ? '朋友贏了。' : '一樣歪。'}`,
      fact: st.mine! > 0.5 ? `這條直線最深的地方，在地底 ${round100(st.way.deepest)} 公里。` : `照你指的走一樣遠，人已經離地 ${round100(heightAt(st.mine!, chordKm(st.way.dip)))} 公里。`,
      acts: [{ id: 'next', text: '跳下去', run: () => st.go('jump') }, st.shareButton(() => (st.mine! < 0.5 ? '紐約在哪邊？我指的那條線飛進太空了。換你指。' : `紐約在哪邊？我指歪了 ${Math.round(d)} 度。換你指。`))],
    });
    resize();
  }

  // ── 手機當手指 ──
  let dip = 0, heading: number | null = null, charge = 0, pressing = false, steady = 0, best = 999, stuck = 0, beep = 0, waited = 0, lifted = 0, first = 0;
  let stopPhone: (() => void) | null = null;
  type Asks = { requestPermission?: () => Promise<string> };
  async function startPhone() {
    // iPhone 的兩個詢問要在同一次點擊裡一起送出去，等第一個回來再問第二個會被擋
    const turnAsk = (globalThis.DeviceOrientationEvent as unknown as Asks | undefined)?.requestPermission?.().catch(() => 'denied');
    const button = $<HTMLButtonElement>('[data-act="phone"]');
    button.disabled = true;
    const [answer] = await Promise.all([askMotion(), turnAsk]);
    button.disabled = false;
    if (phase !== 'ask') return;
    if (answer !== 'ok') {
      canPhone = false; onScreen();
      st.tell({ say: answer === 'denied' ? '沒拿到動作權限。沒關係，拖他的手來指。' : '這支讀不到動作。沒關係，拖他的手來指。' });
      return resize();
    }
    const compass = createCompass();
    const hear = (e: Event) => { heading = compass(e as DeviceOrientationEvent & { webkitCompassHeading?: number }) ?? heading; };
    // Android 對著北的那份是另一個事件；iPhone 只有普通的，另外附羅盤
    addEventListener('deviceorientationabsolute', hear); addEventListener('deviceorientation', hear);
    let fresh = true;
    const stop = onMotion((m) => { const now = phoneDip(m.down); dip = fresh ? now : dip + (now - dip) * 0.22; fresh = false; });
    stopPhone = () => { stop(); removeEventListener('deviceorientationabsolute', hear); removeEventListener('deviceorientation', hear); };
    phoneMode = st.phone = true;
    hold();
  }
  function leavePhone() {
    stopPhone?.(); stopPhone = null; phoneMode = false;
    if (phase !== 'ask') { setPhase('ask'); aimed = false; view.lost = true; }
    onScreen();
  }
  function hold() {
    setPhase('hold'); charge = 0; pressing = false;
    st.words({ acts: [B.screen()] });
    order.textContent = '整支手機指過去\n按住我'; live.textContent = ''; arrow.hidden = true;
    finger.style.setProperty('--p', '0');
  }
  function locked() {
    first = dip;
    setPhase('hunt'); steady = stuck = beep = 0; best = 999; pressing = false;
    finger.style.setProperty('--p', '0');
    navigator.vibrate?.(40); sound.thud({ freq: 180 });
    order.textContent = '還差這麼多\n跟著聲音找';
  }
  function hunting(dt: number) {
    const err = Math.abs(dip - st.way.dip), near = err < 4;
    live.textContent = near ? '就這裡' : `${Math.round(err)} 度`;
    finger.style.setProperty('--p', String(clamp(1 - err / 90, 0, 1)));
    steady = near ? steady + dt : 0;
    if (err < best - 3) { best = err; stuck = 0; } else stuck += dt;
    if (stuck > 3.5 && !near) order.textContent = dip < st.way.dip ? '往下\n再往下' : '太低了\n抬起來一點';
    if ((beep -= dt) <= 0) {
      beep = clamp(0.08 + err * 0.011, 0.08, 0.85);
      sound.tone({ freq: clamp(1050 - err * 8, 260, 1050), type: 'triangle', release: 0.07, gain: 0.4 });
      navigator.vibrate?.(near ? 30 : 12);
    }
    pointWay();
    if (steady > 0.7) {
      setPhase('found'); waited = lifted = 0;
      sound.chord(['C5', 'E5', 'G5', 'C6'], { strum: 0.07, release: 1.4, gain: 0.6 });
      navigator.vibrate?.([80, 60, 220]);
      live.textContent = '就在這';
    }
  }
  function pointWay() {
    const off = heading === null ? null : turn(heading, st.way.heading);
    arrow.hidden = off === null;
    if (off !== null) arrow.style.setProperty('--turn', `${off}deg`);
    return off;
  }
  function found(dt: number) {
    waited += dt;
    const off = pointWay();
    order.textContent = off !== null && Math.abs(off) > 35 ? '人再轉向箭頭\n就在手指前面' : '你正指著地板\n拿起來看';
    if (dip < st.way.dip - 22) lifted += dt;
    if (lifted > 0.35 || waited > 7) reveal();
  }
  function reveal() { if (phase === 'found') fly(first); }

  finger.addEventListener('pointerdown', (e) => {
    if (phase === 'found') return void (waited > 0.5 && reveal());
    pressing = true;
    try { finger.setPointerCapture(e.pointerId); } catch { /* 手指已經離開了 */ }
  });
  for (const type of ['pointerup', 'pointercancel']) finger.addEventListener(type, () => { pressing = false; });
  finger.addEventListener('contextmenu', (e) => e.preventDefault());

  function update(dt: number) {
    view.time += dt; t += dt;
    if (view.lost && phase === 'ask') view.arm = calm ? 12 : -4 + Math.sin(view.time * 1.7) * 20 + Math.sin(view.time * 4.1) * 5;
    if (phase === 'fly') flying();
    if (phase === 'hold') {
      const before = Math.floor(charge * 6);
      charge = clamp(charge + (pressing ? dt / 0.9 : -dt * 3), 0, 1);
      if (pressing && Math.floor(charge * 6) > before) sound.click({ freq: 500 + charge * 900 });
      finger.style.setProperty('--p', String(charge));
      if (charge >= 1) locked();
    }
    if (phase === 'hunt') hunting(dt);
    if (phase === 'found') found(dt);
  }

  return {
    get phase() { return phase; }, get view() { return view; }, fly, show,
    get dip() { return dip; }, get heading() { return heading; },
    enter, resize, update,
    leave() { finger.hidden = true; root.dataset.phase = ''; },
    draw() { if (finger.hidden) scene.draw(view); },
    down(p, e) {
      if (phase === 'fly') { if (t > 1.2) show(); return; }
      if (phase === 'ask' || phase === 'show') { dragging = true; this.move!(p, e, true); }
    },
    move(p, e, held) {
      const angle = scene.dipAt(p, view.zoom);
      if (phase === 'ask' && (held || e.pointerType === 'mouse')) aim(angle);
      else if (phase === 'show' && held && dragging) { view.probe = Math.max(angle, 1); view.arm = view.probe; }
    },
    up(_p, e) { dragging = false; if (phase === 'ask' && e.pointerType === 'mouse' && e.type === 'pointerup' && aimed) fly(view.arm); },
    key(k) {
      const by = { ArrowDown: 3, ArrowUp: -3, ArrowRight: -3, ArrowLeft: 3 }[k];
      if (phase === 'ask' && by) { aim(clamp((view.lost ? 0 : view.arm) + by, -90, 90)); return true; }
      if (k === 'Enter' || k === ' ') { if (phase === 'ask' && aimed) fly(view.arm); else if (phase === 'fly') show(); return true; }
      return false;
    },
  } as Act & { readonly phase: Phase; readonly view: View; fly(mine: number): void; show(): void };
}
