/**
 * 石像的心情。它不會說話，所以只有兩種反應：臉，和橫批上的四個字。
 * 沒有 DOM、不碰時間；給它問題和擲出來的結果，它回一串「第幾秒做什麼」。
 *
 * 規矩照民間的說法：重要的事要連三個聖筊才算數，所以聖筊之後接著擲同一題是正當的；
 * 笑筊可以再問。只有陰筊之後還一直問同一題，才叫凹。
 * 問題只放在這個物件裡，不存、不傳，重新整理就沒了。
 */
import type { AnyEmotion } from '@/lib/face/emotions';
import type { Rng } from '@/lib/kit/rng';
import type { Result } from './blocks';

export type Look = 'blocks' | 'you' | 'away' | 'light';
export type Cue = 'bell' | 'chuckle' | 'drum' | 'gong' | 'seal' | 'mumble' | 'sand';

export interface Beat {
  /** 前一個時間點起算第幾秒 */
  at: number;
  mood?: AnyEmotion;
  /** 這個表情維持幾秒，之後回到平常的臉 */
  hold?: number;
  look?: Look;
  /** 橫批，一定是四個字 */
  lintel?: string;
  tremble?: number;
  cue?: Cue;
}

export const RESULTS: Record<Result, { mark: string; name: string; how: string; means: string }> = {
  sheng: { mark: '聖', name: '聖筊', how: '一平一凸', means: '它同意。' },
  xiao: { mark: '笑', name: '笑筊', how: '兩片平面朝上', means: '它笑而不答，可以再問。' },
  yin: { mark: '陰', name: '陰筊', how: '兩片凸面朝上', means: '它不同意。' },
};

interface Matter {
  tosses: Result[];
  /** 陰筊之後又問了幾次 */
  nags: number;
}

export interface MindOptions {
  rng: Rng;
  /** 0-23，幾點來的 */
  hour: number;
}

/** 去掉標點、空白和句尾語助詞，「會下雨嗎？」和「會下雨」算同一題 */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, '')
    .replace(/[嗎呢吧啊喔哦]+$/u, '');
}

/** 多加幾個字換個說法：短的那句整句藏在長的裡面 */
export function rephrased(a: string, b: string): boolean {
  const [short, long] = [[...a], [...b]].sort((x, y) => x.length - y.length);
  if (a === b || short.length < 4 || long.length - short.length > 4) return false;
  let i = 0;
  for (const c of long) if (c === short[i]) i++;
  return i === short.length;
}

/** 擲筊只能答是或不是 */
export function answerable(text: string): boolean {
  if (/嗎|是不是|是否|能否|可否|(.)不\1|(.)沒\2|有沒有|要不|還是要/u.test(text)) return true;
  return !/什麼|甚麼|啥|誰|哪|幾[點個天次歲號]|多少|多久|為何|怎麼|怎樣|如何/u.test(text);
}

const streak = (tosses: Result[], kind: Result) => {
  let n = 0;
  while (n < tosses.length && tosses[tosses.length - 1 - n] === kind) n++;
  return n;
};

export class Mind {
  private rng: Rng;
  private matters = new Map<string, Matter>();
  private matter: Matter = { tosses: [], nags: 0 };
  /** 還在空中的筊問的是哪一題 */
  private thrown: Matter | null = null;
  private key: string | null = null;
  private night: boolean;
  private early: boolean;
  private pokes = 0;
  private nosePokes = 0;

  constructor({ rng, hour }: MindOptions) {
    this.rng = rng;
    this.night = hour >= 23 || hour < 5;
    this.early = hour >= 5 && hour < 7;
  }

  /** 沒事的時候的臉。半夜來，它比較兇 */
  get base(): AnyEmotion {
    return this.night ? 'grumpy' : 'neutral';
  }

  /** 這一題到目前為止擲過的，下聯就刻這些 */
  get tosses(): readonly Result[] {
    return this.matter.tosses;
  }

