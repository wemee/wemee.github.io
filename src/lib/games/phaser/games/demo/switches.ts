/**
 * 十個開關：名字、那個數字、為什麼有用，還有目前開了哪些。
 * 遊戲規則不認識這個檔案；畫面與聲音來這裡問「現在開了嗎、數字多少」。
 */
export type SwitchId =
  | 'hitstop' | 'sound' | 'shake' | 'squash' | 'splash' | 'trail' | 'gravity' | 'color' | 'camera' | 'music';

export interface Switch {
  id: SwitchId;
  /** 兩個字，印在按鍵和箱子上 */
  name: string;
  color: string;
  /** 數字的預設值與範圍 */
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  /** 畫面上寫 45％，程式裡是 0.45 */
  per?: number;
  /** 這個數字打完一杯自己會換，沒有「原本」可言 */
  rolls?: boolean;
  /** 開關剛打開時講的一句 */
  line: string;
  /** 價目表上的完整說明 */
  why: string;
}

/** 順序就是打到的順序：最有感的先來，上色故意排第八，配樂最後 */
export const SWITCHES: Switch[] = [
  {
    id: 'hitstop', name: '頓格', color: '#ff6a3d', value: 80, min: 0, max: 300, step: 10, unit: '毫秒',
    line: '打中的那一瞬間，時間停一下。',
    why: '拳頭碰到箱子的那一格停住，眼睛才來得及看到「有打到」。停掉的時間後面會偷偷補跑回來，所以一場不會變長。拉到 200 以上，你會覺得是電腦當了。',
  },
  {
    id: 'sound', name: '音效', color: '#ffc21a', value: 4, min: 1, max: 4, step: 1, unit: '層',
    line: '啪、咚、滋、叮，四個聲音疊成一拳。',
    why: '一拳不是一個聲音。先是脆的，再來是重的，然後是果肉爛掉的，打得準才有最後那一聲亮的。只留一層聽聽看，像在敲桌子。',
  },
  {
    id: 'shake', name: '震動', color: '#ff8fb0', value: 12, min: 0, max: 60, step: 1, unit: '像素',
    line: '拳頭有多重，看畫面抖多少。',
    why: '螢幕不會痛，只好讓它抖。重點不是抖多大，是停得多快：前面一大下，十分之一秒內收乾淨。拉到 60，你會想關掉它。',
  },
  {
    id: 'squash', name: '壓扁', color: '#8fd14a', value: 45, min: 0, max: 90, step: 5, unit: '％', per: 100,
    line: '硬的東西變軟，就活了。',
    why: '動畫師叫它壓縮與拉伸。打到的時候變扁，飛出去的時候拉長，體積看起來一樣。出拳前手往後縮一下，也算在這裡面。',
  },
  {
    id: 'splash', name: '噴汁', color: '#ff5aa5', value: 22, min: 0, max: 90, step: 2, unit: '滴',
    line: '打爛了，總要噴出一點什麼。',
    why: '粒子告訴你力氣往哪個方向去了。噴在牆上的不要急著擦掉，那是你打過的證據。',
  },
  {
    id: 'trail', name: '殘影', color: '#a98bff', value: 6, min: 0, max: 16, step: 1, unit: '格',
    line: '太快看不清楚，就把經過的地方留下來。',
    why: '飛一趟不到半秒，眼睛只抓得到幾格。把前面幾格淡淡地留著，路線就看得懂了。',
  },
  {
    id: 'gravity', name: '重力', color: '#3fc7c0', value: 2, min: 1, max: 4, step: 0.1, unit: '次方',
    line: '出發和抵達的時間都沒變，只改中間怎麼走。',
    why: '1 次方是等速，像電梯。2 次方就是東西真的在掉的樣子。箱子到拳頭前面的那一刻一步都沒差，只是最後那段變快，你會覺得它有重量。',
  },
  {
    id: 'color', name: '上色', color: '#ff4f5e', value: 1, min: 1, max: 6, step: 1, unit: '號口味', rolls: true,
    line: '原來那些灰箱子是水果。',
    why: '很多人以為好玩是畫面漂亮換來的。所以它排第八個，前面七個都是灰方塊給你的。不信就只開它一個，漂亮，然後很無聊。',
  },
  {
    id: 'camera', name: '鏡頭', color: '#5aa9ff', value: 6, min: 0, max: 40, step: 1, unit: '％', per: 100,
    line: '看戲的人往前傾了一下。',
    why: '打中的時候往那邊推近一點點，馬上退回來。小到你不會注意，關掉卻覺得哪裡怪怪的。連打越長，它靠得越近。',
  },
  {
    id: 'music', name: '配樂', color: '#ffe14d', value: 8, min: 1, max: 24, step: 1, unit: '拳一層',
    line: '慢、慢、恰恰恰。箱子從頭到尾都這樣掉，你剛剛聽不到而已。',
    why: '這個遊戲從第一個灰箱子開始就是照恰恰的拍子掉的。配樂沒有改任何東西，它只是讓你聽見。連打每多幾下就多疊一層樂器，漏掉就全部散掉，所以你捨不得斷。',
  },
];

