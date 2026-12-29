/**
 * 巷口鄰居群。誰說話看每棟的感覺程度；說什麼看個性和記性：先前笑過別人的，輪到自己叫的時候會被還回來。
 * 0 透天：阿義伯嘴硬、阿好姨拆他台。1 公寓：淑芬管群、記恨那台車；小陳永遠剛醒。2 大樓：Kevin 心疼房貸、Vivian 顧她的酒。3 是你。
 */
import type { Level } from './core';

export type Mood = 'murmur' | 'shout' | 'mild' | 'deny' | 'still';
export interface Message { who: number; name: string; text: string; mood: Mood }

const PEOPLE = [['阿義伯', '阿好姨'], ['9 樓淑芬', '8 樓小陳'], ['29 樓 Kevin', '27 樓 Vivian'], ['你', '你']];
/** [誰說的, 說什麼] */
type Line = [0 | 1, string];
/** 不認帳的話。back 是日後被還的那一句；to 是只對那一棟說 */
interface Denial { line: Line; back?: string; to?: number }

const LINES: Record<Exclude<Mood, 'deny'>, Line[][]> = {
  murmur: [
    [[0, '欸'], [1, '門在響，你去看']],
    [[0, '嗯？'], [1, '我是不是還在作夢'], [0, '晾衣桿在動']],
    [[0, '欸？'], [1, '我的酒自己在轉'], [0, '是我頭暈嗎'], [1, '好像越來越大']],
  ],
  shout: [
    [[1, '鐵門整片在響！'], [0, '很大欸！！'], [1, '水塔在叫！'], [0, '我衝出來了！'], [1, '他穿我的拖鞋！'], [0, '還在搖！']],
    [[1, '魚缸的水灑出來了'], [0, '衣服全部在甩！'], [1, '魚看起來很生氣'], [0, '還在搖！']],
    [[1, '吊燈在盪鞦韆！'], [0, '我椅子自己滑走了'], [1, '酒倒了！！'], [0, '房貸還有二十八年'], [1, '還在晃！'], [0, '我抱著柱子'], [1, '柱子也在晃！'], [0, '到底停了沒！']],
  ],
  mild: [
    [[0, '有一下下啦'], [1, '有，小小的'], [0, '有那麼誇張嗎']],
    [[0, '有一點點'], [1, '有，一點點'], [0, '我們家每次都一點點'], [1, '又是一點點']],
    [[0, '有一點點'], [1, '慢慢的，有一點'], [0, '沒那麼誇張吧']],
  ],
  still: [
    [[0, '停了，嚇死'], [1, '停了，他剛剛鞋子穿反'], [0, '停了啦']],
    [[0, '停了。車還擋著'], [0, '停了。車還在']],
    [[0, '我這邊還在晃'], [1, '還沒停欸'], [0, '到底要晃多久']],
  ],
};
/** 每一次搖，第一個喊的那句 */
const FIRST = [['有地震！！', '又來了！！', '還有！！'], ['有地震！！', '又來了！！'], ['有地震！！', '這次真的有！！', '又有了！！']];
const DENY: Denial[][] = [
  [
    { line: [0, '你是不是喝酒'], back: '阿伯，換你喝了？' },
    { line: [1, '有嗎？我以為是垃圾車'], back: '這次也是垃圾車嗎' },
    { line: [0, '住那麼高幹嘛'], back: '住那麼矮也會喔', to: 2 },
    { line: [1, '他在打呼，他不知道'] },
    { line: [0, '我走出去看，路燈沒動'] },
    { line: [1, '電風扇開太大吧'] },
    { line: [0, '我家麻將都沒倒'] },
  ],
  [
    { line: [0, '這裡是公告群，不要洗版'], back: '這則可以公告嗎' },
    { line: [1, '是隔壁在搬東西吧'], back: '隔壁又在搬喔' },
    { line: [1, '難怪我夢到在坐船'], to: 2 },
    { line: [0, '哪有'], back: '淑芬，哪有？' },
    { line: [1, '沒什麼感覺欸'] },
    { line: [0, '有在晃的私訊'] },
  ],
  [
    { line: [0, '哪有'], back: '你剛剛不是說哪有' },
    { line: [1, '沒有啊，我的酒沒動'], back: '酒還好嗎' },
    { line: [0, '我這邊很穩'], back: '不是很穩嗎' },
    { line: [0, '阿伯你作夢喔'], back: '換你作夢了齁', to: 0 },
    { line: [1, '沒有，夜景很漂亮'] },
    { line: [1, '真的沒有'] },
  ],
];
/** 同一棟又叫了，別人懶得理。一次搖最多講一句 */
const AGAIN = [['阿伯又來了', '阿伯，第三次了'], ['淑芬今天很有精神'], ['樓上的又在叫', '又是三十樓']];
/** 一個一個講完就不講了，同一種笑話不講第二次 */
const LATE = ['我剛醒，怎麼了', '那我繼續睡', '你們可以約好一起搖嗎', '有人要買早餐嗎'];
/** 收在最後才輪到公寓的時候 */
const FINALLY = '終於輪到我們了！！';

