// 驗收：用網頁的規則、網頁原版的電腦考。在 repo 根目錄用 esbuild 打包後執行（打包方式見 README）：
//   node exam.mjs 模型.bin [局數] [對手 rule|random|另一個模型.bin]
// 地圖種子從 100 萬起跳，跟訓練用的地圖不同。一半的局 AI 在上面、一半在下面。
import { readFileSync } from 'node:fs';
import { createRng } from '@/lib/kit/rng';
import { createBot, type BotKind } from '@/lib/games/tanks/bots';
import { Brain, brainDriver } from '@/lib/games/tanks/brain';
import { bodyOf, TankCore, type BattleEvent } from '@/lib/games/tanks/TankCore';
import { TICKS } from '@/lib/games/tanks/rules';

const load = (path: string) => { const b = readFileSync(path); return new Brain(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
const [, , file, count = '200', rival = 'rule', mode = 'sample'] = process.argv;
const brain = load(file);
const other = rival.endsWith('.bin') ? load(rival) : null;
const secs: number[] = [];
const n = { win: 0, lose: 0, draw: 0, base: 0, left: 0, spread: 0, spreadN: 0, idle: 0, aliveTicks: 0, shots: 0, kills: 0, lost: 0, hits: 0, firstHit: 0, firstHitN: 0, ms: 0 };
for (let g = 0; g < Number(count); g++) {
  const core = new TankCore({ seed: 1_000_000 + g });
  const s = core.getState();
  const me = g % 2;
  const mine = brainDriver(brain, createRng(g), mode === 'greedy');
  const foe = other && brainDriver(other, createRng(g + 5e6), mode === 'greedy');
  const drivers = s.tanks.map((t) => (t.team === me ? mine : foe ?? createBot(rival as BotKind, createRng(g * 100 + t.id))));
  const last = s.tanks.map(() => ({ spot: -1, tick: 0 }));
  let hit = false;
  while (!s.over) {
    const began = performance.now();
    const act = drivers.map((d, i) => d.act(s, i));
    n.ms += performance.now() - began;
    for (const e of core.step(act).info!.events as BattleEvent[]) {
      if (e.type === 'fire' && s.tanks[e.tank].team === me) { n.shots++; last[e.tank].tick = s.tick; }
      if (e.type === 'kill' && !s.over) n[s.tanks[e.tank].team === me ? 'lost' : 'kills']++;
      if (e.type === 'base' && e.team !== me) {
        n.hits += e.by.length;
        if (!hit) { hit = true; n.firstHit += s.tick / TICKS; n.firstHitN++; }
      }
    }
    const team = s.tanks.filter((t) => t.alive && t.team === me);
    for (const t of team) {
      const spot = t.y * 100 + t.x;
      if (last[t.id].spot !== spot) last[t.id] = { spot, tick: s.tick };
      n.aliveTicks++;
      if (s.tick - last[t.id].tick > 5 * TICKS) n.idle++;
    }
    if (s.tick % 20 === 0 && team.length > 1) {
      const at = team.map(bodyOf);
      let sum = 0;
      for (const [x, y] of at) sum += Math.min(...at.filter(([a, b]) => a !== x || b !== y).map(([a, b]) => Math.abs(a - x) + Math.abs(b - y)));
      n.spread += sum / at.length;
      n.spreadN++;
    }
  }
  n[s.winner === null ? 'draw' : s.winner === me ? 'win' : 'lose']++;
  if (s.winner === me && s.reason === 'base') n.base++;
  n.left += s.tanks.filter((t) => t.alive && t.team === me).length;
  secs.push(s.tick / TICKS);
}
secs.sort((a, b) => a - b);
const games = secs.length;
const q = (p: number) => Math.round(secs[Math.floor(p * (games - 1))]);
console.log(`${file} 對 ${rival}：贏 ${n.win}、輸 ${n.lose}、平 ${n.draw}（${((n.win / games) * 100).toFixed(1)}%）`);
console.log(`  秒數 10/50/90%：${q(0.1)}/${q(0.5)}/${q(0.9)}｜贏的局爆堡 ${Math.round((n.base / Math.max(n.win, 1)) * 100)}%｜第一次打中主堡平均 ${(n.firstHit / Math.max(n.firstHitN, 1)).toFixed(0)} 秒`);
console.log(`  每局打掉 ${(n.kills / games).toFixed(1)} 台、損失 ${(n.lost / games).toFixed(1)} 台｜隊友最近距離平均 ${(n.spread / n.spreadN).toFixed(1)} 格｜停 5 秒以上 ${((n.idle / n.aliveTicks) * 100).toFixed(1)}%｜每次決定 ${(n.ms / (secs.reduce((a, b) => a + b) * TICKS / 2)).toFixed(1)} 毫秒`);
