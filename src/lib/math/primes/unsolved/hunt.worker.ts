/** 一張單子一個 worker，worker 的名字就是要找哪一張。叫它停就停，叫它走就從原地接著找 */
import { HUNTS, type HuntId, type Reports } from './hunts';

/** ms 是真的在算的時間，拿來估「照這個速度」 */
export type Message = { report: Reports[HuntId]; ms: number };

const hunt = HUNTS[self.name as HuntId]();
let going = false, ms = 0;
let next: ReturnType<typeof setTimeout>;

function run() {
  clearTimeout(next); // 停下來又馬上繼續時，上一輪排的還在，不清掉會變成兩輪同時跑
  if (!going) return;
  const from = performance.now();
  let report = hunt();
  while (!report.found && performance.now() - from < 50) report = hunt();
  ms += performance.now() - from;
  (self as unknown as Worker).postMessage({ report, ms } satisfies Message);
  if (report.found) going = false;
  else next = setTimeout(run); // 讓出來，才收得到「停」
}

self.onmessage = ({ data }: MessageEvent<boolean>) => {
  const was = going;
  going = data;
  if (going && !was) run();
};
