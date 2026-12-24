/** 第 3 課第二幕的接線：挑一題，四張紙開跑；點跑道就馬上跳下一步 */
import { clamp, reducedMotion, sound } from '@/lib/kit';
import { createPaper } from '@/lib/math/paper';
import { GOAL, RULES, TRACKS, places, type Rule } from './riemann-race';
import { drawRace, type RaceLook } from './riemann-race.draw';

/** 對半剪幾次：1024 張 */
const HOPS = 10;

export function mountRace(stage: HTMLElement, list: HTMLElement, remark: HTMLElement) {
  const tickets = [...list.querySelectorAll<HTMLButtonElement>('button')];
  const spotsOf = (i: number) => Object.fromEntries(RULES.map((r) => [r, places(TRACKS[i], r, HOPS)])) as Record<Rule, number[]>;
  const look: RaceLook = { track: TRACKS[0], spots: spotsOf(0), hop: 0 };
  let now = 0;
  let step = 0;
  let wait = 0;
  let running = false;

  const paper = createPaper(stage, {
    label: '四條跑道，四種剪法的色紙選手。每對半剪一次往前跳一步，刻度是對到小數第幾位',
    view: ({ w, h }) => ({ x: [0, w], y: [-h, 0], free: true }),
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    draw: (p) => drawRace(p, look),
  });

  function pick(i: number): void {
    now = i;
    look.track = TRACKS[i];
    look.spots = spotsOf(i);
    look.hop = step = 0;
    wait = 0.35;
    tickets.forEach((t, j) => t.setAttribute('aria-pressed', String(j === i)));
    remark.textContent = '';
    paper.redraw();
  }

  function finish(): void {
    look.hop = step = HOPS;
    running = false;
    tickets[now].dataset.done = '';
    remark.textContent = TRACKS[now].remark;
    if (paper.touched) sound.chord(['G4', 'C5', 'E5'], { strum: 0.06, gain: 0.16 });
  }

  /** 還有人在前進嗎 */
  const over = () => step >= HOPS || (step > 0 && RULES.every((r) => look.spots[r][step] >= GOAL));

  function run(): void {
    if (reducedMotion()) {
      finish();
      return paper.redraw();
    }
    if (running) return;
    running = true;
    paper.play((dt) => {
      if (!running) return false;
      if (wait > 0) {
        wait -= dt;
        return;
      }
      const before = look.hop;
      look.hop = Math.min(look.hop + dt / 0.36, step + 1);
      if (before === step && paper.touched) {
        // 跳得越遠音越高
        RULES.forEach((r, i) => {
          const leap = look.spots[r][step + 1] - look.spots[r][step];
          if (leap > 0.05) sound.pluck(220 * 2 ** (clamp(leap, 0, 3) * 0.9 + i * 0.02), { gain: 0.13, release: 0.3, delay: 0.05 * i, pan: (i - 1.5) * 0.3 });
        });
      }
      if (look.hop < step + 1) return;
      look.hop = ++step;
      wait = 0.2;
      if (over()) finish();
    });
  }

  tickets.forEach((t, i) => t.addEventListener('click', () => {
    paper.touch();
    pick(i);
    run();
  }));
  const go = () => {
    paper.touch();
    if (step >= HOPS || (!running && step)) pick(now);
    wait = 0;
    run();
  };
  stage.querySelector('[data-go]')!.addEventListener('click', go);
  paper.canvas.addEventListener('click', go);

  pick(0);
  // 捲到這裡才開跑，演完換下一題
  let rest = 0;
  paper.attract(() => {
    if (running) return;
    if (!step) return run();
    rest += 1 / 60;
    if (rest < 3.5) return;
    rest = 0;
    pick((now + 1) % TRACKS.length);
  });
  if (reducedMotion()) finish();

  return { look, pick, run, paper };
}
