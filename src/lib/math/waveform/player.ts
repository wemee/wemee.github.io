/**
 * 把 Synth 接到喇叭。解鎖、靜音、音量都用全站共用的 sound（@/lib/kit）。
 * 還沒解鎖之前按的鍵會記著：手機要到手指離開才准出聲，第一下不能是啞的。
 */
import { sound } from '@/lib/kit';
import { TABLE, Synth, type Message } from './synth';
import workletUrl from './synth.worklet.ts?worker&url';

/** 一個音的音量。kit 後面還有限幅器，八個音一起按也不會破 */
const LEVEL = 0.42;
/** 解鎖之前就放開的那一下，補響多久 */
const TAP = 320;

export function createPlayer() {
  let send: ((m: Message) => void) | null = null;
  let booting = false;
  let table: Float32Array = new Float32Array(TABLE);
  const held = new Map<number, number>();
  const missed = new Map<number, number>();

  const start = (id: number, freq: number) => send?.({ type: 'on', id, freq, gain: LEVEL * (262 / freq) ** 0.35 });

  async function boot(): Promise<void> {
    const { ctx, out } = sound;
    if (booting || !ctx || !out) return;
    booting = true;
    const dry = ctx.createGain();
    dry.connect(out);
    // 一點點房間的回音，乾巴巴的波聽久了耳朵會累
    const room = ctx.createConvolver();
    room.buffer = echo(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.16;
    dry.connect(room).connect(wet).connect(out);

    if (ctx.audioWorklet) {
      await ctx.audioWorklet.addModule(workletUrl);
      const node = new AudioWorkletNode(ctx, 'pencil-organ', { numberOfInputs: 0, outputChannelCount: [1] });
      node.connect(dry);
      send = (m) => node.port.postMessage(m);
    } else {
      // 用手機連區網的 dev server（http）時沒有 AudioWorklet，退回舊的做法才聽得到
      const synth = new Synth(ctx.sampleRate);
      const node = ctx.createScriptProcessor(1024, 0, 1);
      node.onaudioprocess = (e) => synth.render(e.outputBuffer.getChannelData(0));
      node.connect(dry);
      send = (m) => synth.handle(m);
    }
    send({ type: 'table', table });
    for (const [id, freq] of missed) {
      start(id, freq);
      if (!held.has(id)) setTimeout(() => held.has(id) || send?.({ type: 'off', id }), TAP);
    }
    missed.clear();
    held.forEach((freq, id) => start(id, freq));
  }
  // kit 的解鎖掛在同樣這幾個事件上，而且先掛，所以輪到這裡時 ctx 已經有了
  const wake = () => void boot().catch((e) => console.error('音訊起不來', e));
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) window.addEventListener(type, wake, { capture: true, passive: true });
  // 先抓進快取，第一下才不用等下載
  fetch(workletUrl).catch(() => {});

  return {
    /** 換一張波表；高度已經乘好響度 */
    table(next: Float32Array): void {
      table = next;
      send?.({ type: 'table', table });
    },
    on(id: number, freq: number): void {
      held.set(id, freq);
      if (send) start(id, freq);
      else {
        // 只補最後一下，不要一解鎖就把剛剛亂按的全部倒出來
        missed.clear();
        missed.set(id, freq);
      }
    },
    off(id: number): void {
      held.delete(id);
      send?.({ type: 'off', id });
    },
    get ready() {
      return !!send;
    },
  };
}
export type Player = ReturnType<typeof createPlayer>;

/** 小房間：一段越來越小聲、也越來越悶的雜訊 */
function echo(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.round(ctx.sampleRate * 0.9);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      low += (Math.random() * 2 - 1 - low) * (0.5 - 0.42 * t);
      data[i] = low * (1 - t) ** 3 * Math.min(i / 400, 1);
    }
  }
  return buffer;
}
