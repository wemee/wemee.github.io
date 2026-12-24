/** 報紙和鉛筆說的話。會寫字的都在這裡，字體也是照這個檔案抓的。 */
const NUM = '〇一二三四五六七八九';

/** 0～99 的國字 */
export function han(n: number): string {
  if (n < 10) return n ? NUM[n] : '零';
  const [ten, one] = [Math.floor(n / 10), n % 10];
  return `${ten > 1 ? NUM[ten] : ''}十${one ? NUM[one] : ''}`;
}

export function rocDate(date: string): { date: string; week: string } {
  const [y, m, d] = date.split('-').map(Number);
  const year = Array.from(String(y - 1911), (c) => NUM[Number(c)]).join('');
  const week = '日一二三四五六'[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return { date: `民國${year}年${han(m)}月${han(d)}日`, week: `星期${week}` };
}

export const clock = (seconds: number) => {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(Math.floor);
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
};

/** 十四分鐘、一小時又三分鐘、四十秒 */
export function spell(seconds: number): string {
  if (seconds < 60) return `${han(Math.max(1, Math.round(seconds)))}秒`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${han(minutes)}分鐘`;
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  if (h > 20) return '不知道多久';
  return `${han(h)}小時${m ? `又${han(m)}分` : ''}`;
}

export const DISHES = ['今日特餐', '荷包蛋', '蛋餅', '鐵板麵', '坐到打烊'];

export const SAY = {
  idle: '卡住？點我一下',
  more: '再講白一點',
  tell: '哪一格？',
  /** 這一招的結論是劃掉候選，不是填一格 */
  so: '所以呢？',
  next: '再來呢？',
  skip: '好啦快講',
  yours: '剩哪一格？你來。',
  right: ['對。', '就是它。', '沒錯。', '你看，不用猜。'],
  notThat: '不是喔。再看一次我圈的。',
  still: '就圈起來的那格啊。',
  fixed: '好，繼續。',
  fullWrong: '填滿了，可是有地方不對。點我，我圈給你看。',
  done: '寫完了。再點一份？',
  /** 盤面窄的手機，上面那句的尾巴會被鉛筆壓到 */
  doneShort: '再點一份？',
  sure: '寫到一半，真的要換？再按一次。',
};

/** 號外的大標與小標 */
export function headline(level: number, seconds: number, asks: number) {
  const parts = [`讀者${spell(seconds)}`, '解開數獨'];
  const main = parts.join('');
  const sub =
    asks === 0 ? '全程沒問鉛筆一句'
    : asks === 1 ? '只問了鉛筆一次'
    : asks <= 4 ? `問了鉛筆${han(asks)}次`
    : `問了鉛筆${asks < 100 ? han(asks) : '上百'}次　鉛筆自認出力較多`;
  const quick = seconds < [0, 300, 600, 1200, 2400][level];
  const line = [
    '',
    quick ? '荷包蛋還是熱的。' : '荷包蛋涼了，老闆問要不要再煎一顆。',
    quick ? '蛋餅只涼了一角。' : '蛋餅涼透，讀者仍堅持沾醬油膏。',
    quick ? '鐵板還在滋滋作響。' : '鐵板麵結成一塊，讀者表示值得。',
    quick ? '老闆才剛開始擦桌子。' : '老闆已把椅子倒扣上桌。',
  ][level];
  return { main, parts, sub, line };
}
