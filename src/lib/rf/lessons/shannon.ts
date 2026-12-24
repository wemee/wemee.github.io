/**
 * 第 5 站：從沙沙聲底下撈一句話。這裡是真的在收 LoRa 啁啾，不是照著答案畫的動畫：
 * 產生啁啾 → 加白雜訊 → 乘上反向啁啾（把它拉直）→ FFT → 最高的那一根就是聽到的字。
 *
 *   const radio = createReceiver({ sf: 11, seed: 1 });
 *   const row = radio.next();                       // 多收 64 個晶片，螢幕上往下掉一排
 *   spectrum(row, { ...STRAIGHT, loud: loudness(-16.5) })   // 那一排 64 欄的能量，雜訊平均是 1
 *   wordAt(peak(pile(row.symbol, …)).bin, 11)       // 整個符元疊起來之後聽成哪個字
 *
 * 取樣率等於頻寬（一個晶片一個複數樣本），所以掃到頂繞回底部時會自己接上。
 * 訊號和雜訊分開存，人走遠的時候只要換訊號的大小，不用重抽。
 */
import { fft } from '@/lib/physics/fft';
import { dbToLinear, getRadioPreset, mulberry32, noiseFloorDbm, shannonCapacity } from '../radio';

export const BANDWIDTH = 250_000;
/** 螢幕上一排的晶片數，也是欄數 */
export const COLS = 64;
export const SF_MIN = 7;
export const SF_MAX = 12;
export const chips = (sf: number): number => 2 ** sf;
export const symbolMs = (sf: number): number => (chips(sf) / BANDWIDTH) * 1000;
/** 一個符元佔幾排 */
export const rowsPer = (sf: number): number => chips(sf) / COLS;
/** 對準之後，沒拉直的啁啾每往下一排會歪幾欄 */
export const slopeOf = (sf: number): number => COLS / rowsPer(sf);
/** 規格書上每一檔需要的 SNR，dB（SX126x／SX127x 的解調門檻） */
export const NEEDS: Record<number, number> = { 7: -7.5, 8: -10, 9: -12.5, 10: -15, 11: -17.5, 12: -20 };
/** 把 2^SF 個晶片疊成一根針，SNR 多幾 dB */
export const gainDb = (sf: number): number => 10 * Math.log10(chips(sf));
/** 真的收音機比完美的耳朵差一點：頻率會飄、開頭要自己抓、算到一半要捨去。扣 2.5 dB 之後，通不通的界線和規格書差不到 1 dB */
export const RADIO_LOSS_DB = 2.5;

/** 4/5 編碼之後每秒幾個位元 */
export const bitrate = (sf: number, bandwidth = BANDWIDTH): number => ((sf * bandwidth) / 2 ** sf) * 0.8;
export const limitBps = (snrDb: number, bandwidth = BANDWIDTH): number => shannonCapacity(bandwidth, dbToLinear(snrDb));
/** 講得比夏農極限還快：不是收音機不好，是誰來都聽不懂 */
export const beyondLimit = (sf: number, snrDb: number): boolean => bitrate(sf) > limitBps(snrDb);

/** 訊號和雜訊比起來多大。走到林子邊的時候訊號比較大，那時不能說「只有」 */
export function versusNoise(snrDb: number): string {
  const times = dbToLinear(snrDb);
  if (times >= 1.05) return `訊號是雜訊的 ${times.toFixed(1)} 倍`;
  if (times > 0.95) return '訊號和雜訊一樣大';
  if (times > 0.55) return `訊號只有雜訊的 ${Math.round(times * 10)} 成`;
  return `訊號只有雜訊的 1/${Math.round(1 / times)}`;
}

/** 回音壁到沙沙林的林子邊，SNR 有多少（餘裕換成 SNR）。樹是另外扣的 */
export const snrFromMargin = (marginDb: number): number => marginDb + getRadioPreset('lora-longfast').budget.sensitivityDbm - noiseFloorDbm(BANDWIDTH, 6);
/** 假設值：每走進林子 10 公尺少 1 dB */
export const TREES_DB_PER_M = 0.1;
/** 收訊的人一開始站在林子裡幾公尺：SF10 剛好聽不清楚，SF11 剛好可以 */
export const START = 225;
/** 頭三句的雜訊是挑過的，聽錯得比較好笑：火裡、井裡、沒貓。之後隨機 */
export const FIRST_NOISE = [133, 387, 135];

