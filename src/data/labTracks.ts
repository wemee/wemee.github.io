// 程式實驗室的「軌道 / 模組」。
// 課程本身放在 content collection (src/content/lab)，靠 track / module id 對應回這裡。

export interface LabModule {
  id: string;
  title: string;
  /** 兩個字左右，擠在小地方用 */
  short: string;
  description: string;
}

export interface LabTrack {
  id: string;
  title: string;
  description: string;
  modules: LabModule[];
  /** 建議先學的模組（`<track>/<module>`），沒有就是零基礎可上手 */
  prereq?: string;
}

/** 三站：首頁照這個順序排，id 是錨點（/lab/#ml-core），站內外都有連結，不能改 */
export interface LearningStage {
  id: string;
  title: string;
  subtitle: string;
  trackIds: string[];
}

export const tracks: LabTrack[] = [
  {
    id: 'python',
    title: 'Python',
    description: '從第一條線畫到會動的圖。matplotlib 為什麼老是畫錯地方，第一堂就講清楚。',
    modules: [
      {
        id: 'matplotlib',
        title: 'matplotlib 資料視覺化',
        short: '畫圖',
        description: '從第一條線到能放進報告的圖：線、子圖、座標軸、中文字型、動畫。',
      },
    ],
  },
  {
    id: 'ds',
    title: '資料科學',
    description: '同一份鐵達尼號名單，八堂課問到底：誰活下來了，憑什麼這樣說。',
    modules: [
      {
        id: 'data-analysis',
        title: '資料分析實戰',
        short: '資料分析',
        description: '清資料、找規律、畫圖、做特徵、跑檢定，最後接上模型，寫成一份講得出結論的報告。',
      },
    ],
  },
  {
    id: 'ml',
    title: '機器學習',
    description: '三個模組、24 堂課。先用現成的，再看一群樹怎麼接力，最後自己搭神經網路。',
    modules: [
      {
        id: 'scikit-learn',
        title: 'scikit-learn 入門',
        short: '第一個模型',
        description: '幾十種模型，用法都一樣：fit、predict。八堂課從第一個分類器走到完整流程。',
      },
      {
        id: 'boosting',
        title: '梯度提升與集成學習',
        short: '一群樹',
        description: '一棵樹會背答案，一百棵會互相糾正。XGBoost、LightGBM、early stopping，還有怎麼問它「為什麼」。',
      },
      {
        id: 'pytorch',
        title: '深度學習入門（PyTorch）',
        short: '神經網路',
        description: '從一個會自己算梯度的數字開始，搭到能看圖、能存檔、能上線的網路。',
      },
    ],
  },
  {
    id: 'rl',
    prereq: 'ml/pytorch',
    title: '強化學習',
    description: '沒有標準答案，只有分數。手刻 Q-learning、DQN、策略梯度，教一個程式從一直輸玩到會贏。',
    modules: [
      {
        id: 'from-scratch',
        title: '手刻強化學習',
        short: '試錯',
        description: '一張表、一個網路、一個策略，三種學法都自己寫一遍，最後訓練它玩你做的接水果。',
      },
    ],
  },
  {
    id: 'cv',
    prereq: 'ml/pytorch',
    title: '電腦視覺',
    description: '圖片在電腦眼裡是一疊數字。從這裡開始，教它認東西、框東西，再問它到底在看哪裡。',
    modules: [
      {
        id: 'deep-vision',
        title: '深度電腦視覺',
        short: '看圖',
        description: 'CNN、遷移學習、資料增強、YOLO、影像分割，最後用 Grad-CAM 拆開來看它看哪裡。',
      },
    ],
  },
  {
    id: 'llm',
    prereq: 'ml/pytorch',
    title: '大型語言模型',
    description: '用 25 首唐詩，從斷詞開始刻一個迷你 GPT。很小、很笨，但每個零件都看得到。',
    modules: [
      {
        id: 'from-scratch',
        title: '從零打造迷你 GPT',
        short: '迷你 GPT',
        description: '斷詞、接下一個字、注意力、Transformer、訓練、KV cache，再教它聽話。',
      },
    ],
  },
  {
    id: 'agent',
    prereq: 'llm/from-scratch',
    title: 'AI Agent',
    description: '語言模型不會看時鐘、不會算數。給它工具和一個迴圈，它就會自己去查。不用任何框架。',
    modules: [
      {
        id: 'from-scratch',
        title: '手刻 AI Agent',
        short: '用工具',
        description: '工具呼叫、ReAct 迴圈、記憶、查資料、分工。全部自己寫，跑在免費 Colab 的 Qwen 上。',
      },
    ],
  },
  {
    id: 'diffusion',
    prereq: 'ml/pytorch',
    title: '生成式影像',
    description: '先把圖弄成雪花，再教模型倒著走回來。會倒著走，就會畫圖。',
    modules: [
      {
        id: 'from-scratch',
        title: '擴散模型生成影像',
        short: '從雜訊畫圖',
        description: '自己刻一個會寫數字的擴散模型，搞懂了再換 Stable Diffusion 上場。',
      },
    ],
  },
];

export const learningStages: LearningStage[] = [
  { id: 'foundations', title: '打好基礎', subtitle: '沒寫過 AI 也沒關係，先把圖畫出來、把資料看懂', trackIds: ['python', 'ds'] },
  { id: 'ml-core', title: '機器學習核心', subtitle: '從第一個會分類的模型，到自己學會站穩的桿子', trackIds: ['ml', 'rl'] },
  { id: 'deep-applications', title: '深度學習與生成式 AI', subtitle: '看圖、寫字、用工具、畫畫', trackIds: ['cv', 'llm', 'agent', 'diffusion'] },
];

export const getTrack = (id: string): LabTrack | undefined => tracks.find((t) => t.id === id);

export const getModule = (trackId: string, moduleId: string): LabModule | undefined =>
  getTrack(trackId)?.modules.find((m) => m.id === moduleId);
