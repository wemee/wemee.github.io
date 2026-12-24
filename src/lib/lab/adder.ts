/**
 * 第 08 課那隻只會加法的小模型：n_embd=32、4 個頭、2 層，49,368 個參數。
 * 權重由 notebooks/train_llm_live.py 訓練（10×10 的加法全對），DPO 就在瀏覽器裡跑。
 */
import { CORPUS } from './corpus';
import { adamw, backward, draw, forward, fromParams, session, unpack, type GPT, type Shape } from './minigpt';

export const PAIRS = Array.from({ length: 100 }, (_, i) => [Math.floor(i / 10), i % 10] as const);
const prompt = (a: number, b: number) => `問：${a}加${b}等於 答：`;
/** notebook 的詞表：詩加上這 100 題用到的字 */
const CHARS = [...new Set(CORPUS + PAIRS.map(([a, b]) => `${prompt(a, b)}${a + b}。\n`).join(''))].sort();
const encode = (s: string) => [...s].map((c) => CHARS.indexOf(c));
export const ADDER: Shape = { vocab: CHARS.length, embd: 32, head: 4, layer: 2, block: 48 };

let loaded: Promise<GPT> | undefined;
export function loadAdder(): Promise<GPT> {
  loaded ??= fetch('/lab/data/adder.bin').then(async (r) => {
    if (!r.ok) throw new Error(`adder.bin 載入失敗：${r.status}`);
    return unpack(ADDER, await r.arrayBuffer());
  });
  loaded.catch(() => (loaded = undefined));
  return loaded;
}

/** 問它一題，每次都選分數最高的字，寫到句號為止 */
export function answer(gpt: GPT, a: number, b: number): string {
  const run = session(gpt);
  let logits!: Float32Array;
  for (const id of encode(prompt(a, b))) logits = run.feed(id);
  let said = '';
  while (said.length < 3) {
    const id = draw(softTop(logits), 0);
    if (CHARS[id] === '。') break;
    said += CHARS[id];
    logits = run.feed(id);
  }
  return said;
}
/** 只留第一名 */
const softTop = (logits: Float32Array) => {
  const one = new Float32Array(logits.length);
  one[logits.indexOf(Math.max(...logits))] = 1;
  return one;
};

/** 對某個回答的對數機率，順便留著中間值等一下反向 */
function logProb(gpt: GPT, ask: string, reply: string) {
  const ids = encode(ask + reply);
  const tape = forward(gpt, ids.slice(0, -1));
  const V = gpt.vocab;
  const d = new Float32Array(tape.logits.length); // 對數機率對每個分數的微分
  let sum = 0;
  // 題目那一段，好壞兩個回答一模一樣，相減會消掉，不用算
  for (let t = [...ask].length - 1; t < ids.length - 1; t++) {
    const row = tape.logits.subarray(t * V, t * V + V);
    const top = Math.max(...row);
    let z = 0;
    for (let v = 0; v < V; v++) z += Math.exp(row[v] - top);
    for (let v = 0; v < V; v++) d[t * V + v] = -Math.exp(row[v] - top) / z;
    d[t * V + ids[t + 1]] += 1;
    sum += row[ids[t + 1]] - top - Math.log(z);
  }
  return { sum, tape, d };
}

export interface Pref {
  a: number;
  b: number;
  chosen: string;
  rejected: string;
}

export interface Dpo {
  policy: GPT;
  /** 走完幾步了 */
  steps: number;
  /** 上一步走之前，每一題「好的」比「壞的」多了多少對數機率，8 題平均 */
  margin: number;
  loss: number;
  /** 算一題。8 題算完就更新一次參數，回傳 true。切這麼細，是因為瀏覽器一格畫面只有十幾毫秒 */
  nudge(): boolean;
}

/** notebook 的 DPO 迴圈：ref 是凍結的參考模型，policy 從它複製出來再改 */
export function dpo(ref: GPT, prefs: Pref[], beta: number, lr = 1e-4): Dpo {
  const policy = fromParams(ref, ref.params.slice());
  const update = adamw(policy.params, lr);
  const before = prefs.map(({ a, b, chosen, rejected }) => logProb(ref, prompt(a, b), `${chosen}。`).sum - logProb(ref, prompt(a, b), `${rejected}。`).sum);
  const n = prefs.length;
  let grads = new Float32Array(policy.params.length);
  let i = 0;
  let loss = 0;
  let margin = 0;
  const run: Dpo = {
    policy,
    steps: 0,
    margin: before.reduce((s, v) => s + v / n, 0),
    loss: Math.LN2,
    nudge() {
      const { a, b, chosen, rejected } = prefs[i];
      const c = logProb(policy, prompt(a, b), `${chosen}。`);
      const r = logProb(policy, prompt(a, b), `${rejected}。`);
      const logits = beta * (c.sum - r.sum - before[i]);
      loss += Math.log1p(Math.exp(-logits)) / n;
      margin += (c.sum - r.sum) / n;
      const pull = beta / (1 + Math.exp(logits)) / n;
      backward(policy, c.tape, c.d.map((v) => -v * pull), grads);
      backward(policy, r.tape, r.d.map((v) => v * pull), grads);
      if (++i < n) return false;
      update(grads);
      Object.assign(run, { steps: run.steps + 1, loss, margin });
      grads = new Float32Array(grads.length);
      i = loss = margin = 0;
      return true;
    },
  };
  return run;
}