/**
 * 示意用的字表：128 個字，剛好 7 個位元。一個符元選一個字，聽錯就會變成別的字。
 * 真的 LoRa 傳的是位元組，一個中文字要兩三個符元。
 */
export const WORDS = [...'我在這裡，沒事鍋熊餓糖貓雲湯麵腳襪雨睡錢門樹魚飯鞋狗茶山石風火水月日星夢書筆車船橋路燈傘帽衣椅床碗筷刀米豆瓜果花草葉蛋奶油鹽醋蔥薑蒜椒肉牛羊豬雞鴨鵝蝦蟹蛙龜蛇鳥蟲蜂蝶象虎兔馬鹿猴鼠狼泥沙冰雪霧雷電光影聲鐘鼓琴球棋牌票卡包袋箱瓶杯罐盒針線布紙膠剪尺鎖窗牆屋井'];
export const MESSAGE = [...'我在這裡，我沒事'];

/** 字 → 符元的值。故意打散，隔壁的字才不會排在隔壁欄 */
const SPREAD = 53;
export const valueOf = (word: string, sf: number): number => ((WORDS.indexOf(word) * SPREAD) % 128) * (chips(sf) / 128);
const UNSPREAD = 29; // 53 × 29 ≡ 1 (mod 128)
export const wordAt = (bin: number, sf: number): string => WORDS[(Math.floor(((bin + 0.5) / chips(sf)) * 128) * UNSPREAD) % 128];

/** 怎麼聽 */
export interface Ear {
  /** 把雜訊拉歪多少：1 剛好對準，0 是沒拉 */
  tilt: number;
  /** 整片左右平移幾欄 */
  slide: number;
  /** 訊號的振幅，雜訊是 1 */
  loud: number;
}
/** SNR → 訊號振幅，已經扣掉收音機的損失 */
export const loudness = (snrDb: number): number => Math.sqrt(dbToLinear(snrDb - RADIO_LOSS_DB));
export const straight = (snrDb: number): Ear => ({ tilt: 1, slide: 0, loud: loudness(snrDb) });

export interface Row {
  symbol: Heard;
  /** 是符元的第幾排 */
  part: number;
  /** 訊號（振幅 1）與雜訊（功率 1），複數 */
  re: Float64Array;
  im: Float64Array;
  hissRe: Float64Array;
  hissIm: Float64Array;
}

export interface Heard {
  /** 第幾個符元 */
  index: number;
  /** 句子裡的第幾個字；-1 是句子之間的空白 */
  place: number;
  sf: number;
  value: number;
  /** 收滿要幾排 */
  size: number;
  rows: Row[];
}

const RE = new Float64Array(chips(SF_MAX));
const IM = new Float64Array(chips(SF_MAX));
const TAU = Math.PI * 2;
const wrap = (x: number, n: number) => ((x % n) + n) % n;

/** 沒拉直的時候，這一排比畫面上第一個符元的開頭歪了幾欄。每個符元剛好繞一整圈 */
export const leanOf = (row: Row): number => COLS * (row.symbol.index + row.part / row.symbol.size);

/** 一排在這個拉法下的 64 欄能量，雜訊平均 1 */
export function spectrum(row: Row, ear: Ear, out: Float32Array = new Float32Array(COLS)): Float32Array {
  const n = row.symbol.size * COLS;
  const shift = wrap(ear.tilt * leanOf(row) + ear.slide, COLS);
  for (let k = 0; k < COLS; k++) {
    const a = -(Math.PI * ear.tilt * k * k) / n - (TAU * shift * k) / COLS;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = ear.loud * row.re[k] + row.hissRe[k];
    const y = ear.loud * row.im[k] + row.hissIm[k];
    RE[k] = x * c - y * s;
    IM[k] = x * s + y * c;
  }
  fft(RE.subarray(0, COLS), IM.subarray(0, COLS));
  for (let k = 0; k < COLS; k++) out[k] = (RE[k] ** 2 + IM[k] ** 2) / COLS;
  return out;
}

