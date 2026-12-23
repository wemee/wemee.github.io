import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSound, envelope, hz, mountMuteButton } from './sound';

/** 記錄排程的假 AudioContext；真正的聲音在瀏覽器裡驗 */
class Param {
  value = 0;
  events: [string, number, number][] = [];
  setValueAtTime = (v: number, t: number) => this.log('set', v, t);
  linearRampToValueAtTime = (v: number, t: number) => this.log('linear', v, t);
  exponentialRampToValueAtTime = (v: number, t: number) => this.log('exp', v, t);
  setTargetAtTime = (v: number, t: number) => this.log('target', v, t);
  cancelScheduledValues = () => (this.events = []);
  private log(kind: string, v: number, t: number) {
    if (!Number.isFinite(v) || !Number.isFinite(t)) throw new TypeError('non-finite');
    if (kind === 'exp' && v <= 0) throw new RangeError('exponential 不能到 0');
    this.events.push([kind, v, t]);
    return this;
  }
}
class Node {
  connect<T>(next: T): T {
    return next;
  }
  disconnect() {}
}
class Source extends Node {
  startedAt = -1;
  stoppedAt = Infinity;
  onended: (() => void) | null = null;
  start(t: number) {
    this.startedAt = t;
  }
  stop(t: number) {
    this.stoppedAt = t;
  }
}
let audio: FakeAudio;
let created = 0;
class FakeAudio {
  currentTime = 0;
  sampleRate = 8000;
  state = 'suspended';
  destination = new Node();
  sources: (Source & { frequency?: Param })[] = [];
  gains: { gain: Param }[] = [];
  constructor() {
    created++;
    audio = this;
  }
  resume = async () => void (this.state = 'running');
  suspend = async () => void (this.state = 'suspended');
  createGain() {
    const node = Object.assign(new Node(), { gain: new Param() });
    this.gains.push(node);
    return node;
  }
  createDynamicsCompressor = () =>
    Object.assign(new Node(), { threshold: new Param(), ratio: new Param(), attack: new Param(), release: new Param() });
  createBiquadFilter = () => Object.assign(new Node(), { type: '', Q: new Param(), frequency: new Param() });
  createStereoPanner = () => Object.assign(new Node(), { pan: new Param() });
  createBuffer = (_: number, length: number) => {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  };
  createOscillator() {
    const node = Object.assign(new Source(), { type: '', frequency: new Param() });
    this.sources.push(node);
    return node;
  }
  createBufferSource() {
    const node = Object.assign(new Source(), { buffer: null, loop: false, playbackRate: new Param() });
    this.sources.push(node);
    return node;
  }
}

const touch = async () => {
  window.dispatchEvent(new Event('pointerup'));
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  localStorage.clear();
  created = 0;
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', FakeAudio);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('hz', () => {
  it('音名換頻率', () => {
    expect(hz('A4')).toBe(440);
    expect(hz('C4')).toBeCloseTo(261.626, 2);
    expect(hz('Bb3')).toBeCloseTo(hz('A#3'), 6);
    expect(hz('B3')).toBeCloseTo(246.942, 2);
    expect(hz(123)).toBe(123);
    expect(() => hz('H2')).toThrow();
  });
});

describe('envelope', () => {
  it('淡入 → 維持 → 淡出，持續音沒有結束時間', () => {
    const param = new Param();
    expect(envelope(param as never, 1, { gain: 0.5, attack: 0.1, hold: 0.2, release: 0.3 })).toBeCloseTo(1.6);
    expect(param.events.map(([kind]) => kind)).toEqual(['set', 'linear', 'set', 'exp']);
    expect(envelope(new Param() as never, 1, { gain: 0, attack: 0.1, hold: Infinity, release: 0 })).toBe(Infinity);
  });
});

