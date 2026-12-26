/** 看節奏用的：SIM=1 npx vitest run src/lib/games/tanks */
import { it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { createBot, type BotKind } from './bots';
import { RULES, TICKS, type Teams } from './rules';
import { TankCore } from './TankCore';

/** 這麼久沒移動也沒開砲就算呆掉 */
const IDLE = 8 * TICKS;

it.each([['rule', 'rule', 2], ['rule', 'random', 2], ['random', 'random', 2], ['rule', 'rule', 4]] as [BotKind, BotKind, Teams][])('%s 對 %s，%i 隊', (home, away, teams) => {
  const games = 200;
  const wins: Record<string, number> = {};
  const reasons: Record<string, number> = {};
  const secs: number[] = [];
  let shots = 0;
  let bombed = 0;
  let aliveTicks = 0;
  let idleTicks = 0;
  const began = Date.now();
  for (let seed = 0; seed < games; seed++) {
    const core = new TankCore({ seed, teams });
    const s = core.getState();
    const bots = s.tanks.map((t) => createBot(t.team ? away : home, createRng(seed * 100 + t.id)));
    /** 每台最後一次移動或開砲的時間 */
    const last = s.tanks.map((t) => ({ spot: `${t.x},${t.y}`, tick: 0 }));
    while (!s.over) {
      for (const e of core.step(bots.map((b, i) => b.act(s, i))).info!.events) {
        if (e.type === 'fire') last[e.tank].tick = s.tick;
        if (e.type === 'fire') shots++;
        if (e.type === 'kill' && !e.by.length && !s.over) bombed++;
      }
      for (const t of s.tanks) {
        if (!t.alive) continue;
        const spot = `${t.x},${t.y}`;
        if (last[t.id].spot !== spot) last[t.id] = { spot, tick: s.tick };
        aliveTicks++;
        if (s.tick - last[t.id].tick >= IDLE) idleTicks++;
      }
    }
    wins[String(s.winner)] = (wins[String(s.winner)] ?? 0) + 1;
    reasons[s.reason!] = (reasons[s.reason!] ?? 0) + 1;
    secs.push(s.tick / TICKS);
  }
  secs.sort((a, b) => a - b);
  const q = (p: number) => secs[Math.floor(p * (games - 1))].toFixed(0);
  const pct = (n: number, of: number) => `${((n / of) * 100).toFixed(1)}%`;
  const share = (test: (sec: number) => boolean) => pct(secs.filter(test).length, games);
  console.log(home, away, teams, { wins, reasons, secs: `10% ${q(0.1)}｜中位 ${q(0.5)}｜90% ${q(0.9)}`, under30: share((x) => x < 30), over90: share((x) => x > RULES.fastAt / TICKS), over120: share((x) => x > RULES.bombAt / TICKS), at180: share((x) => x >= RULES.endAt / TICKS), idle: pct(idleTicks, aliveTicks), shots: shots / games, bombed: bombed / games, ms: (Date.now() - began) / games });
});
