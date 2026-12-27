// 用網頁的規則玩一批局，把每一步記下來給 parity.py 對。
import { writeFileSync } from 'node:fs';
import { createRng } from '@/lib/kit/rng';
import { Board, xOf, yOf, neighbor, type Dir } from '@/lib/games/snake/board';
import { Pilot } from '@/lib/games/snake/pilot';
import { LidarExtractor } from '@/lib/games/SnakeAI';

const games = [];
for (let g = 0; g < 400; g++) {
  const rng = createRng(`parity-${g}`);
  const board = new Board(rng);
  const pilot = g < 40 ? new Pilot(rng) : null; // 前 40 局一路填滿，後面的亂走到死
  const eyes = new LidarExtractor();
  const first = board.food;
  const steps = [];
  while (!board.dead && !board.full && steps.length < 3000) {
    const seen = eyes.extract({
      snake: board.body().map((c) => [xOf(c), yOf(c)] as [number, number]),
      food: [xOf(board.food), yOf(board.food)], direction: board.dir, gridWidth: 10, gridHeight: 10,
    });
    const far = (d: Dir) => { const n = neighbor(board.head, d); return Math.abs(xOf(n) - xOf(board.food)) + Math.abs(yOf(n) - yOf(board.food)); };
    const safe = ([0, 1, 2, 3] as Dir[]).filter((d) => !board.deadly(board.resolve(d))).sort((a, b) => far(a) - far(b));
    const want = pilot ? pilot.next(board) : safe.length && rng.chance(0.97) ? (rng.chance(0.8) ? safe[0] : rng.pick(safe)) : (rng.int(0, 3) as Dir);
    const length = board.length;
    board.step(want);
    steps.push([want, board.food, board.dead ? 1 : 0, board.length > length ? 1 : 0, board.full ? 1 : 0, ...seen.map((v) => +v.toFixed(6))]);
  }
  games.push({ first, steps, body: board.body() });
}
writeFileSync(process.argv[2], JSON.stringify(games));
console.log('局數', games.length, '步數', games.reduce((a, g) => a + g.steps.length, 0), '填滿', games.filter((g) => g.body.length === 100).length);
