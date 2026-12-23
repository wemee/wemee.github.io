/**
 * 他的脾氣。純邏輯，不碰畫面。
 * 每戳一下就累積一點火氣，停手會慢慢消，撥琴消得比較快；滿了就翻臉（整塊立牌轉過去），要道歉才轉回來。
 */
import type { Zone } from './anatomy';

export const LIMIT = 100;
const ANNOYED = 30;
const STEAMING = 62;
/** 停手幾秒後才開始消氣，每秒消多少 */
const GRUDGE = 1.2;
const COOLING = 5;
const SOOTHE = 8;
/** 沒人在的時候那隻手套自己來戳，只示範，不會真的惹毛他 */
const DEMO_CAP = 24;

const STING: Record<Zone, number> = {
  nose: 13, lens: 11, beard: 9, hair: 7, gear: 6, belly: 19, plate: 4, coat: 5, violin: 0,
};

const LINES: Record<Exclude<Zone, 'violin'>, string[]> = {
  nose: ['噗。', '那是鼻子。', '拔不下來的。', '鼻子有那麼好玩？'],
  lens: ['鏡片剛擦。', '我看得到你。', '指紋。'],
  beard: ['會癢。', '是真的鬍子。'],
  hair: ['有梳。', '它自己要這樣的。'],
  gear: ['不要上那麼緊。', '少一顆就不會動了。'],
  belly: ['咕嚕。', '肚子不要按。', '你知道我叫什麼名字吧。'],
  plate: ['沒有寫錯。', '對，就是那個意思。'],
  coat: ['嗯？', '衣服而已。'],
};
const WARNING = '再戳，我要翻臉了。';
const BACK = ['……', '我在生氣。', '道歉比較快。'];
const SORRY = ['算了。', '下不為例。', '你上次也這樣說。'];

export type Level = 'calm' | 'annoyed' | 'steaming' | 'turned';

export class Mood {
  anger = 0;
  turned = false;
  /** 這一輪被戳了幾下、總共翻臉幾次 */
  pokes = 0;
  flips = 0;
  private idle = 0;
  private warned = false;
  private count: Partial<Record<Zone | 'back', number>> = {};
  private melody: number[] = [];

  get level(): Level {
    if (this.turned) return 'turned';
    return this.anger >= STEAMING ? 'steaming' : this.anger >= ANNOYED ? 'annoyed' : 'calm';
  }

  /** 戳一下，回傳他說的話 */
  poke(zone: Zone, demo = false): string {
    this.idle = 0;
    if (this.turned) return this.next('back', BACK);
    if (zone === 'violin') return '';
    const before = this.anger;
    this.anger = demo ? Math.max(before, Math.min(before + STING[zone], DEMO_CAP)) : before + STING[zone];
    if (!demo) this.pokes++;
    if (this.anger >= LIMIT) {
      this.anger = LIMIT;
      this.turned = true;
      this.flips++;
      return '';
    }
    if (this.anger >= 78) {
      // 警告只說一次，再戳他就不講話了
      const line = this.warned ? '……' : WARNING;
      this.warned = true;
      return line;
    }
    return this.next(zone, LINES[zone]);
  }

  /** 撥一根弦（0～3 是 G D A E），回傳他說的話，多半是空的 */
  pluck(string: number): string {
    if (this.turned) return '';
    const before = this.level;
    this.anger = Math.max(0, this.anger - SOOTHE);
    if (this.anger < STEAMING) this.warned = false;
    this.melody = [...this.melody, string].slice(-4);
    if (this.melody.join() === '0,1,2,3') return '音是準的。';
    return before !== 'calm' && this.level === 'calm' ? '好一點了。' : '';
  }

  /** 道歉，他才肯轉回來 */
  sorry(): string {
    if (!this.turned) return '';
    this.turned = false;
    this.warned = false;
    this.anger = 20;
    this.pokes = 0;
    this.count = {};
    return SORRY[Math.min(this.flips, SORRY.length) - 1];
  }

  update(dt: number) {
    this.idle += dt;
    if (this.turned || this.idle < GRUDGE) return;
    this.anger = Math.max(0, this.anger - COOLING * dt);
    if (this.anger < STEAMING) this.warned = false;
  }

  private next(key: Zone | 'back', lines: string[]): string {
    const n = this.count[key] ?? 0;
    this.count[key] = n + 1;
    return lines[n % lines.length];
  }
}