  /** 這一題連了幾個聖筊 */
  get blessed(): number {
    return streak(this.matter.tosses, 'sheng');
  }

  greet(): Beat[] {
    if (this.night) return [{ at: 0, lintel: '三更半夜' }, { at: 3.2, lintel: '有話快問' }];
    if (this.early) return [{ at: 0, lintel: '這麼早啊' }, { at: 3.2, lintel: '有事請問' }];
    return [{ at: 0, lintel: '有事請問' }];
  }

  listen(): Beat[] {
    return [{ at: 0, mood: 'attentive', hold: 6, look: 'light', lintel: '洗耳恭聽' }];
  }

  /** 問題改掉了：下聯換成這一題的（可能以前問過） */
  turnTo(text: string): void {
    const key = normalize(text);
    if (key === this.key) return;
    this.key = key;
    this.matter = this.matters.get(key) ?? { tosses: [], nags: 0 };
  }

  /** 翻到空白的一頁。問過的題目還是記得 */
  anew(): void {
    this.key = null;
    this.matter = { tosses: [], nags: 0 };
  }

  /** 筊還沒落地，問題已經換掉了 */
  get movedOn(): boolean {
    return this.thrown !== null && this.thrown !== this.matter;
  }

  /** 放手，筊還在空中 */
  release(text: string): Beat[] {
    const key = normalize(text);
    let again = false;
    if (key && !this.matters.has(key)) {
      // 沒問過這句，但可能是剛才那題換個說法
      const old = [...this.matters].find(([k]) => rephrased(k, key))?.[1];
      if (old && streak(old.tosses, 'sheng') === 0) {
        this.matters.set(key, old);
        this.key = null;
        again = true;
      }
    }
    this.turnTo(text);
    // 沒寫問題的每次都當新的：心裡想什麼它又不知道
    if (key) this.matters.set(key, this.matter);
    else if (streak(this.matter.tosses, 'sheng') === 0) this.matter = { tosses: [], nags: 0 };

    this.thrown = this.matter;
    const { tosses } = this.matter;
    const blessed = streak(tosses, 'sheng');
    if (tosses[tosses.length - 1] === 'yin') this.matter.nags++;
    const { nags } = this.matter;

    if (again) return [{ at: 0, mood: 'sideeye', look: 'you', lintel: '新瓶舊酒' }];
    if (nags >= 3) return [{ at: 0, mood: 'ignore', lintel: '充耳不聞' }];
    if (nags === 2) return [{ at: 0, mood: 'sideeye', look: 'away', lintel: '又是這題' }];
    if (nags === 1) return [{ at: 0, mood: 'suspicious', look: 'you', lintel: '方才問過' }];
    if (blessed >= 3) return [{ at: 0, mood: 'suspicious', look: 'blocks', lintel: '早就准了' }];
    if (blessed === 2) return [{ at: 0, mood: 'attentive', look: 'blocks', lintel: '屏氣凝神' }];
    if (!key) return [{ at: 0, mood: 'attentive', look: 'blocks', lintel: '心中默念' }];
    if (!answerable(text)) return [{ at: 0, mood: 'suspicious', look: 'you', lintel: '只答是非' }];
    return [{ at: 0, mood: 'attentive', look: 'blocks' }];
  }

