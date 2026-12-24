/**
 * 併掉或刪掉的文章：舊 slug → 現在該去的那一頁（文章或作品，結尾帶斜線）。
 * 再併一篇：刪掉 .md，在這裡加一行。astro.config.mjs 靠它產生轉址頁、把舊網址擋在 sitemap 外，
 * blog.test.ts 會查目的地在不在、內文還有沒有人連舊網址。舊網址外面有人連，這些行要長期保留。
 *
 * @type {Record<string, string>}
 */
export const MOVED_ARTICLES = {
  'ai-evolution-part2-creation': '/blog/ai-evolution-part1-awakening/',
  'ai-evolution-part3-agency': '/blog/ai-evolution-part1-awakening/',
  'collaborating-with-ai-1-mindset': '/blog/collaborating-with-ai-3-guiding/',
  'collaborating-with-ai-2-kickoff': '/blog/collaborating-with-ai-7-casestudy/',
  'collaborating-with-ai-4-closing': '/blog/collaborating-with-ai-7-casestudy/',
  'collaborating-with-ai-6-tooling': '/blog/collaborating-with-ai-5-trust/',
  'evolution-of-software-and-agents': '/blog/coding-evolution-from-pointers-to-prompts/',
  'phaser-architecture': '/blog/phaser-tech-selection/',
  'snake-rl-architecture': '/blog/mnist-browser-ml/',
  'stairs-ai-failure': '/blog/stairs-rl-success/',
};
