import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fakeContext } from '@/lib/digits/fakeCanvas';
import { suggest } from '@/lib/digits/hint';
import { BOARD, ink, look, wipe, type Stroke } from '@/lib/digits/ink';
import { createNet } from '@/lib/digits/net';
import { rank, shout as reallyShouts } from '@/lib/digits/words';
import { createRng } from '@/lib/kit/rng';
import { FOUR, ODDS, PATCH, shout, T, Turncoat } from './turncoat';

const DT = 1 / 60;

describe('黑板那間房：和真的模型說的一樣', () => {
  const bin = readFileSync('public/models/mnist/group1-shard1of1.bin');
  const net = createNet(JSON.parse(readFileSync('public/models/mnist/model.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
  const [board, scratch, small] = [fakeContext(BOARD), fakeContext(BOARD), fakeContext(28)];
  const ask = (strokes: Stroke[]) => {
    wipe(board);
    strokes.forEach((s) => ink(board, s));
    return net.run(look(board, small)!.pixels);
  };

  it.each([[4, FOUR], [9, [...FOUR, PATCH]]] as const)('寫好的那個它說 %i，喊的話一樣，每個數字的把握差不到 2%', (said, strokes) => {
    const odds = ask([...strokes]);
    expect(rank(odds)[0]).toBe(said);
    expect(reallyShouts(odds)).toBe(shout(said));
    const mine: Record<number, number> = ODDS[said];
    odds.forEach((p, n) => expect(Math.abs(p - (mine[n] ?? 0)), `${n}`).toBeLessThan(0.02));
  });

  it('補的那一筆就是提示替 9 想的，不是隨便畫的', () => {
    ask(FOUR);
    const job = suggest(net, board, scratch, small, 9);
    let step = job.next();
    while (!step.done) step = job.next();
    const [ax, ay, bx, by] = step.value!.stroke;
    expect(step.value!.flips).toBe(true);
    // 測試用的畫布和 Chrome 縮圖差一點點，頭尾會差幾個單位（整面黑板是 280）
    expect(Math.hypot(PATCH[0] - ax, PATCH[1] - ay)).toBeLessThan(3);
    expect(Math.hypot(PATCH.at(-2)! - bx, PATCH.at(-1)! - by)).toBeLessThan(12);
  });
});

describe('黑板那間房：改口', () => {
  it('不管演到哪，點一下就有人動手，不到一秒就換人說', () => {
    const rng = createRng(4);
    for (let n = 0; n < 300; n++) {
      const board = new Turncoat();
      for (let t = rng.range(0, 16); t > 0; t -= DT) board.step(DT);
      const { said, mover } = board;
      board.touch();
      // 沒人動手：這一下叫另一個動手。正在動手：這一下就是改口。剛改完手還沒收回去：換另一個來搶
      if (mover && mover !== said) expect(board.said).toBe(mover);
      else {
        expect(board.mover).toBe(said === 4 ? 9 : 4);
        let t = 0;
        while (board.said === said && t < 1) (board.step(DT), (t += DT));
        expect(t).toBeLessThan(T.out + T.work + 2 * DT);
      }
    }
  });

  it('一直點也不會卡住：每兩下換一次人', () => {
    const board = new Turncoat();
    const said: number[] = [];
    for (let i = 0; i < 12; i++) {
      board.touch();
      said.push(board.said);
      board.step(DT);
    }
    expect(said).toEqual([4, 9, 9, 4, 4, 9, 9, 4, 4, 9, 9, 4]);
  });

  it('沒人碰也自己輪流演，每一邊至少站得住三秒', () => {
    const board = new Turncoat();
    const flips: number[] = [];
    for (let t = 0; t < 60; t += DT) if (board.step(DT)) flips.push(t);
    expect(flips.length).toBeGreaterThan(9);
    for (let i = 1; i < flips.length; i++) expect(flips[i] - flips[i - 1]).toBeGreaterThan(3);
  });
});
