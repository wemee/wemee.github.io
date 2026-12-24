/**
 * 對摺：把路從中間摺回來，上下正對的兩個數加起來都一樣，兩盞都亮的那幾行就是「拆成兩個質數」。
 * 拉底下那層就換一個數。每拉過一個偶數，天上留一顆星，高度是它有幾組，拉久了自己長成彗星。
 */
import { chase, clamp, damp, lerp, sound } from '@/lib/kit';
import { caseOf } from '@/data/unsolved';
import { lampTone } from '../night';
import { END, isPrime } from '../numbers';
import type { MakePlay } from '../play';
import { drawFold, frameOf, zeroLine } from './draw';
import { EVENS, FIRST, fewest, most, pairs, ways } from './goldbach';

/** 一開始摺的那個數 */
const START = 100;
/** 攤平的時候，尾巴在右邊探出來幾 px，看得出可以拉 */
const TAIL = 58;
/** 拉到這麼遠，彗星才看得出形狀，這時候才講它的來歷 */
const COMET = 3000;

const comma = (n: number) => n.toLocaleString('en-US');
const sums = (n: number, list: number[]) => list.map((p) => `${p} + ${n - p}`).join('、');

export const make: MakePlay = (stage, panel) => {
  const $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
  const num = $('.num'), eq = $('.eq'), many = $('.many'), say = $('.say'), note = $('.note'), status = $('[role=status]');
  const main = $<HTMLButtonElement>('.main'), open = $<HTMLButtonElement>('.open');
  const steps = [...panel.querySelectorAll<HTMLButtonElement>('[data-by]')];
  const goldbach = caseOf('goldbach');
  $('.case').textContent = `${goldbach.name}，${goldbach.state}。${goldbach.status}`;

  let frame = frameOf(stage.scene);
  let folded = false;
  /** 要摺的數，和攤平時底下那層的尾巴 */
  let goal = START, tail = 0;
  /** 手拉到哪（可以是小數）、畫面跟到哪。差一點點就會喀一聲吸到整數 */
  let raw = 0, sum = 0, sumBefore = 0;
  let step = 1, stepBefore = 1, aim = 1;
  let hand: { gain: number; time: number } | null = null;
  let vel = 0, held = 0, holdFor = 0, wheelAt = -1;
  let trip: { from: number; to: number; t: number; len: number } | null = null;
  let running = false;
  /** 一秒換過幾個偶數 */
  let rate = 0;

  /** 現在對齊的數，還在滑就是 0 */
  let n = 0;
  let lit: number[] = [], litFor = 0, litAt = 0, gap = 0.04;
  /** 第一次摺好，一組一組亮給人數 */
  let counting = false, rung = 0;
  /** 拉過的偶數，第 n / 2 格 */
  const seen = new Uint8Array(END / 2 + 1);
  let count = 0;
  let low = { n: 0, ways: Infinity };
  let star = 0, starAt = 0;
  let man = START, manBefore = START, manTo = START, face: 1 | -1 = 1;
  let still = 0, told = '', floor: { from: number; to: number; ways: number } | undefined;
  /** 有沒有人碰過「這個玩法」。從別的玩法點過來的人也還沒看過它怎麼動 */
  let mine = false, touchedBefore = false;
  let idle = 0;

  const flat = () => (frame.right - frame.x0) / (goal + 2);
  const restSum = () => 2 * (goal + 2);

  function layFlat() {
    aim = flat();
    tail = goal + 2 + TAIL / aim;
  }

  function mark(a: number, b: number) {
    if (a > b) [a, b] = [b, a];
    for (let e = Math.max(FIRST, Math.ceil(a / 2 - 1e-6) * 2); e <= b + 1e-6; e += 2) {
      if (seen[e / 2]) continue;
      seen[e / 2] = 1;
      count++;
      if (ways(e) < low.ways) low = { n: e, ways: ways(e) };
    }
  }

  /** 摺到底了。手先放開，不然會一路把 100 拉過頭 */
  function clunk() {
    folded = true;
    tail = Infinity;
    trip = null;
    hand = null;
    vel = 0;
    raw = sum = sumBefore = goal;
    counting = !count && !stage.calm;
    if (counting) gap = 0.2;
    litFor = idle = 0;
    rate = 0;
    aim = 0;
    mark(goal, goal);
    sound.thud({ freq: 95, gain: 0.3 });
  }

  function fold() {
    if (folded) return;
    if (stage.calm) clunk(); else trip = { from: raw, to: goal, t: 0, len: 1.1 };
  }

  function unfold() {
    running = false;
    vel = 0;
    folded = false;
    n = star = 0;
    const near = sum <= 200;
    goal = near ? Math.max(FIRST, Math.round(sum / 2) * 2) : START;
    layFlat();
    man = manTo = goal;
    if (near && !stage.calm) trip = { from: sum, to: restSum(), t: 0, len: 0.9 };
    else { trip = null; raw = sum = sumBefore = restSum(); }
  }

  function go(to: number) {
    to = clamp(Math.round(to / 2) * 2, FIRST, END);
    running = false;
    vel = 0;
    if (stage.calm) { mark(raw, to); raw = sum = to; return; }
    trip = { from: raw, to, t: 0, len: clamp(0.3 + Math.abs(Math.log(to / raw)) * 0.7, 0.18, 4) };
  }

  const bump = (by: number) => { trip = null; running = false; vel = 0; raw = clamp(Math.round(raw / 2) * 2 + by, FIRST, END); };

  main.addEventListener('click', () => {
    mine = true;
    if (!folded) return fold();
    if (stage.calm) return go(END);
    running = !running;
    trip = null;
    vel = 0;
  });
  open.addEventListener('click', () => { mine = true; unfold(); });
  for (const b of steps) b.addEventListener('click', () => { mine = true; bump(Number(b.dataset.by)); });

  /** 放手。摺到一半就看有沒有過三成，或是往左甩 */
  function release() {
    hand = null;
    if (folded) return;
    const done = (restSum() - raw) / (restSum() - goal);
    if (done > 0.3 || vel < -60) fold();
    else trip = { from: raw, to: restSum(), t: 0, len: 0.3 };
    vel = 0;
  }

  /** 沒人碰的時候：尾巴先抖兩下，再自己摺起來，然後一格一格往右拉 */
  function demo(dt: number) {
    idle += dt;
    if (!folded) {
      if (trip) return;
      raw = restSum() - (Math.max(0, Math.sin(idle * 4.4)) ** 2 * 46) / step;
      if (idle > 2.2) fold();
    } else if (idle > 3 && raw < 130) { idle -= 0.95; raw += 2; }
  }

  function move(dt: number) {
    if (trip) {
      trip.t = Math.min(1, trip.t + dt / trip.len);
      const e = trip.t < 0.5 ? 2 * trip.t ** 2 : 1 - (2 - 2 * trip.t) ** 2 / 2;
      raw = Math.exp(lerp(Math.log(trip.from), Math.log(trip.to), e));
      if (trip.t === 1) { raw = trip.to; trip = null; if (!folded && raw <= goal) return clunk(); }
    } else if (running) {
      raw = Math.min(END, raw + (raw * 0.5 + 6) * dt);
      if (raw === END) running = false;
    } else if (held && folded) {
      holdFor += dt;
      if (holdFor > 0.35) raw = clamp(raw + held * (10 + raw * 0.12 * holdFor) * dt, FIRST, END);
    } else if (!hand) {
      if (!mine && !stage.calm) demo(dt);
      raw = folded ? clamp(raw + vel * dt, FIRST, END) : raw;
      vel *= Math.exp(-3.4 * dt);
      const resting = wheelAt < 0 || stage.now - wheelAt > 0.18;
      if (Math.abs(vel) * step < 14 && resting) {
        vel = 0;
        if (wheelAt >= 0) { wheelAt = -1; if (!folded) release(); }
        if (folded) raw = Math.round(raw / 2) * 2;
      }
    }
    if (!folded) { sum = raw; return; }
    // 每個偶數都有一格卡榫。手停在兩格中間就讓奇數出來露個臉，放手再吸回偶數
    let to = Math.round(raw / 2) * 2;
    if (hand && step >= 4 && Math.abs(raw - to) > 0.7) to = Math.floor(raw / 2) * 2 + 1;
    sum = chase(sum, clamp(to, FIRST, END), stage.calm ? 1e3 : 26, dt, 0.015);
  }

  function lens(dt: number) {
    const room = frame.right - frame.x0;
    if (!folded) aim = flat();
    else {
      const max = 46 * stage.scene.u, at = (sum / 2) * aim;
      // 上面那層不能動，所以摺痕還在畫面裡就不要動鏡頭
      if (running) aim = Math.min(max, (room * 0.97) / (sum / 2));
      else if (!aim || at > room || (at < room * 0.5 && aim < max)) aim = Math.min(max, (room * 0.86) / (sum / 2));
    }
    step = stage.calm ? aim : Math.exp(damp(Math.log(step), Math.log(aim), running ? 12 : 5, dt));
  }

  /** 對齊了一個數：算出哪幾行上下都亮，小人跑去最近的一行 */
  function arrive() {
    const whole = Math.round(sum), even = Math.round(sum / 2) * 2;
    const now = folded && Math.abs(sum - whole) < 0.01 ? whole : 0;
    if (now !== n) still = 0;
    n = now;
    if (folded && even !== star && Math.abs(sum - even) < 0.5) {
      star = even;
      // 拉很快的時候一秒好幾十顆，不要每顆都從路上飛起來
      starAt = rate > 5 ? -1 : stage.now;
      // 組數越多，聲音越高
      const i = Math.min(18, Math.round(Math.log2(ways(even)) * 3));
      sound.tone({ freq: 220 * 2 ** (Math.floor(i / 5) + [0, 2, 4, 7, 9][i % 5]! / 12), gain: rate > 5 ? 0.05 : 0.09, release: 0.35, id: 'star', gap: 80 });
    }
    if (n && litFor !== n && rate < 25) {
      lit = pairs(n);
      litFor = n;
      litAt = stage.now;
      rung = 0;
      if (!counting) gap = Math.min(0.04, 0.5 / lit.length);
      manTo = lit.length ? lit.reduce((a, b) => (Math.abs(b - man) < Math.abs(a - man) ? b : a)) : 2;
    }
    if (n && litFor === n && counting) {
      const due = Math.min(lit.length, Math.floor((stage.now - litAt) / gap) + 1);
      for (; rung < due; rung++) sound.tone({ freq: lampTone(lit[rung]!), gain: 0.14, release: 0.6 });
      if (due === lit.length && stage.now - litAt > lit.length * gap + 0.3) counting = false;
    }
  }

  const glow = (i: number) => (stage.calm ? 1 : clamp((stage.now - litAt - i * gap) / 0.22, 0, 1));

  function hud() {
    const shown = folded ? n || star || goal : goal;
    const odd = shown % 2 === 1;
    num.textContent = String(shown);
    num.classList.toggle('long', shown > 9999);
    const known = folded && litFor === n && n > 0;
    const groups = known && counting ? lit.filter((_, i) => glow(i) > 0).length : ways(shown);
    many.textContent = !folded ? '步' : odd ? '奇數' : `${comma(groups)} 組`;
    const k = Math.round(manTo);
    eq.textContent = known && shown < 1e5 && k > 0 && k <= n / 2 ? `= ${k} + ${n - k}` : '';
    eq.classList.toggle('lit', known && isPrime(k) && isPrime(n - k));
    main.textContent = !folded ? '摺起來' : running ? '停' : '一直往右拉';
    main.hidden = folded && n === END;
    for (const b of [open, ...steps]) b.hidden = !folded;
  }

  /** 停下來才講話，拉的時候讓人專心看 */
  function tell() {
    let line: string, list = '';
    if (!folded) line = `抓住尾巴往左拉，把 ${goal} 步的路對摺。`;
    else if (running) line = '每拉過一個偶數，就多一顆星。';
    else {
      const w = ways(n);
      list = `${n} 有 ${w} 組${w > 8 ? '，例如' : '：'}${sums(n, pairs(n).slice(0, 8))}。`;
      if (n % 2) {
        const other = isPrime(n - 2) ? `：2 + ${n - 2}` : `，${n - 2} 又沒亮`;
        line = `${n} 是奇數，要一奇一偶才湊得出來。偶數的燈只有 2 那一盞${other}。`;
        list = '';
      } else if (n > COMET) {
        line = count === EVENS ? `整條路 ${comma(EVENS)} 個偶數，沒有一個是 0 組。` : `拉過 ${comma(count)} 個偶數，沒有一個是 0 組。`;
        if (floor) list += `右邊這一段，最少的也有 ${comma(floor.ways)} 組。`;
      } else if (n === FIRST) line = '4 = 2 + 2，再往左就沒路了。';
      else if (w === 1) line = `${n} 只剩 1 組：${sums(n, pairs(n))}。差一點。`;
      else if (count < 2) line = `上下相加都是 ${n}，兩頭都亮的有 ${w} 組。`;
      else if (count < 8) line = '星星多高，就是有幾組。拉得出一顆掉在紅線上的嗎？';
      else if (count < 24) line = `拉過 ${count} 個偶數，最少的是 ${low.n}，有 ${low.ways} 組。`;
      else line = `拉過 ${comma(count)} 個偶數了。這題源自 1742 年哥德巴赫和歐拉的通信，到現在也沒有人找到 0 組的。`;
    }
    // 畫面上那句可能沒變，但換了一個數，念出來的那幾組就不一樣
    if (list + line === told) return;
    told = list + line;
    say.textContent = line;
    status.textContent = told;
  }

  // 減少動態效果的人直接看摺好的樣子，要自己摺再按「攤開」
  layFlat();
  step = stepBefore = aim;
  raw = sum = sumBefore = restSum();
  if (stage.calm) clunk();

  return {
    enter() { touchedBefore = stage.touched; idle = 0; told = ''; },
    leave() { hand = null; held = 0; vel = 0; running = false; if (trip && !folded) { trip = null; raw = sum = restSum(); } },
    update(dt) {
      if (stage.touched && !touchedBefore) mine = true;
      touchedBefore = stage.touched;
      frame = frameOf(stage.scene);
      sumBefore = sum;
      stepBefore = step;
      const was = folded;
      move(dt);
      if (folded && was) mark(sumBefore, sum);
      rate = damp(rate, folded && was ? Math.abs(sum - sumBefore) / 2 / dt : 0, 7, dt);
      lens(dt);
      arrive();

      manBefore = man;
      if (!folded) manTo = man;
      const d = manTo - man;
      man += Math.sign(d) * Math.min(Math.abs(d), (stage.calm ? 1e6 : Math.max(8, 190 / step) + Math.abs(d) * 4) * dt);
      man = Math.min(man, Math.floor(sum / 2 + 0.01)); // 摺痕掃過來就被推著走
      manTo = Math.min(manTo, Math.floor(sum / 2 + 0.01));
      if (Math.abs(man - manBefore) > 0.001) face = man > manBefore ? 1 : -1;

      still = folded && n && !trip && !running ? still + dt : 0;
      if (still > 0.3 || !folded || running) {
        if (still > 0.3 && n > COMET && !floor) {
          const from = Math.ceil((n * 0.45)) * 2;
          let all = true;
          for (let e = from; e <= n; e += 2) if (!seen[e / 2]) { all = false; break; }
          if (all) floor = { from, to: n, ways: fewest(from, n).ways };
        }
        tell();
      }
      if (!still) floor = undefined;
      note.hidden = !(folded && still > 0.3 && n > COMET);
      hud();
    },
    draw(alpha) {
      const { g, scene } = stage;
      const s = lerp(stepBefore, step, alpha), at = lerp(sumBefore, sum, alpha);
      const zero = zeroLine(frame, s, scene.u);
      const quiet = 1 / (1 + (rate / 9) ** 2);
      const k = lerp(manBefore, man, alpha);
      drawFold(g, scene, {
        frame, step: s, sum: at, tail,
        lit: n && litFor === n ? lit.map((p, i) => ({ p, glow: glow(i) })) : [],
        rest: folded ? 0.25 : 1,
        calm: folded ? quiet : 1,
        man: { k, face, stride: Math.abs(man - manBefore) * s > 0.3 ? (k * s) / 46 : undefined },
        star: (e) => (seen[e / 2] ? ways(e) : 0),
        unit: Math.min(22 * scene.u, (zero - frame.sky) / (most((2 * (frame.right - frame.x0)) / s) + 1)),
        fresh: star ? { n: star, t: stage.calm ? 1 : clamp((stage.now - starAt) / 0.45, 0, 1) } : undefined,
        tug: folded ? undefined : (stage.calm ? 0 : (stage.now * 26) % 16),
        mark: count ? 1 : 0,
        floor,
      });
    },
    resize() {
      frame = frameOf(stage.scene);
      if (folded) { aim = 0; return; }
      layFlat();
      step = stepBefore = aim;
      if (!trip && !hand) raw = sum = sumBefore = restSum();
    },
    down(p) {
      mine = true;
      trip = null;
      running = false;
      vel = 0;
      // 抓在摺痕上就要讓摺痕跟著手走；它只跑一半，所以拉兩倍
      const cx = frame.x0 + (sum / 2) * step;
      const onFold = Math.abs(p.x - cx) < 44 && p.y > frame.top - 20 && p.y < frame.top + frame.band + 20;
      hand = { gain: onFold ? 2 : 1, time: p.time };
    },
    move(p) {
      if (!hand) return;
      const d = (p.dx * hand.gain) / step;
      vel = vel * 0.6 + (d / Math.max(0.004, (p.time - hand.time) / 1000)) * 0.4;
      hand.time = p.time;
      raw = clamp(raw + d, folded ? FIRST : goal, folded ? END : restSum());
      if (!folded && raw <= goal + goal * 0.02) clunk();
    },
    up(p, tap) {
      if (!hand) return;
      if (tap) {
        hand = null;
        vel = 0;
        if (!folded) return fold();
        const k = Math.round((p.x - frame.x0) / step);
        // 點天空是把路拉到那顆星底下，點路是叫小人過去看
        if (p.y < zeroLine(frame, step, stage.scene.u)) go(k * 2);
        else { raw = Math.round(raw / 2) * 2; manTo = clamp(k, 1, Math.floor(sum / 2)); }
        return;
      }
      if (p.time - hand.time > 90) vel = 0;
      vel = clamp(vel, -2400 / step, 2400 / step);
      release();
    },
    cancel() { held = 0; if (hand) { vel = 0; release(); } },
    key(code, down) {
      const d = code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0;
      if (!d) return false;
      if (!down) { if (held === d) held = 0; return true; }
      mine = true;
      if (!folded) { fold(); return true; }
      held = d;
      holdFor = 0;
      bump(d * 2);
      return true;
    },
    wheel(dx) {
      mine = true;
      trip = null;
      running = false;
      vel = 0;
      wheelAt = stage.now;
      raw = clamp(raw - dx / step, folded ? FIRST : goal, folded ? END : restSum());
      if (!folded && raw <= goal + goal * 0.02) { clunk(); wheelAt = -1; }
    },
    debug: { fold, unfold, go, run: () => { running = true; }, get n() { return n; }, get folded() { return folded; }, get count() { return count; }, get step() { return step; }, get raw() { return raw; } },
  };
};
