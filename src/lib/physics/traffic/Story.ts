/**
 * 這一頁說的每一句話：看板、圓心的讀數、路邊的牌子、存下來的照片。
 *
 * 規則只有一條：只能說 Core 裡查得到的事。不看「過了幾秒應該演到哪」，
 * 而是看現在誰亮著煞車燈、那盞燈是誰傳給它的、這場塞車是誰弄出來的。
 * Story.test.ts 會亂按一通，逐句拿車流的實際狀態核對。
 */
import { KMH, RING, SLOW, cruise, type Jam, type RingCore } from './RingCore';
import type { SignColor, SignLine } from './Sign';

/**
 * calm 還沒人踩　spreading 有波、還沒人停死　jammed 塞住　faded 自己散了
 * driving 自駕車在路上、還沒平　flat 平了
 */
export type Phase = 'calm' | 'spreading' | 'jammed' | 'faded' | 'driving' | 'flat';

/** 這場塞車怎麼來的：你點的、自駕車開太快、自駕車慢到擋路、自駕車收工後自己長回來、散了又自己塞回來 */
export type Cause = 'tap' | 'greedy' | 'block' | 'recall' | 'again';

export interface Speech {
  lines: SignLine[];
  /** 句子裡有會跳動的數字 */
  live?: boolean;
  /** 輪播的句子，不用每次都唸給報讀軟體聽 */
  loop?: boolean;
}

/** 最快和最慢差不到這麼多，就算平了 */
const FLAT = 1.5 / KMH;
/** 到這個台數為止，只踩一腳留不下塞車；連踩好幾腳的話，16 台也塞得起來（RingCore.test.ts） */
const ROOMY = 17;

/** 塞著的時候，自駕車開超過順暢車速的這個比例，開再久都熨不平（20～25 台、每 0.5 km/h 都試過）。不到的話撞進車陣也只是一時 */
const TOO_FAST = 0.67;

const line = (text: string, color: SignColor): SignLine => ({ text, color });
const two = (a: string, ac: SignColor, b: string, bc: SignColor): SignLine[] => [line(a, ac), line(b, bc)];
const kmh = (v: number) => (v * KMH).toFixed(1);

export class Story {
  phase: Phase = 'calm';
  onPhase?: (next: Phase, before: Phase) => void;
  /** 現在這一場從什麼時候、因為什麼開始。平了就結案，下一場重新算 */
  origin: { cause: Cause; at: number } | null = null;
  /** 全圈平了多久（模擬秒），動過油門就重新算 */
  flatFor = 0;
  /** 塞住的時候平均開多快，熨平之後拿來比 */
  jamMean = 0;

  private slowFor = 0;
  private taps = 0;
  private tappedAt = 0;
  private odoAtTap = 0;
  /**
   * 每台車最近一次煞車是誰傳來的、傳了幾台。跟車公式只看前面那台，
   * 所以後車會踩，原因一定在前車身上，沿著往回追就知道是哪一腳。
   */
  private wave: ({ from: number; hops: number } | null)[] = [];
  private lit: boolean[] = [];
  private reach = 0;
  private relayedAt = -Infinity;
  private returned = false;
  /** 怎麼散的：車不夠多、這次剛好沒塞成、收工之後一直是平的 */
  private faded: 'roomy' | 'lucky' | 'held' = 'lucky';
  private stopped = new Set<number>();
  /** 最快和最慢的差，近幾秒的平均、再往前半分鐘的平均。兩個一比就知道波在變大還是變小 */
  private recent = 0;
  private earlier = 0;

  private tried = false;
  private dispatchedAt = -1;
  private recalledAt = -1;
  private steeredAt = -1;
  private stuckAt = -1;
  private absorbedAt = -1;
  /** 自駕車已經開到你定的車速；剛從車陣起步的時候慢不算撞進去 */
  private upToSpeed = false;
  /** 自駕車跑順之後前車怎麼了：還在開、停過了而它還沒跟著停 */
  private ahead: 'unseen' | 'rolling' | 'stopped' = 'unseen';

