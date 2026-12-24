/** 真的去拆一把鎖，並且量時間。拆法用 numbers/jobs.ts（大的在 worker 裡跑） */
import { createJobs, type Job } from '@/lib/math/numbers/jobs';

export interface Crack {
  /** 拆了幾毫秒；worker 還在載入就是 0 */
  readonly ms: number;
  /** 碰運氣碰了幾次 */
  readonly tries: number;
  stop(): void;
}

/** 拆完叫一次 done。不是剛好兩個不同的質數（別人亂做的鎖）就給 null */
export function crack(n: bigint, done: (keys: [bigint, bigint] | null, ms: number) => void): Crack {
  let from = 0, over = false;
  const finish = (job: Job, ms: number) => {
    over = true;
    const [a, b, more] = job.factors;
    done(job.state === 'done' && a && b && !more && a.power === 1 && b.power === 1 ? [a.prime, b.prime] : null, ms);
  };
  const jobs = createJobs((job) => {
    if (over) return;
    // 第一個消息是「開始拆了」。從這裡起算，才不會把載入 worker 的時間也算進去
    from ||= performance.now();
    if (job.state !== 'running') finish(job, performance.now() - from);
  });
  const start = performance.now();
  const job = jobs.want([n])[0]!;
  if (job.state === 'done') {
    // 小鎖當場就拆完了。晚一拍再說，呼叫的人才來得及先收下這個 Crack
    const ms = performance.now() - start;
    queueMicrotask(() => { if (!over) finish(job, ms); });
  }
  return {
    get ms() { return from ? performance.now() - from : 0; },
    get tries() { return job.curves; },
    stop() {
      if (over) return;
      over = true;
      jobs.stop(job);
    },
  };
}
