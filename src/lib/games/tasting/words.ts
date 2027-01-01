/**
 * 所有台詞與介面文字。字型 `Tasting Sign` 只收得到這裡和 view/ 出現過的字，改完要 npm run fonts sign。
 * 註解裡的字不會進字型。
 */
import type { Luck } from './days';
import type { Line } from './replay';
import type { ClerkId, Order, Scene, TrickId } from './types';

export const TITLE = '我看看就好';
export const LEAD = '月底了。靠試吃撐到發薪日。';
export const START = { touch: '滑一下，換你', keys: '按方向鍵，換你' };

export const NAME: Record<ClerkId, string> = { jerky: '肉乾姐', mochi: '麻糬妹', milk: '鮮乳哥', orange: '柳丁弟' };
export const GOODS: Record<ClerkId, string> = { jerky: '肉乾', mochi: '麻糬', milk: '鮮乳', orange: '柳丁' };
export const THEY: Record<ClerkId, string> = { jerky: '她', mochi: '她', milk: '他', orange: '他' };
export const WHEN: Record<Scene, string> = { day: '平日下午', sale: '週年慶', closing: '打烊後' };
const FLOOR: Record<Scene, string> = { day: 'B1', sale: 'B2', closing: 'B3' };
const SCENES: readonly Scene[] = ['day', 'sale', 'closing'];
export const sceneOf = (level: number): Scene => SCENES[level % 3];
export const floorOf = (level: number) => FLOOR[sceneOf(level)];
/** 三層逛完隔天再來 */
export const whenOf = (level: number) => (level < 3 ? WHEN[sceneOf(level)] : `第${level < 6 ? '二' : level < 9 ? '三' : level < 12 ? '四' : '好幾'}天`);

/* ---------- 店員講話 ---------- */

/** 第一次出場 */
export const HELLO: Record<ClerkId, string> = {
  jerky: '試一塊，不買沒關係。',
  mochi: '您好，慢慢看喔。',
  milk: '鮮乳，喝喝看。',
  orange: '歡、歡迎光臨。',
};

/** 平常偶爾一句。有幾句偷偷把規矩講出來了 */
export const CHATTER: Record<ClerkId, readonly string[]> = {
  jerky: ['剛剛那塊好吃齁？', '我記得你，你昨天也來。', '躲什麼，我又不會吃你。', '你站那邊不要動。', '走那麼快會噎到。', '真空包，放得到發薪日。', '我有在數喔。'],
  mochi: ['您要往這邊走對不對？', '我沒有在追您喔。', '我先去前面等您。', '要不要辦會員？', '三盒一起帶比較划算。', '咦，您怎麼轉彎了。', '麻糬不等人的喔。'],
  milk: ['肉乾姐在哪，我對一下。', '我從另外一邊過去。', '一杯三十毫升，不用錢。', '這瓶後天到期，我也是。', '照理說他會走這裡。', '奇怪，算出來在牆裡。'],
  orange: ['我今天第一天。', '他過來了他過來了。', '甜的。應該是甜的。', '請問你要試……沒事。', '不買真的沒關係。', '可以站遠一點嗎？', '我、我去顧攤。', '店長說要看著客人的眼睛。'],
};

export const CHEAPER = '算便宜一點啦！';
export const PANIC: Record<ClerkId, string> = { jerky: '不要喊那麼大聲！', mochi: '這個我不能決定耶！', milk: '這已經是成本了！', orange: '我不知道，我第一天！' };
/** 同一次殺價，第一個、第二個、第三個、第四個被你問到的人 */
export const DEAL = ['我去問一下店長。', '我也去問一下。', '那我也去。', '店長今天好忙。'] as const;
/** 從服務台回來 */
export const BACK_AGAIN: Record<ClerkId, string> = { jerky: '店長說只有這次。', mochi: '店長說可以辦會員。', milk: '店長說我不用問他。', orange: '店長不在。' };
/** 時間到，回去顧攤 */
export const REST: Record<ClerkId, string> = { jerky: '我先回去顧攤。', mochi: '您先逛喔。', milk: '我去補貨。', orange: '得救了。' };

/** 攔下你的那一句，第一次、第二次、第三次 */
export const PITCH: Record<ClerkId, readonly string[]> = {
  jerky: ['帶一包啦，送禮自用兩相宜。', '又是你，老樣子齁？', '家裡人多，再一包。'],
  mochi: ['幫您包起來囉，一百。', '上次那盒吃完了嗎？', '三盒湊滿了，恭喜您。'],
  milk: ['一瓶一百，袋子送你。', '早晚各一瓶，剛好。', '你的骨頭會謝謝你。'],
  orange: ['呃……一百。對不起。', '怎、怎麼又是你。', '謝謝你，我今天業績都靠你。'],
};

/* ---------- 看穿 ---------- */

export const WAIT = '等一下。';
/** 時間牌：到了關鍵那一格就換成那件事 */
export const ago = (seconds: number, caught: boolean) => (seconds >= 0.05 ? `${seconds.toFixed(1)} 秒前` : caught ? '被攔下' : '差一點');
export function told({ clerk, rule, from }: Line): string {
  const ta = THEY[clerk];
  if (rule === 'chase') return `${ta}只盯著你腳下這一格。`;
  if (rule === 'ahead') return `${ta}瞄的不是你，是你前面四格。`;
  if (rule === 'flank') return from ? `${ta}從${NAME[from]}身上拉線，\n穿過你前面兩格，再延長一倍。` : `${ta}今天沒有同事可以對，只好盯著你。`;
  if (rule === 'shy') return `離你超過八格，${ta}才敢追。\n靠近了就跑回攤位。`;
  return `${ta}根本沒在追你，\n只是要回去顧攤。`;
}
export const ALONE = [`沒有人指揮他們。`, '是你自己走進去的。'] as const;
export const TRUTH = ['他們沒有商量。', '是你自己走進去的。'] as const;
/** 沒被攔到的那次 */
export const DODGED = ['他們沒有商量。', '是你自己閃掉的。'] as const;
export const GIFT = '這個開關留給你。';
export const WHAT = '剛剛怎麼了？';