  private hold: { lines: SignLine[]; left: number }[] = [];
  private page = 0;
  private pageFor = 0;
  private shown: Speech | null = null;
  private shownFor = 0;

  constructor(private readonly core: RingCore) {}

  // ── 使用者做的事 ──

  /** 重來，或換了車數 */
  restart(): void {
    this.settle();
    this.tried = false;
    // 重來之後時鐘也歸零
    this.dispatchedAt = this.recalledAt = -1;
    this.hold = [];
    this.shown = null;
    this.slowFor = 0;
    this.enter('calm');
  }

  tap(i: number): void {
    const { core } = this;
    // 本來就因為別的原因在塞，還沒平就不能賴給這一腳；收工之後還平著，才算它的
    const cause = this.origin?.cause ?? 'tap';
    const other = cause !== 'tap' && !(cause === 'recall' && this.phase === 'spreading');
    if (!other && this.origin?.cause !== 'tap') {
      this.begin('tap');
      this.odoAtTap = core.cars[i].odo;
    }
    core.tap(i, !other);
    this.wave[i] = { from: i, hops: 0 };
    this.taps++;
    this.tappedAt = core.time;
    // 從這一腳重新看它變大還是變小
    this.recent = this.earlier = 0;
    this.hold = [];
    this.shown = null;
    if (this.phase === 'calm' || this.phase === 'faded') this.enter('spreading');
  }

  dispatch(car: number, speed: number): void {
    this.core.hold(car, speed);
    this.tried = true;
    this.dispatchedAt = this.core.time;
    this.steer(speed);
    this.steeredAt = -1;
    this.enter('driving');
  }

  /** 換自駕車的車速 */
  steer(speed: number): void {
    const { core } = this;
    if (core.steady) core.hold(core.steady.car, speed);
    this.steeredAt = core.time;
    this.stuckAt = this.absorbedAt = -1;
    this.upToSpeed = false;
    this.ahead = 'unseen';
    this.flatFor = 0;
    this.hold = [];
    this.shown = null;
  }

  recall(): void {
    this.core.hold(0, null);
    this.recalledAt = this.core.time;
    // 平的時候收工，接下來長出來的才算「自己長回來」；沒平就收工，帳還是原來那筆
    if (!this.origin) this.begin('recall');
    this.hold = [];
    this.shown = null;
    this.flatFor = 0;
    this.enter(this.core.snapshot().slow >= 4 ? 'jammed' : 'spreading');
  }

  /** 剪開之後，看板花幾秒教人怎麼看這張圖 */
  cut(open: boolean): void {
    this.hold = [];
    this.shown = null;
    if (!open) return;
    this.say(two('往下是時間', 'amber', '最下面是現在', 'amber'), 4);
    if (this.origin) this.say(two('車往前開', 'green', '塞車往後退', 'red'), 4);
  }

  cheer(record: number): void {
    this.hold = [];
    this.say(two('新紀錄', 'green', `時速${record.toFixed(1)}還平`, 'amber'), 4);
  }

  // ── 每一步看一次車流 ──

