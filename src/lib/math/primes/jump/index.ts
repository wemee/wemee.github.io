/** 跳法：同一個小人、同一條路，換三種規矩。按一下跳一下，按住一直跳，踩到合數就破功 */
import { clamp, createParticles, createShake, damp, ease, lerp, sound } from '@/lib/kit';
import { caseOf } from '@/data/unsolved';
import { NIGHT, lampTone } from '../night';
import { END, isPrime, spell } from '../numbers';
import type { MakePlay, Touch } from '../play';
import { EVERY, arcHeight, paint, screenX, type Cam, type View } from './draw';
import { backHit, chain, landing, nextDead, parseNumber, reach, type Forward } from './jumps';

type Rule = Forward | 'back';
/** 起點能挑到哪。兩倍加一那條最有名的長鏈在路外面，看得到打不進來也沒關係 */
const LIMIT = END;
const PENTA = [0, 2, 4, 7, 9];
/** 第 k 盞的聲音：一路往上爬 */
const climb = (k: number) => { const i = Math.floor(k * 0.4); return 294 * 2 ** ((PENTA[i % 5]! + 12 * Math.floor(i / 5)) / 12); };

const ASK: Record<Rule, string | null> = {
  add: null,
  double: '下一步是兩倍再加一。\n能連亮幾盞？',
  back: '往回跳平方數的兩倍，\n每個奇數都找得到燈嗎？',
};

