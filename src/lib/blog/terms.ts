/**
 * 標題裡不能從中間折開的詞。斷詞器（Intl.Segmenter）不認得技術詞，會把「路由層」切成「路／由／層」。
 * 新文章的大標、小標斷得不好，把詞加進來就好。單字的虛詞與「性、化、端」這類字尾由 title.ts 的規則處理，不必列。
 */
export const TERMS: string[] = `
  路由層 廣播風暴 下一跳 預設值 狀態機 剪貼簿 快捷鍵 設定檔 空字串 全解析度 單步預測 技術棧 組字
  子代理 平行化 自動化 初始化 序列化 線性 匿名性 結構性 集合論 在地端 訓練端 推理端
  局部最佳 全域最佳 狀態空間 動作空間 潛在空間 擴散模型 語言模型 類神經網路 生成對抗網路 深度學習 強化學習
  貪婪演算法 動態規劃 規則引擎 控制理論 物理引擎 遊戲引擎 腳本語言 共用元件 靜態資源 觸發分支 開發模式 預覽模式
  流體力學 彈性碰撞 人機互動 意圖導向 人工智障 暴力美學 終極型態 長期記憶 內容農場
  石器時代 青銅時代 白銀時代 黃金時代 戰國時代 貓狗大戰 機器人 柏青哥 雞皮蒜毛 登月計畫 印刷品 滄桑史
  三條軌道 分工線 兩隻怪 兩種紙 盾兵 弓兵 出的兵 同一格 疊在 繞過
  證件照 第一個 第二個 第三個 三件事 同一件事 最後那一哩 能不能回頭 驗不驗得了 擺對位置
  快速記事本 圖片處理工廠 獵殺代理人 即時戰略 待辦清單 開發筆記 實作筆記 自動儲存 兩個競態 橫空出世 隱藏陷阱 全部權限
  憑什麼 做不到 從來不是 很特別 要付
`.trim().split(/\s+/);

/** 兩個字以上的外文專名，同樣不從中間的空白折開 */
export const NAMES: string[] = [
  'AI Agent', 'Agentic AI', 'Claude Code', 'Claude Mythos', 'Stable Diffusion', 'Diffusion Model', 'GitHub Actions', 'GitHub Pages',
  'exposed terminal', 'ONNX Runtime Web', 'Saliency Map', 'Template Method', 'QR Code', 'React runtime', 'git worktree', 'dynamic class',
];