  observe(dt: number): void {
    const { core } = this;
    this.follow();
    if (this.phase === 'calm') return;

    const s = core.snapshot();
    const spread = s.max - s.min;
    this.flatFor = spread < FLAT ? this.flatFor + dt : 0;
    this.slowFor = s.slow >= 4 ? this.slowFor + dt : 0;
    this.recent += ((spread - this.recent) * dt) / 8;
    this.earlier += ((spread - this.earlier) * dt) / 25;
    core.cars.forEach((c, i) => {
      if (c.v < SLOW) this.stopped.add(i);
    });

    const { steady } = core;
    if (steady) {
      this.watch(steady.car, steady.speed);
      // 慢到比走路還慢，就是它在擋路：之前那一場已經不算數了
      if (steady.speed < SLOW && (!this.origin || (this.flatFor > 5 && this.origin.cause !== 'block'))) this.begin('block');
    }

    const { phase, flatFor } = this;
    const cruising = !!steady && steady.speed >= SLOW;
    if ((phase === 'spreading' || phase === 'faded') && this.slowFor > 3) {
      // 說過「散了」之後才又塞起來的。可能從頭到尾沒派過自駕車，不能說是它收工害的
      if (!this.origin) this.begin('again');
      this.jamMean = s.mean;
      this.enter('jammed');
    } else if (phase === 'spreading' || phase === 'jammed') {
      if (phase === 'jammed') this.jamMean += (s.mean - this.jamMean) * (dt / 30);
      // 剛踩下去、剛收工都有一小段是平的，要等夠久才算散了
      const gone = this.origin?.cause === 'tap' ? flatFor > 6 && core.time - this.tappedAt > 12 : flatFor > 120;
      if (gone) {
        this.faded = this.origin?.cause !== 'tap' ? 'held' : this.taps === 1 && core.cars.length <= ROOMY ? 'roomy' : 'lucky';
        this.settle();
        this.enter('faded');
      }
    } else if (phase === 'driving' && cruising && flatFor > 5) {
      this.settle();
      this.enter('flat');
    } else if (phase === 'flat') {
      if (spread > 6 / KMH && s.min < 4 / KMH) {
        if (!this.origin) this.begin(steady && steady.speed > s.mean ? 'greedy' : 'block');
        this.enter('driving');
      } else if (this.origin && cruising && flatFor > 5) {
        this.settle();
      }
    }
  }

  /** 煞車燈一亮，就去問前面那台：你是誰傳給你的 */
  private follow(): void {
    const { core } = this;
    core.cars.forEach((car, i) => {
      if (car.lit && !this.lit[i] && core.time > car.brakeUntil) {
        const ahead = this.wave[core.leader(i)];
        if (ahead) {
          const hops = ahead.hops + 1;
          this.wave[i] = { from: ahead.from, hops };
          this.relayedAt = core.time;
          this.reach = Math.max(this.reach, hops);
          // 傳過後面每一台，又從前面那台傳回它自己
          if (ahead.from === i && !this.returned && core.culprits.size === 1 && core.culprits.has(i)) {
            this.returned = true;
            this.page = this.pageFor = 0;
            const what = core.jams().length ? '塞車倒退過來' : '煞車燈傳回來';
            if (!this.hold.length && !core.steady) this.say(two(what, 'amber', '它自己也中', 'red'), 5);
          }
        }
      }
      this.lit[i] = car.lit;
    });
  }

  /** 盯著自駕車：有沒有撞進車陣、有沒有把波擋下來 */
  private watch(i: number, speed: number): void {
    const { core } = this;
    const { v } = core.cars[i];
    // 你剛點過車，這時候慢下來不能怪它開太快
    if (this.taps && core.time - this.tappedAt < 15) {
      this.upToSpeed = false;
      this.ahead = 'unseen';
      this.absorbedAt = -1;
    } else if (v > speed * 0.9) this.upToSpeed = true;
    if (!this.upToSpeed) return;
    if (v < Math.min(SLOW, speed * 0.5)) {
      this.stuckAt = core.time;
      this.absorbedAt = -1;
      this.ahead = 'unseen';
      return;
    }
    const ahead = core.cars[core.leader(i)].v;
    if (ahead < SLOW * 0.5 && this.ahead === 'rolling') this.ahead = 'stopped';
    else if (ahead > SLOW) {
      if (this.ahead === 'stopped') this.absorbedAt = core.time;
      this.ahead = 'rolling';
    }
  }

