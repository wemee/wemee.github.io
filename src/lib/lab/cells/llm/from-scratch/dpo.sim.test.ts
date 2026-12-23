/** 真的把 DPO 跑完 60 步，查課文和格子說的數字。平常不跑：npm run test:sim */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ADDER } from '@/lib/lab/adder';
import { unpack } from '@/lib/lab/minigpt';
import { chew, newJob, verdict, type Exam } from './08-dpo';

const b = readFileSync('public/lab/data/adder.bin');
const gpt = unpack(ADDER, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
const after = (order: string, beta: number): Exam => {
  const job = newJob(gpt, order, beta);
  while (job.exams.length < 13) chew(job);
  expect(job.exams[0].others).toBe(92);
  return job.exams[12];
};

it('說正確的比較好：loss 掉了，評過的 8 題反而錯 3 題，沒評過的壞 7 題', () => {
  const exam = after('right, wrong', 0.1);
  expect([exam.obeyed, exam.others]).toEqual([5, 85]);
  expect(exam.loss).toBeLessThan(0.45);
  expect(verdict('right, wrong', 0.1, 60, exam)).toBe('你說 9 比 12 好，沒說 9 比 8 好。');
});
it('說錯的比較好：只改口 1 題，沒評過的壞 32 題', () => {
  const exam = after('wrong, right', 0.1);
  expect([exam.obeyed, exam.others]).toEqual([1, 60]);
});
it('beta 調到 2：兩邊都一題沒動', () => {
  expect([after('right, wrong', 2), after('wrong, right', 2)].map((e) => [e.obeyed, e.others])).toEqual([[8, 92], [0, 92]]);
});
