/** build 時用：把文章排成一本書的順序。目錄用 contents，上一篇、下一篇用 pages。 */
import { getCollection, type CollectionEntry } from 'astro:content';
import { minutesOf } from './minutes';
import { splitTitle } from './title';
import { inReadingOrder, volumeOf, type Volume } from './volumes';

export type Post = CollectionEntry<'blog'>;
export type Entry = { posts: Post[]; volume?: Volume };

const byDate = (a: Post, b: Post) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf();

const newestFirst = async (): Promise<Post[]> =>
  (await getCollection('blog')).sort((a, b) => {
    const [va, vb] = [volumeOf(a.id), volumeOf(b.id)];
    if (va && va === vb && !byDate(a, b)) return va.slugs.indexOf(a.id) - va.slugs.indexOf(b.id);
    return byDate(a, b) || (va?.id ?? a.id).localeCompare(vb?.id ?? b.id);
  });

/** 一頁一頁翻下去的順序 */
export const pages = async (): Promise<Post[]> => inReadingOrder(await newestFirst());

/** 新的在前；有編號的卷合成一筆，裡面由第一篇排起 */
export async function contents(): Promise<Entry[]> {
  const posts = await newestFirst();
  const entries: Entry[] = [];
  for (const post of posts) {
    const volume = volumeOf(post.id);
    if (!volume?.numbered) entries.push({ posts: [post] });
    else if (!entries.some((e) => e.volume === volume)) {
      entries.push({ volume, posts: volume.slugs.map((slug) => posts.find((p) => p.id === slug)!) });
    }
  }
  return entries;
}

export const titleOf = (post: Post) => splitTitle(post.data.title);
export const minutes = (post: Post) => minutesOf(post.body ?? '');

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' };

/** 文章真正開始的第一段：跳過系列說明的引用、圖片與太短的句子 */
export function opening(post: Post): string {
  const html = (post.rendered?.html ?? '').replace(/<(blockquote|figure|pre|table)[\s\S]*?<\/\1>/g, '');
  for (const [, inner] of html.matchAll(/<p>([\s\S]*?)<\/p>/g)) {
    const text = inner!.replace(/<[^>]+>/g, '').replace(/&(?:lt|gt|quot|#39|amp);/g, (e) => ENTITIES[e]!).replace(/\s+/g, ' ').trim();
    if (text.length > 16) return text;
  }
  return '';
}
