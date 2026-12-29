/** 第一幕：你的手就是地震。停手把最晃的那一段慢慢重播。透天和三十樓都叫過，地底下有東西醒了。 */
import { keepAwake } from '@/lib/kit/fullscreen';
import { reducedMotion } from '@/lib/kit/juice';
import { askMotion, onMotion } from '@/lib/kit/motion';
import { sound } from '@/lib/kit/sound';
import { STORY } from '../chat';
import { MM_PER_PX, STREET } from '../core';
import { near, noises, type Play, type Stage } from '../stage';
import type { Pose } from '../view';

const HZ = 60, REPLAY = 5;
const SPOT = (hz: number) => (Math.log2(hz / 0.25) / Math.log2(4.5 / 0.25)) * 100;

export function hand(S: Stage): Play & { found: boolean[]; readonly replay: unknown; wake(k: number): void } {
  const { root, $, street, chat, look, view, spots } = S;
  const needle = $('.needle'), lift = $<HTMLButtonElement>('.lift');
  const marks = [...root.querySelectorAll<HTMLElement>('.spot')];
  marks.forEach((el, k) => { el.style.left = `${SPOT(1 / STREET[k].period)}%`; });

  const found = [false, false, false];
  let mode: 'finger' | 'phone' = 'finger';
  let holding = false, from = 0, goal = 0, middle = 0;
  const keys = { left: false, right: false };
  /** 這一次搖了多久、停多久了 */
  let shook = 0, still = 9, shaking = false;
  let tape: Pose[] = [], loudAt = -1, loudest = -1, loudFeel = 0, tempoThen = 0;
  let replay: { from: number; at: number; end: number; speed: number } | null = null;
  let eyes = false;

  const pose = (): Pose => ({ x: street.x, u: [...street.u], swing: [...street.swing], levels: street.levels });
  const grab = () => { holding = true; root.classList.add('held'); if (replay) stopReplay(); };
  const release = () => { holding = false; root.classList.remove('held'); };

  // ── 手機感測 ──
  let unhear = () => {}, sleep = () => {}, heard = 0, power = [0, 0], busy = 0;
  if (!globalThis.DeviceMotionEvent || !matchMedia('(pointer: coarse)').matches) lift.hidden = true;
  lift.onclick = async () => {
    if (mode === 'phone') return putDown();
    lift.disabled = true;
    const answer = await askMotion();
    lift.disabled = false;
    if (answer !== 'ok') { lift.hidden = true; S.say(answer === 'denied' ? '沒拿到感測的權限。手指拖一樣能玩。' : '這支手機沒有給感測資料，用手指拖吧。'); return; }
    mode = 'phone';
    root.classList.add('phone');
    lift.textContent = '改用手指';
    S.say('手機平放在手上，左右搖。停手就看重播。');
    if (replay) stopReplay();
    sleep = keepAwake();
    unhear = onMotion((m) => {
      heard = performance.now();
      // 左右、前後都可以，看手往哪邊比較用力
      power = power.map((p, i) => p * 0.97 + m.acc[i] ** 2);
      const a = m.acc[power[0] >= power[1] ? 0 : 1];
      busy += (Math.abs(a) - busy) * 0.05;
      street.hand(Math.sign(a) * Math.max(0, Math.abs(a) - 0.12));
    });
  };
  function putDown() { unhear(); sleep(); mode = 'finger'; street.drag(street.x); root.classList.remove('phone'); lift.textContent = '拿起手機搖'; hint(); }

  function hint() {
    if (eyes) S.say(S.guest ? '' : '牠被你搖醒了。戳牠看看。');
    else if (found[0] === found[2]) S.say(shook > 1.5 ? '再搖一下，不用大力。' : '抓住地板，左右搖');
    else S.say(found[2] ? '一樣的力氣，搖快一點呢？' : '一樣的力氣，搖慢一點呢？');
  }
  function startReplay() {
    const T = STREET[loudest].period, speed = Math.min(0.55, Math.max(0.18, T / 2.2)), span = REPLAY * speed * HZ;
    const end = Math.min(tape.length - 1, Math.round(loudAt + span * 0.4)), at = Math.max(0, end - span);
    replay = { from: at, at, end, speed };
    root.classList.add('replaying');
    S.say(`剛剛，你的手來回一次 ${(1 / tempoThen).toFixed(1)} 秒`);
  }
  function stopReplay() {
    replay = null; tape = []; loudest = -1; loudFeel = 0; root.classList.remove('replaying');
    if (found[0] && found[2] && !eyes) { eyes = true; root.classList.add('eyes'); noises.moo(false); chat.tell(street.time, S.guest ? [...STORY.eyes, ...STORY.asked] : STORY.eyes); if (S.guest) S.next('回他，我家幾樓', () => S.go('home')); }
    hint();
  }
  function wake(k: number) {
    if (found[k]) return;
    found[k] = true;
    marks[k].classList.add('on');
    if (found[0] && found[2]) sound.chord(['E4', 'A4', 'C#5', 'E5'], { strum: 0.09, delay: 0.5, gain: 0.12 });
  }

  return {
    found, wake,
    get replay() { return replay; },
    enter() {
      S.clock('02:13');
      shook = 0; still = 9; shaking = false; tape = []; loudest = -1; replay = null; holding = false;
      look.px = 40; look.cat.on = 0;
      if (S.guest && !S.guest.told) {
        const { floors, floor } = S.guest;
        S.guest.told = true;
        for (const text of [`有人說他家 ${floors} 層，住 ${floor} 樓`, '你們家幾樓']) S.post({ who: 1, name: '9 樓淑芬', text, mood: 'murmur' });
      }
      hint();
    },
    leave() { if (mode === 'phone') putDown(); if (replay) { replay = null; root.classList.remove('replaying'); } release(); shaking = false; root.classList.remove('eyes'); eyes = false; look.cow.eye = 0; },
    down(p) {
      if (eyes && near(p, { x: view.width / 2 - 10, y: spots.base + 46 }, 60)) { S.go('cow'); return false; }
      // 天空那半留給捲頁，抓樓或地板才算
      if (p.y < spots.base - 150) return false;
      if (mode === 'phone') putDown();
      grab();
      from = street.x / MM_PER_PX - p.x;
      return true;
    },
    move: (p) => street.drag((from + p.x) * MM_PER_PX),
    up: release,
    key(name, down) {
      if (name === 'poke') { if (down && eyes) S.go('cow'); return; }
      if (name !== 'left' && name !== 'right') return;
      keys[name] = down;
      if (down) { if (mode === 'phone') putDown(); if (!holding) goal = middle = street.x / MM_PER_PX; grab(); }
      else if (!keys.left && !keys.right) release();
    },
    update(dt) {
      if (mode === 'finger' && (keys.left || keys.right)) {
        goal = Math.min(middle + 60, Math.max(middle - 60, goal + (+keys.right - +keys.left) * 420 * dt));
        street.drag(goal * MM_PER_PX);
      }
      if (mode === 'phone' && performance.now() - heard > 250) { street.hand(0); busy = 0; }
      if (!holding) look.cam += (street.x - look.cam) * Math.min(1, dt * 3);
      look.cow.eye += ((eyes ? 1 : 0) - look.cow.eye) * Math.min(1, dt * 5);

      // 感測積出來的速度停手後還會滑一陣子，所以手機看的是手還有沒有在用力
      const moving = mode === 'phone' ? busy > 0.22 : holding && Math.abs(street.v) > 0.35;
      still = moving ? 0 : still + dt;
      if (moving && !shaking) {
        if (replay) stopReplay();
        shaking = true; shook = 0; tape = []; loudest = -1; loudFeel = 0;
        chat.begin();
      }
      if (shaking) {
        shook += dt;
        tape.push(pose());
        if (tape.length > HZ * 60) { tape.shift(); loudAt--; }
        const k = street.most;
        if (moving && street.yells(k) && street.tempo > 0 && street.feel[k] >= loudFeel * 0.85) { loudAt = tape.length - 1; loudest = k; loudFeel = Math.max(loudFeel, street.feel[k]); tempoThen = street.tempo; }
        if (shook > 0.4 && still < 0.5) S.say(street.fits === 2 && street.levels[2] >= 1 && !found[2] ? '就這樣，別停' : '');
        const stopped = still > 0.7, m = street.tempo > 0 || stopped ? S.talk(!stopped) : null;
        if (m?.mood === 'shout') wake(m.who);
        // 大樓停手後還會晃很久，讓他多抱怨一下
        if (still > (loudest === 2 ? 2.4 : 1.4)) { shaking = false; if (loudest >= 0) startReplay(); else hint(); }
      } else S.talk(false);
      if (replay) { replay.at += replay.speed; if (replay.at >= replay.end) stopReplay(); }
    },
    render() {
      if (replay) {
        const i = Math.floor(replay.at), f = replay.at - i, a = tape[i], b = tape[Math.min(i + 1, tape.length - 1)];
        look.pose = { ...a, x: a.x + (b.x - a.x) * f, u: a.u.map((n, k) => n + (b.u[k] - n) * f) };
      }
      const hz = replay ? tempoThen : street.tempo;
      needle.classList.toggle('on', hz > 0);
      if (hz) needle.style.left = `${Math.min(99, Math.max(1, SPOT(hz)))}%`;
    },
  };
}
