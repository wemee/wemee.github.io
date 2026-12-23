/** 台詞、招式、戲名。台上會出現的字都在這裡 */
import { createRng } from '@/lib/kit/rng';
import type { Event, Kind, Move, Refusal, Result, Scene } from './core';

interface Part {
  name: string;
  /** 一個字的招式名 */
  verb: string;
  /** 照劇本的台詞 */
  line: string;
  /** 指著牠看的時候，這招會怎樣 */
  does: string;
  miss: string;
  /** 打到自己人 */
  oops: string;
}

export const CAST: Record<Kind, Part> = {
  blade: { name: '劈山王', verb: '劈', line: '看我劈了你！', does: '劈面前一格', miss: '……人呢？', oops: '啊，怎麼是你。' },
  spear: { name: '一條槍', verb: '刺', line: '一槍，串兩個。', does: '刺穿面前兩格', miss: '刺到空氣。', oops: '借過借過，歹勢。' },
  dart: { name: '飛刀阿嬌', verb: '射', line: '眼睛閉起來，不痛。', does: '一直飛，打到第一個人為止', miss: '欸，飛去哪了？', oops: '哎呀，手滑。' },
  ram: { name: '鐵頭陀', verb: '撞', line: '讓開！我煞不住！', does: '一路撞到底，撞到摔下台', miss: '啊啊啊啊——', oops: '就說我煞不住嘛！' },
  palm: { name: '白眉仙', verb: '推', line: '老夫送你一程。', does: '不傷人，把人推開兩格', miss: '咦，老花了。', oops: '送錯人了。' },
  spin: { name: '雙斧鬼', verb: '轉', line: '轉！轉！再轉！', does: '砍四邊，然後頭暈往前走一步', miss: '頭好暈……', oops: '誰叫你站那麼近！' },
  bomb: { name: '炮仔', verb: '炸', line: '嘻嘻，要響了喔。', does: '炸周圍八格；被打到會提早炸', miss: '砰。', oops: '砰！' },
};

export const MOVES: Record<Move, { name: string; does: string }> = {
  push: { name: '推', does: '繞到背後，推一格' },
  shove: { name: '猛推', does: '一口氣推三格' },
  turn: { name: '轉身', does: '叫他面向那邊' },
  swap: { name: '換位', does: '跟那邊的人對調' },
  mute: { name: '忘詞', does: '讓他愣在台上不演' },
  rush: { name: '搶戲', does: '讓他第一個演' },
  encore: { name: '安可', does: '讓他連演兩次' },
};

/** 推不動的理由，由主角自己講 */
export const REFUSE: Record<Refusal, string> = {
  'none-left': '沒力了，敲鑼吧。',
  reach: '繞不過去。',
  blocked: '後面頂到了，推不動。',
  pointless: '他本來就這樣。',
};

export const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八'];
/** 1～99 的國字 */
export function numeral(n: number): string {
  const digit = '零一二三四五六七八九';
  if (n > 99) return [...String(n)].map((d) => digit[Number(d)]).join('');
  const [tens, ones] = [Math.floor(n / 10), n % 10];
  return `${tens > 1 ? digit[tens] : ''}${tens ? '十' : ''}${ones || !tens ? digit[ones] : ''}`;
}

const VERBS = ['火燒', '大鬧', '夜闖', '智取', '三氣', '錯打', '誤傷', '倒追', '巧遇', '亂點', '借過', '笑倒'];
const PLACES = ['廟口', '後台', '戲箱', '彩樓', '香腸攤', '里長伯', '金紙店', '停車場', '豬公棚', '隔壁棚', '燒肉粽', '麻油雞', '辦桌', '石獅子'];
/** 每齣戲都要有個像樣的戲名 */
export function playName(seed: string, scene: Scene): string {
  const rng = createRng(`name:${seed}`);
  const kinds = scene.actors.map((a) => a.kind);
  const verb = kinds.includes('bomb') && rng.chance(0.5) ? '火燒' : rng.pick(VERBS);
  return verb + (rng.chance(0.4) ? CAST[rng.pick(kinds)].name : rng.pick(PLACES));
}

/** 演完之後，用紅筆寫在劇本旁邊的評語 */
export function remark(id: number, scene: Scene, events: Event[], result: Result): string {
  const mine = events.filter((e) => 'by' in e && e.by === id && e.id !== id) as { t: string; id: number }[];
  const hits = mine.filter((e) => e.t === 'down');
  const heroHit = hits.some((e) => e.id === -1);
  const down = events.find((e) => (e.t === 'down' || e.t === 'fall') && e.id === id) as { t: string; by: number; id: number } | undefined;
  const acted = events.some((e) => e.t === 'act' && e.id === id);
  if (events.some((e) => e.t === 'mute' && e.id === id)) return '忘詞';
  if (heroHit) return '照演，打到你';
  if (!acted && !down) return '還沒輪到';
  if (!acted && down) return down.by === id ? '自己摔了' : '還沒輪到就倒了';
  if (scene.actors[id].kind === 'bomb') return hits.length ? `帶走${numeral(hits.length)}個` : '放煙火';
  const tumbled = down?.t === 'fall' && down.by === id;
  if (hits.length) return tumbled ? '拉人一起摔下台' : '打到自己人';
  if (mine.some((e) => e.t === 'fall')) return '把自己人送下台';
  if (mine.some((e) => e.t === 'slide')) return '推錯人';
  if (tumbled) return '衝過頭，摔下台';
  return result.end.actors[id].out ? '打空' : '打空，還站著';
}
