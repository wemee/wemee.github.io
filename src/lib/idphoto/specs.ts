/**
 * 證件照規格與相紙。長度一律用公釐。
 *
 * 規則：有官方原文的數字才放 `head`／`eyes`；官方只寫「幾吋」沒寫公分的，`loose` 說清楚
 * 是坊間通用尺寸，畫面上也會照實講。改數字之前先看 `source`，改完更新 CHECKED。
 */
export const CHECKED = '2026-12-24';

export type Range = readonly [min: number, max: number];

export interface Spec {
  id: string;
  /** 拿去做什麼。使用者認得的是用途，不是吋數 */
  name: string;
  group: '台灣' | '簽證';
  w: number;
  h: number;
  /** 頭頂（含頭髮）到下巴，官方規定的範圍 */
  head?: Range;
  /** 頭頂到照片上緣，官方規定的範圍 */
  top?: Range;
  /** 眼睛到照片下緣，官方規定的範圍 */
  eyes?: Range;
  /** 自動對齊時，頭要多長、離上緣多遠。沒有官方規定時就是建議值 */
  aim: { head: number; top: number };
  /** 幾個月內拍的 */
  months?: number;
  /** 官方要求光面或高品質相紙，超商的雷射厚紙不能用 */
  glossy?: boolean;
  /**
   * 官方原文怎麼寫背景：white 白色、light 白或淺色、plain 素色就好（藍的灰的都行）。
   * 官方沒寫的不填，也就不檢查；不要拿別人的規定去退他
   */
  backdrop?: 'white' | 'light' | 'plain';
  /** 官方要求嘴巴閉起來，露牙齒會被退 */
  shut?: boolean;
  /** 機器看不出來、送件前要自己確認的事 */
  mind: string;
  /** 官方沒寫到公分，或頭的大小沒有規定時，老實說 */
  loose?: string;
  source: { name: string; short: string; url: string };
}

const BOCA = { name: '外交部領事事務局，115 年 11 月版', short: '外交部', url: 'https://www.boca.gov.tw/cp-16-4123-c2932-1.html' };
const RIS = { name: '內政部戶政司', short: '戶政司', url: 'https://www.ris.gov.tw/documents/html/5/3/187.html' };
const THB = { name: '交通部公路局', short: '公路局', url: 'https://www.thb.gov.tw/cp.aspx?n=519' };
const FACE = '眼睛張開、眼鏡不反光';

