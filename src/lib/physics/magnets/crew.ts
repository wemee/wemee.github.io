/** 一群 worker 一起上色。整塊板子和放大鏡共用，後要求的先算：人正在看的是那一張 */
import { compute, DEPTH, type Field, type Task } from './field';

interface Job {
  field: Field;
  task: Task;
}
/** 一次交多少格出去，大約十毫秒 */
const BATCH = 1000;

export function createCrew(size = Math.min(8, Math.max(1, (navigator.hardwareConcurrency || 4) - 1))) {
  let queue: Job[] = [];
  let idle: Worker[] = [];
  let hired = false;
  let broken = false;

  const finish = ({ field, task }: Job, result: ReturnType<typeof compute>) => field.put(task, result);

  function give(worker: Worker) {
    const job = queue.shift();
    if (!job) return void idle.push(worker);
    worker.onmessage = ({ data }) => {
      finish(job, data);
      give(worker);
    };
    worker.onerror = (event) => {
      // worker 開不起來（太舊的瀏覽器、被擋）就在這裡慢慢算，一次一小批，不會卡住球
      console.warn('上色的 worker 壞了，改在主執行緒算', event.message);
      worker.terminate();
      queue.unshift(job);
      if (!broken) byHand();
      broken = true;
    };
    worker.postMessage(job.task);
  }
  function byHand() {
    const job = queue.shift();
    if (job) finish(job, compute(job.task));
    setTimeout(byHand, job ? 4 : 120);
  }

  return {
    /** order：哪一塊先算。不給就是早亮的先算，不會亮的不算 */
    run(field: Field, order = [...field.due.keys()].filter((c) => field.due[c] < Infinity).sort((a, b) => field.due[a] - field.due[b])) {
      const jobs: Job[] = [];
      for (let level = 0; level <= DEPTH; level++) {
        const step = Math.max(1, Math.floor(BATCH / 9 ** level));
        for (let i = 0; i < order.length; i += step) jobs.push({ field, task: { view: field.view, base: field.base, level, chunks: order.slice(i, i + step) } });
      }
      queue = [...jobs, ...queue];
      if (!hired) {
        hired = true;
        for (let i = 0; i < size; i++) idle.push(new Worker(new URL('./basin.worker.ts', import.meta.url), { type: 'module' }));
      }
      if (broken) return;
      const ready = idle;
      idle = [];
      ready.forEach(give);
    },
    drop(field: Field) {
      queue = queue.filter((job) => job.field !== field);
    },
  };
}
export type Crew = ReturnType<typeof createCrew>;
