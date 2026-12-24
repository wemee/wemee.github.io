/** 每個數字的分解進度。小的當場算完，大的丟給 worker，隨時可以喊停。同一個數字只算一次 */
import { abs } from './arith';
import type { Report } from './factor.worker';
import { factorSmall, gather, type Factor } from './prime';

export interface Job {
  /** 正的 */
  n: bigint;
  state: 'waiting' | 'running' | 'done' | 'stopped';
  /** 已經拆出來的 */
  factors: Factor[];
  /** 還沒拆開的那一塊；拆完是 1 */
  rest: bigint;
  /** 全部的質因數都百分之百確定 */
  sure: boolean;
  curves: number;
  started: number;
}

/** 同時最多開幾個 worker */
const HANDS = 2;

export function createJobs(changed: (job: Job) => void) {
  const jobs = new Map<string, Job>();
  const workers = new Map<Job, Worker>();
  let wanted: Job[] = [];

  function next() {
    while (workers.size < HANDS) {
      const job = wanted.find((j) => j.state === 'waiting');
      if (!job) return;
      run(job);
    }
  }

  function run(job: Job) {
    const worker = new Worker(new URL('./factor.worker.ts', import.meta.url), { type: 'module' });
    const primes: bigint[] = [];
    workers.set(job, worker);
    job.state = 'running';
    job.started = performance.now();
    worker.onmessage = ({ data }: MessageEvent<Report>) => {
      if (data.type === 'found') {
        primes.push(data.prime);
        job.sure &&= data.sure;
        job.factors = gather(primes);
        job.rest /= data.prime;
      } else if (data.type === 'working') job.curves = data.curves;
      else finish(job, 'done');
      changed(job);
    };
    worker.onerror = () => {
      finish(job, 'stopped');
      changed(job);
    };
    worker.postMessage(job.n);
  }

  function finish(job: Job, state: Job['state']) {
    workers.get(job)?.terminate();
    workers.delete(job);
    job.state = state;
    next();
  }

  return {
    /** 現在畫面上有這些數字。不在上面的就不用再算了 */
    want(ns: readonly bigint[]): Job[] {
      wanted = ns.map((v) => {
        const n = abs(v);
        const key = String(n);
        let job = jobs.get(key);
        if (!job) {
          job = { n, state: 'waiting', factors: [], rest: n, sure: true, curves: 0, started: 0 };
          const quick = n > 0n ? factorSmall(n) : [];
          if (quick) Object.assign(job, { state: 'done', factors: quick, rest: 1n });
          jobs.set(key, job);
        }
        return job;
      });
      for (const [job, worker] of workers) {
        if (wanted.includes(job)) continue;
        worker.terminate();
        workers.delete(job);
        jobs.delete(String(job.n));
      }
      next();
      return wanted;
    },
    stop(job: Job) {
      finish(job, 'stopped');
      changed(job);
    },
    retry(job: Job) {
      Object.assign(job, { state: 'waiting', factors: [], rest: job.n, sure: true, curves: 0 });
      next();
      changed(job);
    },
  };
}