export const SPECS: readonly Spec[] = [
  { id: 'passport', name: '護照', group: '台灣', w: 35, h: 45, head: [32, 36], aim: { head: 34, top: 4 }, months: 6, glossy: true, backdrop: 'white', shut: true, mind: `鏡頭離臉 1.2 公尺以上、不要自拍、${FACE}、不能修圖`, source: BOCA },
  { id: 'id-card', name: '身分證', group: '台灣', w: 35, h: 45, head: [32, 36], aim: { head: 34, top: 4 }, months: 24, glossy: true, backdrop: 'white', shut: true, mind: `耳朵輪廓要看得到，${FACE}`, source: RIS },
  { id: 'nhi', name: '健保卡', group: '台灣', w: 35, h: 45, aim: { head: 32, top: 4.5 }, months: 24, mind: '脫帽、不戴有色眼鏡、不能修圖', loose: '官方只寫「2 吋半身」，沒寫公分。這裡用最通用的 3.5×4.5。', source: { name: '衛福部中央健康保險署', short: '健保署', url: 'https://www.nhi.gov.tw/ch/np-2677-1.html' } },
  { id: 'driver', name: '駕照', group: '台灣', w: 28, h: 35, aim: { head: 24, top: 3.5 }, months: 24, glossy: true, backdrop: 'plain', mind: '要露耳朵、脫帽', loose: '官方只寫「1 吋光面」，沒寫公分。這裡用坊間通用的 2.8×3.5。', source: THB },
  { id: 'intl-driver', name: '國際駕照', group: '台灣', w: 35, h: 45, aim: { head: 32, top: 4.5 }, months: 24, glossy: true, backdrop: 'plain', mind: '要 2 張一樣的，要露耳朵、脫帽', loose: '官方只寫「2 吋光面」，沒寫公分。這裡用最通用的 3.5×4.5。', source: { name: '交通部公路局', short: '公路局', url: 'https://www.thb.gov.tw/cp.aspx?n=96' } },
  { id: 'resume', name: '履歷', group: '台灣', w: 42, h: 47, aim: { head: 27, top: 5 }, mind: '沒有規定，像你就好', loose: '履歷照沒有官方規格。這是照相館通用的 2 吋半身 4.2×4.7。', source: { name: '坊間通用尺寸', short: '', url: '' } },
  { id: 'us', name: '美國簽證', group: '簽證', w: 50.8, h: 50.8, head: [25, 35], eyes: [28, 35], aim: { head: 30, top: 4.5 }, months: 6, glossy: true, backdrop: 'white', mind: '不能戴眼鏡、眼睛張開', source: { name: '美國國務院', short: '美國國務院', url: 'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/photo-composition-template.html' } },
  { id: 'jp-visa', name: '日本簽證', group: '簽證', w: 35, h: 45, aim: { head: 33, top: 4 }, months: 6, backdrop: 'white', mind: '脫帽、正面', loose: '打工度假這類簽證用的。官方有寫 4.5×3.5，頭的大小沒規定，這是建議值。', source: { name: '日本台灣交流協會', short: '日台交流協會', url: 'https://www.koryu.or.jp/tw/visa/taipei/working/guide2026/guide-detail1/' } },
  { id: 'jp-stay', name: '日本在留', group: '簽證', w: 30, h: 40, head: [22, 28], top: [2, 8], aim: { head: 25, top: 5 }, months: 6, backdrop: 'light', mind: '背面寫名字，留學要 3 個月內拍的', source: { name: '日本出入國在留管理廳', short: '日本入管廳', url: 'https://www.moj.go.jp/isa/applications/status/photo_info_00002.html' } },
  { id: 'schengen', name: '申根簽證', group: '簽證', w: 35, h: 45, head: [32, 36], aim: { head: 34, top: 4 }, months: 6, glossy: true, backdrop: 'plain', shut: true, mind: FACE, source: { name: '德國駐外館處的申根照片說明', short: '德國駐外館處', url: 'https://kuwait.diplo.de/resource/blob/2079290/153d98a9ab09f4702a0d796b5000a6f6/pdf-bio-photo-data.pdf' } },
  { id: 'cn', name: '中國簽證', group: '簽證', w: 33, h: 48, head: [28, 33], aim: { head: 30.5, top: 5 }, months: 6, backdrop: 'white', shut: true, mind: '露耳朵', loose: '台胞證查不到官方的公分數，送件前先問旅行社。', source: { name: '中國駐洛杉磯總領事館', short: '中國領事館', url: 'https://losangeles.china-consulate.gov.cn/eng/visa/chinavisa/201611/t20161122_5421687.htm' } },
  { id: 'ca', name: '加拿大簽證', group: '簽證', w: 35, h: 45, head: [31, 36], aim: { head: 33.5, top: 4 }, months: 6, backdrop: 'light', shut: true, mind: '要 2 張一樣的', source: { name: '加拿大移民部', short: '加拿大移民部', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/temporary-resident-visa-application-photograph-specifications.html' } },
];

export const CUSTOM_LIMIT: Range = [15, 90];

/** 自訂尺寸：頭佔七成五，和護照的比例一樣 */
export function customSpec(w: number, h: number): Spec {
  const mm = (n: number) => Math.min(CUSTOM_LIMIT[1], Math.max(CUSTOM_LIMIT[0], Math.round(n * 10) / 10 || CUSTOM_LIMIT[0]));
  const [cw, ch] = [mm(w), mm(h)];
  // 扁的照片要看寬度，不然頭會比照片還寬
  const head = Math.min(ch * 0.75, cw * 0.97);
  return { id: 'custom', name: '自訂', group: '簽證', w: cw, h: ch, aim: { head, top: (ch - head) * 0.36 }, mind: '照收件的人說的', loose: '尺寸你自己填的，頭的大小是建議值。', source: { name: '你', short: '', url: '' } };
}

export interface Paper {
  id: 'lab' | 'ibon' | 'a4';
  name: string;
  /** 檔案代表的紙面，公釐 */
  w: number;
  h: number;
  /** 照片離紙邊至少多少 */
  edge: number;
  /** 官方標價，元／張。查不到官方價目的不寫 */
  price?: number;
  /** 印得出光面相紙 */
  glossy: boolean;
  /** 紙很大，不必為了多擠一張把剪刀的縫縮掉 */
  roomy?: boolean;
  source?: { name: string; url: string };
}

/**
 * ibon 的「4x6」是 10×14.8 公分的厚紙，機器會把圖等比縮到可列印的範圍（官網原文，見 source）。
 * 可列印範圍多大官網沒寫，雷射印表機一般是四邊各 4 公釐，先用 140×92 排，
 * 剩下的誤差靠相紙上那把尺量回來補（見 calibrate）。
 */
export const PAPERS: readonly Paper[] = [
  { id: 'lab', name: '相片機、沖印店', w: 152.4, h: 101.6, edge: 2.6, glossy: true },
  { id: 'ibon', name: '7-11 ibon', w: 140, h: 92, edge: 0, price: 6, glossy: false, source: { name: 'ibon 便利生活站', url: 'https://www.ibon.com.tw/mobile/printscan.aspx' } },
  { id: 'a4', name: '自己印', w: 297, h: 210, edge: 6, glossy: false, roomy: true },
];

export const specById = (id: string): Spec => SPECS.find((s) => s.id === id) ?? SPECS[0];
export const paperById = (id: string): Paper => PAPERS.find((p) => p.id === id) ?? PAPERS[0];
/** 3.5×4.5，公分，去掉多餘的零 */
export const cmText = (s: { w: number; h: number }): string => [s.w, s.h].map((n) => String(Math.round(n) / 10)).join('×');