export const switchById = (id: SwitchId) => SWITCHES.find((s) => s.id === id)!;

/** 現在的狀態。on 要看單顆開關，也要看總開關 */
export function createBoard() {
  const on = new Set<SwitchId>();
  const value = Object.fromEntries(SWITCHES.map((s) => [s.id, s.value])) as Record<SwitchId, number>;
  const listeners = new Set<(id?: SwitchId) => void>();
  let power = true;
  /** 有顏色的箱子可不可以幫忙開。自己挑過之後就不行，不然「只開這一個」打沒幾拳就不是只開這一個了 */
  let giving = true;
  const tell = (id?: SwitchId) => listeners.forEach((f) => f(id));
  const replace = (ids: Iterable<SwitchId>) => {
    const next = [...ids];
    on.clear();
    next.forEach((id) => on.add(id));
    power = true;
    tell();
  };
  const next = () => SWITCHES.find((s) => !on.has(s.id));
  const tuned = (id: SwitchId) => {
    const s = switchById(id);
    return !s.rolls && value[id] !== s.value;
  };

  return {
    /** 這個效果現在有沒有作用 */
    is: (id: SwitchId) => power && on.has(id),
    /** 這顆按鍵有沒有按下去（總開關關掉時按鍵還是記得） */
    pressed: (id: SwitchId) => on.has(id),
    value: (id: SwitchId) => value[id],
    get power() {
      return power;
    },
    get count() {
      return on.size;
    },
    get giving() {
      return giving;
    },
    /** 現在打中有顏色的箱子會打開哪一個。沒有的話，那就只是普通箱子 */
    gift: () => (power && giving ? next()?.id : undefined),
    set(id: SwitchId, turn: boolean) {
      if (on.has(id) === turn) return;
      if (turn) on.add(id);
      else on.delete(id);
      tell(id);
    },
    setPower(turn: boolean) {
      if (power === turn) return;
      power = turn;
      tell();
    },
    /** 使用者自己按一顆。灰色的時候按哪一顆就只接回哪一顆，這樣才比得出來 */
    pick(id: SwitchId, turn = !(power && on.has(id))) {
      giving = false;
      if (!power) return replace([id]);
      if (turn) on.add(id);
      else on.delete(id);
      tell(id);
    },
    /** 使用者要求只開這幾個 */
    only(ids: Iterable<SwitchId>) {
      giving = false;
      replace(ids);
    },
    /** 回到一箱一箱打開的那一場，已經開過的接回來 */
    resume(ids: Iterable<SwitchId> = []) {
      giving = true;
      replace(ids);
    },
    tune(id: SwitchId, next: number) {
      const { min, max, step } = switchById(id);
      const snapped = Math.round(Math.min(max, Math.max(min, next)) / step) * step;
      const clean = Number(snapped.toFixed(2));
      if (clean === value[id]) return;
      value[id] = clean;
      tell(id);
    },
    /** 這個數字是不是被拖離原本的位置了 */
    tuned,
    get touched() {
      return SWITCHES.some((s) => tuned(s.id));
    },
    /** 數字放回原本的位置，不給 id 就是全部。回傳有沒有真的動到 */
    restore(...ids: SwitchId[]) {
      const moved = (ids.length ? ids : SWITCHES.map((s) => s.id)).filter(tuned);
      for (const id of moved) value[id] = switchById(id).value;
      moved.forEach(tell);
      return moved.length > 0;
    },
    onChange(listener: (id?: SwitchId) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
export type Board = ReturnType<typeof createBoard>;
