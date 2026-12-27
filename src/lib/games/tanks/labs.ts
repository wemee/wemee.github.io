/**
 * 遊戲下面的三段：排陣容押輸贏、看它長大、規矩由你訂。
 * 數字都是事先用同一套規則跑出來的（ml-training/tank-rl/survey.ts），換模型要重跑。
 */
import { createRng } from '@/lib/kit';
import { createArena, type Arena, type Match } from './arena';
import { createBot, type Driver } from './bots';
import { brainDriver, type Brain } from './brain';
import { loadBrain } from './models';
import results from './results.json';
import type { LawName } from './rules';

type Seat = 'A' | 'R' | '-';
const SEATS: Seat[] = ['A', 'R', '-'];
const CALLED: Record<Seat, string> = { A: '練過的', R: '會打的', '-': '空位' };
/** 每個年紀、每套規矩看起來怎麼打。依 results.json 的數字寫的，重跑後要回來對 */
const AGE_SAY: Record<string, string> = {
  0: '在家門口亂轉、亂開砲。跟自己打 60 場，沒有一場打爆主堡。',
  0.25: '開始往外走。三場大約有一場打爆主堡。',
  0.5: '發現打主堡有分數，一次衝過去兩三台。但還不會躲，碰到會打的幾乎都輸。',
  1: '衝得更快，一場不到一分鐘。對上會打的還是贏不了。',
  2: '改成派一台過去偷打主堡，其他留在自己這半場。',
  4: '還是派一台去偷，但快多了，一場二十秒左右。',
  8: '兩三台一起上，十五秒左右就分出勝負。會打的已經贏不了它。',
  20: '看起來跟 800 萬步差不多。可是讓這兩個對打 200 場，它贏了 191 場。',
};
const LAW_SAY: Record<LawName, string> = {
  now: '衝去拆主堡最划算，一場不到二十秒。',
  thick: '主堡變厚，它還是用衝的，只是多打幾秒。現在規矩下練的那個搬過來，十場還能贏它快八場。',
  gate: '主堡難打了，一場變成兩倍長，四成多不是靠打爆主堡收場。只會衝的那個搬過來，十場贏不到三場。',
  hunt: '全部躲在家裡開砲，沒人肯出門，每場都拖到時間到。可是只會衝的那個搬過來，十場贏它九場。',
};
const newSeed = () => Math.floor(Math.random() * 1e6) + 1;

/** 照座位表配駕駛；同一隊練過的共用一個腦 */
function crew(lines: string[], brains: (Brain | null)[], luck: number): (Driver | null)[] {
  const trained = brains.map((b, team) => b && brainDriver(b, createRng(luck * 31 + team)));
  return lines.flatMap((line, team) => [...line].map((k, slot) =>
    k === '-' ? null : k === 'A' ? trained[team] : createBot('rule', createRng(luck * 31 + team * 4 + slot))));
}

/** 捲到附近才下載、才開打 */
function whenNear(el: HTMLElement, run: () => void) {
  const watch = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    watch.disconnect();
    run();
  }, { rootMargin: '300px' });
  watch.observe(el);
}

/** 一直打下去：打完停一下，換張地圖再來。start 可以隨時換人換規矩，晚到的下載會被丟掉 */
function endless(box: HTMLElement, note: HTMLElement, speed: number) {
  let turn = 0;
  let timer = 0;
  let again = () => {};
  const arena = createArena(box, { speed, end: () => (timer = window.setTimeout(() => again(), 1800)) });
  return {
    arena,
    async start(name: string, law: LawName, seed: () => number) {
      const mine = ++turn;
      clearTimeout(timer);
      let brain: Brain;
      try {
        brain = await loadBrain(name);
      } catch (error) {
        console.error('坦克 AI 載入失敗', error);
        if (mine === turn) note.textContent = 'AI 沒下載成功，再選一次試試。';
        return;
      }
      if (mine !== turn) return;
      again = () => {
        arena.set({ seed: seed(), law, drivers: crew(['AAAA', 'AAAA'], [brain, brain], newSeed()) });
        arena.go();
      };
      again();
    },
  };
}

/* ───────── 排陣容，押輸贏 ───────── */

