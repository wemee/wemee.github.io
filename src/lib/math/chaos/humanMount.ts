/** 第二張紙的接線：訪客自己當骰子，按完跟真骰子比 */
import { createRng, reducedMotion } from '@/lib/kit';
import { createPaper, reveal } from '@/lib/math/paper';
import { ENOUGH, PRESSES, dice, repeats, rounds, verdict, type Corner } from './chaos';
import { cornersOf, drawHuman, room, seatNow, type Human, type Room } from './humanDraw';
import { padSound } from './sounds';

export function mountHuman() {
  const stage = document.querySelector<HTMLElement>('#human')!;
  const pads = [...stage.querySelectorAll<HTMLButtonElement>('[data-pad]')];
  const $ = <T extends HTMLElement>(id: string) => stage.querySelector<T>(id)!;
  const [leftEl, tellEl, verdictEl] = [$('#left'), $('#tell'), $('#verdict')];
  const [enoughBtn, againBtn] = [$<HTMLButtonElement>('#enough'), $<HTMLButtonElement>('#again')];
  const rng = createRng();
  const still = reducedMotion();

  const s: Human = { mine: [], theirs: [], hop: 1, side: 0, tips: 0, hill: 0, real: [], score: 0, theirScore: 0 };
  let mine: Corner[] = [];
  let phase: 'press' | 'compare' = 'press';
  /** 重來就加一，上一次還沒演完的動畫看到號碼不對就不要再改畫面 */
  let round = 0;
  let clock = 0;
  let seen = false;

  const paper = createPaper(stage, {
    grid: 'dots',
    view: ({ w, h }) => ({ x: [0, w / 34], y: [0, h / 34] }),
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    label: '左邊的三角形是你按出來的點，右邊是真骰子擲同樣次數的點，下面是一千輪真骰子的結果',
    pins: () => false,
    draw(p) {
      const r = room(p.coveredLeft, p.w - p.covered, p.h, 66);
      seat(r);
      drawHuman(p, r, s);
    },
  });

  /** 按鈕是 HTML，跟著三角形的角走 */
  let placed = '';
  function seat(r: Room): void {
    const now = seatNow(r, s.side);
    const key = [now.x, now.y, now.size, r.say.x, r.say.y, r.say.w].join();
    if (key === placed) return;
    placed = key;
    cornersOf(now).forEach(([x, y], i) => (pads[i].style.translate = `${x}px ${y}px`));
    Object.assign(verdictEl.style, { left: `${r.say.x - r.say.w / 2}px`, top: `${r.say.y}px`, width: `${r.say.w}px` });
  }

  function label(): void {
    const n = mine.length;
    const comparing = phase === 'compare';
    leftEl.textContent = comparing ? '' : !paper.touched ? '' : `還有 ${PRESSES - n} 下`;
    tellEl.textContent = comparing ? ''
      : !paper.touched ? '示範：一直輪流按，點只會停在三個地方。換你亂按。'
      : n === 0 ? '亂按三個角，越亂越好。'
      : n < ENOUGH ? '不要想，一直按。'
      : '';
    enoughBtn.hidden = comparing || !paper.touched || n < ENOUGH;
    againBtn.hidden = !comparing;
    for (const pad of pads) pad.hidden = comparing;
  }

  function press(corner: Corner): void {
    if (phase !== 'press') return;
    if (!paper.touched) {
      paper.touch();
      mine = [];
    }
    padSound(corner);
    push(corner);
    if (mine.length >= PRESSES) void compare();
    label();
  }
  function push(corner: Corner): void {
    mine = [...mine, corner];
    s.mine = mine;
    s.hop = still ? 1 : 0;
    pads[corner].animate([{ scale: 0.82 }, { scale: 1 }], { duration: 160, easing: 'ease-out' });
    paper.redraw();
  }

  async function compare(): Promise<void> {
    const id = ++round;
    /** 這一輪還算數才動畫面 */
    const step = (ms: number, act: (k: number) => void, ease?: (k: number) => number) =>
      paper.tween(ms, (k) => id === round && act(k), ease ? { ease } : {});
    const linear = (k: number) => k;
    phase = 'compare';
    const all = dice(mine.length, rng.next);
    Object.assign(s, { hop: 1, theirs: [], real: rounds(mine.length, rng.next), score: repeats(mine), theirScore: repeats(all) });
    label();
    await step(700, (k) => (s.side = k));
    await step(1300, (k) => (s.theirs = all.slice(0, Math.ceil(all.length * k))), linear);
    await step(500, (k) => (s.tips = k));
    if (id !== round) return;
    reveal('tips');
    await step(1700, (k) => (s.hill = k), linear);
    if (id !== round) return;
    verdictEl.textContent = verdict(s.score, s.real).text;
    reveal('why');
  }

  function again(): void {
    round++;
    phase = 'press';
    mine = [];
    Object.assign(s, { mine, theirs: [], hop: 1, side: 0, tips: 0, hill: 0 });
    verdictEl.textContent = '';
    label();
    paper.redraw();
  }

  /* 沒人碰：示範一個最不亂的按法 */
  paper.play((dt) => {
    if (s.hop < 1) s.hop = Math.min(s.hop + dt / 0.17, 1);
    if (paper.touched || still) return;
    clock += dt;
    if (clock < 0.5) return;
    clock = 0;
    if (mine.length >= 36) mine = [];
    push(mine.length % 3);
  });

  /* 手指一碰到就算，不等放開：兩隻拇指輪流按才跟得上 */
  pads.forEach((pad, i) => {
    pad.addEventListener('pointerdown', (e) => !e.button && press(i));
    // 鍵盤按的 click，detail 是 0
    pad.addEventListener('click', (e) => !e.detail && press(i));
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  new IntersectionObserver(([entry]) => (seen = entry.intersectionRatio >= 0.5), { threshold: [0, 0.5] }).observe(stage);
  window.addEventListener('keydown', (e) => {
    if (!seen || e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).matches?.('input, textarea, select, [contenteditable]')) return;
    const digit = /^(?:Digit|Numpad)([123])$/.exec(e.code);
    if (digit) press(Number(digit[1]) - 1);
  });
  enoughBtn.addEventListener('click', () => void compare());
  againBtn.addEventListener('click', again);

  label();
  return { state: s, press, again };
}
