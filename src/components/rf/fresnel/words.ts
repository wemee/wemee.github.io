/**
 * 第 2 站說的每一句話。純函式，不碰 DOM。
 * 旁白和念給螢幕閱讀器聽的都從這裡出去，距離只有 span 一個來源，兩邊才不會各說各的。
 */
import { BANDS, HANDS, measure, peakGap, shareText, sightLine, TAIPEI_101_M, tallest, type Cut, type Reading, type Setup } from '@/lib/rf/lessons/fresnel';
import { PLACES } from '@/lib/rf/map/places';
import { LORA_MHZ } from '@/lib/rf/map/sight';

/** 手上正在推山的那一幕：一定有一座推得動的山 */
export type Hill = Setup & { peak: NonNullable<Setup['peak']> };
export interface Push {
  cut: Cut;
  setup: Hill;
  reading: Reading;
  /** 最後動的是哪個把手 */
  last: 'hill' | 'pinch';
  /** 電少過一大半了 */
  dimmed: boolean;
  /** 親眼看過「線沒碰到，電已經少一大半」 */
  witnessed: boolean;
}

export const bandOf = (mhz: number) => BANDS.find((b) => Math.abs(b.mhz - mhz) < 1);
/** 捏瘦指的是捏到 Wi-Fi 這麼瘦 */
const THIN_MHZ = Math.max(...BANDS.map((b) => b.mhz));
/** 差不到這麼多，紙上的兩條線看起來就是同一條 */
const TELLING_DB = 1.5;
/** 少不到這麼多，就當一點都沒少 */
const NIL_DB = 0.05;

