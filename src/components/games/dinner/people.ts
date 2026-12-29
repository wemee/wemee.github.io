/** 三個同事和主揪。名字、長相都是編的；順序就是 core 裡 Table 的順序，主揪排第四，不投票 */
export interface Person {
  name: string;
  /** 袖子的顏色，也拿來當名牌色 */
  shirt: string;
  skin: string;
}

export const PEOPLE: readonly Person[] = [
  { name: '阿凱', shirt: '#5aa7e0', skin: '#f0c49a' },
  { name: '小芳', shirt: '#f0a83c', skin: '#f6d2b0' },
  { name: '老陳', shirt: '#7fbf8e', skin: '#e2b184' },
  { name: '主揪', shirt: '#e2321f', skin: '#efc39b' },
];