export interface Scene { levels: Level[]; feel: number[]; fits: number; yells: boolean[]; shaking: boolean }
/** 排好的台詞：[等幾秒, 誰, 說什麼, 語氣] */
export type Script = [number, `${0 | 1 | 2 | 3}${0 | 1}`, string, Mood?][];

export class Chat {
  private last = -9;
  private shouted = -99;
  private shouter = -1;
  private spoke = [-9, -9, -9];
  private answered = [true, true, true];
  private used = new Map<string, number>();
  private settled = true;
  private late = Infinity;
  private quietly = true;
  private bored = false;
  private murmurs = 0;
  /** 這次搖，每一棟回過幾次嘴 */
  private replies = [0, 0, 0];
  /** 誰笑過誰、還沒被還的 */
  private grudges: { by: number; to: number; back: string }[] = [];
  /** 哪一棟叫過幾次 */
  readonly shouts = [0, 0, 0];
  private script: { at: number; m: Message }[] = [];

  /** 換一次搖，輪到誰說話重新算；台詞和恩怨都接著往下 */
  begin() { this.settled = false; this.shouted = -99; this.shouter = -1; this.answered = [true, true, true]; this.late = Infinity; this.quietly = true; this.bored = false; this.murmurs = 0; this.replies = [0, 0, 0]; }

  /** 照順序說完這幾句，中間不插嘴 */
  tell(time: number, lines: Script) {
    let at = Math.max(time, this.script.at(-1)?.at ?? 0);
    for (const [wait, who, text, mood = 'murmur'] of lines) this.script.push({ at: (at += wait), m: { who: +who[0], name: PEOPLE[+who[0]][+who[1]], text, mood } });
  }
  hush() { this.script = []; this.settled = true; this.late = Infinity; }
  get busy() { return this.script.length > 0 || this.late < Infinity; }