  private enter(next: Phase): void {
    const before = this.phase;
    if (next === before) return;
    this.phase = next;
    this.page = this.pageFor = 0;
    if (next === 'flat' || next === 'faded') this.hold = [];
    if (next === 'jammed' && this.origin && this.origin.cause !== 'tap') this.say(this.blame()!, 5);
    this.onPhase?.(next, before);
  }

  /** 新的一場塞車從現在起算 */
  private begin(cause: Cause): void {
    this.settle();
    this.origin = { cause, at: this.core.time };
    // 剛開始的那一瞬間還是平的，不能馬上又當成平了
    this.flatFor = 0;
  }

  /** 平了：這一場結案，不再算在誰頭上 */
  private settle(): void {
    this.origin = null;
    this.core.culprits.clear();
    this.taps = this.reach = 0;
    this.relayedAt = -Infinity;
    this.returned = false;
    this.wave = [];
    this.stopped.clear();
    this.recent = this.earlier = 0;
  }

  // ── 說出來 ──

  private say(lines: SignLine[], left: number): void {
    this.hold.push({ lines, left });
  }

  /** 每一幀叫一次，回傳看板現在該亮什麼。frame 是真實秒數 */
  speak(frame: number, unrolled = false): Speech {
    if (this.hold.length && (this.hold[0].left -= frame) <= 0) this.hold.shift();
    if (!this.hold.length) this.pageFor += frame;
    if (this.pageFor > (this.phase === 'calm' ? 2.8 : 4)) {
      this.pageFor = 0;
      this.page++;
    }
    const next = this.now(unrolled);
    this.shownFor += frame;
    // 縮時 ×20 的時候事情變得很快，一句話至少留到看得完
    if (this.shown && this.shownFor < 1 && key(next) !== key(this.shown)) return this.shown;
    if (!this.shown || key(next) !== key(this.shown)) this.shownFor = 0;
    this.shown = next;
    return next;
  }

  /** 這一瞬間的事實 */
  now(unrolled = false): Speech {
    const { core, phase, page } = this;
    if (phase === 'calm') {
      if (this.hold.length) return { lines: this.hold[0].lines };
      return { lines: two('車流順暢', 'green', page % 2 ? '讓它輕踩煞車' : '點一台車', 'amber'), loop: true };
    }
    const { steady } = core;
    if (steady && steady.speed < SLOW) return this.crawl(steady.speed * KMH);
    if (this.hold.length) return { lines: this.hold[0].lines };

    const sinceTap = core.time - this.tappedAt;
    if (this.taps && sinceTap < 2.4) {
      if (this.origin?.cause !== 'tap') return { lines: two('又多踩一腳', 'amber', '越幫越忙', 'red') };
      if (this.taps > 1) return { lines: two(`第${this.taps}腳`, 'amber', '都算你的', 'amber') };
      return { lines: two('輕踩煞車', 'amber', '就兩秒', 'amber') };
    }
    if (phase === 'driving') return this.driving();
    if (phase === 'flat') return this.flat();
    if (phase === 'faded') {
      const { max, min } = core.snapshot();
      if (max - min > FLAT) return { lines: two('又有點晃', 'amber', '看它散不散', 'amber') };
      if (this.faded === 'held') return { lines: two('還是平的', 'green', '沒再塞回來', 'amber') };
      return { lines: two('自己散了', 'green', this.faded === 'roomy' ? `${core.cars.length}台不夠擠` : '這次沒塞起來', 'amber') };
    }
    return phase === 'spreading' ? this.spreading() : this.jammed(unrolled);
  }

