// 產生頁面下半部要用的數字，寫進 src/lib/games/tanks/results.json。在 repo 根目錄打包後執行：
//   npx esbuild ml-training/tank-rl/survey.ts --bundle --platform=node --format=esm --alias:@=$PWD/src --outfile=/tmp/survey.mjs
//   node /tmp/survey.mjs ages        看它長大：每個年紀對「會打的」、和自己打
//   node /tmp/survey.mjs laws        規矩由你訂：每套規矩下的 AI 自己打自己
//   node /tmp/survey.mjs mix         排陣容：105 種組合各 40 場，十幾分鐘，可以中斷再接
// 用的是 public/models/tanks/ 裡的模型，換模型就要重跑。
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { createRng } from '@/lib/kit/rng';
import { createBot } from '@/lib/games/tanks/bots';
import { Brain, brainDriver } from '@/lib/games/tanks/brain';
import { TICKS, toLocal, type LawName } from '@/lib/games/tanks/rules';
import { TankCore } from '@/lib/games/tanks/TankCore';

/** A：模型 a；B：模型 b；R 會打的；X 亂動的；- 空位 */
interface Job { key: string; a: string; b?: string; lines: [string, string]; law?: LawName; from: number; games: number }
/** 都從第一隊的角度算 */
interface Tally { n: number; win: number; lose: number; sec: number; base: number; time: number; ahead: number; home: number; seen: number; shots: number }

const OUT = 'src/lib/games/tanks/results.json';
const brains = new Map<string, Brain>();
function load(name: string) {
  if (!brains.has(name)) {
    const b = readFileSync(`public/models/tanks/${name}.bin`);
    brains.set(name, new Brain(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer));
  }
  return brains.get(name)!;
}

function run(job: Job): Tally {
  const r: Tally = { n: 0, win: 0, lose: 0, sec: 0, base: 0, time: 0, ahead: 0, home: 0, seen: 0, shots: 0 };
  for (let g = job.from; g < job.from + job.games; g++) {
    const core = new TankCore({ seed: 7e6 + g, law: job.law });
    const s = core.getState();
    // 一半的局換邊；誰站哪個位置每局重排
    const side = g % 2;
    const rng = createRng(g + 11);
    const lines = job.lines.map((l) => rng.shuffle([...l]));
    if (side) lines.reverse();
    const a = brainDriver(load(job.a), createRng(g * 31 + 99));
    const b = job.b ? brainDriver(load(job.b), createRng(g * 31 + 7)) : a;
    const drivers = s.tanks.map((t) => {
      const k = lines[t.team][t.slot];
      if (k === '-') t.alive = false;
      return k === 'A' ? a : k === 'B' ? b : createBot(k === 'X' ? 'random' : 'rule', createRng(g * 100 + t.id));
    });
    while (!s.over) {
      for (const e of core.step(drivers.map((d, i) => d.act(s, i))).info!.events) if (e.type === 'fire' && s.tanks[e.tank].team === side) r.shots++;
      // 每 5 秒看一次大家站在哪
      if (s.tick % (5 * TICKS) === 0)
        for (const t of s.tanks) if (t.alive) {
          const y = toLocal(2, t.team, t.x, t.y)[1];
          r.seen++;
          if (y < 10) r.ahead++;
          if (y >= 15) r.home++;
        }
    }
    r.n++;
    r.sec += s.tick / TICKS;
    if (s.winner === side) r.win++;
    else if (s.winner !== null) r.lose++;
    if (s.reason === 'base') r.base++;
    if (s.reason === 'time') r.time++;
  }
  return r;
}

