import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { worksByDoor } from '@/data/works';
import { postTopics, stones, themes, type Post } from './topics';

const DIR = path.resolve(__dirname, '../../content/blog');
const listOf = (front: string, key: string): string[] => JSON.parse(new RegExp(`^${key}: (\\[.*\\])$`, 'm').exec(front)?.[1] ?? '[]');
const posts: Post[] = readdirSync(DIR).filter((f) => f.endsWith('.md')).map((f) => {
  const front = /^---\n([\s\S]*?)\n---/.exec(readFileSync(path.join(DIR, f), 'utf8'))![1]!;
  return { id: f.replace(/\.md$/, ''), data: { title: JSON.parse(/^title: (.*)$/m.exec(front)![1]!), tags: listOf(front, 'tags'), related: listOf(front, 'related') } };
});
const all = stones(posts);
const post = (tags: string[], related: string[] = []): Post => ({ id: 'x', data: { title: 'x', tags, related } });

describe('主題走法', () => {
  it('學的每一件都在地上，網址不重複，沒有別人借放的作品', () => {
    const hrefs = all.map((s) => s.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const w of worksByDoor('learn')) expect(hrefs).toContain(w.href);
    expect(hrefs.filter((h) => h.startsWith('/blog/'))).toHaveLength(posts.length);
    expect(hrefs.join()).not.toMatch(/yaya|fishbanks/);
    expect(all.every((s) => s.title && s.href.endsWith('/'))).toBe(true);
  });

  it('每個主題都真的跨區，而且派工單點名的都在', () => {
    const list = themes(all);
    expect(list.map((t) => t.name)).toEqual(expect.arrayContaining(['傅立葉', '機率', 'AI', '無線電', '演算法']));
    for (const { name, count } of list) {
      const on = all.filter((s) => s.topics.includes(name));
      expect(on).toHaveLength(count);
      expect(new Set(on.map((s) => s.kind)).size, name).toBeGreaterThan(1);
    }
    // 全部只在物理區，不算跨區
    expect(list.map((t) => t.name)).not.toContain('量子');
  });

  it('文章聽標籤的；標籤對不上才跟著文末那件作品', () => {
    expect(postTopics(post(['Reinforcement Learning', 'AI'], ['/game/snake/']))).toEqual(expect.arrayContaining(['AI', '強化學習']));
    expect(postTopics(post(['機率', '柏青哥']))).toContain('機率');
    expect(postTopics(post(['MANET', 'LoRa']))).toEqual(expect.arrayContaining(['無線電', '網路']));
    expect(postTopics(post(['javascript'], ['/maze/']))).toEqual(['演算法', '隨機']);
    // 有標籤就不亂認親戚：寫 AI 的文章掛著彈道對決，不會變成力學
    expect(postTopics(post(['AI Agent'], ['/game/artillery/']))).toEqual(['AI']);
    // 掛兩件的，只取共同的：選引擎的文章不會因為基礎碰撞就變成力學
    expect(postTopics(post(['沒看過的標籤'], ['/game/collision/', '/game/phaser-demo/']))).toEqual([]);
    expect(postTopics(post(['沒看過的標籤']))).toEqual([]);
  });

  it('無線電走得到文章，AI 走得到遊戲、工具和文章', () => {
    const kinds = (name: string) => new Set(all.filter((s) => (s.topics as string[]).includes(name)).map((s) => s.kind));
    expect(kinds('無線電')).toContain('post');
    for (const k of ['math', 'lab', 'game', 'tool', 'post']) expect(kinds('AI')).toContain(k);
  });
});