  private spreading(): Speech {
    const { core } = this;
    const s = core.snapshot();
    const spread = s.max - s.min;
    const { cause, at } = this.origin!;
    if (cause === 'recall') {
      // 自駕車一放手會先往前衝，那不算波；要有人被迫慢下來才算
      return s.min < s.mean * 0.6 && core.cars.some((c) => c.lit)
        ? { lines: two('這次你沒踩', 'amber', '波自己長回來', 'red') }
        : { lines: two('自駕車收工', 'teal', '看能撐多久', 'amber') };
    }
    if (cause !== 'tap' || this.recalledAt > at) {
      return { lines: two('自駕車收工', 'teal', spread < FLAT * 2 ? '看能撐多久' : '波還沒散', 'amber') };
    }

    if (core.time - this.tappedAt > 12 && this.recent < this.earlier * 0.99) {
      return { lines: two(this.taps === 1 && core.cars.length <= ROOMY ? '車不夠多' : '越傳越輕', 'amber', '慢慢散掉中', 'amber') };
    }
    const relaying = core.time - this.relayedAt < 3;
    if (this.away() && relaying) {
      const what = s.slow ? '塞車還在' : '煞車燈還在傳';
      if (this.taps > 1) return { lines: two(`你踩了${this.taps}腳`, 'amber', what, 'red') };
      if (!this.returned) return { lines: two('它早就開走了', 'amber', what, 'red') };
    }
    if (this.returned && this.taps === 1 && this.recent > this.earlier * 1.02) return { lines: two('每傳一輪', 'amber', '就再重一點', 'red') };
    if (this.reach && !relaying && spread > FLAT && !core.cars.some((c) => c.lit)) {
      return { lines: two('煞車燈熄了', 'amber', '還有點晃', 'amber') };
    }
    if (this.reach > 1) return { lines: two('後面跟著踩', 'red', '再後面也踩', 'red') };
    if (this.reach && !core.cars.some((c) => c.lit)) return { lines: two('後面跟著踩', 'red', '再後面沒事', 'amber') };
    if (core.time - this.tappedAt < 6) return { lines: two('輕踩煞車', 'amber', '看後面怎樣', 'amber') };
    return { lines: two(spread > FLAT ? '還有點晃' : '快要平了', 'amber', '看它散不散', 'amber') };
  }

  private jammed(unrolled: boolean): Speech {
    const { core, page } = this;
    const jams = core.jams();
    // 快被熨平的時候收工，會有一陣子沒有人停著
    if (!jams.length) {
      const { max, min } = core.snapshot();
      return { lines: two(`過了${this.elapsed()}`, 'amber', max - min > FLAT ? '波還沒散' : '快要平了', 'amber'), live: true };
    }
    if (this.origin?.cause === 'tap' && this.taps === 1 && !this.returned && this.away()) {
      return { lines: two('它早就開走了', 'amber', '塞車還在', 'red') };
    }
    const meters = Math.round(jams.reduce((sum, j) => sum + j.length, 0) / 5) * 5;
    const n = core.cars.length;
    const pages: SignLine[][] = [
      jams.length > 1
        ? two(`塞成${jams.length}段`, 'amber', `共${meters}公尺`, 'red')
        : two(`過了${this.elapsed()}`, 'amber', `回堵${meters}公尺`, 'red'),
      two('沒事故沒施工', 'amber', this.stopped.size === n ? `${n}台都停過` : '輪流進去停', 'red'),
      unrolled ? two('往下是時間', 'amber', '最下面是現在', 'amber') : two('中間是紀錄', 'amber', '越裡面越早', 'amber'),
      two('派一台自駕車', 'teal', this.tried ? '再試一次' : '試試看', 'teal'),
    ];
    const blame = this.blame();
    if (blame) pages.splice(1, 0, blame);
    const at = page % pages.length;
    return { lines: pages[at], live: at === 0, loop: true };
  }

  /** 這場塞車是誰弄出來的 */
  private blame(): SignLine[] | null {
    switch (this.origin?.cause) {
      case 'greedy': return two('你開太快', 'amber', '才塞回來的', 'red');
      case 'block': return two('你剛剛擋路', 'amber', '才塞成這樣', 'red');
      case 'again':
        return this.taps ? two('本來散了', 'amber', '又塞回來了', 'red') : two('這次你沒踩', 'amber', '它自己長回來', 'red');
      case 'recall':
        return this.taps ? two('收工沒多久', 'amber', '就塞回來了', 'red') : two('這次你沒踩', 'amber', '它自己長回來', 'red');
      default: return this.taps > 1 ? two(`你踩了${this.taps}腳`, 'amber', '都算你的', 'amber') : null;
    }
  }