describe('createSound', () => {
  it('使用者操作之前不建立 AudioContext，呼叫也不炸', async () => {
    const sound = createSound();
    sound.tone({ freq: 440 }).stop();
    sound.thud();
    expect(created).toBe(0);
    expect(sound.ctx).toBeNull();
    await touch();
    expect(created).toBeGreaterThan(0);
    sound.tone({ freq: 440 });
    expect(audio.sources.length).toBe(1);
  });

  it('手機 pointerdown 還不算操作時先不建立，免得瀏覽器噴警告', () => {
    const activation = { isActive: false };
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { userActivation: activation }));
    createSound();
    window.dispatchEvent(new Event('pointerdown'));
    expect(created).toBe(0);
    activation.isActive = true;
    window.dispatchEvent(new Event('pointerup'));
    expect(created).toBeGreaterThan(0);
  });

  it('每一塊積木都排得出來，而且都會結束', async () => {
    const sound = createSound();
    await touch();
    sound.tone({ freq: 'C4', to: 'C5', pan: -0.5, filter: { freq: 800, to: 200 } });
    sound.noise({ filter: { type: 'bandpass', freq: 900 } });
    sound.pluck('E4');
    sound.thud();
    sound.click();
    sound.sweep(200, 1200);
    sound.chord(['C4', 'E4', 'G4'], { strum: 0.05 });
    expect(audio.sources.length).toBe(1 + 1 + 1 + 2 + 1 + 1 + 3);
    for (const source of audio.sources) {
      expect(source.startedAt).toBeGreaterThanOrEqual(0);
      expect(source.stoppedAt).toBeLessThan(5);
    }
  });

  it('撥弦的音是準的，基音最大聲，沒有直流', async () => {
    const sound = createSound();
    await touch();
    audio.sampleRate = 48000;
    for (const note of ['E2', 'A4', 'E6']) {
      sound.pluck(note);
      const source = audio.sources.at(-1) as any;
      const data: Float32Array = source.buffer.getChannelData(0);
      const strength = (freq: number) => {
        let re = 0;
        let im = 0;
        for (let i = 0; i < 24_000; i++) {
          // 播放速度校準過，聽到的 freq 在 buffer 裡是 freq / playbackRate
          const angle = (2 * Math.PI * freq * i) / source.playbackRate.value / 48_000;
          re += data[i] * Math.cos(angle);
          im += data[i] * Math.sin(angle);
        }
        return Math.hypot(re, im);
      };
      const wanted = strength(hz(note));
      for (const other of [0, 0.97, 1.03, 2, 3]) {
        expect(wanted, `${note} 對 ${other} 倍`).toBeGreaterThan(strength(hz(note) * other));
      }
    }
  });

  it('持續音：滑音不會排到無限遠，stop 才結束，靜音時也建立', async () => {
    const sound = createSound();
    await touch();
    sound.muted = true;
    const hum = sound.tone({ freq: 80, to: 120, hold: Infinity, filter: { freq: 300, to: 600 } });
    expect(audio.sources[0].stoppedAt).toBe(Infinity);
    hum.glide(200);
    hum.volume(0.1);
    hum.stop();
    expect(audio.sources[0].stoppedAt).toBeLessThan(1);
  });

  it('同一個 id 在 25ms 內只響一次；不同 id 不互相影響；總數有上限', async () => {
    const sound = createSound();
    await touch();
    for (let i = 0; i < 20; i++) sound.tone({ freq: 400 + i, id: 'brick' });
    expect(audio.sources.length).toBe(1);
    audio.currentTime = 0.03;
    sound.tone({ freq: 400, id: 'brick' });
    expect(audio.sources.length).toBe(2);
    for (let i = 0; i < 100; i++) sound.tone({ freq: 500 + i });
    expect(audio.sources.length).toBe(32);
    for (const source of audio.sources) source.onended?.();
    sound.tone({ freq: 1000 });
    expect(audio.sources.length).toBe(33);
  });

  it('切走分頁時停掉，回來恢復，中間的呼叫不會累積', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const sound = createSound();
    hidden.mockReturnValue(false);
    await touch();
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(audio.state).toBe('suspended');
    sound.tone({ freq: 440 });
    expect(audio.sources.length).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(audio.state).toBe('running');
    hidden.mockRestore();
  });
});

describe('靜音與音量', () => {
  it('全站共用：存起來、通知同頁其他引擎與其他分頁', () => {
    const a = createSound();
    const b = createSound();
    const heard = vi.fn();
    b.onChange(heard);
    a.muted = true;
    expect(b.muted).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('wemee:sound')!)).toEqual({ muted: true, volume: 0.8 });
    expect(createSound().muted).toBe(true);

    localStorage.setItem('wemee:sound', '{"muted":false,"volume":0.3}');
    window.dispatchEvent(new StorageEvent('storage', { key: 'wemee:sound' }));
    expect([a.muted, a.volume]).toEqual([false, 0.3]);
    a.volume = 7;
    expect(b.volume).toBe(1);
  });

  it('存壞的設定當作沒設定；靜音時不建立音源', async () => {
    localStorage.setItem('wemee:sound', '{"muted":"yes"}');
    const sound = createSound();
    expect([sound.muted, sound.volume]).toEqual([false, 0.8]);
    await touch();
    sound.muted = true;
    sound.tone({ freq: 440 });
    expect(audio.sources.length).toBe(0);
  });

  it('mountMuteButton 只管行為與 aria', () => {
    const sound = createSound();
    const button = document.createElement('button');
    const off = mountMuteButton(button, sound);
    expect([button.getAttribute('aria-pressed'), button.getAttribute('aria-label')]).toEqual(['false', '靜音']);
    button.click();
    expect(sound.muted).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    sound.muted = false;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    off();
    button.click();
    expect(sound.muted).toBe(false);
  });
});

describe('sequence', () => {
  it('解鎖前就能 start；拍子準，不受計時器抖動影響', async () => {
    const sound = createSound();
    const times: number[] = [];
    const music = sound.sequence({ bpm: 120, play: (step, at) => (times[step] = at) });
    music.start();
    vi.advanceTimersByTime(500);
    expect(times.length).toBe(0);
    await touch();
    for (let i = 0; i < 40; i++) {
      audio.currentTime += 0.02 + (i % 3) * 0.01;
      vi.advanceTimersByTime(25);
    }
    expect(times.length).toBeGreaterThan(8);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeCloseTo(0.125, 6);
    music.stop();
    expect(music.playing).toBe(false);
  });

  it('卡住 3 秒回來從現在接著走，不會一次補完', async () => {
    const sound = createSound();
    await touch();
    let count = 0;
    const music = sound.sequence({ bpm: 120, play: () => count++ });
    music.start();
    const before = count;
    audio.currentTime += 3;
    vi.advanceTimersByTime(25);
    expect(count - before).toBeLessThanOrEqual(2);
    music.stop();
  });
});
