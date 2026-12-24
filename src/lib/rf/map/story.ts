/**
 * 六課的故事線：一則「我在這裡，我沒事」怎麼一段一段送下山。
 * 這裡的順序就是走路線的順序，RfLayout 的上一課／下一課、首頁的步程表和無線電頻道都從這裡來。
 * 標題和網址以 src/data/works.ts 為準，這裡只放故事。
 */
import { workById, type Work } from '@/data/works';
import type { PlaceId } from './places';

export type LessonSlug = 'link-budget' | 'fresnel' | 'antenna' | 'multipath' | 'shannon' | 'mesh';

export interface Lesson {
  slug: LessonSlug;
  work: Work;
  /** 這一課發生在路線上的哪裡 */
  place: PlaceId;
  /** 訊息在這裡為什麼送不出去 */
  reason: string;
  /** 解開之後（蓋布條時說的話）。每個人過關的方法和數字不一樣，那些由課程自己接在前面 */
  solved: string;
  /** 無線電裡那個人說的一句話，和它的讀音（合成咕噥聲用，數字是聲調，0 是輕聲） */
  says: string;
  sound: string;
  /** 說話的人聲音多高，Hz */
  pitch: number;
  /** 首頁無線電上的頻道 */
  mhz: number;
}

const lesson = (slug: LessonSlug, rest: Omit<Lesson, 'slug' | 'work'>): Lesson => {
  const work = workById(`rf-${slug}`);
  if (!work) throw new Error(`works.ts 裡沒有 rf-${slug}`);
  return { slug, work, ...rest };
};

export const LESSONS: Lesson[] = [
  lesson('link-budget', {
    place: 'you',
    reason: '不知道喊得夠不夠大聲',
    solved: '錢夠。可是還是沒送到——中間有山。',
    says: '電就這麼多，走一路花一路。算給你看。',
    sound: 'dian4 jiu4 zhe4 me0 duo1 , zou3 yi2 lu4 hua1 yi2 lu4 . suan4 gei3 ni3 kan4',
    pitch: 118,
    mhz: 920.6,
  }),
  lesson('fresnel', {
    place: 'saddle',
    reason: '山擋著，連邊邊擦到都不行',
    solved: '登山口過不去，但一格山屋看得到。先送到山屋。',
    says: '我明明看得到你，怎麼聽不到？',
    sound: 'wo3 ming2 ming2 kan4 de2 dao4 ni3 , zen3 me0 ting1 bu2 dao4',
    pitch: 205,
    mhz: 921.4,
  }),
  lesson('antenna', {
    place: 'hut',
    reason: '電快沒了，不能更大聲，只能喊得更準',
    solved: '整束電波都轉到山屋。訊息到山屋了。',
    says: '不要對著整座山喊，對著我喊。',
    sound: 'bu2 yao4 dui4 zhe0 zheng3 zuo4 shan1 han3 , dui4 zhe0 wo3 han3',
    pitch: 128,
    mhz: 922.2,
  }),
  lesson('multipath', {
    place: 'cliff',
    reason: '剛好站在回音互相抵消的洞裡',
    solved: '離開那個洞，就通了。訊息到回音壁。',
    says: '你往旁邊站兩步……對，就那裡，不要動！',
    sound: 'ni3 wang3 pang2 bian1 zhan4 liang3 bu4 . . dui4 , jiu4 na4 li3 , bu2 yao4 dong4',
    pitch: 190,
    mhz: 923.0,
  }),
  lesson('shannon', {
    place: 'forest',
    reason: '訊號比沙沙聲還小',
    solved: '講得夠慢，話就從雜訊底下撈出來了。訊息到沙沙林。',
    says: '沙沙聲太大。你，講，慢，一，點。',
    sound: 'sha1 sha1 sheng1 tai4 da4 . ni3 , jiang3 , man4 , yi4 , dian3',
    pitch: 104,
    mhz: 923.8,
  }),
  lesson('mesh', {
    place: 'trailhead',
    reason: '一個人喊不到那麼遠，一起喊又會撞在一起',
    solved: '「我在這裡，我沒事」——已送達。',
    says: '我收到了。我幫你傳給下一個人。',
    sound: 'wo3 shou1 dao4 le0 . wo3 bang1 ni3 chuan2 gei3 xia4 yi2 ge0 ren2',
    pitch: 220,
    mhz: 924.6,
  }),
];

export const MESSAGE = '我在這裡，我沒事';

export const lessonOf = (slug: LessonSlug): Lesson => LESSONS.find((l) => l.slug === slug)!;

export function neighbours(slug: LessonSlug): { prev?: Lesson; next?: Lesson; index: number } {
  const index = LESSONS.findIndex((l) => l.slug === slug);
  return { prev: LESSONS[index - 1], next: LESSONS[index + 1], index };
}
