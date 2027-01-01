/**
 * 算換邊那一幕所有派工單的勝算，存成 odds.json。改了地圖、口令、DUTY、HABITS.duty 都要重跑（四個行程約十二分鐘）：
 *   npx esbuild src/lib/games/tasting/odds.make.ts --bundle --platform=node --format=esm --alias:@=./src \
 *     --outfile=node_modules/.cache/tasting-odds.mjs && nice node node_modules/.cache/tasting-odds.mjs 400
 */
import { writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { FLOORS } from './maps';
import { dutyOf, tally, type OddsFile } from './odds';

const GAMES = Number(process.argv[2] ?? 400);
const WORKERS = 4;
const CODES = 5 ** 4;
type Row = { level: number; code: number; rate: number; secs: number; bunched: number };

if (isMainThread) {
  const file: OddsFile = { games: GAMES, floors: FLOORS.map(() => ({ rate: Array(CODES).fill(0), secs: Array(CODES).fill(0), bunched: Array(CODES).fill(0) })) };
  const jobs = Array.from({ length: WORKERS }, (_, part) => new Promise<void>((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { part, games: GAMES } });
    worker.on('message', (r: Row) => {
      const floor = file.floors[r.level];
      floor.rate[r.code] = Math.round(r.rate * 100);
      floor.secs[r.code] = Math.round(r.secs);
      floor.bunched[r.code] = Math.round(r.bunched * 100);
    });
    worker.on('error', fail);
    worker.on('exit', () => done());
  }));
  await Promise.all(jobs);
  writeFileSync('src/lib/games/tasting/odds.json', `${JSON.stringify(file)}\n`);
} else {
  const { part, games } = workerData as { part: number; games: number };
  for (let code = 0; code < CODES; code++) {
    // 至少派兩個人
    if (code % WORKERS !== part || Object.keys(dutyOf(code)).length < 2) continue;
    for (let level = 0; level < FLOORS.length; level++) {
      const { rate, secs, bunched } = tally(dutyOf(code), level, games);
      parentPort!.postMessage({ level, code, rate, secs, bunched } satisfies Row);
    }
  }
}
