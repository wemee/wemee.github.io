/** 假人。名字都是一眼就知道不是真人的，Email 用 example.com（RFC 2606 保留給範例，寄不到任何人）。 */
import type { Rng } from '@/lib/kit/rng';
import { type Card, type CardBrand, generateCard } from './creditCard';
import { type TaxRule, generateTaxId } from './taxId';
import { type IdOptions, generateTwId } from './twId';

/** 名字與 Email 前半段。唸出聲比較好笑 */
export const NAMES: readonly (readonly [string, string])[] = [
  ['吳此仁', 'wu.ciren'], ['梅有仁', 'mei.youren'], ['甄賈', 'zhen.jia'], ['賈資料', 'jia.ziliao'],
  ['范例', 'fan.li'], ['施表單', 'shi.biaodan'], ['施試看', 'shi.shikan'], ['余設值', 'yu.shezhi'],
  ['孔白', 'kong.bai'], ['畢填', 'bi.tian'], ['柯選填', 'ke.xuantian'], ['林時填', 'lin.shitian'],
  ['胡亂填', 'hu.luantian'], ['胡亂打', 'hu.luanda'], ['魏填寫', 'wei.tianxie'], ['魏定義', 'wei.dingyi'],
  ['魏知數', 'wei.zhishu'], ['郝多字', 'hao.duozi'], ['郝難想', 'hao.nanxiang'], ['高長度', 'gao.changdu'],
  ['常數', 'chang.shu'], ['卜存在', 'bu.cunzai'], ['卜能刷', 'bu.nengshua'], ['卜是我', 'bu.shiwo'],
  ['莫須有', 'mo.xuyou'], ['莫認真', 'mo.renzhen'], ['錢還沒', 'qian.haimei'], ['錢不夠', 'qian.bugou'],
  ['曾加列', 'zeng.jialie'], ['簡查碼', 'jian.chama'], ['嚴證', 'yan.zheng'], ['嚴正碼', 'yan.zhengma'],
  ['童過', 'tong.guo'], ['石敗', 'shi.bai'], ['邱救', 'qiu.jiu'], ['邱放過', 'qiu.fangguo'],
  ['江就用', 'jiang.jiuyong'], ['路人甲', 'lu.renjia'], ['路人乙', 'lu.renyi'], ['巴格', 'ba.ge'],
  ['戴測試', 'dai.ceshi'], ['戴補', 'dai.bu'], ['戴刪除', 'dai.shanchu'], ['祝解', 'zhu.jie'],
  ['白名單', 'bai.mingdan'], ['黑名單', 'hei.mingdan'], ['關不掉', 'guan.budiao'], ['毛病', 'mao.bing'],
  ['宋出', 'song.chu'], ['宋不出', 'song.buchu'], ['楊本', 'yang.ben'], ['符號', 'fu.hao'],
  ['雷同', 'lei.tong'], ['封測', 'feng.ce'], ['龍套', 'long.tao'], ['倪是誰', 'ni.shishei'],
  ['沙箱', 'sha.xiang'], ['尚未填', 'shang.wei'], ['文字檔', 'wen.zidang'], ['時間到', 'shi.jiandao'],
];

/** 專門弄壞表單的名字：Big5 衝碼、單引號、Unicode 擴充字、讀成空值、太長、全形空白 */
export const NASTY_NAMES: readonly (readonly [string, string])[] = [
  ['許功蓋', 'xu.gonggai'], ["O'Null", 'o.null'], ['𠮷不見', 'ji.bujian'], ['Null', 'null'],
  ['名字很長很長很長而且還沒有要結束的意思', 'ming.zihenchang'], ['全　形', 'quan.xing'],
];

export interface Person {
  name: string;
  email: string;
  /** YYYY-MM-DD */
  birthday: string;
  id: string;
  tax: string;
  card: Card;
}

export interface PersonOptions extends IdOptions {
  brands?: readonly CardBrand[];
  taxRule?: TaxRule;
  /** 有些名字換成難搞的 */
  nasty?: boolean;
  now?: Date;
}

export function generatePerson(rng: Rng, options: PersonOptions = {}): Person {
  const { nasty = false, now = new Date() } = options;
  const [name, slug] = rng.pick(nasty && rng.chance(0.3) ? NASTY_NAMES : NAMES);
  // 都滿 18 歲，才不會卡在表單的年齡限制
  const born = new Date(Date.UTC(now.getFullYear() - rng.int(19, 79), rng.int(0, 11), rng.int(1, 28)));
  return {
    name,
    email: `${slug}${rng.int(1000, 9999)}@example.com`,
    birthday: born.toISOString().slice(0, 10),
    id: generateTwId(rng, options),
    tax: generateTaxId(rng, options.taxRule),
    card: generateCard(rng, options.brands, now),
  };
}

/** 1989-03-12 → 78/03/12。1912 年以前的不會出現 */
export function rocDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${Number(year) - 1911}/${month}/${day}`;
}
