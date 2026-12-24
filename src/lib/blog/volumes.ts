/**
 * 哪幾篇放在同一卷。要新增一卷，只加這裡的一筆；順序就是閱讀順序，一篇只屬於一卷，不入卷的就不用寫。
 * numbered: true 是真的要照順序讀的：畫面上寫「第幾篇」，目錄裡收成一筆。
 * false 是歸在一起、單篇讀也行的：不寫第幾篇，目錄裡各自一行，只有讀完會接到同卷的下一篇。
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
    id: 'years', title: '二十年', color: '#7fa7a0', numbered: false,
    slugs: ['ai-evolution-part1-awakening', 'coding-evolution-from-pointers-to-prompts'],
  },
  {
    id: 'agent', title: '跟 AI Agent 一起寫程式', color: '#f0b400', numbered: false,
    slugs: ['collaborating-with-ai-3-guiding', 'collaborating-with-ai-5-trust', 'collaborating-with-ai-7-casestudy', 'nineteen-identical-notes'],
  },
  {
    id: 'teach', title: '教電腦自己來', color: '#9dba6d', numbered: false,
    slugs: ['breakout-ai', 'stairs-rl-success', 'snake-rl-evolution-zen', 'tetris-ai-learns-to-wait', 'mnist-browser-ml'],
  },
  {
    id: 'textbook', title: '翻教材翻出來的', color: '#2f6b58', numbered: false,
    slugs: ['drop-duplicates-116-people', 'tiny-gpt-memorized-tang-poems', 'the-clock-says-42'],
  },
  {
    id: 'medium', title: '做中型遊戲學到的事', color: '#a83a26', numbered: false,
    slugs: ['tower-defense-dev-notes', 'tactics-roguelike-dev-notes', 'warfront-dev-notes-1-design', 'warfront-dev-notes-2-feel'],
  },
  {
    id: 'phaser', title: '用過 Phaser 3', color: '#8fb4c9', numbered: false,
    slugs: ['phaser-tech-selection', 'phaser-physics-gotcha'],
  },
  {
    id: 'radio', title: 'LoRa 與 Meshtastic', color: '#e07a3f', numbered: true,
    slugs: ['lora-meshtastic-intro', 'meshtastic-broadcast-storm'],
  },
  {
    id: 'oracle', title: '神諭', color: '#35506e', numbered: false,
    slugs: ['oracle-face-rig', 'fair-moon-blocks'],
  },
  {
    id: 'typing', title: '打字、貼上、存檔', color: '#d9c27e', numbered: false,
    slugs: ['notepad-contenteditable-clipboard', 'notepad-indexeddb-races', 'todo-localstorage'],
  },
  {
    id: 'silent', title: '沒有紅字的錯', color: '#b9bfc6', numbered: false,
    slugs: ['astro-migration', 'qrcode-tabs-paste', 'image-lab-heic-tiff', 'id-photo-cm-dpi', 'taiwan-id-check-digit-holes'],
  },
  {
    id: 'delegate', title: '交給代理人', color: '#a593c8', numbered: false,
    slugs: ['age-of-delegated-living', 'clawdbot-hype-vs-reality'],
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
