/**
 * 哪幾篇是同一卷。要新增一卷，只加這裡的一筆；順序就是閱讀順序。
 * numbered: false 是我整理時歸在一起的（作者沒說過是系列），畫面上不寫「第幾篇」，目錄裡也不收成一筆，
 * 但讀完一篇一樣接到同卷的下一篇。
 */
export interface Volume {
  id: string;
  title: string;
  /** 書背的顏色 */
  color: string;
  numbered: boolean;
  slugs: string[];
}

export const volumes: Volume[] = [
  {
    id: 'agent', title: '跟 AI Agent 一起寫程式', color: '#f0b400', numbered: true,
    slugs: [
      'collaborating-with-ai-1-mindset', 'collaborating-with-ai-2-kickoff', 'collaborating-with-ai-3-guiding',
      'collaborating-with-ai-4-closing', 'collaborating-with-ai-5-trust', 'collaborating-with-ai-6-tooling',
      'collaborating-with-ai-7-casestudy',
    ],
  },
  {
    id: 'evolution', title: 'AI 演進史', color: '#7fa7a0', numbered: true,
    slugs: ['ai-evolution-part1-awakening', 'ai-evolution-part2-creation', 'ai-evolution-part3-agency'],
  },
  {
    id: 'radio', title: 'LoRa 與 Meshtastic', color: '#e07a3f', numbered: true,
    slugs: ['lora-meshtastic-intro', 'meshtastic-broadcast-storm'],
  },
  {
    id: 'warfront', title: '做一款即時戰略《狼煙》', color: '#a83a26', numbered: true,
    slugs: ['warfront-dev-notes-1-design', 'warfront-dev-notes-2-feel'],
  },
  {
    id: 'medium', title: '做一款中型遊戲', color: '#8fa86a', numbered: true,
    slugs: ['tower-defense-dev-notes', 'tactics-roguelike-dev-notes'],
  },
  {
    id: 'notepad', title: '快速記事本開發筆記', color: '#d9c27e', numbered: true,
    slugs: ['notepad-contenteditable-clipboard', 'notepad-indexeddb-races'],
  },
  {
    id: 'stairs', title: '教 AI 下樓梯', color: '#a593c8', numbered: false,
    slugs: ['stairs-ai-failure', 'stairs-rl-success'],
  },
  {
    id: 'snake', title: '教 AI 玩貪吃蛇', color: '#9dba6d', numbered: false,
    slugs: ['snake-rl-architecture', 'snake-rl-evolution-zen'],
  },
  {
    id: 'phaser', title: '開始用 Phaser 3', color: '#8fb4c9', numbered: false,
    slugs: ['phaser-tech-selection', 'phaser-architecture', 'phaser-physics-gotcha'],
  },
];

export const volumeOf = (slug: string): Volume | undefined => volumes.find((v) => v.slugs.includes(slug));

/**
 * 讀的順序：由新到舊，同一卷的收在一起、照卷裡的順序，站在卷裡最新那篇的位置。
 * 所以每一篇都剛好出現一次，「上一篇」「下一篇」也永遠互相對得上。
 */
export function inReadingOrder<T extends { id: string }>(newestFirst: T[]): T[] {
  const placed = new Set<T>();
  return newestFirst.flatMap((post) => {
    const volume = volumeOf(post.id);
    const group = volume ? volume.slugs.flatMap((slug) => newestFirst.find((p) => p.id === slug) ?? []) : [post];
    const fresh = group.filter((p) => !placed.has(p));
    fresh.forEach((p) => placed.add(p));
    return fresh;
  });
}

const DIGITS = '零一二三四五六七八九十';
/** 1–10 的中文數字，書背與「第幾篇」用 */
export const cn = (n: number): string => DIGITS[n] ?? String(n);