export const make: MakePlay = (stage, panel) => {
  const $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
  const say = $('.say'), link = $<HTMLAnchorElement>('.case'), where = $('.where');
  const main = $<HTMLButtonElement>('.go'), form = $<HTMLFormElement>('form'), input = $<HTMLInputElement>('input');
  const label = $('.label'), submit = $('.set'), foot = $('.foot');
  const rules = [...panel.querySelectorAll<HTMLButtonElement>('[data-rule]')];
  const goldbach = caseOf('goldbach');
  link.textContent = `哥德巴赫更有名的偶數猜想：${goldbach.state}`;

  let rule: Rule = 'add';
  const starts: Record<Forward, number> = { add: 41, double: 89 };

  /* 往前跳 */
  let start = 41;
  let run = chain('add', 41);
  /** 現在站在第幾盞 */
  let at = 0;
  let phase: 'idle' | 'jump' | 'fall' | 'dead' | 'pick' = 'idle';
  let t = 0, dur = 0.36, streak = 0, queued = false;
  /** 按住多久了；沒按是 -1 */
  let held = -1;
  let landed = 0, pop = 0, since = 0;
  /** 41 以外跳最遠的那次 */
  let best: { start: number; lamps: number } | null = null;
  /** 挑起點時路拖到哪 */
  let pan = 0;

  /* 往回找燈 */
  let n = 35, hit: number | null = backHit(35), shown = 0, told = false;
  /** 這條規矩講過了沒。第一次演完講規矩，之後講結果 */
  let explained = false;
  let scan: { from: number; to: number; t: number; secs: number } | null = null;
  /** 掃到哪裡了；0 是還沒掃 */
  let swept = 0;

  const sparks = createParticles(160);
  const shake = createShake({ max: 9, maxAngle: 0.006, seconds: 0.4 });
  const cam: Cam = { lo: 41, scale: 30, left: 40 };
  let tall = 8;
  let demo = !stage.calm, wait = 0.9, shownDemo = 0;
  let snap = true;

  const tell = (s: string, more = false) => { if (say.textContent !== s) say.textContent = s; link.hidden = !more; };
  const floor = () => (rule === 'double' ? 4 * (start + 1) : 8);

  function buttons() {
    main.textContent = rule !== 'back' ? (phase === 'dead' ? '換個起點' : '跳')
      : scan ? '掃描中' : swept >= END ? '再掃一次' : swept ? '繼續掃' : '從頭掃過去';
    label.textContent = rule === 'back' ? '奇數' : '起點';
    submit.textContent = rule === 'back' ? '考' : '換';
    for (const b of rules) b.setAttribute('aria-pressed', String(b.dataset.rule === rule));
  }

  function status() {
    where.textContent = rule === 'back' ? `現在考 ${n}。` : phase === 'pick' ? '正在挑起點。' : `現在站在 ${run.spots[at]}，亮了 ${at + 1} 盞。`;
  }

  function begin(s: number) {
    start = starts[rule as Forward] = s;
    run = chain(rule as Forward, s);
    at = 0; t = 0; streak = 0; queued = false; held = -1; landed = 0;
    phase = 'idle';
    input.value = String(s);
    tall = floor();
    status();
    buttons();
  }

  function setRule(r: Rule) {
    demo = false;
    scan = null;
    rule = r;
    stage.ask(ASK[r]);
    snap = true;
    if (r === 'back') {
      phase = 'idle';
      explained = false;
      exam(n);
    } else {
      begin(starts[r]);
      tell(r === 'add' ? '第一步兩格，之後每步多兩格。按一下跳一下，按住一直跳。' : '換個規矩：下一步是兩倍再加一。');
    }
    buttons();
  }

  /* ── 往前跳 ── */

  function jump() {
    if (phase !== 'idle') return;
    dur = Math.max(0.15, 0.38 * 0.92 ** streak);
    streak++;
    phase = 'jump';
    t = 0;
    sound.tone({ freq: 160, to: 320, type: 'triangle', gain: 0.07, release: 0.1, id: 'hop' });
    if (stage.calm) land();
  }

  function land() {
    const to = landing(rule as Forward, start, at + 1);
    landed = 1;
    if (to === run.dead) {
      phase = 'fall';
      since = 0;
      held = -1;
      queued = false;
      demo = false;
      shake.hit(0.7);
      sound.thud({ freq: 70, gain: 0.35 });
      sound.tone({ freq: 330, to: 82, type: 'sawtooth', gain: 0.08, release: 0.6, delay: 0.1 });
      if (stage.calm) fail();
      return;
    }
    at++;
    phase = 'idle';
    pop = 1;
    status();
    sound.tone({ freq: climb(at), type: 'triangle', gain: 0.16, release: 0.35 });
    sound.tone({ freq: lampTone(to) * 2, gain: 0.04, release: 0.5 });
    if (!stage.calm) {
      const { ground, x } = { ground: lastGround, x: screenX(cam, to) };
      sparks.burst({ x, y: ground, count: 6 + Math.min(at, 24) / 3, angle: -Math.PI / 2, spread: 2.4, speed: [40, 120 + at * 4], life: [0.25, 0.5], size: [2, 4], color: NIGHT.yellow, gravity: 420 });
    }
    shake.hit(Math.min(0.1 + at * 0.008, 0.4));
    const lamps = at + 1;
    if (rule === 'add' && start === 41) {
      if (lamps === 10) tell('十盞了，一盞都沒空。');
      if (lamps === 20) tell('二十盞。看起來不會停了吧。');
      if (lamps === 30) tell('三十盞。質數公式的記者會可以先訂場地了。');
    }
    if (demo && ++shownDemo === 3) {
      demo = false;
      held = -1;
      tell('換你跳。按一下跳一下，按住一直跳。');
    }
  }

  /** 燈閃完、石頭冒出來的那一刻，字才一起出現 */
  function fail() {
    phase = 'dead';
    since = 0;
    const lamps = at + 1, d = run.dead, eq = `${d} = ${spell(d)}`;
    const record = rule === 'add' && start !== 41 && (!best || lamps > best.lamps);
    if (record) best = { start, lamps };
    if (rule === 'add') {
      if (start === 41) tell(`${eq}，沒亮。對了很多次，不等於永遠對。`);
      else if (d === start * start) tell(`亮 ${lamps} 盞，停在 ${eq}。一路跳到自己平方才破功的起點，只有 2、3、5、11、17、41。`);
      else tell(`從 ${start} 起亮 ${lamps} 盞，停在 ${eq}。冠軍還是 41 的 40 盞。`);
    } else if (start === 89) tell(`${eq}，六盞就滅了。想亮七盞，最小得從 1,122,659 起跳，路沒鋪那麼遠。`);
    else tell(`從 ${start} 起亮 ${lamps} 盞，停在 ${eq}。${lamps >= 6 ? '追平 89 了。' : '89 那條有六盞。'}`);
    where.textContent = `${d} 沒亮，這次亮了 ${lamps} 盞。`;
    buttons();
  }

  function choose() {
    phase = 'pick';
    pan = 0;
    at = 0;
    snap = true;
    tell(rule === 'add' ? '點路上一盞燈，或打個數字。有辦法跳得比 40 盞久嗎？' : '點路上一盞燈，或打個數字當起點。');
    status();
    buttons();
  }

  /** 按下去（按鈕、空白鍵、畫布長按都走這裡） */
  function press() {
    if (rule === 'back') return sweep();
    if (demo) { demo = false; tell('換你跳。按一下跳一下，按住一直跳。'); }
    if (phase === 'fall') return;
    // 剛破功那一下別被連點按掉
    if (phase === 'dead') { if (since > 0.9) choose(); return; }
    if (phase === 'pick') begin(start);
    held = 0;
    if (phase === 'jump') { queued = true; return; }
    streak = 0;
    jump();
  }
  const release = () => { held = -1; };

  /* ── 往回找燈 ── */

  function exam(m: number) {
    n = m;
    hit = backHit(n);
    shown = stage.calm ? (hit ?? reach(n)) : 0;
    told = false;
    scan = null;
    input.value = String(n);
    tall = 8;
    tell(`考 ${n}。`);
    status();
    buttons();
    if (stage.calm) verdict();
  }

  function verdict() {
    told = true;
    let s: string;
    if (hit === 0) s = `${n} 自己就是質數，原地有燈。`;
    else if (hit !== null) s = `${n} 往回跳 ${2 * hit * hit} 格有燈：${n - 2 * hit * hit}。`;
    else {
      const tail = n === 5777 && swept === 5777 ? '前面兩千八百多個都行。對很多次，不等於永遠對。'
        : n === 5777 || n === 5993 ? '目前只知道 5777 和 5993 是這樣。' : '';
      s = `${n}：原地加 ${reach(n)} 種往回跳，全踩空。${tail}`;
      shake.hit(0.6);
      sound.thud({ freq: 70, gain: 0.3 });
    }
    tell(explained || hit === null ? s : '哥德巴赫猜：往回跳 2、8、18、32…… 格或原地，總有燈。換你挑個奇數考它。', hit === null);
    explained = true;
    where.textContent = s;
  }

  function sweep() {
    if (scan) return;
    if (swept >= END) swept = 0;
    const from = swept ? swept + 2 : 3;
    const dead = nextDead(from, END);
    const to = dead ?? END - 1;
    if (stage.calm) { swept = dead ?? END; exam(to); return swept >= END ? done() : undefined; }
    scan = { from, to, t: 0, secs: clamp((to - from) / 900, 2, 6) };
    tell('一個一個考過去，踩得到燈就放行。');
    buttons();
  }

  function done() {
    tell(`掃到 ${END.toLocaleString('en-US')}，踩空的只有 5777 和 5993。對了很多次，不等於永遠對。`, true);
  }

  function stepBack(dt: number) {
    if (scan) {
      scan.t = Math.min(1, scan.t + dt / scan.secs);
      n = Math.round(lerp(scan.from, scan.to, ease.inOutCubic(scan.t))) | 1;
      hit = backHit(n);
      shown = hit ?? reach(n);
      sound.tone({ freq: 300 + (hit ?? 0) * 18, type: 'triangle', gain: 0.04, release: 0.06, id: 'scan', gap: 80 });
      if (scan.t === 1) {
        const dead = hit === null;
        swept = dead ? scan.to : END;
        scan = null;
        if (dead) exam(n); // 最後這一個慢慢演給他看
        else { told = true; done(); buttons(); }
      }
      return;
    }
    const total = hit ?? reach(n);
    if (shown < total) {
      const before = Math.floor(shown);
      shown = Math.min(total, shown + dt / Math.min(0.3, 2.6 / total));
      if (Math.floor(shown) > before) sound.tone({ freq: 520 - Math.floor(shown) * 6, gain: 0.07, release: 0.12, id: 'try', gap: 40 });
    } else if (!told) {
      verdict();
      if (hit !== null) sound.tone({ freq: lampTone(n - 2 * hit * hit), type: 'triangle', gain: 0.18, release: 0.7 });
    }
  }

  /* ── 鏡頭 ── */

  let lastGround = stage.scene.ground;
  /** 現在的鏡頭該停在哪 */
  function aim(): { lo: number; scale: number; left: number } {
    const { w } = stage.scene;
    const narrow = w < 640;
    const near = narrow ? 30 : 46;
    const left = Math.max(narrow ? 34 : 60, w * 0.09);
    const right = narrow ? 40 : w * 0.1;
    const room = w - left - right;
    if (rule === 'back') {
      // 掃描時看固定一段路，只有人往前跑
      const k = scan ? 15 : Math.max(3, Math.ceil(shown));
      const span = 2 * k * k;
      const scale = Math.min(near, room / span);
      return { lo: n - room / scale, scale, left };
    }
    if (phase === 'pick') return { lo: start + pan - (w / 2 - left) / near, scale: near, left };
    const far = landing(rule, start, at + 1);
    // 兩倍加一一步就很遠，不要一開始就把目標推到畫面外
    const span = Math.max(far - start, 6);
    const scale = Math.min(near, room / span);
    return { lo: start, scale, left: left + Math.max(0, room - span * scale) * 0.3 };
  }

  function view(alpha: number): View {
    const s = stage.scene;
    const narrow = s.w < 640;
    const head = narrow ? 180 : 104;
    // 面板長高，路面就跟著往上讓
    const ground = Math.min(s.ground, (foot.offsetTop || s.h) - 46);
    lastGround = ground;
    // 弧頂上面還要站得下一個人
    const sky = Math.max(60, ground - head - 104);
    const base = { cam, ground, head, sky, tall, pick: phase === 'pick', now: stage.now };
    const squash = landed * 0.8;

    if (rule === 'back') {
      return {
        ...base, spots: [], next: null, pick: false,
        dead: told && hit === null && !scan ? { n, flash: 0, stone: `${n} 全踩空`, rise: 1 } : null,
        back: { n, shown, hit },
        // 全踩空的時候人站到石頭上
        hopper: { n, y: told && hit === null && !scan ? 46 : 0, squash: 0, tilt: 0, face: scan ? 1 : -1, stride: scan ? stage.now * 9 : undefined },
        big: scan ? { value: n.toLocaleString('en-US'), unit: '', color: NIGHT.yellow, pop: 0, note: '掃到這裡，都踩得到燈' }
          : { value: String(n), unit: '', color: !told ? NIGHT.cream : hit === null ? NIGHT.red : NIGHT.yellow, pop: 0,
              note: told ? '' : `第 ${Math.min(Math.ceil(shown) || 1, reach(n))} 種跳法` },
      };
    }

    const from = run.spots[at] ?? start;
    const to = landing(rule, start, at + 1);
    let where_ = from, y = 0, crouch = squash, tilt = 0;
    if (phase === 'jump') {
      const p = clamp(t + alpha / 60 / dur, 0, 1);
      const air = clamp((p - 0.2) / 0.8, 0, 1);
      where_ = lerp(from, to, air);
      y = 4 * Math.max(34, arcHeight(base, to - from)) * air * (1 - air);
      crouch = p < 0.2 ? Math.sin((p / 0.2) * Math.PI * 0.8) : -0.35 * Math.sin(air * Math.PI);
    } else if (phase === 'fall' || phase === 'dead') {
      where_ = to;
      const q = phase === 'dead' ? 1 : clamp(since / 0.4, 0, 1);
      // 摔一下，彈起來，躺在冒出來的石頭上
      y = Math.sin(q * Math.PI) * 30 + q * 56;
      tilt = -q * Math.PI / 2;
      crouch = 0;
    }
    const lamps = phase === 'pick' ? 0 : at + 1;
    const note = rule !== 'add' ? (start === 89 ? '' : '89 起跳有 6 盞')
      : best ? `41 起跳 40 盞，你找到的 ${best.start} 有 ${best.lamps} 盞` : start === 41 ? '' : '41 起跳有 40 盞';
    const flash = phase === 'fall' ? (since < 0.6 && Math.floor(since * 14) % 2 === 0 ? 1 : 0) : 0;
    return {
      ...base,
      spots: phase === 'pick' ? [] : run.spots.slice(0, at + 1),
      next: phase === 'idle' || phase === 'jump' ? to : null,
      dead: phase === 'fall' || phase === 'dead'
        ? { n: to, flash, stone: phase === 'dead' ? `${to < 1e6 ? spell(to) : to}` : null, rise: stage.calm ? 1 : ease.outBack(clamp(since / 0.3, 0, 1)) }
        : null,
      back: null,
      hopper: { n: phase === 'pick' ? start : where_, y, squash: crouch, tilt, face: 1 },
      big: lamps ? { value: String(lamps), unit: '盞', color: phase === 'dead' ? NIGHT.red : NIGHT.yellow, pop, note } : null,
    };
  }

  /* ── 接線 ── */

  main.addEventListener('pointerdown', (e) => { if (e.button === 0) press(); });
  // 鍵盤按這顆按鈕不會有 pointerdown
  main.addEventListener('click', (e) => { if (e.detail === 0) { press(); release(); } });
  main.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  for (const b of rules) b.addEventListener('click', () => setRule(b.dataset.rule as Rule));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    demo = false;
    const m = parseNumber(input.value);
    if (m === null || m < 2 || m > LIMIT) return tell(`打 2 到 ${LIMIT} 之間的數字。`);
    if (rule === 'back') {
      if (m % 2 === 0 || m < 3) return tell('要奇數，3 以上。');
      input.blur();
      return exam(m);
    }
    if (!isPrime(m)) return tell(`${m} = ${spell(m)}，起跳的地方就沒燈。換一個。`);
    input.blur();
    begin(m);
    tell(`從 ${m} 起跳。`);
  });

  /** 點在路面附近的哪一個數上 */
  function tapped(p: Touch): number | null {
    if (cam.scale < EVERY || p.y < lastGround - 110 || p.y > lastGround + 42) return null;
    const m = Math.round(cam.lo + (p.x - cam.left) / cam.scale);
    return m >= 1 && m <= LIMIT ? m : null;
  }
  let canvasHold = -1, dragging = false;

  buttons();
  tell(stage.calm ? '第一步兩格，之後每步多兩格。按一下跳一下，按住一直跳。' : '從 41 起跳，第一步兩格，之後每步多兩格。');
  status();
  input.value = '41';

  return {
    enter() { if (rule !== 'add') stage.ask(ASK[rule]); },
    leave() { release(); canvasHold = -1; demo = false; },
    update(dt) {
      since += dt;
      landed = Math.max(0, landed - dt * 9);
      pop = Math.max(0, pop - dt * 5);
      sparks.update(dt);
      shake.update(dt);
      if (canvasHold >= 0 && (canvasHold += dt) > 0.3) { canvasHold = -1; press(); }

      if (rule === 'back') stepBack(dt);
      else {
        if (demo && phase === 'idle' && (wait -= dt) <= 0) { wait = 0.35; jump(); }
        if (held >= 0) held += dt;
        if (phase === 'jump') {
          // 又按了一下就趕快落地
          t += (dt / dur) * (queued ? 1.8 : 1);
          if (t >= 1) land();
        } else if (phase === 'fall') {
          if (since > 0.75) fail();
        } else if (phase === 'idle') {
          if (queued) { queued = false; jump(); }
          else if (held > (stage.calm ? 0.4 : 0.22)) { if (stage.calm) held = 0.24; jump(); }
          else if (held < 0 && !demo && landed === 0) streak = 0;
        }
      }

      const goal = aim();
      const k = snap || stage.calm ? 1 : 1 - Math.exp(-(scan ? 30 : 7) * dt);
      snap = false;
      // 比例尺用倍率追，拉遠的速度看起來才平均
      cam.scale *= (goal.scale / cam.scale) ** k;
      cam.left = lerp(cam.left, goal.left, k);
      cam.lo = rule === 'back' || phase === 'pick' ? lerp(cam.lo, goal.lo, k) : goal.lo;
      const longest = rule === 'back' ? Math.max(floor(), 2 * Math.ceil(scan ? 15 : shown) ** 2)
        : Math.max(floor(), at > 0 || phase === 'jump' ? landing(rule, start, at + 1) - landing(rule, start, at) : 0);
      tall = stage.calm ? longest : damp(tall, longest, 9, dt);
    },
    draw(alpha) {
      const { g, scene } = stage;
      const v = view(alpha);
      g.translate(shake.x, shake.y);
      paint(g, scene, v);
      sparks.each((p, life) => {
        g.globalAlpha = 1 - life;
        g.fillStyle = p.color;
        g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      });
      g.globalAlpha = 1;
    },
    resize() { snap = true; },
    down() {
      demo = false;
      dragging = false;
      // 長按畫布也算按住跳；先等一下，往上滑捲頁才不會誤跳
      canvasHold = rule !== 'back' && (phase === 'idle' || phase === 'jump') ? 0 : -1;
    },
    move(p) {
      if (Math.hypot(p.x - p.startX, p.y - p.startY) < 8) return;
      canvasHold = -1;
      dragging = true;
      if (phase === 'pick' && rule !== 'back') pan = clamp(pan - p.dx / cam.scale, 1 - start, LIMIT - start);
    },
    up(p, tap) {
      const short = canvasHold >= 0;
      canvasHold = -1;
      release();
      if (!tap || dragging) return;
      const m = tapped(p);
      if (rule === 'back') {
        if (m !== null && m % 2 && m > 1) exam(m);
        return;
      }
      if (phase === 'pick') {
        if (m !== null && isPrime(m)) { begin(m); tell(`從 ${m} 起跳。`); sound.tone({ freq: lampTone(m), gain: 0.12, release: 0.6 }); }
        return;
      }
      // 還沒起跳時，點腳邊另一盞燈就是換起點
      if (m !== null && isPrime(m) && m !== start && at === 0 && phase === 'idle') { begin(m); return tell(`從 ${m} 起跳。`); }
      if (short && phase !== 'dead') { press(); release(); }
    },
    cancel() { canvasHold = -1; release(); },
    key(code, down) {
      if (code === 'Space' || code === 'Enter') {
        if (down) press(); else release();
        return true;
      }
      const d = code === 'ArrowRight' ? 2 : code === 'ArrowLeft' ? -2 : 0;
      if (!down || !d || rule !== 'back') return false;
      demo = false;
      exam(clamp(n + d, 3, LIMIT - 1));
      return true;
    },
    debug: {
      press, release, setRule, choose, exam, sweep,
      begin,
      get state() { return { rule, start, at, phase, n, hit, shown, swept, scan: !!scan, demo, best }; },
    },
  };
};
