// 在 repo 根目錄用 esbuild 打包後執行（見 README）：
// 最後都可以再加一個規則名稱（first、thick、gate、hunt）
//   node record.mjs maps 張數 檔案     用網頁的產生器做地圖
//   node record.mjs games 局數 檔案    用網頁的規則打，把每一拍記下來給 parity.py 核對
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createRng } from '@/lib/kit/rng';
import { createBot } from '@/lib/games/tanks/bots';
import { look, W } from '@/lib/games/tanks/eyes';
import { makeMap } from '@/lib/games/tanks/map';
import { bodyOf, canSee, TankCore } from '@/lib/games/tanks/TankCore';
import { Cell, LAWS, N, type LawName } from '@/lib/games/tanks/rules';

const [, , what, count, file, law = 'first'] = process.argv as [string, string, string, string, string, LawName?];
const cell = (x: number, y: number) => (y + 1) * W + x + 1;
const padded = (cells: number[]) => {
  const out = new Array<number>(W * W).fill(Cell.Steel);
  cells.forEach((c, i) => { out[cell(i % N, Math.floor(i / N))] = c; });
  return out;
};

if (what === 'maps') {
  const out = Buffer.alloc(Number(count) * W * W);
  for (let i = 0; i < Number(count); i++) out.set(padded(makeMap(createRng(`map-${i}`), 2, LAWS[law].gate)), i * W * W);
  writeFileSync(file, gzipSync(out));
} else {
  const games = [];
  for (let g = 0; g < Number(count); g++) {
    const core = new TankCore({ seed: g, law });
    const s = core.getState();
    // 輪流：會打的對打、會打的對亂動的、全部亂動、只逛街不開砲（會撐到轟炸與時間到）
    const kind = g % 4;
    const bots = s.tanks.map((t) => createBot(kind > 1 || (kind === 1 && t.team) ? 'random' : 'rule', createRng(g * 100 + t.id)));
    const map = padded(s.cells);
    const beats = [];
    const looks = [];
    while (!s.over) {
      const act = bots.map((b, i) => (kind === 3 && s.tick < 3500 ? b.act(s, i) & ~1 : b.act(s, i)));
      const events = core.step(act).info!.events as { type: string; x: number; y: number }[];
      const warn = events.find((e) => e.type === 'warn');
      beats.push({
        act, bomb: warn ? cell(warn.x, warn.y) : 0, hp: s.teams.map((t) => t.hp),
        tanks: s.tanks.map((t) => [Number(t.alive), cell(t.x, t.y), cell(t.fx, t.fy), cell(...bodyOf(t)), t.dir, t.move, t.turn, t.reload, t.reveal, Number(canSee(s, 1 - t.team, t))]),
        shells: s.shells.map((b) => (b.owner * 1000 + cell(b.x, b.y)) * 4 + b.dir).sort((a, b) => a - b),
        wall: s.cells.reduce((a, c, i) => (a + (c * 7 + s.hp[i]) * (i + 1)) % 1000003, 0),
      });
      if (!s.over && s.tick % 2 === 0 && s.tick % 46 === g % 23 * 2) {
        for (const team of [0, 1]) {
          const v = look(s, team);
          const spots = [...v.board.entries()].filter(([, x]) => x).map(([i, x]) => [i, +x.toFixed(5)]);
          looks.push({ tick: s.tick, team, spots, tanks: v.tanks.map((t) => [...t].map((x) => +x.toFixed(5))) });
        }
      }
    }
    games.push({ map, beats, looks, winner: s.winner, reason: s.reason });
  }
  writeFileSync(file, JSON.stringify(games));
  const reasons = games.reduce<Record<string, number>>((a, g) => ({ ...a, [g.reason!]: (a[g.reason!] ?? 0) + 1 }), {});
  console.log('局數', games.length, '拍數', games.reduce((a, g) => a + g.beats.length, 0), '結束原因', reasons);
}