/* ---------- 四招 ---------- */

export const TRICKS: readonly TrickId[] = ['yield', 'shoo', 'lure', 'train'];
export const TRICK_NAME: Record<TrickId, string> = { yield: '讓路', shoo: '嚇跑', train: '排隊', lure: '帶走' };
export const HINT: Record<TrickId, string> = {
  yield: '麻糬妹迎面來，你就迎面走過去。',
  shoo: '柳丁弟追你，你就去追他。',
  train: '找一條長的走，讓他們跟在後面。',
  lure: '肉乾姐跟緊你的時候，看鮮乳哥跑去哪。',
};
export const WHY: Record<TrickId, string> = {
  yield: '她瞄你前面四格。\n你迎面走，就到她背後了。',
  shoo: '離他八格內，他就嚇回攤位。',
  train: '排隊了。你走哪，他們就跟哪。',
  lure: '他被同事站的位置帶走了。',
};
export const ALL_TRICKS = '全看穿了。換你來派人。';

/* ---------- 介面 ---------- */

export const UI = {
  saved: '省了', yuan: '元', see: '看穿', duty: '換我當樓管', pause: '暫停', resume: '滑一下或按方向鍵繼續',
  skip: '點一下跳過', skipKeys: '空白鍵跳過', rules: '他們的規矩', mute: '靜音', purse: '錢包',
  again: '再逛一次', share: '分享', saving: '存好了', copied: '複製好了', shareFail: '沒分享成功，再按一次',
  noGpu: '這台的瀏覽器畫不出這間百貨。換一個新一點的，或往下看他們的規矩。', loading: '開店中', reopen: '點一下重新開店',
};
export const eaten = (level: number) => `${floorOf(level)} 吃完了`;
export const purse = (n: number) => `錢包還有 ${n} 張一百元`;

/* ---------- 收據 ---------- */

export const PAPER = {
  shop: '百貨地下街', slip: '購物明細', tasted: '試吃', mouth: '口', each: '份', deal: '殺價成功', times: '次', total: '合計', change: '找零', saved: '省了',
  reach: '逛到', nemesis: '最常攔到你', latest: '最後攔到你', best: '最省紀錄', fresh: '新紀錄', truth: '你說你只是看看。',
};
export const shareText = (bites: number, saved: number, paid: number) => `我說我只是看看。試吃 ${bites} 口，省了 ${saved} 元，最後花了 ${paid} 元。`;

/* ---------- 換你當樓管 ---------- */

export const ORDER: Record<Order, string> = { chase: '盯著他', ahead: '堵前面', flank: '包另一頭', shy: '遠追近閃' };
export const OFF = '放假';
export const DUTY = {
  title: '早會', days: ['第一天', '第二天', '第三天', '自由排班'],
  brief: [
    '四個人都到了。昨天的樓管說，全部盯著他就對了。',
    '柳丁弟請假。三個人要圍住一個。',
    '別層借走兩種牌子，只剩「盯著他」和「遠追近閃」。',
    '樓層、牌子、誰放假，都你決定。',
  ],
  how: '點牌子換口令', open: '開店', close: '收工', floor: '換樓層',
  ran: (s: number) => `他逃了 ${Math.floor(s)} 秒`, fast: '按住快轉',
  queue: '他們在排隊。',
  caught: (s: number, id: ClerkId) => `${NAME[id]}攔到了，${Math.round(s)} 秒。`,
  lost: ['他吃光了，拍拍肚子走人。', '他吃飽了，拍拍肚子走人。'],
  stampWin: '下班', stampLose: '加班',
  rate: (games: number, rate: number) => `同樣派法再開 ${games} 次，攔得到 ${rate}%。`,
  rank: (n: number, all: number) => `${all} 種派法裡排第 ${n}`,
  axis: ['都攔不到', '每次都攔到'], you: '你的派法', one: '一點是一種派法',
  again: '再開一次', change: '換牌子', next: ['明天', '後天', '自由排班'], leave: '回去當客人',
  few: '至少要留兩個人。',
};
export const LUCK: Record<Luck, string> = {
  lucky: '這次運氣好。',
  unlucky: '這次運氣不好，派得其實不錯。',
  solid: '不是運氣。',
  hopeless: '不意外。',
  even: '一半一半，看運氣。',
};
/** 看完成績之後點破的一句。只在條件成立時講 */
export const TIP = {
  queue: '大家都盯著同一格，最後就會走成一排。',
  close: '不敢靠近的人，站遠遠的也算在圍。',
  best: '今天沒有更好的派法了。',
  few: (n: number, all: number) => `${all} 種派法，超過七成的只有 ${n} 種。`,
};

/* ---------- 頁面下方的標題（內文在 Rules.astro，用系統字） ---------- */

export const PAGE = { rules: '他們的規矩', source: '其實是 1980 年的四隻鬼' };
/** 示範圖上的字 */
export const MARKS = '你！肉麻鮮柳';