  /** 兩片都停了 */
  land(result: Result): Beat[] {
    const { tosses, nags } = this.thrown ?? this.matter;
    this.thrown = null;
    tosses.push(result);
    const run = streak(tosses, result);
    const pick = (...lines: string[]) => this.rng.pick(lines);
    // 先低頭看一眼，停一拍，再抬眼看你
    const glance: Beat = nags >= 3 ? { at: 0.05, mood: 'peek', look: 'blocks' } : { at: 0.05, look: 'blocks' };
    const t = nags >= 3 ? 1.25 : 0.8;

    if (result === 'sheng') {
      if (run === 3) {
        return [
          glance,
          { at: 0.5, mood: 'surprised', look: 'blocks', lintel: '三筊皆聖', cue: 'gong' },
          { at: 0.95, look: 'you', cue: 'seal' },
          { at: 3, mood: 'speaking', look: 'you', cue: 'mumble' },
          { at: 4.3, mood: 'yawn', lintel: '有口難言', cue: 'sand' },
          { at: 6.2, mood: 'sideeye', look: 'away' },
          { at: 7.8, mood: 'happy', hold: 5, look: 'you' },
        ];
      }
      if (run > 3) return [glance, { at: t, mood: 'happy', hold: 5, look: 'you', lintel: '不用再擲', cue: 'bell' }];
      if (run === 2) return [glance, { at: t, mood: 'happy', hold: 6, look: 'you', lintel: '還差一個', cue: 'bell' }];
      if (nags >= 2) return [glance, { at: t, mood: 'sideeye', hold: 5, look: 'you', lintel: '被你凹到', cue: 'bell' }];
      return [glance, { at: t, mood: 'happy', hold: 6, look: 'you', lintel: pick('去吧去吧', '但做無妨', '正合我意', '可以可以'), cue: 'bell' }];
    }

    if (result === 'xiao') {
      if (run >= 3) {
        return [glance, { at: t, mood: 'stifle', look: 'you', tremble: 1.2 }, { at: t + 1, mood: 'weep', hold: 6, tremble: 2.4, lintel: '笑到流淚', cue: 'chuckle' }];
      }
      const lintel = run === 2 ? '還在偷笑' : pick('笑而不答', '講清楚點', '再問一次');
      return [
        glance,
        { at: t, mood: 'stifle', look: 'away', tremble: 1.6, lintel, cue: 'chuckle' },
        { at: t + 1.7, mood: 'happy', hold: 3.5, look: 'you' },
      ];
    }

    if (run >= 3) return [glance, { at: t, mood: 'sad', hold: 7, look: 'you', lintel: '陪你難過', cue: 'drum' }];
    if (nags >= 3) return [glance, { at: t, mood: 'ignore', hold: 6, lintel: '我沒在看', cue: 'drum' }];
    if (run === 2) return [glance, { at: t, mood: 'angry', hold: 5, look: 'you', lintel: '說了不行', cue: 'drum' }];
    return [
      glance,
      { at: t, mood: 'angry', hold: 4, look: 'you', lintel: this.night ? '回去睡覺' : pick('恕難從命', '此事不妥', '想都別想'), cue: 'drum' },
    ];
  }

  /** 戳它。戳鼻子戳到第三下回傳 'sneeze' */
  poke(nose: boolean): Beat[] | 'sneeze' {
    this.pokes++;
    if (nose && ++this.nosePokes % 3 === 0) return 'sneeze';
    if (nose) return [{ at: 0, mood: this.nosePokes % 3 === 1 ? 'surprised' : 'sneeze', hold: 1.3, look: 'you', lintel: '別戳鼻子' }];
    if (this.pokes % 4 === 3) return [{ at: 0, mood: 'angry', hold: 2.2, look: 'you', lintel: '請勿動手' }];
    return [{ at: 0, mood: this.pokes % 2 ? 'surprised' : 'angry', hold: 1.3, look: 'you' }];
  }

  apologize(): Beat[] {
    return [{ at: 0, mood: 'sideeye', hold: 3, look: 'away', lintel: '失禮失禮' }];
  }

  sleep(): Beat[] {
    return [{ at: 0, mood: 'sleepy', look: 'blocks', lintel: '閉目養神' }, { at: 2.4, mood: 'yawn' }, { at: 4.4, mood: 'asleep' }];
  }

  wake(): Beat[] {
    return [{ at: 0, mood: 'surprised', hold: 1.4, look: 'light', lintel: '我沒睡著' }];
  }
}
