/**
 * 抓不到節奏的人，該跟他說哪一句。只看規則裡發生的事，和他到底按了幾下。
 * 按了幾下要另外記：手還沒收回來的時候按的，規則不理，但那正是「按太快」的證據。
 */
import { RULES, type GameEvent } from './core';

/** start 都沒按、mash 一直按、early／late 老是同一邊、watch 有早有晚、good 教過之後連中四箱 */
export type Hint = 'start' | 'mash' | 'early' | 'late' | 'watch' | 'good';

/** 往回看幾步（三秒） */
const WINDOW = 180;
/** 一句話至少留幾步，才讀得完 */
const READ = 200;
/** 還在亂按的話，幾步之後再提醒一次 */
const REMIND = 360;
/** 同一句最多教幾輪。十拳中七拳的人知道要看箱子，只是手還沒跟上，再講就是洗版 */
const ROUNDS = 2;

export class Coach {
  /** 現在是不是在亂按 */
  hurried = false;
  private presses: number[] = [];
  /** 最近三秒每一箱的下場。need 是那一箱本來該挨幾拳 */
  private window: { at: number; hit: boolean; need: number }[] = [];
  /** 上次開口之後的最近五箱 */
  private recent: { at: number; hit: boolean }[] = [];
  private whiffs: { at: number; off: 'early' | 'late' }[] = [];
  private spoke = -REMIND;
  private helping = false;
  /** 這一輪已經叫他往哪邊改。之後又偏到另一邊就別再喊方向了，他是沒看箱子 */
  private side: 'early' | 'late' | 'watch' | null = null;
  /** 這幾句各教過幾輪 */
  private taught = { early: 0, late: 0, watch: 0 };

  press(tick: number) {
    this.presses.push(tick);
  }

  /** 他打中有顏色的箱子了，旁邊正在講那個開關：先別插嘴，也不用再誇他 */
  hush(tick: number) {
    this.spoke = tick;
    this.helping = false;
    this.side = null;
    this.forget();
  }

  on(event: GameEvent): Hint | undefined {
    if (event.type !== 'swing' && event.type !== 'hit' && event.type !== 'miss') return;
    const now = event.at;
    if (event.type !== 'swing') {
      const hit = event.type === 'hit';
      this.window.push({ at: now, hit, need: hit ? 1 : event.box.need });
      this.recent = [...this.recent, { at: now, hit }].slice(-5);
    } else if (event.off) this.whiffs.push({ at: now, off: event.off });
    this.presses = this.presses.filter((at) => now - at <= WINDOW);
    this.window = this.window.filter((box) => now - box.at <= WINDOW);

    const pressed = this.presses.length;
    const needed = this.window.reduce((n, box) => n + box.need, 0);
    const missed = this.window.filter((box) => !box.hit).length;
    // 箱子密的時候，亂按的次數和該按的次數差不多，所以要真的打得中才算他慢下來了
    this.hurried = pressed >= 8 && (pressed > needed * 1.5 || (this.hurried && missed > 1));
    if (this.hurried) {
      // 亂按的時候每一下是太早還是太晚都是碰運氣，拿來教人只會自相矛盾
      this.forget();
      // 亂按也打得中的時候就別吵他
      if (missed < 2 || now - this.spoke < REMIND) return;
      return this.speak('mash', now);
    }
    if (event.type === 'swing') return;

    const { recent } = this;
    if (now - this.spoke < READ) return;
    if (this.helping && recent.length >= 4 && recent.slice(-4).every((box) => box.hit)) {
      this.spoke = now;
      this.helping = false;
      this.side = null;
      this.forget();
      return 'good';
    }
    if (recent.filter((box) => !box.hit).length < 3) return;
    const from = recent[0].at - RULES.meant;
    if (!this.presses.some((at) => at >= from)) return this.speak('start', now);
    const count = (off: 'early' | 'late') => this.whiffs.filter((w) => w.off === off && w.at >= from).length;
    const lead = count('early') - count('late');
    const side = lead >= 2 ? 'early' : lead <= -2 ? 'late' : 'watch';
    const next = this.side && this.side !== side ? 'watch' : side;
    // 一直偏同一邊的，那一句就留在畫面上，算同一輪
    const same = next !== 'watch' && next === this.side;
    if (!same && this.taught[next]++ >= ROUNDS) return;
    this.side = next;
    return this.speak(next, now);
  }

  private speak(hint: Hint, now: number) {
    this.spoke = now;
    this.helping = true;
    this.forget();
    return hint;
  }
  private forget() {
    this.recent = [];
    this.whiffs = [];
  }
}
