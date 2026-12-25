/**
 * 用網頁正在用的那份規則產生標準答案，給 parity.py 逐步比對。
 *   node parity.mjs <輸出資料夾>
 * 按鍵一半亂按、一半由看得很遠的張太太操作（不然走不深，深處的規則就沒比到）。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const out = process.argv[2];
if (!out) throw new Error('用法：node parity.mjs <輸出資料夾>');
mkdirSync(out, { recursive: true });
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const bundle = join(out, 'rules.mjs');
const from = (file) => `export * from ${JSON.stringify(join(root, 'src/lib', file))};`;
await build({
  stdin: { contents: ['games/stairs/building.ts', 'games/stairs/StairwellCore.ts', 'games/stairs/neighbor.ts', 'kit/rng.ts'].map(from).join('\n'), resolveDir: root },
  bundle: true,
  format: 'esm',
  platform: 'node',
  alias: { '@': join(root, 'src') },
  outfile: bundle,
  logLevel: 'error',
});
const { StairwellCore, Neighbor, createBuilding, createRng } = await import(pathToFileURL(bundle).href);

const GAMES = 240;
const STEPS = 60 * 180;
const KINDS = ['step', 'bed', 'box', 'cactus', 'treadmill', 'lift'];
const code = (board) => (board ? board.row * 2 + board.index : -1);

// 樓梯與跺腳
const seeds = Array.from({ length: GAMES }, (_, i) => 10000 + i * 373);
const buildings = seeds.map((seed) => {
  const building = createBuilding(seed);
  const rows = Array.from({ length: 440 }, (_, n) => building.row(n).map((b, index) => (Object.assign(b, { index }), [KINDS.indexOf(b.kind), b.x, b.width, b.dir])));
  const stomps = Array.from({ length: 48 }, (_, n) => (({ at, depth, hold }) => [at, depth, hold])(building.stomp(n)));
  return { rows, stomps, building };
});
writeFileSync(join(out, 'buildings.json'), JSON.stringify({ seeds, buildings: buildings.map(({ rows, stomps }) => ({ rows, stomps })) }));

// 每一步：按鍵，以及走完之後的狀態
const FIELDS = 14;
const log = new Float64Array(GAMES * STEPS * FIELDS);
const lengths = [];
buildings.forEach(({ building }, g) => {
  const core = new StairwellCore(building);
  const rng = createRng(g + 1);
  // 三分之一亂按；其他由張太太走，有的偶爾手滑，才會受傷、彈起來、被壓穿
  const slip = [1, 0, 0.12][g % 3];
  const neighbor = new Neighbor(core, { reaction: 0, aim: 0, foresight: 3, careless: 0 });
  let dir = 0;
  let slipping = false;
  let s = 0;
  for (; s < STEPS && !core.you.dead; s++) {
    const wise = neighbor.next();
    if (s % 12 === 0) {
      slipping = rng.chance(slip);
      dir = rng.int(-1, 1);
    }
    const key = slipping ? dir : wise;
    core.step(key);
    const r = core.you;
    log.set([key, r.x, r.y, r.vx, r.vy, r.hp, r.safe, r.box, code(r.on), code(r.last), r.deepest, r.nearest === Infinity ? 1e9 : r.nearest, core.cam, r.dead ? 1 : 0], (g * STEPS + s) * FIELDS);
  }
  lengths.push(s);
});
writeFileSync(join(out, 'log.bin'), Buffer.from(log.buffer));
writeFileSync(join(out, 'meta.json'), JSON.stringify({ games: GAMES, steps: STEPS, fields: FIELDS, lengths }));
const total = lengths.reduce((a, b) => a + b, 0);
console.log(`${GAMES} 局，共 ${total} 步，撐滿 3 分鐘 ${lengths.filter((n) => n === STEPS).length} 局`);
