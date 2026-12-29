/** 第一幕：甩。等手 → 半空中 → 掉下來 → 慢動作重播 → 記在點餐單上。最後「重做一份」也是這裡 */
import { sound } from '@/lib/kit';
import { at, AXIS, flatten, hamSide, handTilt, reach, slerp, toss, turn, TURNS, type Throw, type Track, type Way } from './core';
import { $, bill, FLAT, REST, sfx, type Act, type Shop } from './shop';

type Phase = 'ready' | 'air' | 'land' | 'replay' | 'done';
const WAYS: Way[] = ['flip', 'spin', 'roll'];
const NAME: Record<Way, string> = { flip: '往前翻', spin: '像轉盤平轉', roll: '像香腸滾' };
const ASK: Record<Way, string> = { flip: '往上甩', spin: '往旁邊甩，平平地轉', roll: '往旁邊甩，像滾香腸' };

export function tossAct(shop: Shop, on: { complain: () => void; served: () => void }) {
  const { scene } = shop;
  const film = $('.film');
  const slider = $<HTMLInputElement>('.film input');
  const count: Record<Way, { left: number; right: number }> = { flip: { left: 0, right: 0 }, spin: { left: 0, right: 0 }, roll: { left: 0, right: 0 } };
  let way: Way = 'flip';
  let phase: Phase = 'ready';
  let track: Track = { q: [FLAT], time: 0.7 };
  let real: Throw | null = null;
  let redo = false;
  let high = 16;
  let clock = 0;
  let crossed = false;
  let whirl = 0;

  const height = (k: number) => REST + 4 * high * k * (1 - k);
  const tried = (w: Way) => count[w].left + count[w].right > 0;

  function choose(to: Way) {
    way = to;
    for (const row of document.querySelectorAll<HTMLElement>('[data-way]')) if (row.matches('.row')) row.setAttribute('aria-pressed', String(row.dataset.way === to));
  }
  function ready(ask = true) {
    if (phase !== 'ready') { sound.click(); shop.lift = 1.4; }
    phase = 'ready';
    real = null;
    film.hidden = true;
    shop.offer(null);
    shop.hush();
    scene.look('table');
    scene.reveal(null);
    if (ask) { shop.tell(redo ? '跟第一份一樣' : ASK[way]); shop.hint(way === 'flip' ? 'flip' : 'roll'); }
  }
  function fly(slant: number, power: number, sign: number) {
    shop.hint(null);
    shop.offer(null);
    shop.hush();
    film.hidden = true;
    const time = 0.6 + power * 0.18;
    high = 11 + power * 8;
    track = toss(way, handTilt(slant) * (slant < 0 ? -1 : 1), TURNS[way] * sign, time);
    // 從手上那個傾斜的樣子出發，前幾格接過去，看起來才不會跳
    phase = 'air';
    clock = 0;
    scene.look('air');
    scene.reveal(null);
    shop.tell('');
    if (way === 'flip') bill.flips++; else bill.others++;
    sfx.whoosh();
  }
  function replay() {
    phase = 'replay';
    clock = 0;
    whirl = 0;
    crossed = false;
    scene.trace(track, height);
    scene.look('slow');
    film.hidden = false;
    slider.value = '0';
    shop.tell(real ? '剛才半空中的手機' : '慢動作');
  }
  function finish() {
    phase = 'done';
    clock = 0;
    scene.look('table');
    scene.reveal(null);
    if (film.hidden) scene.trace(track, height);
    film.hidden = false;
    slider.value = '1000';
    const side = hamSide(shop.pose = flatten(track.q.at(-1)!));
    if (real) {
      const [flip, roll, spin] = real.turns;
      if (Math.max(flip, roll, spin) < 0.6) shop.tell('這次沒翻到一圈');
      else if (flip > roll && flip > spin) shop.tell(side === 'right' ? '真的丟也一樣\n火腿跑到右邊' : '這次火腿還在左邊，少見', true);
      else shop.tell(side === 'left' ? '這個方向很乖' : '丟得比較歪，火腿跑到右邊', true);
      return;
    }
    if (redo) return serve(side);
    const first = !WAYS.some(tried);
    const again = tried('spin') || tried('roll');
    count[way][side]++;
    mark(way);
    if (side === 'right') sfx.yes(); else sfx.ok();
    if (way === 'flip') shop.tell(side === 'right' ? '沒人叫它轉\n火腿自己跑到右邊' : '這次火腿還在左邊', true);
    else shop.tell(side === 'left' ? (again ? '也乖' : '乖，火腿還在左邊') : '火腿跑到右邊了', true);
    const left = WAYS.filter((w) => !tried(w));
    const offer = () => shop.offer(left[0] ? `換個方向：${NAME[left[0]]}` : '客人在叫你', () => {
      if (!left[0]) return on.complain();
      choose(left[0]);
      ready();
    });
    if (!first) offer();
    if (first) shop.later(1.7, () => shop.guest(['我的火腿要在左邊喔。'], offer, false));
    else if (!left[0]) shop.later(1.3, on.complain);
    else if (way !== 'flip') shop.later(0.8, () => shop.guest(['好了沒？'], offer, false));
  }
  function serve(side: 'left' | 'right') {
    film.hidden = true;
    if (side === 'right') { sfx.yes(); shop.later(0.5, () => shop.guest(['對嘛。', '有那麼難嗎。'], on.served)); }
    else shop.later(0.4, () => shop.guest(['我的左邊啦。'], () => { choose('flip'); ready(); }));
  }
  /** 正字記號：一次一筆 */
  function mark(w: Way) {
    for (const side of ['left', 'right'] as const) {
      const n = count[w][side];
      const cell = $(`.row[data-way="${w}"] [data-side="${side}"]`);
      const strokes = ['M3 4H21', 'M12 4V20', 'M12 12H19.500', 'M6.500 11V20', 'M2 20.500H22'];
      const box = (k: number) => `<svg viewBox="0 0 24 24" width="26" height="26">${strokes.slice(0, Math.min(5, n - k * 5)).map((d) => `<path d="${d}"/>`).join('')}</svg>`;
      cell.innerHTML = Array.from({ length: Math.min(2, Math.ceil(n / 5)) }, (_, k) => box(k + Math.max(0, Math.ceil(n / 5) - 2))).join('') + `<span class="sr">${n} 次</span>`;
    }
  }
  const scrub = (to: number) => {
    if (phase === 'replay') finish();
    if (phase !== 'done') return;
    shop.quiet();
    slider.value = String(to);
    clock = -1; // 正在拉片
    scene.look('slow');
  };
  slider.addEventListener('input', () => scrub(Number(slider.value)));

  const act: Act = {
    enter(how) {
      redo = how === 'redo';
      scene.dropPhone(!redo);
      scene.guest.wake(redo ? 1 : 0);
      scene.tidy();
      scene.show(true);
      scene.trim(99);
      scene.present(redo);
      shop.pose = FLAT;
      phase = 'ready';
      choose(how === 'spin' || how === 'roll' ? how : 'flip');
      ready();
    },
    leave() { film.hidden = true; scene.reveal(null); real = null; },
    press(e) {
      if (phase === 'air' || phase === 'land') return false;
      const bar = film.getBoundingClientRect();
      if (!film.hidden && e.clientY > bar.top && e.clientY < bar.bottom) return 'either';
      if (phase === 'replay') { finish(); return false; }
      if (phase === 'done') ready(false);
      shop.hint(null);
      return 'flick';
    },
    slide(_dx, _dy, _done, x) {
      const bar = slider.getBoundingClientRect();
      scrub(Math.min(Math.max((x - bar.left - 8) / (bar.width - 16), 0), 1) * 1000);
    },
    weak(moved) {
      if (phase !== 'ready') return;
      shop.lift = 1.2;
      sound.click();
      shop.tell(moved < 10 ? ASK[way] : '再快一點，甩出去');
      shop.hint(way === 'flip' ? 'flip' : 'roll');
    },
    flick(f) {
      if (phase === 'replay' || phase === 'done') ready(false);
      // 平轉怎麼甩都算平轉；另外兩種看手指往哪邊，甩錯邊就照手指的
      if (way !== 'spin') choose(f.way);
      fly(way === 'spin' ? 0 : f.slant, f.power, f.sign);
    },
    draw(frame) {
      if (phase === 'ready') {
        shop.held(frame);
      } else if (phase === 'air') {
        // 平轉和滾不再重播，飛的時候就稍微慢一點，一次看完
        clock += frame * (way === 'flip' ? 1 : 0.6);
        const k = Math.min(clock / track.time, 1);
        shop.pose = slerp(shop.pose, at(track, clock), Math.min(1, clock / 0.09));
        shop.z = Math.max(height(k), reach(shop.pose));
        if (k >= 1) { phase = 'land'; clock = 0; scene.splash(1); sfx.land(); }
      } else if (phase === 'land') {
        clock += frame;
        const from = track.q.at(-1)!;
        const k = Math.min(clock / 0.17, 1);
        shop.pose = slerp(from, flatten(from), k * k);
        shop.z = reach(shop.pose) + (k === 1 && clock < 0.36 ? Math.sin(((clock - 0.17) / 0.19) * Math.PI) * 0.5 : 0);
        if (clock > (way === 'flip' ? 0.75 : 0.45)) { if (redo || way !== 'flip') finish(); else replay(); }
      } else if (phase === 'replay' || clock < 0) {
        if (phase === 'replay') {
          // 第一次看仔細，之後放快一倍
          clock += frame / (real || !tried('flip') ? 5.2 : 2.6);
          slider.value = String(Math.round(Math.min(clock, 1) * 1000));
        }
        const k = Number(slider.value) / 1000;
        shop.pose = at(track, k * track.time);
        shop.z = Math.max(height(k), reach(shop.pose));
        scene.reveal(k);
        if (phase === 'replay') {
          const beat = Math.floor(k * 4);
          if (beat > whirl) { whirl = beat; sfx.slow(); }
          if (!crossed && !real && way === 'flip' && turn(shop.pose, [-1, 0, 0])[0] > 0.12) {
            crossed = true;
            shop.tell('你看\n它自己扭過去了', true);
          }
          if (clock >= 1.1) finish();
        }
      } else {
        shop.pose = flatten(track.q.at(-1)!);
        shop.z = reach(shop.pose);
      }
      shop.y = 0;
      shop.show();
    },
  };
  for (const row of document.querySelectorAll<HTMLElement>('.row[data-way]')) row.addEventListener('click', () => {
    if (phase === 'air' || phase === 'land' || shop.act !== act || (shop.talking && redo)) return;
    shop.quiet();
    choose(row.dataset.way as Way);
    ready();
    shop.stage.scrollIntoView({ block: 'nearest', behavior: shop.calm ? 'auto' : 'smooth' });
  });
  return Object.assign(act, {
    count,
    state: () => ({ way, phase, clock, side: hamSide(shop.pose), axis: AXIS[way] }),
    /** 真的丟出去的那一次 */
    showThrow(got: Throw) {
      real = got;
      track = got.track;
      high = 14;
      shop.offer(null);
      shop.hint(null);
      shop.stage.scrollIntoView({ block: 'center' });
      replay();
    },
    /** 驗收用：直接看某一種翻法的第幾格 */
    still(w: Way, k: number, tilt = 0) {
      choose(w); shop.hint(null); high = 18;
      track = toss(w, handTilt(tilt), -TURNS[w]); replay(); finish(); shop.quiet(); count[w].left = count[w].right = 0; shop.offer(null);
      slider.value = String(k * 1000); clock = -1; scene.look('slow');
    },
  });
}