  private driving(): Speech {
    const { core } = this;
    const { car, speed } = core.steady!;
    const s = core.snapshot();
    const origin = this.origin;
    const within = (at: number, seconds: number) => at >= 0 && core.time - at < seconds;
    // 平了以後才又塞起來的
    if (origin && origin.at > this.dispatchedAt && this.steeredAt < origin.at) {
      if (origin.cause === 'greedy') return { lines: two('太貪心', 'amber', '又塞回來了', 'red') };
      if (origin.cause === 'tap') {
        if (s.slow >= 3 && core.time - origin.at > 8) return { lines: two('你又踩一腳', 'amber', '又塞起來了', 'red') };
        return { lines: two('你又踩一腳', 'amber', '看它怎麼收', 'teal') };
      }
    }
    if (this.steeredAt < 0 && core.time - this.dispatchedAt < 30) return { lines: two('自駕車上路', 'teal', '你決定車速', 'amber') };
    const n = core.cars.length;
    const tooFast = speed > cruise(n) * TOO_FAST;
    if (within(this.stuckAt, 40)) {
      return { lines: tooFast ? two('開太快了', 'amber', '一樣撞進車陣', 'red') : two('這波沒躲掉', 'amber', '再撐一下', 'teal') };
    }
    if (within(this.absorbedAt, 25)) return { lines: two('前面停了它沒停', 'teal', '波到這就沒了', 'amber') };
    const jamAhead = core.cars.some((c, i) => c.v < SLOW && (i - car + n) % n <= n / 2);
    if (tooFast && jamAhead) return { lines: two('開這麼快', 'amber', '前面就是車陣', 'red') };
    if (core.gap(car) > 24) return { lines: two('前面空出來了', 'teal', '它不急著追', 'amber') };
    return { lines: two('不急著追', 'teal', '慢慢開', 'amber') };
  }

  private flat(): Speech {
    const { core, page } = this;
    const { mean, max, min } = core.snapshot();
    if (this.origin?.cause === 'tap') return { lines: two('你又踩一腳', 'amber', '看它怎麼收', 'teal') };
    // 小晃動看平均，才不會一直換句；晃得大就馬上說
    const spread = max - min;
    if (spread > FLAT * 3 || (this.recent > FLAT * 2 && spread > FLAT)) {
      return core.steady!.speed > mean + 0.3
        ? { lines: two('後面在跟上', 'teal', '等它穩住', 'amber') }
        : { lines: two('還有點晃', 'amber', '等它穩住', 'amber') };
    }
    if (mean * KMH < 6.8) return { lines: two('平是平了', 'green', '慢到想下車', 'amber') };
    const speed = line(`均速${kmh(mean)}`, 'green');
    if (mean > cruise(core.cars.length) - 1.4 / KMH) {
      return { lines: [speed, line(page % 2 && this.jamMean ? `塞著時才${kmh(this.jamMean)}` : '快到頂了', 'amber')], live: true, loop: true };
    }
    return page % 2
      ? { lines: [speed, line('慢慢加速看看', 'amber')], live: true, loop: true }
      : { lines: two('熨平了', 'green', '慢慢加速看看', 'amber') };
  }

  /** 油門拉到底：大家車速都一樣，但那不叫平 */
  private crawl(speed: number): Speech {
    const { max, min } = this.core.snapshot();
    if (speed < 0.1) {
      return max < 1 / KMH
        ? { lines: two('全部陪你停', 'red', '這叫路障', 'amber') }
        : { lines: two('你停在路中間', 'amber', '後面只好停', 'red') };
    }
    return max - min < FLAT
      ? { lines: two('全部陪你爬', 'red', speed < 4 ? '用走的比較快' : '跟走路差不多', 'amber') }
      : { lines: two('你開這麼慢', 'amber', '後面只好排隊', 'red') };
  }