/** 把前幾排步調一致地疊起來。回傳 2^SF 格的能量，雜訊平均 1，沒疊滿的時候也是 */
export function pile(symbol: Heard, ear: Ear, rows = symbol.rows.length): Float64Array {
  const n = chips(symbol.sf);
  const count = Math.min(rows, symbol.rows.length, rowsPer(symbol.sf));
  const re = RE.subarray(0, n).fill(0);
  const im = IM.subarray(0, n).fill(0);
  const shift = wrap(ear.tilt * COLS * symbol.index + ear.slide, COLS);
  for (let r = 0; r < count; r++) {
    const row = symbol.rows[r];
    for (let k = 0; k < COLS; k++) {
      const t = r * COLS + k;
      const a = -(Math.PI * ear.tilt * t * t) / n - (TAU * shift * t) / COLS;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const x = ear.loud * row.re[k] + row.hissRe[k];
      const y = ear.loud * row.im[k] + row.hissIm[k];
      re[t] = x * c - y * s;
      im[t] = x * s + y * c;
    }
  }
  fft(re, im);
  const scale = 1 / Math.max(1, count * COLS);
  return Float64Array.from({ length: n }, (_, k) => (re[k] ** 2 + im[k] ** 2) * scale);
}

export function peak(power: Float64Array): { bin: number; height: number } {
  let bin = 0;
  for (let k = 1; k < power.length; k++) if (power[k] > power[bin]) bin = k;
  return { bin, height: power[bin] };
}

/** N 格縮成 cols 欄，每欄留最高的 */
export function shrink(power: Float64Array, cols: number): Float32Array {
  const out = new Float32Array(cols);
  const each = power.length / cols;
  for (let k = 0; k < power.length; k++) {
    const c = Math.min(cols - 1, Math.floor(k / each));
    if (power[k] > out[c]) out[c] = power[k];
  }
  return out;
}

export interface ReceiverOptions {
  seed?: number;
  sf: number;
  /** 句子之間空幾排 */
  gapRows?: number;
}

/** 一直收下去：句子講完空一下，再講一次 */
export function createReceiver({ seed = 1, sf, gapRows = 16 }: ReceiverOptions) {
  let rnd = mulberry32(seed);
  // 複數雜訊，實部虛部加起來的功率是 1
  const gauss = (): number => Math.sqrt(-Math.log(1 - rnd())) * Math.cos(TAU * rnd());
  let count = 0;
  let place = 0;
  let now: Heard | null = null;
  const self = {
    /** 改了之後，從下一個字開始算 */
    sf,
    /** 接下來幾句指定用哪一份雜訊，用完就照順序往下抽 */
    dice: [] as number[],
    next(): Row {
      if (!now || now.rows.length >= now.size) {
        const quiet = place >= MESSAGE.length;
        const pick = place === 0 && self.dice.shift();
        if (pick) rnd = mulberry32(pick);
        now = {
          index: count++,
          place: quiet ? -1 : place,
          sf: self.sf,
          value: quiet ? 0 : valueOf(MESSAGE[place], self.sf),
          size: quiet ? gapRows : rowsPer(self.sf),
          rows: [],
        };
        place = quiet ? 0 : place + 1;
      }
      const { value, size, rows } = now;
      const n = size * COLS;
      const row: Row = { symbol: now, part: rows.length, re: new Float64Array(COLS), im: new Float64Array(COLS), hissRe: new Float64Array(COLS), hissIm: new Float64Array(COLS) };
      for (let k = 0; k < COLS; k++) {
        row.hissRe[k] = gauss();
        row.hissIm[k] = gauss();
        if (now.place < 0) continue;
        const t = row.part * COLS + k;
        const a = (Math.PI * t * t) / n + (TAU * ((value * t) % n)) / n;
        row.re[k] = Math.cos(a);
        row.im[k] = Math.sin(a);
      }
      rows.push(row);
      return row;
    },
    /** 從句子的第一個字重新開始 */
    restart(): void {
      now = null;
      place = 0;
    },
  };
  return self;
}

export type Receiver = ReturnType<typeof createReceiver>;

/** 不管畫面，直接收一整句：給測試和「再試一百次」用 */
export function hearSentence(sf: number, snrDb: number, seed: number): string[] {
  const radio = createReceiver({ sf, seed });
  const ear = straight(snrDb);
  const heard: string[] = [];
  while (heard.length < MESSAGE.length) {
    const { symbol } = radio.next();
    if (symbol.rows.length === symbol.size) heard.push(wordAt(peak(pile(symbol, ear)).bin, sf));
  }
  return heard;
}
