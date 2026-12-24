/**
 * 主題走法的資料：地上的每一顆石頭是一件作品或一篇文章。
 * 全部從 works.ts 和文章標籤算出來，作品、文章增減都不用改這裡；主題詞直接用 works.ts 的詞表。
 */
import { minutesOf } from '@/lib/blog/minutes';
import { topicsOf } from '@/lib/blog/topics';
import { splitTitle } from '@/lib/blog/title';
import { workByPath, works, type Area, type Topic, type Work } from '@/data/works';

export interface Post {
  id: string;
  body?: string;
  data: { title: string; tags: string[]; related: string[] };
}

export interface Stone {
  id: string;
  href: string;
  title: string;
  /** 哪一種石頭：五個地方各一種，加上遊戲、工具、文章 */
  kind: Exclude<Area, 'site' | 'blog'> | 'post';
  /** 選了主題之後才出現的那一句 */
  note: string;
  topics: Topic[];
  /** 一門課的封面，石頭大一點 */
  big: boolean;
}

export const KIND_NAME: Record<Stone['kind'], string> = {
  math: '數學', physics: '物理', rf: '電波', lab: '程式', maze: '迷宮', game: '遊戲', tool: '工具', post: '文章',
};
/** 走路的順序：先逛完五個地方，再到外面 */
const KINDS = Object.keys(KIND_NAME) as Stone['kind'][];

const vocabulary = new Set<string>(works.flatMap((w) => w.topics));

/** 標籤 → 主題。和主題詞同名的標籤（「機率」「演算法」）不用列；AI、強化學習、無線電沿用部落格目錄那份 */
const TAGS: Partial<Record<Topic, string>> = {
  演算法: 'algorithm,trajectory simulation',
  力學: 'physics,idm,traffic,trajectory simulation',
  網路: 'mesh,routing,manet,vanet,無線網路,meshtastic',
  影像: 'mnist,cnn,gan',
  機率: 'probability,statistics',
  策略: '塔防,即時戰略',
};
const byTag = new Map<string, Topic[]>();
for (const [topic, tags] of Object.entries(TAGS)) for (const tag of tags.split(',')) byTag.set(tag, [...(byTag.get(tag) ?? []), topic as Topic]);

const normalize = (tag: string) => tag.trim().toLowerCase().replaceAll('-', ' ');

/** 一篇文章講什麼。標籤說得出來就聽標籤的；一個都對不上，就跟著文末那件作品（掛好幾件的，只取它們共同的主題） */
export function postTopics({ data: { tags, related } }: Post): Topic[] {
  const hit = new Set<Topic>();
  for (const t of topicsOf(tags)) if (vocabulary.has(t)) hit.add(t as Topic);
  for (const tag of tags) {
    if (vocabulary.has(tag)) hit.add(tag as Topic);
    for (const topic of byTag.get(normalize(tag)) ?? []) hit.add(topic);
  }
  if (hit.size) return [...hit];
  const [first, ...rest] = related.flatMap((path) => workByPath(path)?.topics.length ? [workByPath(path)!.topics] : []);
  return (first ?? []).filter((topic) => rest.every((topics) => topics.includes(topic))).slice(0, 2);
}

/** 石頭上刻的字：卷名不刻；整句夠短就整句，太長只刻主標 */
export function carved(title: string): string {
  const { main, colon, sub } = splitTitle(title);
  const whole = (main + colon + sub).trim();
  const text = [...whole].length <= 22 ? whole : main.trim();
  // 中文字後面的半形逗號、冒號換成全形，和其他石頭一致
  return text.replace(/(?<=\p{Script=Han})[,:]\s*/gu, (mark) => (mark[0] === ',' ? '，' : '：'));
}

const kindOf = (w: Work): Stone['kind'] => (w.area === 'site' ? 'game' : (w.area as Stone['kind']));

export function stones(posts: Post[]): Stone[] {
  const all: Stone[] = [
    ...works.map((w) => ({
      id: w.id, href: w.href, title: w.title, kind: kindOf(w), note: w.blurb, topics: w.topics,
      big: works.some((other) => other.series === w.id),
    })),
    ...posts.map((p) => ({
      id: `post-${p.id}`, href: `/blog/${p.id}/`, title: carved(p.data.title), kind: 'post' as const, note: p.body ? `${minutesOf(p.body)} 分鐘讀完。` : '', topics: postTopics(p), big: false,
    })),
  ];
  return all.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
}

export interface Theme {
  name: Topic;
  count: number;
}

/**
 * 值得走一趟的主題：至少三件在「學」裡，而且走出去看得到兩種以上不同的地方。
 * 只在一區打轉的（量子）留給那一區自己講。
 */
export function themes(all: Stone[]): Theme[] {
  const learn = new Set<Stone['kind']>(['math', 'physics', 'rf', 'lab', 'maze']);
  return [...vocabulary]
    .map((name) => ({ name: name as Topic, on: all.filter((s) => s.topics.includes(name as Topic)) }))
    .filter(({ on }) => on.length >= 4 && on.filter((s) => learn.has(s.kind)).length >= 3 && new Set(on.map((s) => s.kind)).size >= 2)
    .map(({ name, on }) => ({ name, count: on.length }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