  tick(time: number, s: Scene): Message | null {
    if (this.script.length) {
      if (time < this.script[0].at) return null;
      const { m } = this.script.shift()!;
      this.last = time;
      if (m.mood === 'shout' && s.shaking && s.yells[m.who]) {
        // 劇本裡喊的也算這次搖有人叫了，後面才不會又從「欸」重來
        this.shouter = m.who; this.shouted = this.spoke[m.who] = time; this.shouts[m.who]++;
        this.answered = this.replies.map((r, i) => i === m.who || r >= 2);
      }
      return m;
    }
    const quiet = time - this.last, { levels, feel, fits, yells } = s;
    if (!s.shaking) {
      if (!this.settled && quiet >= 0.9) {
        this.settled = true;
        if (this.shouter >= 0) {
          // 小陳沒醒著參與的話，過一陣子才冒出來
          if (this.quietly && (this.used.get('late') ?? 0) < LATE.length) this.late = time + 2.2;
          return this.say(time, this.shouter, 'still');
        }
      }
      if (time >= this.late) { this.late = Infinity; this.last = time; return this.line(1, [1, LATE[this.next('late')]], 'murmur'); }
      return null;
    }
    const loud = [0, 1, 2].filter((k) => yells[k]).sort((a, b) => feel[b] - feel[a]);
    for (const k of loud) {
      const fresh = this.shouter !== k, first = fresh || time - this.shouted > 6;
      if (quiet < (first ? 0.35 : 0.75) || time - this.spoke[k] < (first ? 0.5 : 2.6)) continue;
      if (fresh) this.shouts[k]++;
      this.shouted = time;
      this.shouter = k;
      // 同一次搖，每棟最多回兩次嘴，剩下的時間留給正在晃的人
      this.answered = this.replies.map((r, i) => i === k || r >= 2 || (r > 0 && time - this.spoke[i] < 5));
      if (k === 1) this.quietly = false;
      if (!fresh) return this.say(time, k, 'shout');
      this.last = this.spoke[k] = time;
      const n = this.shouts[k];
      return this.line(k, [0, k === 1 && n === 1 && this.shouts[0] && this.shouts[2] ? FINALLY : FIRST[k][(n - 1) % FIRST[k].length]], 'shout');
    }
    if (time - this.shouted < 6) {
      // 有仇的先報，再來是差最多的那棟回嘴
      if (quiet < 0.8) return null;
      const hurt = this.grudges.findIndex((g) => g.by === this.shouter && !this.answered[g.to] && levels[g.to] < 3);
      if (hurt >= 0) {
        const [{ to, back }] = this.grudges.splice(hurt, 1);
        this.answered[to] = true; this.replies[to]++;
        this.last = this.spoke[to] = time;
        return this.line(to, [0, back], 'deny');
      }
      const next = [0, 1, 2].filter((k) => !this.answered[k] && levels[k] < 3).sort((a, b) => feel[a] - feel[b])[0];
      if (next === undefined) return null;
      this.answered[next] = true; this.replies[next]++;
      if (levels[next] === 2) return this.say(time, next, 'mild');
      const again = AGAIN[this.shouter][this.shouts[this.shouter] - 2];
      if (again && !this.bored) { this.bored = true; this.last = this.spoke[next] = time; return this.line(next, [0, again], 'deny'); }
      return this.say(time, next, 'deny');
    }
    // 還沒人叫：跟著這個節奏慢慢晃起來的那棟先冒泡
    if (this.murmurs < 5 && fits !== this.shouter && levels[fits] >= 1 && time - this.spoke[fits] > 1.9 && quiet > 0.8) { this.murmurs++; return this.say(time, fits, 'murmur'); }
    return null;
  }

  private next(key: string) { const n = this.used.get(key) ?? 0; this.used.set(key, n + 1); return n; }
  private line(who: number, [person, text]: Line, mood: Mood): Message { return { who, name: PEOPLE[who][person], text, mood }; }

  private say(time: number, who: number, mood: Mood): Message {
    this.last = this.spoke[who] = time;
    if (mood === 'deny') {
      const pool = DENY[who].filter((d) => d.to === undefined || d.to === this.shouter);
      // 還沒說過的先說
      const pick = pool.reduce((a, b) => ((this.used.get(b.line[1]) ?? 0) < (this.used.get(a.line[1]) ?? 0) ? b : a));
      this.next(pick.line[1]);
      if (pick.back && this.shouter >= 0) this.grudges.push({ by: who, to: this.shouter, back: pick.back });
      return this.line(who, pick.line, mood);
    }
    const pool = LINES[mood][who];
    return this.line(who, pool[this.next(mood + who) % pool.length], mood);
  }
}

/** 你在群組裡說一句 */
export const mine = (text: string): Message => ({ who: 3, name: '你', text, mood: 'murmur' });

