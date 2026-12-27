// AI 自己估的局勢，換算成勝率準不準：node calibrate.mjs 模型.bin 局數 陣容A 陣容B 從第幾局（A 練過的、R 會打的、X 亂動的、- 空位）[規矩]
import { readFileSync } from 'node:fs';
import { createRng } from '@/lib/kit/rng';
import { createBot } from '@/lib/games/tanks/bots';
import { Brain, brainDriver } from '@/lib/games/tanks/brain';
import { HOUSE, type LawName } from '@/lib/games/tanks/rules';
import { TankCore } from '@/lib/games/tanks/TankCore';

const [, , file, count, a = 'AAAA', b = 'AAAA', from = '0', law = HOUSE] = process.argv;
const raw = readFileSync(file);
const brain = new Brain(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer);
const rows: [number, number][] = [];
for (let g = +from; g < +from + +count; g++) {
  const core = new TankCore({ seed: 5e6 + g, law: law as LawName });
  const s = core.getState();
  const mine = brainDriver(brain, createRng(g));
  const line = g % 2 ? [b, a] : [a, b];
  const drivers = s.tanks.map((t) => {
    const k = line[t.team][t.slot];
    if (k === '-') t.alive = false;
    return k === 'A' ? mine : createBot(k === 'X' ? 'random' : 'rule', createRng(g * 100 + t.id));
  });
  const lean: number[] = [];
  while (!s.over) {
    if (s.tick % 10 === 0) lean.push((brain.mood(s, 0) - brain.mood(s, 1)) / 2);
    core.step(drivers.map((d, i) => d.act(s, i)));
  }
  if (s.winner !== null) for (const x of lean) rows.push([x, 1 - s.winner]);
}
// 一個參數的邏輯迴歸：勝率 = 1 / (1 + e^(-k × 局勢差))
let k = 2;
for (let i = 0; i < 400; i++) k += 2 * rows.reduce((sum, [x, y]) => sum + (y - 1 / (1 + Math.exp(-k * x))) * x, 0) / rows.length;
console.log(`${law}：${a} 對 ${b}：k = ${k.toFixed(2)}，${rows.length} 筆`);
const bins = Array.from({ length: 10 }, () => [0, 0, 0]);
for (const [x, y] of rows) {
  const p = 1 / (1 + Math.exp(-k * x));
  const bin = bins[Math.min(9, Math.floor(p * 10))];
  bin[0]++; bin[1] += p; bin[2] += y;
}
console.log(bins.filter((x) => x[0]).map(([n, p, y]) => `說 ${Math.round((p / n) * 100)}% 實際 ${Math.round((y / n) * 100)}%（${n}）`).join('｜'));