/** 山尖到視線幾公尺，擋到或沒擋到都是正的。零頭不滿一公尺也算一公尺：都還沒碰到（或已經碰到）了，不能說是 0 */
export const span = (cut: Cut, setup: Hill): number => Math.max(1, Math.round(Math.abs(peakGap(cut, setup, setup.peak))));
export const meters = (n: number): string => n.toLocaleString('en', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const left = (lossDb: number) => (lossDb < NIL_DB ? '一點都沒少' : `剩 ${shareText(lossDb)}`);

/** 山屋那頭的人會不會納悶：看得到你，電卻少了 atLeast 這麼多。山一擋到視線，他就沒話說了 */
export const puzzled = ({ clear, lossDb }: Reading, atLeast = 6): boolean => clear && lossDb >= atLeast;

export const START = '兩頭各立一根十公尺的桿子，看得到彼此。把中間那座小山往上推。';

export function pushText(p: Push): string {
  const { cut, setup, reading, last, dimmed, witnessed } = p;
  const { clear, lossDb } = reading;
  const far = span(cut, setup);
  if (last === 'pinch' && Math.abs(setup.mhz - LORA_MHZ) > 1) return versus(p, far);
  if (!clear && !witnessed) return `擋住了，只${left(lossDb)}。拉回來一點：線還沒碰到的時候，看右邊剩多少。`;
  if (!clear) {
    const touching = measure(cut, { ...setup, peak: { ...setup.peak, u: sightLine(cut, setup, setup.peak.d) } }).lossDb;
    return `現在山才擋到視線，高出 ${far} 公尺。剛碰到的時候，電就只${left(touching)} 了。`;
  }
  if (lossDb < NIL_DB) return `山離視線 ${far} 公尺，電一點都沒少。再推。`;
  return `線還沒碰到，差 ${far} 公尺。電已經只${left(lossDb)}。${dimmed && last === 'hill' ? dare(p) : ''}`;
}

/** 捏過之後，跟 LoRa 比一比誰剩得多 */
function versus({ cut, setup, reading }: Push, far: number): string {
  const { clear, lossDb: mine } = reading;
  const thin = setup.mhz > LORA_MHZ;
  const lora = measure(cut, { ...setup, mhz: LORA_MHZ }).lossDb;
  if (Math.max(lora, mine) < NIL_DB) return thin ? '頻率高，波短，就瘦。再把山推上來看看。' : '頻率低，波長，就胖。再把山推上來看看。';
  const [us, them] = [left(mine), left(lora)];
  // 差不多的時候說誰贏是騙人的
  if (us === them || (Math.min(lora, mine) > 3 && Math.abs(lora - mine) < TELLING_DB)) {
    if (Math.abs(Math.log2(setup.mhz / LORA_MHZ)) < 0.75) return `跟 LoRa 差不多胖，剩的也差不多。再捏${thin ? '瘦' : '胖'}一點。`;
    return clear ? `縫只剩 ${far} 公尺，胖瘦都過不去。山拉低一點再比。` : '剛好擋到，胖瘦差不多。山再推高一點，看誰會繞。';
  }
  const name = bandOf(setup.mhz)?.name ?? `${Math.round(setup.mhz)} MHz`;
  const score = `${name}${/\w$/.test(name) ? ' ' : ''}${us}，LoRa ${them}。`;
  if (clear) return `${thin ? '瘦的鑽得過去。' : '胖的老遠就被啃到。'}${score}`;
  return `${thin ? '擋住之後，瘦的比較慘。' : '擋住之後反過來，胖的比較會繞。'}${score}`;
}

/** 叫人去捏胖瘦之前先算過：捏瘦真的會好一點才叫他捏，不然先請他把山拉低 */
function dare({ cut, setup, reading }: Push): string {
  if (setup.mhz >= THIN_MHZ) return '';
  const gain = reading.lossDb - measure(cut, { ...setup, mhz: THIN_MHZ }).lossDb;
  return gain < TELLING_DB ? '山拉低一點，再捏瘦看看。' : '捏瘦一點看看？';
}

/** 拿在手上，拔桿子 */
export function pullText({ fromM }: Setup, { lossDb }: Reading): string {
  if (lossDb < NIL_DB) return `${meters(fromM)} 公尺，腳邊的地啃不到了。放手。`;
  if (fromM < 1.6) return `沒有桿子，用手拿著：${left(lossDb)}。啃掉它的不是中間那座山，是你腳邊這塊地。`;
  return `桿子 ${meters(fromM)} 公尺，${left(lossDb)}。再拔高一點。`;
}

export const SENDING = '送出去了。';
export const sentText = ({ fromM }: Setup): string => `一格山屋收到了。站高 ${meters(fromM)} 公尺，腳邊的地就啃不到。`;
/** 布條上的話，後面會接故事線那句 */
export const doneText = ({ fromM }: Setup): string => `桿子 ${meters(fromM)} 公尺，電一點都沒少。`;

/** 往登山口：mastM 是送山屋時的桿子，standing 是現在站多高，towers 疊了幾座，need 是要多高才過得去 */
export function gateText(gate: Cut, { mastM, standing, towers, need }: { mastM: number; standing: number; towers: number; need: number }): string {
  if (!towers) return `直接送登山口呢？「${PLACES.another.name}」比視線高 ${Math.round(tallest(gate, { ...HANDS, fromM: mastM }).over)} 公尺。桿子再拔。`;
  if (standing < need) return `${['一', '兩', '三'][towers - 1]}座台北 101。`;
  return `要 ${Math.round(need).toLocaleString('en')} 公尺：三座台北 101 疊起來，還差 ${Math.round(need - 3 * TAIPEI_101_M)}。所以先送山屋，再請它往下傳。`;
}

/** 念給螢幕閱讀器聽的把手 */
export const hillAria = (cut: Cut, setup: Hill, { clear, lossDb }: Reading): string =>
  `${clear ? `比視線低 ${span(cut, setup)}` : `擋到視線，高出 ${span(cut, setup)}`} 公尺，山屋收到${shareText(lossDb)}`;

/** 地圖字體要多收的字（布條、紙和把手上的也在內）。改了句子忘記補，測試會說 */
export const GLYPHS =
  '兩頭各立一根十公尺的桿子看得到彼此把中間那座小山往上推山屋收到全部線還沒碰到差電已經只剩捏瘦一點看看現在才擋視高出離一點都沒少再業餘對講機遙控器胖的老遠就被啃到鑽得過去擋住之後比較慘反過來會繞頻率低波長就短桿子收掉用手拿著啃掉它的不是中間你腳邊這塊地拔高一點啃不到了放手格收到了站直接送登山口呢還有一座比要台北疊起來所以先請它往下傳出去那再推一次拉回右邊的時候縫胖瘦都過不去剛好差不多跟誰也我明明怎麼聽不到從這裡切開高度放大倍不然看不到沒有人在用一半視線拔高把我推上去二三萬/';
