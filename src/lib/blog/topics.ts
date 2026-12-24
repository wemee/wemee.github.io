/**
 * 目錄上的六個主題詞。文章的標籤有一百多個、大多只用過一次，拿來找文章沒有用，
 * 所以在這裡收進六個主題。標籤本身不動，仍然印在文章裡，/blog/?tag= 也照樣能用。
 */
export const TOPICS = ['AI', '遊戲', '強化學習', '無線電', '工具', '寫程式'] as const;
export type BlogTopic = (typeof TOPICS)[number];

/** 全部小寫、用空白或連字號都算同一個 */
const TAGS: Record<BlogTopic, string> = {
  AI: `ai,ai協作,ai agent,claude code,機器學習,machine learning,deep learning,llm,transformer,gan,diffusion,stable diffusion,
    generative ai,svm,cnn,alphago,antigravity,clawdbot,agentic workflow,mnist,tensorflow,explainability,snake ai,game ai`,
  遊戲: '遊戲開發,遊戲設計,phaser,game dev,game ai,snake game,snake ai,塔防,roguelike,即時戰略,柏青哥,狀態機,機率,physics,oracle,face rig',
  強化學習: 'reinforcement learning,ppo,gymnasium,reward shaping,snake ai,control theory',
  無線電: 'lora,meshtastic,mesh,manet,vanet,routing,無線電,無線網路,災害備援',
  工具: '工具,notepad,todo,qrcode,image lab,id photo,clipboard,indexeddb,localstorage,heic,tiff,dpi,mnist',
  寫程式: `程式開發,c語言,python,javascript,typescript,html,css,rwd,viewport,astro,react,web development,web api,github pages,migration,
    architecture,solid,design patterns,refactoring,重構,debugging,testing,race condition,工作法,code review,回憶錄,simulation,
    canvas,svg,webgl,animation,ime`,
};

const normalize = (tag: string) => tag.trim().toLowerCase().replaceAll('-', ' ');

const index = new Map<string, Set<BlogTopic>>();
for (const topic of TOPICS) {
  for (const tag of TAGS[topic].split(',')) {
    const key = normalize(tag);
    index.set(key, (index.get(key) ?? new Set()).add(topic));
  }
}

export const topicsOf = (tags: string[]): BlogTopic[] => {
  const hit = new Set(tags.flatMap((t) => [...(index.get(normalize(t)) ?? [])]));
  return TOPICS.filter((t) => hit.has(t));
};
