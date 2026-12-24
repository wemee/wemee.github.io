/** 標準答案都是真的跑 PyTorch 2.16（CPU）印出來的：torch.manual_seed(0) 之後建 MiniGPT，餵語料的前五個字 */
import { describe, expect, it } from 'vitest';
import { CORPUS, VOCAB } from './corpus';
import { adamw, backward, countParams, crossEntropy, erf, forward, initGPT, session } from './minigpt';

const ids = [...CORPUS].map((c) => VOCAB.indexOf(c));
const X = ids.slice(0, 5);
const Y = ids.slice(1, 6);
const shape = (layer: number) => ({ vocab: VOCAB.length, embd: 128, head: 4, layer, block: 64 });
const norm = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0));
const close = (got: number, want: number, rel = 0.002) => expect(Math.abs(got / want - 1), `${got} ≠ ${want}`).toBeLessThan(rel);
/** 五個字兩兩之間的 cos 相似度，平均 */
const alike = (h: Float32Array, C = 128) => {
  const T = h.length / C;
  const unit = Array.from({ length: T }, (_, t) => {
    const v = h.subarray(t * C, t * C + C);
    const n = norm(v);
    return v.map((a) => a / n);
  });
  let sum = 0;
  unit.forEach((a, i) => unit.forEach((b, j) => i !== j && a.forEach((v, c) => (sum += v * b[c]))));
  return sum / (T * (T - 1));
};

describe('minigpt 和 PyTorch 對得起來', () => {
  const gpt = initGPT(shape(3), 0);

  it('參數量和 notebook 印的一樣：687,560', () => {
    expect(countParams(shape(3))).toBe(687560);
  });

  it('erf', () => {
    for (const [x, want] of [[0, 0], [0.5, 0.5204999], [1, 0.8427008], [-2, -0.9953223]]) expect(erf(x)).toBeCloseTo(want, 6);
  });

  it('前向的分數與 loss', () => {
    const tape = forward(gpt, X);
    [-0.8541, -0.3424, -0.1308, -0.2621].forEach((v, i) => expect(tape.logits[4 * VOCAB.length + i]).toBeCloseTo(v, 3));
    expect(crossEntropy(tape, Y, VOCAB.length).loss).toBeCloseTo(5.67327, 4);
  });

  it('一個字一個字餵（KV cache）和整串一起算，結果一樣', () => {
    const tape = forward(gpt, X);
    const run = session(gpt);
    X.forEach((id, t) => {
      const out = run.feed(id);
      for (let v = 0; v < VOCAB.length; v += 7) expect(out[v]).toBeCloseTo(tape.logits[t * VOCAB.length + v], 4);
    });
  });

  it('反向：每一塊參數的梯度大小', () => {
    const tape = forward(gpt, X);
    const { grads, dHidden } = backward(gpt, tape, crossEntropy(tape, Y, VOCAB.length).dLogits);
    // 借同一把刀切梯度
    const g = { ...gpt, ...initGPT(shape(3), 0) };
    g.params.set(grads);
    close(norm(g.tok), 0.179062);
    close(norm(g.blocks[0].ln1.w), 0.0427146);
    close(norm(g.blocks[0].qkv.w), 0.805214);
    close(norm(g.blocks[0].proj.b), 0.181937);
    close(norm(g.blocks[1].ln2.b), 0.0323539);
    close(norm(g.blocks[1].up.w), 0.696192);
    close(norm(g.blocks[2].down.w), 1.28953);
    close(norm(g.lnf.w), 0.232513);
    close(norm(g.out.w), 5.04904);
    expect(g.blocks[0].qkv.w[3]).toBeCloseTo(-1.5891e-4, 6);
    [0.1791, 0.1733, 0.1673, 0.166].forEach((v, l) => close(norm(dHidden[l]), v, 0.004));
  });

  it('AdamW 走一步之後的 loss', () => {
    const own = initGPT(shape(3), 0);
    const tape = forward(own, X);
    adamw(own.params, 3e-4)(backward(own, tape, crossEntropy(tape, Y, VOCAB.length).dLogits).grads);
    expect(crossEntropy(forward(own, X), Y, VOCAB.length).loss).toBeCloseTo(5.132, 3);
  });

  it('拆掉殘差：五層以內，五個字變成同一個向量；連 LayerNorm 也拆，第一層收不到訊號', () => {
    const tall = initGPT(shape(12), 0);
    const look = (residual: boolean, norm_: boolean) => {
      const tape = forward(tall, X, { residual, norm: norm_ });
      const { dHidden } = backward(tall, tape, crossEntropy(tape, Y, VOCAB.length).dLogits);
      return { cos: tape.hidden.map((h) => alike(h)), g: dHidden.map(norm) };
    };
    const whole = look(true, true);
    [-0.033, -0.039, -0.01, 0.032].forEach((v, l) => expect(whole.cos[l]).toBeCloseTo(v, 2));
    expect(whole.cos[12]).toBeCloseTo(0.152, 2);
    close(whole.g[0], 0.1871, 0.01);
    const bare = look(false, true);
    [0.66, 0.912, 0.979, 0.995, 0.998].forEach((v, l) => expect(bare.cos[l + 1]).toBeCloseTo(v, 2));
    const nothing = look(false, false);
    close(nothing.g[12], 8.254, 0.02);
    close(nothing.g[6], 1.937e-7, 0.05);
    expect(Math.log10(nothing.g[0])).toBeCloseTo(Math.log10(2.88e-15), 0);
  });
});