function startLineup(root: HTMLElement): Arena {
  const say = root.querySelector<HTMLElement>('[data-say]')!;
  const bets = [...root.querySelectorAll<HTMLButtonElement>('[data-bet]')];
  const rows = [...root.querySelectorAll<HTMLElement>('[data-line]')];
  const seats = rows.map((row) => [...row.querySelectorAll<HTMLButtonElement>('button')]);
  const lines: Seat[][] = [['A', '-', '-', '-'], ['R', 'R', 'R', 'R']];
  let seed = newSeed();
  let turn = 0;
  let bet = 0;
  let playing = false;

  const arena = createArena(root.querySelector<HTMLElement>('[data-arena]')!, {
    speed: 1.5,
    end(s) {
      playing = false;
      const mix = results.mix as unknown as Record<string, [number, number, number]>;
      const name = lines.map((l) => SEATS.map((k) => k.repeat(l.filter((x) => x === k).length)).join(''));
      const straight = mix[name.join('|')];
      const flipped = mix[[...name].reverse().join('|')];
      const [blue, red, n] = straight ?? (flipped ? [flipped[1], flipped[0], flipped[2]] : [0, 0, 0]);
      const won = s.winner === null ? '這場平手。' : `這場${s.winner ? '紅' : '藍'}隊贏，你押${s.winner === bet ? '對' : '錯'}了。`;
      // 40 場的誤差大約正負 15 個百分點，差不到三成就不說誰比較強
      const close = Math.abs(blue - red) / n < 0.3;
      const upset = !close && s.winner !== null && (s.winner === 0) !== blue > red;
      const long = `藍隊贏 ${blue} 場，紅隊贏 ${red} 場${close ? '，差不多。' : '。'}${upset ? '你剛剛看到的是冷門。' : ''}`;
      say.textContent = n ? `${won}同樣的陣容打 ${n} 場，${long}` : won;
      sync();
    },
  });

  const show = async () => {
    const mine = ++turn;
    playing = false;
    const luck = newSeed();
    const need = lines.map((l) => l.includes('A'));
    // 先把空場擺出來，等下載時不會是一片黑
    const still: Match = { seed, drivers: lines.flat().map((k) => (k === '-' ? null : { act: () => 0 })) };
    arena.set(still);
    sync();
    return async () => {
      const brain = need.some(Boolean) ? await loadBrain('brain') : null;
      if (mine !== turn) return false;
      arena.set({ seed, drivers: crew(lines.map((l) => l.join('')), need.map((x) => (x ? brain : null)), luck) });
      return true;
    };
  };

  function sync() {
    seats.forEach((row, team) => row.forEach((b, i) => {
      b.dataset.seat = lines[team][i];
      b.textContent = CALLED[lines[team][i]];
      b.setAttribute('aria-label', `${team ? '紅' : '藍'}隊第 ${i + 1} 台：${CALLED[lines[team][i]]}，按一下換`);
    }));
    const empty = lines.some((l) => l.every((k) => k === '-'));
    for (const b of bets) b.disabled = playing || empty;
    if (empty) say.textContent = '每隊至少要有一台。';
  }

  seats.forEach((row, team) => row.forEach((b, i) => b.addEventListener('click', () => {
    lines[team][i] = SEATS[(SEATS.indexOf(lines[team][i]) + 1) % SEATS.length];
    say.textContent = '你押哪一隊？';
    void show();
  })));
  bets.forEach((b, team) => b.addEventListener('click', async () => {
    if (playing) return;
    seed = newSeed();
    const ready = await show();
    playing = true;
    bet = team;
    sync();
    say.textContent = `你押${team ? '紅' : '藍'}隊。`;
    try {
      if (await ready()) arena.go();
    } catch (error) {
      console.error('坦克 AI 載入失敗', error);
      playing = false;
      sync();
      say.textContent = 'AI 沒下載成功，再押一次試試。';
    }
  }));
  void show();
  return arena;
}

/* ───────── 看它長大 ───────── */

function startAges(root: HTMLElement): Arena {
  const slider = root.querySelector<HTMLInputElement>('input')!;
  const steps = root.querySelector<HTMLElement>('[data-steps]')!;
  const say = root.querySelector<HTMLElement>('[data-say]')!;
  const win = root.querySelector<HTMLElement>('[data-win]')!;
  const seed = newSeed();
  const field = endless(root.querySelector<HTMLElement>('[data-arena]')!, say, 1);
  slider.max = String(results.ages.length - 1);
  const show = () => {
    const age = results.ages[+slider.value];
    const text = age.m ? `練了 ${age.m * 100} 萬步` : '還沒練';
    steps.textContent = text;
    slider.setAttribute('aria-valuetext', text);
    win.textContent = `${age.win}%`;
    say.textContent = AGE_SAY[age.m] ?? '';
  };
  const play = () => void field.start(`age-${String(Math.round(results.ages[+slider.value].m * 100)).padStart(5, '0')}`, 'now', () => seed);
  slider.addEventListener('input', () => {
    show();
    play();
  });
  show();
  whenNear(root, play);
  return field.arena;
}

/* ───────── 規矩由你訂 ───────── */

function startLaws(root: HTMLElement, playUnder: (law: LawName) => void): Arena {
  const say = root.querySelector<HTMLElement>('[data-say]')!;
  const inputs = [...root.querySelectorAll<HTMLInputElement>('input')];
  const field = endless(root.querySelector<HTMLElement>('[data-arena]')!, say, 1.5);
  const now = () => (inputs.find((i) => i.checked)?.value ?? 'now') as LawName;
  const show = () => {
    const r = results.laws[now()];
    for (const key of ['sec', 'base', 'ahead', 'home'] as const) {
      root.querySelector(`[data-${key}]`)!.textContent = String(r[key]);
      root.querySelector<HTMLElement>(`[data-${key}]`)!.closest('div')!.style.setProperty('--v', String(key === 'sec' ? Math.min(r.sec / 90, 1) : r[key] / 100));
    }
    say.textContent = LAW_SAY[now()];
  };
  const play = () => void field.start(now() === 'now' ? 'brain' : now(), now(), newSeed);
  for (const i of inputs) i.addEventListener('change', () => {
    show();
    play();
  });
  root.querySelector('[data-play]')!.addEventListener('click', () => playUnder(now()));
  show();
  whenNear(root, play);
  return field.arena;
}

export function startLabs(root: HTMLElement, playUnder: (law: LawName) => void) {
  const part = (name: string) => root.querySelector<HTMLElement>(`[data-lab=${name}]`)!;
  const labs = { lineup: startLineup(part('lineup')), ages: startAges(part('ages')), laws: startLaws(part('laws'), playUnder) };
  if (window.__work) Object.assign(window.__work, { labs });
}
