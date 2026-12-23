/**
 * 《推演》的排戲工：把今日戲碼與連本戲的庫存排好，寫進 src/lib/games/tactics/pool.ts。
 * 改了規則或 generator.ts 的條件就要重跑（十核心大約兩分鐘），再跑 npm run test 驗一遍。
 *
 *   npx esbuild scripts/tactics-pool.ts --bundle --format=esm --platform=node \
 *     --alias:@=./src --outfile=node_modules/.cache/tactics-pool.mjs && node node_modules/.cache/tactics-pool.mjs
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { TOUR, WEEK, make, pack, type Made, type Spec } from '../src/lib/games/tactics/generator';
import { spice } from '../src/lib/games/tactics/solver';

const DAILY_EACH = 56;
const TOUR_EACH = 28;
/** 排出需要的兩倍再挑，挑解法少、場面熱鬧的 */
const EXTRA = 2;

type Job = { group: 'week' | 'tour'; index: number; seed: string; want: number };
type Row = { code: string; difficulty: number; score: number };

const row = (m: Made): Row => ({
  code: pack(m.scene),
  difficulty: m.difficulty,
  score: spice(m.analysis.solution!.result) / m.scene.actors.length - Math.min(m.analysis.ways, 6) * 0.35,
});

if (process.send) {
  process.on('message', ({ group, index, seed, want }: Job) => {
    const spec: Spec = (group === 'week' ? WEEK : TOUR)[index];
    process.send!(make(seed, spec, want, 5_000_000).map(row));
  });
} else {
  const CHUNK = 8;
  const jobs: Job[] = [];
  for (const [group, specs, each] of [['week', WEEK, DAILY_EACH], ['tour', TOUR, TOUR_EACH]] as const) {
    specs.forEach((_, index) => {
      for (let n = 0; n * CHUNK < each * EXTRA; n++) jobs.push({ group, index, seed: `${group}${index}#${n}`, want: CHUNK });
    });
  }
  const found = new Map<string, Row[]>();
  const order = [...jobs];
  await Promise.all(
    Array.from({ length: Math.max(2, cpus().length - 2) }, async () => {
      const worker = fork(process.argv[1]);
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const rows = await new Promise<Row[]>((done) => {
          worker.once('message', done as never);
          worker.send(job!);
        });
        found.set(job.seed, rows);
        process.stdout.write('.');
      }
      worker.kill();
    }),
  );
  console.log();

  const used = new Set<string>();
  const pick = (group: Job['group'], index: number, each: number): string[] => {
    const rows = order.filter((j) => j.group === group && j.index === index).flatMap((j) => found.get(j.seed)!);
    const best = rows.filter((r) => !used.has(r.code) && used.add(r.code)).sort((a, b) => b.score - a.score).slice(0, each);
    const d = best.map((r) => r.difficulty).sort((a, b) => a - b);
    console.log(group, index, `${best.length}/${rows.length} 齣，難度 ${d[0]?.toFixed(1)}～${d[d.length - 1]?.toFixed(1)}，中位 ${d[d.length >> 1]?.toFixed(1)}`);
    if (best.length < each) throw new Error('不夠，把 limit 或 EXTRA 調大');
    // 連本戲由淺入深；今日戲碼保持亂序，不然每年年底都特別難
    return (group === 'tour' ? best.sort((a, b) => a.difficulty - b.difficulty) : best.sort((a, b) => (a.code < b.code ? -1 : 1))).map((r) => r.code);
  };
  const list = (rows: string[][]) => rows.map((r) => `  '${r.join(' ')}',`).join('\n');
  writeFileSync(
    'src/lib/games/tactics/pool.ts',
    `/** 由 scripts/tactics-pool.ts 產生，不要手改。格式見 generator.ts 的 pack()。每一齣都由測試重新求解過 */\n` +
      `export const DAILY: readonly string[] = [\n${list(WEEK.map((_, i) => pick('week', i, DAILY_EACH)))}\n];\n\n` +
      `export const TOUR_POOL: readonly string[] = [\n${list(TOUR.map((_, i) => pick('tour', i, TOUR_EACH)))}\n];\n`,
  );
  console.log('寫好了 src/lib/games/tactics/pool.ts');
}
