// 留言系統前端設定。這兩個值都是「公開」資訊,可以安全寫進前端原始碼。
//   - API_BASE:Cloudflare Worker 的網址。Worker 的 CORS 只放行正式網域,本機的
//     dev / preview 改走同源的 /api/comments,由 astro.config.mjs 代轉(只轉 GET)
//   - TURNSTILE_SITE_KEY:Turnstile 的 site key(公開金鑰,不是 secret)
//
export const COMMENTS_CONFIG = {
  API_BASE: 'https://wemee-comments.wemee7012.workers.dev',
  // Turnstile widget「wemee」(網域 wemee.github.io + localhost,Managed 模式)
  TURNSTILE_SITE_KEY: '0x4AAAAAADYkVtWIJoT_VAGJ',
  // 留言 API 沒有測試環境：從本機或預覽送出去的，就是真的留言。
  LIVE_HOST: 'wemee.github.io',
} as const;

/** 只有正式網域可以送出留言；讀取不受限 */
export const canSendComments = (): boolean =>
  typeof location !== 'undefined' && location.hostname === COMMENTS_CONFIG.LIVE_HOST;

export const commentsApi = (): string =>
  `${canSendComments() ? COMMENTS_CONFIG.API_BASE : ''}/api/comments`;
