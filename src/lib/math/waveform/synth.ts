/**
 * 發聲的核心：一張波表（紙上那一圈）用不同的速度繞，速度就是音高。
 * 純計算、不碰 Web Audio，所以音訊執行緒和測試用的是同一份。
 *
 * 為什麼不用 OscillatorNode.setPeriodicWave：換波的那一格會斷開，邊拉鉛筆邊聽就是一串爆音。
 * 這裡換波表是新舊交叉淡化，音也是慢慢進、慢慢出。
 */
export const TABLE = 2048;
/** 換波表要花的秒數 */
const FADE = 0.025;
const ATTACK = 0.007;
const RELEASE = 0.07;
/** 按住之後會退到這麼大聲，剛敲下去才有「叮」的感覺 */
const HOLD = 0.72;
/** 抖音：很淡，讓 16 個泛音黏成一個聲音，不像電話撥號音 */
const VIBRATO = { hz: 5.2, depth: 0.0022, after: 0.35 };

interface Voice {
  id: number;
  freq: number;
  gain: number;
  pos: number;
  age: number;
  level: number;
  attack: number;
  held: boolean;
}

export type Message =
  | { type: 'table'; table: Float32Array }
  | { type: 'on'; id: number; freq: number; gain: number }
  | { type: 'off'; id: number }
  | { type: 'quiet' };

export class Synth {
  private from = new Float32Array(TABLE);
  private to = new Float32Array(TABLE);
  private k = 1;
  private voices: Voice[] = [];
  private time = 0;

  constructor(private readonly rate: number) {}

  handle(m: Message): void {
    if (m.type === 'table') this.wave(m.table);
    else if (m.type === 'on') this.on(m.id, m.freq, m.gain);
    else if (m.type === 'off') this.voices.forEach((v) => v.id === m.id && (v.held = false));
    else this.voices.forEach((v) => (v.held = false));
  }

  private wave(table: Float32Array): void {
    // 還沒換完又來一張：先把現在聽到的混合結果定下來，從那裡接著走
    for (let i = 0; i < TABLE; i++) this.from[i] += (this.to[i] - this.from[i]) * this.k;
    this.to = table;
    this.k = 0;
  }

  private on(id: number, freq: number, gain: number): void {
    const old = this.voices.find((v) => v.id === id);
    // 同一個鍵再按一次：從現在的音量接著推上去，不從 0 開始才不會斷一下
    if (old) Object.assign(old, { freq, gain, held: true, attack: old.level, age: 0 });
    else this.voices.push({ id, freq, gain, pos: 0, age: 0, level: 0, attack: 0, held: true });
  }

  get count(): number {
    return this.voices.length;
  }

  render(out: Float32Array): void {
    out.fill(0);
    const { rate, from, to } = this;
    const n = out.length;
    const dk = 1 / (FADE * rate);
    const fall = Math.exp(-1 / (RELEASE * rate));
    const settle = 1 - Math.exp(-1 / (0.22 * rate));
    const wobble = Math.sin(2 * Math.PI * VIBRATO.hz * (this.time / rate));
    for (const v of this.voices) {
      const depth = VIBRATO.depth * Math.min(Math.max(v.age / rate - VIBRATO.after, 0) * 3, 1);
      const step = ((v.freq * TABLE) / rate) * (1 + depth * wobble);
      const up = 1 / (ATTACK * rate);
      let k = this.k;
      for (let i = 0; i < n; i++) {
        if (!v.held) v.level *= fall;
        else if (v.attack < 1) v.level = v.attack = Math.min(v.attack + up, 1);
        else v.level += (HOLD - v.level) * settle;
        const at = v.pos | 0;
        const f = v.pos - at;
        const next = at + 1 === TABLE ? 0 : at + 1;
        const a = from[at] + (from[next] - from[at]) * f;
        const b = to[at] + (to[next] - to[at]) * f;
        out[i] += (a + (b - a) * k) * v.level * v.gain;
        if (k < 1) k = Math.min(k + dk, 1);
        v.pos += step;
        if (v.pos >= TABLE) v.pos -= TABLE;
      }
      v.age += n;
    }
    this.k = Math.min(this.k + dk * n, 1);
    this.time += n;
    if (this.voices.some((v) => !v.held && v.level < 1e-4)) this.voices = this.voices.filter((v) => v.held || v.level >= 1e-4);
  }
}
