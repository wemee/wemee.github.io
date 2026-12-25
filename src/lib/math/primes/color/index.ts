/** 上色：除以 4 的兩隊賽跑，再猜哪一排燈是真的 */
import { clamp, createShake, damp, sound } from '@/lib/kit';
import { caseOf } from '@/data/unsolved';
import { END } from '../numbers';
import type { MakePlay } from '../play';
import { blocks, paintRace, paintRows } from './draw';
import { BACK, SECONDS, UPSET, posAt, score, teamOf } from './race';
import { deal, twins, type Kind, type Round } from './rows';

/** 自己先演到第幾號：剛好十盞 */
const DEMO_END = 31;

export const make: MakePlay = (stage, panel) => {
  const $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
  const say = $('.say'), link = $<HTMLAnchorElement>('.case'), seen = $('.seen');
  const teams = [$<HTMLButtonElement>('.one'), $<HTMLButtonElement>('.three')] as const;
  const toRows = $('.torows'), picks = [$('.up'), $('.down')] as const;
  const again = $('.again'), other = $('.other'), back = $('.back');
  const chowla = caseOf('chowla');
  link.textContent = `${chowla.name}：${chowla.state}`;

  let mode: 'race' | 'rows' = 'race';
  let switchedAt = -1;

  /* 賽跑 */
  let demo = !stage.calm;
  let pos = demo ? 1 : DEMO_END, before = pos;
  let demoWait = 0.8;
  let bet: 1 | 3 | null = null;
  /** 開跑幾秒；null 是沒在跑 */
  let t: number | null = null;
  let done = false;
  /** 跑完過一次才亮出「哪排是真的？」 */
  let raced = false;
  let focus = 0, flash = 0;
  const shake = createShake({ max: 9, maxAngle: 0.005, seconds: 0.5 });

  /* 兩排燈 */
  let round: Round = deal('tail');
  let guess: 0 | 1 | null = null;
  let shown = 0, openedAt = 0;

  const last = () => score(END);

  function raceSay(): string {
    if (done) {
      const { one, three } = last();
      return bet === 1 ? `${one} 對 ${three}，輸了。你只在 ${UPSET} 領先過那一次。` : `${three} 對 ${one}，贏了。對面只在 ${UPSET} 領先過那一次。`;
    }
    if (t !== null) {
      if (pos < UPSET - 40) return `你押餘 ${bet}。一盞燈算一分。`;
      if (pos < UPSET) return '等一下，追上來了。';
      if (pos < BACK) return `${UPSET}！餘 1 隊超前了，只多一盞。`;
      if (pos < BACK + 600) return `下一盞 ${BACK}，馬上被追平。`;
      return '繼續跑。';
    }
    return demo ? '號碼除以 4，餘 1 一隊，餘 3 一隊。' : '換你押。整條路跑完，哪一隊燈多？';
  }

  function rowsSay(): string {
    const coin = round.kind === 'parts';
    if (guess === null) return coin ? '每個數拆成質數，奇數塊畫方的、偶數塊畫圓的。另一排是丟銅板，哪排是數學？' : '顏色是尾數。一排是路上連續 60 盞，另一排是同一批打亂，哪排是真的？';
    if (shown < 1) return '數一下同色挨在一起的。';
    const right = guess === round.real;
    if (coin) return `${right ? '中了' : '猜錯了'}，這輪本來就靠運氣。十萬以內的鄰居，同色 50,033 次，異色 49,965 次。`;
    const a = twins(round.rows[round.real]).length, b = twins(round.rows[1 - round.real]!).length;
    const head = right ? '中了。' : '被騙了。';
    if (a > b) return `${head}不過這次真的那排同色比較多，被運氣騙了。照理四次撞一次色，前六千盞只撞 13.2%。`;
    if (a === b) return `${head}這次兩排一樣多，運氣不讓你看出來。照理四次撞一次色，前六千盞只撞 13.2%。`;
    return `${head}真的那排同色挨在一起的比較少。照理四次撞一次，前六千盞只撞 13.2%。`;
  }

  /** 畫面上的字和按鈕全部從狀態算出來，狀態一改就叫一次，被打斷也不會留著舊句子 */
  function sync() {
    const racing = mode === 'race', open = guess !== null;
    const s = racing ? raceSay() : rowsSay();
    if (say.textContent !== s) say.textContent = s;
    link.hidden = !(mode === 'rows' && round.kind === 'parts' && open && shown >= 1);
    const held = panel.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const show = (el: HTMLElement, on: boolean) => { if (el.hidden === on) el.hidden = !on; };
    for (const b of teams) { show(b, racing); b.disabled = t !== null; }
    show(toRows, racing && raced);
    toRows.classList.toggle('main', done);
    for (const b of picks) show(b, !racing && !open);
    show(again, !racing && open);
    show(other, !racing && open);
    show(back, !racing);
    other.textContent = round.kind === 'tail' ? '換一種塗法' : '回尾數那種';
    other.classList.toggle('main', round.kind === 'tail');
    again.classList.toggle('main', round.kind === 'parts');
    // 鍵盤的人按下去按鈕就不見了，等整排換完再把焦點接到第一顆
    if (held?.hidden) panel.querySelector<HTMLElement>('button:not([hidden]):not(:disabled)')?.focus({ preventScroll: true });
    stage.ask(racing
      ? done ? '長遠看兩隊各半，偏的是領先的時間。1853 年 Chebyshev 就注意到了。' : null
      : round.kind === 'tail' ? '一排是真的，一排是打亂的。' : '一排是數學，一排是銅板。');
  }

  function stopDemo() {
    if (!demo) return;
    demo = false;
    pos = before = Math.max(pos, 1);
  }

  function start(team: 1 | 3) {
    if (t !== null) return;
    demo = false;
    bet = team;
    done = false;
    flash = focus = 0;
    if (stage.calm) { pos = before = END; done = raced = true; }
    else { pos = before = 1; t = 0; }
    sync();
  }

  function finish() {
    t = null;
    done = raced = true;
    pos = before = END;
    const won = bet === 3;
    for (const [i, f] of (won ? [392, 494, 587, 784] : [392, 330, 262]).entries()) sound.tone({ freq: f, type: 'triangle', gain: 0.12, release: 0.5, delay: i * 0.11 });
  }

  function step(from: number, to: number) {
    const a = Math.floor(from), b = Math.floor(to);
    if (a === b) return;
    if (a < UPSET && b >= UPSET && b < BACK) {
      flash = 1;
      shake.hit(0.9);
      for (const [i, f] of [587, 784, 988, 1175].entries()) sound.tone({ freq: f, gain: 0.16, release: 1.2, delay: i * 0.08 });
    } else if (a < BACK && b >= BACK && b - a < 5) sound.tone({ freq: 294, type: 'triangle', gain: 0.18, release: 0.8 });
    else if (b - a < 4) {
      for (let n = a + 1; n <= b; n++) { const team = teamOf(n); if (team) sound.tone({ freq: team === 1 ? 784 : 494, gain: 0.1, release: 0.25, id: `c${team}`, gap: 50 }); }
    } else sound.tone({ freq: 160 + (b / END) * 260, type: 'triangle', gain: 0.035, release: 0.06, id: 'run', gap: 70 });
  }

  function newRound(kind: Kind) {
    round = deal(kind);
    guess = null;
    shown = 0;
    const read = (row: number[]) => (kind === 'tail' ? row.join(' ') : row.map((v) => (v ? '方' : '圓')).join(''));
    seen.textContent = `上面：${read(round.rows[0])}。下面：${read(round.rows[1])}。`;
    sync();
  }

  function pick(k: 0 | 1) {
    if (mode !== 'rows' || guess !== null) return;
    guess = k;
    openedAt = stage.now;
    shown = stage.calm ? 1 : 0;
    sound.click({ gain: 0.1 });
    sync();
  }

  function show(next: 'race' | 'rows') {
    stopDemo();
    mode = next;
    // 賽跑到一半跑去猜燈，回來要重押
    if (t !== null) { t = null; bet = null; pos = before = DEMO_END; focus = flash = 0; }
    if (next === 'rows') newRound(round.kind); else sync();
  }

  teams[0].addEventListener('click', () => start(1));
  teams[1].addEventListener('click', () => start(3));
  // 兩顆換段的鈕位置很近，連點兩下不要進去又馬上出來
  const turn = (next: 'race' | 'rows') => { if (stage.now - switchedAt > 0.5) { switchedAt = stage.now; show(next); } };
  toRows.addEventListener('click', () => turn('rows'));
  back.addEventListener('click', () => turn('race'));
  picks[0].addEventListener('click', () => pick(0));
  picks[1].addEventListener('click', () => pick(1));
  // 連點過頭不要把剛揭曉的結果洗掉
  const settled = () => stage.now - openedAt > 0.8;
  again.addEventListener('click', () => { if (settled()) newRound(round.kind); });
  other.addEventListener('click', () => { if (settled()) newRound(round.kind === 'tail' ? 'parts' : 'tail'); });

  sync();

  return {
    enter: sync,
    update(dt) {
      if (mode === 'rows') {
        if (guess !== null && shown < 1) {
          const before = Math.floor(shown * 16);
          shown = Math.min(1, shown + dt / 1.6);
          if (Math.floor(shown * 16) !== before) sound.tone({ freq: 440 + shown * 440, gain: 0.07, release: 0.1 });
          if (shown === 1) sync();
        }
        return;
      }
      before = pos;
      if (t !== null) {
        t += dt;
        pos = posAt(t);
        step(before, pos);
        if (t >= SECONDS) finish();
        sync();
      } else if (demo && (demoWait -= dt) <= 0) {
        pos = Math.min(DEMO_END, pos + dt * 8);
        step(before, pos);
        if (pos === DEMO_END) { demo = false; sync(); }
      }
      const close = t !== null && pos >= UPSET - 40 && pos < BACK + 1;
      focus = damp(focus, +close, 5, dt);
      flash = clamp(flash - dt * 0.9, 0, 1);
      shake.update(dt);
    },
    draw(alpha) {
      const { g, scene, now } = stage;
      if (mode === 'rows') return paintRows(g, scene, { round, guess, shown });
      g.translate(shake.x, shake.y);
      paintRace(g, scene, { pos: before + (pos - before) * alpha, bet, focus, flash, running: pos !== before, speed: (pos - before) * 60, now });
    },
    down() {
      if (demo) { stopDemo(); sync(); }
    },
    up(p, tap) {
      if (!tap || mode !== 'rows') return;
      const hit = blocks(stage.scene).findIndex((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
      if (hit === 0 || hit === 1) pick(hit);
    },
    key(code, down) {
      if (!down) return false;
      if (mode === 'rows' && (code === 'Digit1' || code === 'Digit2')) { pick(code === 'Digit1' ? 0 : 1); return true; }
      if (mode === 'race' && (code === 'Digit1' || code === 'Digit3')) { start(code === 'Digit1' ? 1 : 3); return true; }
      if (code !== 'Space') return false;
      panel.querySelector<HTMLButtonElement>('.key.main:not([hidden])')?.click();
      return true;
    },
    debug: {
      start, pick, show, newRound,
      /** 跳到開跑第幾秒 */
      seek(sec: number) { if (t !== null) { t = sec; pos = before = posAt(sec); } sync(); },
      get state() { return { mode, pos, t, bet, done, demo, guess, shown, round }; },
    },
  };
};
