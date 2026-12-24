/** 音訊執行緒那一頭，只是把 Synth 接上去 */
import { Synth, type Message } from './synth';

// TypeScript 的 DOM 型別沒有 AudioWorkletGlobalScope
declare const sampleRate: number;
declare const registerProcessor: (name: string, ctor: unknown) => void;
declare const AudioWorkletProcessor: { new (): { readonly port: MessagePort } };

registerProcessor('pencil-organ', class extends AudioWorkletProcessor {
  private synth = new Synth(sampleRate);

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<Message>) => this.synth.handle(e.data);
  }

  process(_: unknown, [[out]]: Float32Array[][]): boolean {
    this.synth.render(out);
    return true;
  }
});
