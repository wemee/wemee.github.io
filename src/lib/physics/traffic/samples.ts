/**
 * 頁面下方的試片：同一腳煞車，換車數、換自駕車的車速，各跑一次，現場洗出來。
 * 用的是上面那圈同一支 Core，結果是算出來的，不是事先畫好的圖。
 */
import { KMH, RingCore } from './RingCore';
import { Film } from './Film';

export type Verdict = 'stuck' | 'fading' | 'smooth';

export interface Sample {
  film: Film;
  verdict: Verdict;
  /** 最後一分鐘的平均車速 km/h */
  mean: number;
}

/** 試片時間：踩下去之後五分鐘 */
export const SAMPLE_SECONDS = 300;
const DT = 1 / 30;

export function runSample(cars: number, speed?: number): Sample {
  const core = new RingCore(cars);
  // 從圖的正中間踩下去
  core.reset(cars, 115);
  const film = new Film(150, SAMPLE_SECONDS, 1);
  core.tap(0);
  if (speed !== undefined) {
    // 先讓它塞滿，留二十秒給人看，再派車
    run(core, 130);
    run(core, 20, film);
    let pick = 0;
    core.cars.forEach((c, i) => {
      if (c.a > core.cars[pick].a) pick = i;
    });
    core.culprits.clear();
    core.hold(pick, speed / KMH);
    run(core, SAMPLE_SECONDS - 20, film);
  } else {
    run(core, SAMPLE_SECONDS, film);
  }
  const { min, max } = core.snapshot();
  let sum = 0;
  let steps = 0;
  run(core, 60, undefined, () => {
    sum += core.snapshot().mean;
    steps++;
  });
  const spread = (max - min) * KMH;
  return { film, mean: (sum / steps) * KMH, verdict: spread < 3 ? 'smooth' : min * KMH < 5 ? 'stuck' : 'fading' };
}

function run(core: RingCore, seconds: number, film?: Film, each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    core.step(DT);
    film?.record(core, DT);
    each?.();
  }
}

/** 捲到了才洗，一次一張，不卡住捲動 */
export function developSamples(root: HTMLElement): void {
  const cells = [...root.querySelectorAll<HTMLButtonElement>('[data-cars]')];
  const words: Record<Verdict, string> = { stuck: '塞著', fading: '還在散', smooth: '散了' };
  const next = () => {
    const cell = cells.shift();
    if (!cell) return;
    const cars = Number(cell.dataset.cars);
    const speed = cell.dataset.speed ? Number(cell.dataset.speed) : undefined;
    const { film, verdict, mean } = runSample(cars, speed);
    const canvas = cell.querySelector('canvas')!;
    const print = film.print(SAMPLE_SECONDS);
    canvas.width = print.width;
    canvas.height = print.height;
    canvas.getContext('2d')!.putImageData(print, 0, 0);
    cell.dataset.verdict = verdict;
    const word = speed === undefined ? words[verdict] : verdict === 'smooth' ? '平了' : '沒用';
    cell.querySelector('.word')!.textContent = word;
    cell.querySelector('.mean')!.textContent = `平均時速 ${mean.toFixed(1)}`;
    setTimeout(next, 30);
  };
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      next();
    },
    { rootMargin: '300px' },
  );
  seen.observe(root);
}