/** 每動一次球，三十樓回一句。short 太短、close 快到了、snug 對上了、long 拉過頭 */
export type Tune = 'short' | 'close' | 'snug' | 'long';
export const BALL_TALK: Record<Tune, Script> = {
  short: [[0, '21', '誰調的！！', 'shout'], [0, '20', '這顆多少錢買的', 'shout'], [0, '21', '球剛剛經過我家窗戶'], [0, '20', '我要去睡車上', 'shout'], [0, '21', '球又經過我家了']],
  close: [[0, '20', '欸，好像好一點'], [0, '21', '再一點點'], [0, '20', '就快了']],
  snug: [[0, '21', '別動！！', 'shout'], [0, '20', '對，就這樣']],
  long: [[0, '20', '又開始晃了'], [0, '21', '拉過頭了啦'], [0, '20', '球快垂到我家陽台了'], [0, '21', '往回一點']],
};

export const STORY = {
  /** 牛的眼睛睜開 */
  eyes: [[0.5, '01', '地底下好像有東西'], [1.1, '10', '誰養的']] as Script,
  /** 貓放到哪棟，哪棟說一句；透天只在牠暈著被抱回來的時候講 */
  catOn: ['牠走路歪歪的', '頂樓不可以養貓', '誰的貓在我們樓頂'],
  /** 被你搖過很多次了，這次多了車，和從三十樓看下去的樣子 */
  car: [[0.1, '00', '又來了！！', 'shout'], [1, '10', '擋巷口那台在叫！！', 'shout'], [1.1, '10', '擋路還敢叫'], [1.2, '20', '我從樓上看，阿伯家在跳']] as Script,
  /** 近的那次，公寓樓頂其實偏得比透天多 */
  lean: [[0.4, '11', '我們家歪比較多欸'], [1.2, '10', '慢慢歪的不算']] as Script,
  /** 貓在三十樓頂暈船，叫你去抱 */
  sick: [[0, '21', '樓頂那隻貓在暈船'], [1.1, '10', '誰去抱一下']] as Script,
  snore: [
    [0.5, '21', '又在晃了'], [0.9, '00', '哪有'], [1, '20', '晃兩個小時了，沒人信'], [1.1, '01', '那是牛在打呼'],
    [1.1, '20', '101 有掛一顆球，我們也掛'], [1.1, '10', '掛哪'], [0.7, '20', '外面'],
  ] as Script,
  worse: [[1.6, '21', '掛了更晃！！', 'shout'], [1.2, '20', '……繩子是不是要調'], [1.2, '00', '哪有晃']] as Script,
  calm: [[0.2, '20', '停了'], [1, '21', '停了！！', 'shout'], [1.2, '00', '換你們那顆球在晃'], [1.2, '20', '讓它晃'], [1.4, '10', '那顆算公設嗎']] as Script,
  /** 從別人傳來的網址進來的：先搖再說 */
  asked: [[1, '10', '所以你家幾樓？']] as Script,
  /** 剛掛了球，又來一次遠的 */
  hung: [[0.6, '20', '球不是掛了嗎！！', 'shout']] as Script,
  you: [[0.6, '10', '群組七個人'], [1.1, '10', '有一個從頭到尾已讀'], [1.1, '11', '誰'], [1, '10', '就你。你家幾樓？']] as Script,
  right: [[0.8, '00', '這個厲害'], [1.1, '10', '已讀的比你們都清楚']] as Script,
  wrong: [[0.8, '01', '你看是誰在叫啦'], [1.1, '11', '原來不是只有我沒醒']] as Script,
  plate: [[1.6, '10', '等一下'], [1.2, '10', '擋巷口那台是不是你的']] as Script,
  sorry: [[0.7, '10', '……'], [0.9, '00', '找到了！！', 'shout'], [1, '11', '那我可以睡了嗎']] as Script,
  no: [[0.8, '10', '車牌我有拍'], [1.1, '01', '開走了開走了'], [1, '11', '那我可以睡了嗎']] as Script,
};