  /** 被點的那台已經開走，現在沒有塞到 */
  private away(): boolean {
    const [first] = this.core.culprits;
    const it = this.core.cars[first];
    return !!it && !it.lit && it.v > SLOW && it.odo - this.odoAtTap > 25;
  }

  private elapsed(): string {
    const t = this.core.time - (this.origin?.at ?? 0);
    return t < 60 ? `${Math.max(1, Math.floor(t / 10)) * 10}秒` : `${Math.floor(t / 60)}分鐘`;
  }

  /** 圓心的三行 */
  hole(): { cap: string; num: string; unit: string } {
    const { core, phase, origin } = this;
    const mean = kmh(core.snapshot().mean);
    if (phase === 'calm') return { cap: '每台都開', num: mean, unit: 'km/h' };
    if (!origin || phase === 'driving' || phase === 'flat') return { cap: '平均車速', num: mean, unit: 'km/h' };
    const caps: Record<Cause, string> = {
      tap: this.taps > 1 ? '第一腳之後' : '那一腳之後',
      greedy: '塞回來之後',
      block: '你擋路之後',
      recall: '自駕車收工',
      again: '又塞回來之後',
    };
    const t = Math.max(0, core.time - origin.at);
    return {
      cap: caps[origin.cause],
      num: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`,
      unit: `平均 ${mean} km/h`,
    };
  }

  /** 「就是它」掛在哪台車上。不只一台、已經平過、或自駕車上路了，就不掛 */
  get culprit(): number {
    const { culprits, steady } = this.core;
    const telling = this.phase === 'spreading' || this.phase === 'jammed';
    return telling && !steady && culprits.size === 1 ? [...culprits][0] : -1;
  }

  /** 「塞車」掛在哪一段。near 是牌子現在的位置：有兩段的時候不要跳來跳去 */
  jam(near: number | null): Jam | null {
    const { core, phase } = this;
    if (phase !== 'spreading' && phase !== 'jammed' && phase !== 'driving') return null;
    if (core.steady && core.steady.speed < SLOW) return null;
    const { slow, max, min } = core.snapshot();
    if (slow < 3 || max - min < 6 / KMH) return null;
    const away = (j: Jam) => Math.abs((((j.center - (near ?? 0) + RING * 1.5) % RING) + RING) % RING - RING / 2);
    const score = (j: Jam) => j.cars - (near === null ? 0 : away(j) * 0.15);
    return core.jams().reduce<Jam | null>((best, j) => (!best || score(j) > score(best) ? j : best), null);
  }

  /** 存成照片的時候，看板上該留哪一句：要離開這一頁也看得懂 */
  caption(): SignLine[] {
    const { core, phase } = this;
    const n = core.cars.length;
    const { mean, slow } = core.snapshot();
    const crawling = core.steady && core.steady.speed < SLOW;
    if (phase === 'calm') return two('車流順暢', 'green', `${n}台一起開`, 'amber');
    if (phase === 'faded') return two('自己散了', 'green', `${n}台一起開`, 'amber');
    if (phase === 'flat' && !crawling) return two('熨平了', 'green', `均速${kmh(mean)}`, 'amber');
    if (phase === 'driving' || crawling) return two('自駕車上路', 'teal', slow ? '塞車還沒散' : '快要平了', 'amber');
    const meters = Math.round(core.jams().reduce((sum, j) => sum + j.length, 0) / 5) * 5;
    return two(`過了${this.elapsed()}`, 'amber', meters ? `回堵${meters}公尺` : '煞車燈還在傳', 'red');
  }
}

/** 數字跳動不算換句 */
export const key = (speech: Speech): string => speech.lines.map((l) => l.text.replace(/[\d.]+/g, '#')).join('，');
