/** 帳本上的手寫字。集中在這裡，頁面才知道要跟 Google 要哪些字的芫荽體 */
export const WORDS = {
  title: '登山記帳本',
  way: '稜線 → 登山口',
  heads: '摘要收支',
  voice: '喊出去 {n} 毫瓦',
  ear: '耳朵 {n} dBm',
  antennas: '兩頭天線',
  purse: '可以花',
  first: '頭 100 公尺',
  tolls: '每遠一倍 6',
  mountain: '山',
  left: '結餘',

  start: '一台留在稜線，拖著那個人帶另一台往外走。',
  walk1: '遠一倍，剩四分之一。扣 6。',
  walk2: '再遠一倍，又是 6。',
  walk3: '路變長了，價錢沒變。',
  walk4: '其實最貴的是頭 100 公尺，{n}。',
  broke: '錢花光，聽不到了。登山口還有 {n}。',
  shop: '塞點裝備再走。背包只剩一公斤的位子。',
  antenna: '多 6，剛好遠一倍。走得到 {n}。',
  amp: '四倍的電，也才遠一倍。走得到 {n}。',
  both: '背不動。背得動也還差 {n}。',
  heavy: '背不動。拿一樣出來。',
  lora: '沒有喊更大聲，是耳朵尖了 50，路費也便宜 8。走去登山口。',
  far: '還有錢，走去登山口。',
  ready: '到登山口還剩 {n}。帳算得過。等等，山呢？',
  rising: '……',
  lost: '山收了 {n}。這筆帳本上沒寫。',
  hills: '這裡，山收 {n}。',
  free: '這裡看得到稜線，山沒收錢。',
  short: '山收 {n}，不夠付。',

  over: '透支',
  fine: '夠',
  failed: '未送達',
} as const;

export const fill = (text: string, n: string | number = ''): string => text.replace('{n}', String(n));
/** 字型要收的字 */
export const HAND_TEXT = [...new Set(`${Object.values(WORDS).join('')}0123456789.,−-+?？公尺里剩 `)].sort().join('');
