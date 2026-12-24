/** 「補這裡」真的有用嗎：十個數字、三種大小（一個往左歪、一個斜、一個往右歪），照著補最多三筆，看它改不改口 */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fakeContext } from './fakeCanvas';
import { HAND, write } from './fixtures/hand';
import { suggest } from './hint';
import { BOARD, ink, look, wipe } from './ink';
import { createNet } from './net';
import { rank } from './words';

const bin = readFileSync('public/models/mnist/group1-shard1of1.bin');
const net = createNet(JSON.parse(readFileSync('public/models/mnist/model.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
const board = fakeContext(BOARD);
const scratch = fakeContext(BOARD);
const small = fakeContext(28);
const says = () => rank(net.run(look(board, small)!.pixels))[0];

test('照提示補：八成以上一筆就改口，沒有騙不過的', () => {
  const needed = [0, 0, 0, 0, 0]; // 第 k 格：補 k 筆才改口；0 是本來就認錯，4 是三筆還騙不過
  HAND.forEach((path, digit) => {
    for (const [size, turn, slant] of [[120, -0.15, 0], [175, 0, 0.15], [230, 0.1, 0]]) {
      wipe(board);
      write(path, size, turn, slant).forEach((s) => ink(board, s));
      let k = 0;
      while (k < 4 && says() === digit) {
        k++;
        const thinking = suggest(net, board, scratch, small, null);
        let step = thinking.next();
        while (!step.done) step = thinking.next();
        if (!step.value) k = 4;
        else if (k < 4) {
          ink(board, step.value.stroke);
          if (step.value.flips) expect(says()).toBe(step.value.to); // 說會改口就真的改口
        }
      }
      needed[k]++;
    }
  });
  console.log('本來就認錯／一筆／兩筆／三筆／騙不過', needed.join('／'));
  expect(needed[4]).toBe(0);
  expect(needed[1]).toBeGreaterThanOrEqual(24); // 30 個裡
});