if (!isMainThread) {
  parentPort!.on('message', (job: Job) => parentPort!.postMessage({ key: job.key, tally: run(job) }));
} else {
  const what = process.argv[2];
  const results = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
  const save = () => writeFileSync(OUT, `${JSON.stringify(results)}\n`);
  const sums = new Map<string, Tally>();
  const workers = Array.from({ length: Math.min(availableParallelism() - 1, 9) }, () => new Worker(fileURLToPath(import.meta.url)));

  /** 發工作；done 可以再塞新的工作進來 */
  const work = (queue: Job[], done: (key: string, sum: Tally) => Job | null) =>
    new Promise<void>((finish) => {
      let busy = 0;
      const next = (w: Worker) => {
        const job = queue.shift();
        if (job) {
          busy++;
          w.postMessage(job);
        } else if (!busy) finish();
      };
      for (const w of workers) {
        w.on('error', (e) => { throw e; });
        w.on('message', ({ key, tally }: { key: string; tally: Tally }) => {
          busy--;
          const sum = sums.get(key) ?? { ...tally, n: 0, win: 0, lose: 0, sec: 0, base: 0, time: 0, ahead: 0, home: 0, seen: 0, shots: 0 };
          for (const k of Object.keys(tally) as (keyof Tally)[]) sum[k] += tally[k];
          sums.set(key, sum);
          const more = done(key, sum);
          if (more) queue.push(more);
          next(w);
        });
        next(w);
      }
    });
  const split = (job: Omit<Job, 'from' | 'games'>, games: number): Job[] =>
    Array.from({ length: games / 20 }, (_, i) => ({ ...job, from: i * 20, games: 20 }));
  const round = (x: number, d = 0) => Math.round(x * 10 ** d) / 10 ** d;

  if (what === 'ages') {
    const ages: number[] = JSON.parse(process.argv[3]);
    const name = (m: number) => `age-${String(round(m * 100)).padStart(5, '0')}`;
    await work(ages.flatMap((m) => [
      ...split({ key: `${m} rule`, a: name(m), lines: ['AAAA', 'RRRR'] }, 200),
      ...split({ key: `${m} self`, a: name(m), lines: ['AAAA', 'AAAA'] }, 60),
    ]), () => null);
    results.ages = ages.map((m) => {
      const vs = sums.get(`${m} rule`)!;
      const self = sums.get(`${m} self`)!;
      return { m, win: round((vs.win / vs.n) * 100), sec: round(self.sec / self.n), base: round((self.base / self.n) * 100), ahead: round((self.ahead / self.seen) * 100), home: round((self.home / self.seen) * 100) };
    });
    console.table(results.ages);
  } else if (what === 'laws') {
    const laws: LawName[] = ['now', 'thick', 'gate', 'hunt'];
    await work(laws.flatMap((law) => [
      ...split({ key: law, a: law === 'now' ? 'brain' : law, lines: ['AAAA', 'AAAA'], law }, 200),
      ...split({ key: `${law} rule`, a: law === 'now' ? 'brain' : law, lines: ['AAAA', 'RRRR'], law }, 200),
      // 沒改規矩時練的 AI，搬到新規矩裡，打得過在新規矩裡練的嗎
      ...(law === 'now' ? [] : split({ key: `${law} old`, a: 'brain', b: law, lines: ['AAAA', 'BBBB'], law }, 200)),
    ]), () => null);
    results.laws = Object.fromEntries(laws.map((law) => {
      const t = sums.get(law)!;
      const vs = sums.get(`${law} rule`)!;
      const old = sums.get(`${law} old`);
      return [law, { sec: round(t.sec / t.n), base: round((t.base / t.n) * 100), time: round((t.time / t.n) * 100), ahead: round((t.ahead / t.seen) * 100), home: round((t.home / t.seen) * 100), rule: round((vs.win / vs.n) * 100), old: old ? round((old.win / old.n) * 100) : null }];
    }));
    console.table(results.laws);
  } else if (what === 'mix') {
    results.mix ??= {};
    const teams: string[] = [];
    for (let a = 4; a >= 0; a--) for (let r = 4 - a; r >= 0; r--) if (a + r) teams.push('A'.repeat(a) + 'R'.repeat(r) + '-'.repeat(4 - a - r));
    const pairs = teams.flatMap((p, i) => teams.slice(i).map((q) => [p, q] as [string, string])).filter(([p, q]) => !results.mix[`${p}|${q}`]);
    console.log(`${teams.length} 種陣容，還有 ${pairs.length} 組`);
    let left = pairs.length;
    await work(pairs.map((lines) => ({ key: lines.join('|'), a: 'brain', lines, from: 0, games: 40 })), (key, t) => {
      results.mix[key] = [t.win, t.lose, t.n];
      if (--left % 20 === 0) {
        save();
        console.log(new Date().toLocaleTimeString(), '還有', left);
      }
      return null;
    });
  }
  save();
  process.exit();
}
