/**
 * 全站作品清單，唯一來源。首頁房間牆、四個入口、各區列表、接著玩、搜尋的
 * 預設建議都由這裡產生；要新增一件作品，只加這裡的一行。
 *
 * - `id` 同時是圖檔名：public/works/<id>.webp、<id>-og.jpg。改 id 要連圖一起改。
 * - `href` 一律帶尾斜線，和正式站實際送出的網址相同（不帶會多一次 301）；路徑本身不能改，
 *   文章與留言都認網址。
 * - 陣列順序就是各列表的顯示順序。
 * - 部落格文章不列；別人借放在同網域的作品也絕對不列（works.test.ts 守著）。
 */

export type DoorId = 'play' | 'learn' | 'use' | 'read';
export type Area = 'game' | 'math' | 'physics' | 'rf' | 'lab' | 'maze' | 'tool' | 'blog' | 'site';

/** 主題詞表。寫成 union 是為了讓打錯字在編譯時就被抓到，不然接著玩會悄悄配不到。 */
export type Topic =
  | '傅立葉' | '波' | '線性代數' | '幾何' | '微積分' | '機率' | '隨機' | '統計' | '數論'
  | '力學' | '量子' | '混沌' | '碎形' | '無線電' | '編碼' | '網路'
  | 'AI' | '強化學習' | '演算法' | '影像' | '資料' | '文字' | '最佳化'
  | '策略' | '反應' | '賽局' | '破壞' | '地圖' | '時間' | '人臉' | '聲音';

export interface Work {
  id: string;
  title: string;
  href: string;
  door: DoorId;
  area: Area;
  topics: Topic[];
  /** 一句話，說「你會做什麼」，不是形容詞 */
  blurb: string;
  /** YYYY-MM，git 首次 commit */
  since: string;
  /** 代表色，接著玩的門板用 */
  color: string;
  /** 所屬專區的作品 id（課程才有） */
  series?: string;
  /** 在專區裡的順序，從 1 開始 */
  order?: number;
  /** 由另一個 repo 發布到同網域的路徑，本站沒有這一頁的檔案 */
  external?: boolean;
}

export const DOORS: { id: DoorId; label: string; href: string; hint: string }[] = [
  { id: 'play', label: '玩', href: '/game/', hint: '遊戲' },
  { id: 'learn', label: '學', href: '/learn/', hint: '數學、物理、電波、程式' },
  { id: 'use', label: '用', href: '/tools/', hint: '工具' },
  { id: 'read', label: '讀', href: '/blog/', hint: '文章' },
];

const game = (w: Omit<Work, 'door' | 'area'>): Work => ({ door: 'play', area: 'game', ...w });
const learn = (area: Area) => (w: Omit<Work, 'door' | 'area'>): Work => ({ door: 'learn', area, ...w });
const tool = (w: Omit<Work, 'door' | 'area'>): Work => ({ door: 'use', area: 'tool', ...w });
const math = learn('math');
const physics = learn('physics');
const rf = learn('rf');
const lab = learn('lab');

export const works: Work[] = [
  /* ---------------- 玩 ---------------- */
  game({ id: 'office-smash', title: '辦公室亂砸', href: '/office-smash/', external: true, topics: ['破壞', '力學', '反應', '時間'], blurb: '球棒、大鐵鎚、滅火器、鍵盤，還有徒手。60 秒內能砸多少算多少。', since: '2026-12', color: '#e2321f' }),
  game({ id: 'tasting', title: '我看看就好', href: '/game/tasting/', topics: ['策略', '賽局', '演算法'], blurb: '月底沒錢了，靠百貨地下街的試吃撐到發薪日。四個店員圍過來，你說你只是看看。', since: '2027-01', color: '#ffc51f' }),
  game({ id: 'tanks', title: '坦克攻堡', href: '/game/tanks/', topics: ['AI', '強化學習', '策略', '賽局'], blurb: '四台打四台，都想拆掉對方的主堡。門只有一格寬，你要去衝，還是留下來堵？', since: '2026-12', color: '#1c6fc0' }),
  game({ id: 'dinner', title: '主揪說了算', href: '/game/dinner/', topics: ['賽局', '策略', '演算法', '機率'], blurb: '三個同事一家一家比，輸的拉鐵門。你只是換了走的順序，四家店都吃得到。', since: '2026-12', color: '#c62d22' }),
  game({ id: 'artillery', title: '彈道對決', href: '/game/artillery/', topics: ['力學', '破壞', '地圖'], blurb: '隔著一座山互轟。沒有風，差幾公尺都寫在地上，打不中只能怪自己。', since: '2026-09', color: '#e8743b' }),
  game({ id: 'warfront', title: '狼煙', href: '/game/warfront/', topics: ['策略', '賽局', '時間'], blurb: '霧裡看不到人，只看得到煙。煙上寫著騎，你就出盾。', since: '2026-06', color: '#8c2f1b' }),
  game({ id: 'tactics', title: '推演', href: '/game/tactics/', topics: ['策略', '賽局', '演算法'], blurb: '對手的劇本你都看過了。推一把，讓他們自己打自己。', since: '2026-05', color: '#a81a0b' }),
  game({ id: 'tower-defense', title: '防線', href: '/game/tower-defense/', topics: ['策略', '最佳化', '網路'], blurb: '螞蟻要搬走你的草莓蛋糕。醬油黏住、電蚊拍一放電，整排一起跳。', since: '2026-05', color: '#c92f27' }),
  game({ id: 'pachinko', title: '柏青哥', href: '/game/pachinko/', topics: ['機率', '隨機', '統計'], blurb: '珠子掉進洞的那一刻，結果就抽好了。後面全是演的，按看穿給你看。', since: '2026-06', color: '#d8321f' }),
  { id: 'oracle', title: '神諭', href: '/oracle/', door: 'play', area: 'site', topics: ['機率', '隨機', '人臉'], blurb: '把心事刻上石柱，丟下兩片筊，看石像的臉色。', since: '2026-05', color: '#a3201a' },
  game({ id: 'breakout', title: '打磚塊', href: '/game/breakout/', topics: ['反應', '破壞', 'AI'], blurb: '打上「加班」，它就變成一面磚牆，讓你親手打爛。', since: '2026-01', color: '#ffc61a' }),
  game({ id: 'snake', title: '貪吃蛇', href: '/game/snake/', topics: ['AI', '強化學習', '演算法'], blurb: '電腦把蛇養到 80 節，地板快滿了，然後說：換你。', since: '2026-01', color: '#2b4338' }),
  game({ id: 'stairs', title: '下樓梯', href: '/game/stairs/', topics: ['AI', '強化學習', '反應'], blurb: '垃圾車來了，拎著垃圾從頂樓往下衝。到了一樓，車剛開走，只好一路追到地下十八樓。', since: '2025-11', color: '#d6452f' }),
  game({ id: 'tetris', title: '俄羅斯方塊', href: '/game/tetris/', topics: ['幾何', '反應', '最佳化', '隨機', 'AI'], blurb: '你和機器拿一模一樣的方塊。留一條溝，忍到長條來，四行全部送過去。', since: '2026-04', color: '#d9301a' }),
  game({ id: 'sudoku', title: '數獨', href: '/game/sudoku/', topics: ['演算法', '數論', '最佳化'], blurb: '每天一題，印在早餐店的報紙上。卡住就點那枝紅藍鉛筆，它只圈理由，不給答案。', since: '2026-01', color: '#8fbfa9' }),
  game({ id: 'collision', title: '會撞幾下？', href: '/game/collision/', topics: ['力學', '數論'], blurb: '一重一輕兩塊鋼往牆上撞。數幾下，再把大的換成 100 倍重。', since: '2026-01', color: '#93402b' }),
  game({ id: 'phaser-demo', title: '現打果汁', href: '/game/phaser-demo/', topics: ['反應', '影像'], blurb: '一個很無聊的灰方塊遊戲，和十個開關。規則一行沒改，打到最後你會發現自己一直在玩。', since: '2026-01', color: '#e5006e' }),

  /* ---------------- 學・數學 ---------------- */
  math({ id: 'linalg', title: '線性代數', href: '/math/linalg/', topics: ['線性代數', '影像', 'AI'], blurb: '六課。抓著矩陣拉，看空間被扭成什麼樣子。', since: '2026-05', color: '#20488f' }),
  math({ id: 'linalg-transform', title: '矩陣變換', href: '/math/linalg/transform/', series: 'linalg', order: 1, topics: ['線性代數', '幾何', '影像'], blurb: '拉兩枝箭頭，整張方格紙連臉一起歪掉、翻面、壓成一條線。', since: '2026-05', color: '#2d5bb9' }),
  math({ id: 'linalg-composition', title: '矩陣組合', href: '/math/linalg/composition/', series: 'linalg', order: 2, topics: ['線性代數', '幾何'], blurb: '同樣兩顆印章，對調先後再蓋一次，長頸鹿的脖子差一半。', since: '2026-05', color: '#4a6fa5' }),
  math({ id: 'linalg-projection', title: '投影', href: '/math/linalg/projection/', series: 'linalg', order: 3, topics: ['線性代數', '幾何', '最佳化', '統計', '資料'], blurb: '拉開橡皮筋再放手，它停下來的地方剛好是直角。', since: '2026-05', color: '#6b7fb8' }),
  math({ id: 'linalg-change-of-basis', title: '換基底', href: '/math/linalg/change-of-basis/', series: 'linalg', order: 4, topics: ['線性代數', '幾何', '資料'], blurb: '她說糖在 (2, 1)，你戳下去是空的。兩個人都沒說謊。', since: '2026-05', color: '#c8392b' }),
  math({ id: 'linalg-eigen', title: '特徵向量與對角化', href: '/math/linalg/eigen/', series: 'linalg', order: 5, topics: ['線性代數', '網路', '波'], blurb: '撥藍針，紅針自己跟。兩根疊在一起，鬧鐘就響。', since: '2026-05', color: '#c79a1b' }),
  math({ id: 'linalg-svd', title: '奇異值分解 SVD', href: '/math/linalg/svd/', series: 'linalg', order: 6, topics: ['線性代數', '影像', '編碼'], blurb: '一張照片拆成一疊格子布，疊到第幾塊你認得出是誰？', since: '2026-05', color: '#24487a' }),
  math({ id: 'calculus', title: '微積分', href: '/math/calculus/', topics: ['微積分', '最佳化', '力學'], blurb: '六課。把曲線放大、切條、推著走，看斜率和面積怎麼接起來。', since: '2026-05', color: '#9d2f24' }),
  math({ id: 'calculus-slope-tangent', title: '導數即斜率', href: '/math/calculus/slope-tangent/', series: 'calculus', order: 1, topics: ['微積分', '幾何'], blurb: '一隻貓的背，放大三萬倍就變直線。那條直線多斜，就是導數。', since: '2026-05', color: '#cf4a3c' }),
  math({ id: 'calculus-chain-rule', title: '鏈式法則', href: '/math/calculus/chain-rule/', series: 'calculus', order: 2, topics: ['微積分', 'AI'], blurb: '三顆咬在一起的齒輪，×2 再 ×3 就是 ×6。捏歪一顆，照樣一路乘下去。', since: '2026-05', color: '#a34d6e' }),
  math({ id: 'calculus-riemann', title: '黎曼和', href: '/math/calculus/riemann/', series: 'calculus', order: 3, topics: ['微積分', '演算法'], blurb: '用方方的色紙貼滿一隻彎彎的鯨魚，看要剪幾刀才貼得準。', since: '2026-05', color: '#3f93a5' }),
  math({ id: 'calculus-ftc', title: '微積分基本定理', href: '/math/calculus/ftc/', series: 'calculus', order: 4, topics: ['微積分', '力學'], blurb: '推水龍頭，小鴨浮上來；拉小鴨，水龍頭自己動。', since: '2026-05', color: '#2b7fa8' }),
  math({ id: 'calculus-taylor', title: '泰勒展開', href: '/math/calculus/taylor/', series: 'calculus', order: 5, topics: ['微積分', '波'], blurb: '樹懶只摸得到肚子下面那一點，卻抱得住整條樹枝。換一根，牠怎麼都過不了 1。', since: '2026-05', color: '#5f6f95' }),
  math({ id: 'calculus-gradient', title: '梯度與方向導數', href: '/math/calculus/gradient/', series: 'calculus', order: 6, topics: ['微積分', '最佳化', 'AI'], blurb: '霧很濃，只感覺得到腳邊斜不斜。一步一步往下走，霧散了才知道自己站在哪裡。', since: '2026-05', color: '#5b6178' }),
  math({ id: 'probstat', title: '機率統計', href: '/math/probstat/', topics: ['機率', '統計', '隨機'], blurb: '六課。不要背公式，丟到你相信為止。', since: '2026-05', color: '#6a3d86' }),
  math({ id: 'probstat-distributions', title: '機率分布', href: '/math/probstat/distributions/', series: 'probstat', order: 1, topics: ['機率', '隨機'], blurb: '五台機器各掉各的。拉上簾子，看地上那一堆猜是哪一台。', since: '2026-05', color: '#956bb0' }),
  math({ id: 'probstat-lln-clt', title: '大數法則與中央極限', href: '/math/probstat/lln-clt/', series: 'probstat', order: 2, topics: ['機率', '隨機', '統計'], blurb: '畫一座最醜的山，抓 32 個來平均，它就變成鐘。', since: '2026-05', color: '#6a5acd' }),
  math({ id: 'probstat-bayes', title: '貝氏定理', href: '/math/probstat/bayes/', series: 'probstat', order: 3, topics: ['機率', '統計', 'AI'], blurb: '先說你信多少，再看證據一筆一筆把你說服。', since: '2026-05', color: '#a1467e' }),
  math({ id: 'probstat-mle', title: '最大概似估計', href: '/math/probstat/mle/', series: 'probstat', order: 4, topics: ['統計', '最佳化', '資料'], blurb: '帳篷收走了，只剩七個腳印。把一個腳印往外拖，看圓帳篷被它拽走，尖帳篷一步都不動。', since: '2026-05', color: '#486aa0' }),
  math({ id: 'probstat-markov', title: '馬可夫鏈與 MCMC', href: '/math/probstat/markov/', series: 'probstat', order: 5, topics: ['機率', '隨機', '演算法'], blurb: '一個醉漢亂走八千步，腳印自己畫出一張地圖。', since: '2026-05', color: '#1f3a6e' }),
  math({ id: 'probstat-entropy', title: '熵與 KL 散度', href: '/math/probstat/entropy/', series: 'probstat', order: 6, topics: ['機率', '編碼', 'AI'], blurb: '猜他今天吃了什麼點心，只能問是非題，平均要問幾題？', since: '2026-05', color: '#e0a800' }),
  math({ id: 'fourier', title: '傅立葉畫畫', href: '/math/fourier/', topics: ['傅立葉', '波'], blurb: '畫一筆，或寫自己的名字，一串只會轉圈的圓照著描一次。可以寄給朋友猜。', since: '2026-01', color: '#2456a6' }),
  math({ id: 'waveform', title: '波形合成器', href: '/math/waveform/', topics: ['傅立葉', '波', '聲音'], blurb: '在紙上畫一圈波，用它彈小星星。', since: '2026-01', color: '#3f7fbf' }),
  math({ id: 'dot-product', title: '向量內積', href: '/math/dot-product/', topics: ['線性代數', '幾何', '文字', 'AI'], blurb: '指個方向，三角板先碰到誰，誰就第一名。', since: '2026-01', color: '#c4473a' }),
  math({ id: 'gcdlcm', title: '數學計算器', href: '/math/gcdlcm/', topics: ['數論', '幾何', '演算法'], blurb: '填數字馬上有答案。底下的地板會自己切成磚，最後那塊紅的就是最大公因數。', since: '2025-05', color: '#2b6cb8' }),
  math({ id: 'fractal', title: '一筆碎形', href: '/math/fractal/', topics: ['碎形', '幾何'], blurb: '隨手畫一筆，每一段都換成那一筆自己，幾秒後長成海岸、雪花或閃電。', since: '2026-12', color: '#1f6f78' }),
  math({ id: 'chaos-game', title: '骰子畫三角形', href: '/math/chaos-game/', topics: ['碎形', '機率', '隨機'], blurb: '一直擲骰子，每次往那個角走一半。亂走幾千步，地上自己長出三角形。', since: '2026-12', color: '#8a4fa3' }),
  math({ id: 'fern', title: '四個框一株蕨', href: '/math/fern/', topics: ['碎形', '線性代數', '隨機'], blurb: '整株蕨葉只有四個框。拉歪一個，每一片葉子跟著歪。', since: '2026-12', color: '#3d7a3a' }),
  math({ id: 'coastline', title: '海岸線有多長', href: '/math/coastline/', topics: ['碎形', '幾何', '地圖'], blurb: '拿一把尺沿著海岸量。尺剪短一半再量一次，海岸線又變長了。', since: '2026-12', color: '#2f7f9e' }),
  math({ id: 'julia', title: '一張圖的地圖', href: '/math/julia/', topics: ['碎形', '混沌', '影像'], blurb: '拿火柴在 Mandelbrot 上慢慢走，旁邊的圖跟著燒。一越過邊緣就裂開，碎成灰。', since: '2026-12', color: '#b5441c' }),
  math({ id: 'primes', title: '質數路', href: '/math/primes/', topics: ['數論', '演算法', '聲音'], blurb: '一步是一個數，踩到質數燈就亮。把路對摺、拿尺量、捲起來，看燈怎麼排。', since: '2026-12', color: '#4b4870' }),
  math({ id: 'primes-91', title: '敲敲看', href: '/math/primes/91/', series: 'primes', order: 1, topics: ['數論', '反應', '破壞'], blurb: '石頭上寫著數字，用 2、3、5、7 敲開，敲不碎的就點燈。小心 91。', since: '2026-12', color: '#8a6a4a' }),
  math({ id: 'primes-65537', title: '爛鎖展', href: '/math/primes/65537/', series: 'primes', order: 2, topics: ['數論', '編碼', '演算法'], blurb: '挑兩個質數做一把鎖，看電腦硬拆要多久。還能寄一句鎖起來的話給朋友。', since: '2026-12', color: '#a3201a' }),
  math({ id: 'primes-unsolved', title: '懸案告示牌', href: '/math/primes/unsolved/', series: 'primes', order: 3, topics: ['數論', '演算法', '隨機'], blurb: '哥德巴赫、孿生質數、黎曼，六張協尋單。挑一張，你的電腦就真的往下查。', since: '2026-12', color: '#8c6a1b' }),
  math({ id: 'primes-17', title: '費馬的騙局', href: '/math/primes/17/', series: 'primes', order: 4, topics: ['數論', '幾何', '破壞'], blurb: '五盞燈連著都亮，第六盞你敢賭嗎？賭完再用圓規直尺畫正十七邊形。', since: '2026-12', color: '#2f5d8a' }),
  math({ id: 'primes-127', title: '領號碼牌', href: '/math/primes/127/', series: 'primes', order: 5, topics: ['數論', '隨機', '演算法'], blurb: '抽一張號碼，瀏覽器當場一列一列驗。最後一列全暗，就是大質數。', since: '2026-12', color: '#1f6f66' }),
  math({ id: 'primes-181', title: '把你的圖變成質數', href: '/math/primes/181/', series: 'primes', order: 6, topics: ['數論', '影像', '文字'], blurb: '畫一張圖或打一個字，電腦多半只改一兩格，它就變成 400 位的質數。', since: '2026-12', color: '#4f6b24' }),
  math({ id: 'primes-561', title: '法庭', href: '/math/primes/561/', series: 'primes', order: 7, topics: ['數論', '演算法', '策略'], blurb: '上台的都說自己是質數。出題考他再敲槌，小心大衣裡有三個人。', since: '2026-12', color: '#7d3a72' }),
  math({ id: 'primes-11', title: '抓錯字', href: '/math/primes/11/', series: 'primes', order: 8, topics: ['數論', '編碼', '資料'], blurb: '把書號改一碼、對調兩碼，看店員抓不抓得到。把他除的 11 換掉，他就開始漏。', since: '2026-12', color: '#b0521a' }),
  math({ id: 'primes-53', title: '洗牌洗回原樣', href: '/math/primes/53/', series: 'primes', order: 9, topics: ['數論', '演算法', '隨機'], blurb: '整副牌對切、一張一張交錯，一直洗會回到原樣。先猜要洗幾次。', since: '2026-12', color: '#a92d60' }),
  math({ id: 'primes-7393', title: '數字蛇與密碼鎖', href: '/math/primes/7393/', series: 'primes', order: 10, topics: ['數論', '策略', '演算法'], blurb: '餵蛇吃數字，整條讀起來都要是質數。再去轉一把每一步都得停在質數的鎖。', since: '2026-12', color: '#26763c' }),

  /* ---------------- 學・物理 ---------------- */
  physics({ id: 'physics', title: '物理實驗室', href: '/physics/', topics: ['力學', '量子', '波'], blurb: '從兩顆擺一路做到貝爾實驗，先猜再量。', since: '2026-08', color: '#0f5a4a' }),
  physics({ id: 'physics-coupled-oscillator', title: '耦合振子與正常模態', href: '/physics/coupled-oscillator/', series: 'physics', order: 1, topics: ['力學', '線性代數', '波'], blurb: '只拉紅的那顆，看力氣怎麼全部跑到藍的身上。', since: '2026-08', color: '#2f8f6b' }),
  physics({ id: 'physics-ising', title: '二維 Ising 與相變', href: '/physics/ising/', series: 'physics', order: 2, topics: ['隨機', '機率', '演算法'], blurb: '手指是熱的，按下去燙出一個洞。再慢慢加熱，看整片撐到哪一度才垮。', since: '2026-08', color: '#7a2151' }),
  physics({ id: 'physics-uncertainty', title: '不確定性原理', href: '/physics/uncertainty/', series: 'physics', order: 3, topics: ['量子', '傅立葉', '波', '聲音'], blurb: '把一個音越剪越短，剪到鋼琴上十個鍵都說是自己。', since: '2026-08', color: '#3f6478' }),
  physics({ id: 'physics-double-slit', title: '雙狹縫與單光子', href: '/physics/double-slit/', series: 'physics', order: 4, topics: ['量子', '波', '隨機'], blurb: '先拿蠟筆押哪裡會亮，再一顆一顆打，看你押中幾條。', since: '2026-08', color: '#b3261a' }),
  physics({ id: 'physics-tunneling', title: '量子穿隧', href: '/physics/tunneling/', series: 'physics', order: 5, topics: ['量子', '波', '機率'], blurb: '往鉛牆丟電子。門沒開，它偶爾已經在另一邊了，等下一聲叮。', since: '2026-08', color: '#6c9bb5' }),
  physics({ id: 'physics-bell', title: '貝爾不等式', href: '/physics/bell/', series: 'physics', order: 6, topics: ['量子', '機率', '統計'], blurb: '幫兩邊寫小抄，怎麼寫都敲不到鈴。換成一對光子再試一次。', since: '2026-08', color: '#4b6cb7' }),
  physics({ id: 'nbody', title: 'N 體運動', href: '/physics/nbody/', topics: ['力學', '混沌', '微積分'], blurb: '三顆星追著跑同一個 8 字。伸手戳一下，看天空裂成兩個。', since: '2026-08', color: '#0b3b2e' }),
  physics({ id: 'traffic', title: '幽靈塞車', href: '/physics/traffic/', topics: ['力學', '波', '時間'], blurb: '點一台車，讓它輕踩煞車。三分鐘後它早就走了，塞車還在。', since: '2026-01', color: '#c8261a' }),
  physics({ id: 'magnets', title: '三顆磁鐵', href: '/physics/magnets/', topics: ['碎形', '混沌', '力學'], blurb: '猜單擺最後停在哪一顆磁鐵。手歪一根頭髮，答案就換人。', since: '2026-12', color: '#3a4a5c' }),

  physics({ id: 'quake', title: '有地震嗎？', href: '/physics/quake/', topics: ['力學', '波', '聲音'], blurb: '抓住地板搖，透天大叫有地震，三十樓說哪有。放慢，換三十樓叫。', since: '2026-12', color: '#0f3c41' }),
  physics({ id: 'point', title: '紐約在哪邊？', href: '/physics/point/', topics: ['幾何', '地圖', '時間', '力學'], blurb: '伸出手指給我看。指完沿著那條線跳下去，再看太陽現在躲在哪。', since: '2026-12', color: '#17193a' }),
  physics({ id: 'flip', title: '翻蛋餅', href: '/physics/flip/', topics: ['力學', '混沌', '幾何'], blurb: '往上甩一圈，火腿自己跑到另一邊。偏偏有個客人只要它在左邊。', since: '2026-12', color: '#c4342b' }),

  /* ---------------- 學・電波 ---------------- */
  rf({ id: 'rf', title: '電波六課', href: '/physics/rf/', topics: ['無線電', '波', '網路'], blurb: '山上沒訊號。想辦法把一句「我沒事」送下山。', since: '2026-08', color: '#e8641b' }),
  rf({ id: 'rf-link-budget', title: '路徑損耗與鏈路預算', href: '/physics/rf/link-budget/', series: 'rf', order: 1, topics: ['無線電', '地圖'], blurb: '拖著無線電往山下走，每遠一倍就扣 6 dB。背包剩一公斤，看你怎麼把錢花到登山口。', since: '2026-08', color: '#e8590c' }),
  rf({ id: 'rf-fresnel', title: '菲涅耳區與刀鋒繞射', href: '/physics/rf/fresnel/', series: 'rf', order: 2, topics: ['無線電', '波', '地圖', '幾何'], blurb: '把山從側面切開，中間那座往上推。線還沒碰到，電已經剩四分之一。', since: '2026-08', color: '#1c3345' }),
  rf({ id: 'rf-antenna', title: '天線陣列與波束成形', href: '/physics/rf/antenna/', series: 'rf', order: 3, topics: ['無線電', '傅立葉', '波', '幾何'], blurb: '八根天線一根都沒動，只是一根比一根晚喊，電波就轉到山屋去了。', since: '2026-08', color: '#d98324' }),
  rf({ id: 'rf-multipath', title: '多路徑衰落與都卜勒', href: '/physics/rf/multipath/', series: 'rf', order: 4, topics: ['無線電', '波', '機率', '隨機'], blurb: '訊號明明到了，你卻聽不到。往旁邊挪一個拳頭試試。', since: '2026-08', color: '#a85c32' }),
  rf({ id: 'rf-shannon', title: '夏農極限', href: '/physics/rf/shannon/', series: 'rf', order: 5, topics: ['無線電', '編碼', '機率'], blurb: '他的聲音比雜訊小 48 倍，把斜線拖直就聽得到。', since: '2026-08', color: '#b0472a' }),
  rf({ id: 'rf-mesh', title: 'Mesh 網路', href: '/physics/rf/mesh/', series: 'rf', order: 6, topics: ['無線電', '網路', '演算法'], blurb: '一個人喊不到山下，叫路上的人一棒一棒幫你傳。', since: '2026-08', color: '#4f7a3a' }),

  /* ---------------- 學・程式實驗室（課程本身由 content collection 產生） ---------------- */
  lab({ id: 'lab', title: '程式實驗室', href: '/lab/', topics: ['資料', 'AI', '演算法'], blurb: '黃色的程式碼都能改，改了馬上重算。從畫第一條線，一路學到自己刻 GPT。', since: '2026-05', color: '#073642' }),
  lab({ id: 'lab-python', title: 'Python', href: '/lab/python/', series: 'lab', order: 1, topics: ['資料', '影像'], blurb: '八堂課，從第一條線畫到會動的圖。', since: '2026-05', color: '#268bd2' }),
  lab({ id: 'lab-ds', title: '資料科學', href: '/lab/ds/', series: 'lab', order: 2, topics: ['資料', '統計'], blurb: '八堂課，拿同一份鐵達尼號名單問到底：誰活下來了，憑什麼這樣說。', since: '2026-05', color: '#b58900' }),
  lab({ id: 'lab-ml', title: '機器學習', href: '/lab/ml/', series: 'lab', order: 3, topics: ['AI', '統計', '最佳化', '微積分', '資料'], blurb: '24 堂課，從第一個分類器做到自己搭神經網路。', since: '2026-05', color: '#859900' }),
  lab({ id: 'lab-rl', title: '強化學習', href: '/lab/rl/', series: 'lab', order: 4, topics: ['AI', '強化學習', '賽局'], blurb: '八堂課，教一個程式從一直輸玩到會贏。', since: '2026-05', color: '#2aa198' }),
  lab({ id: 'lab-cv', title: '電腦視覺', href: '/lab/cv/', series: 'lab', order: 5, topics: ['AI', '影像', '線性代數'], blurb: '八堂課，讓模型看圖、框東西，再問它到底在看哪裡。', since: '2026-05', color: '#4b7fa8' }),
  lab({ id: 'lab-llm', title: '大型語言模型', href: '/lab/llm/', series: 'lab', order: 6, topics: ['AI', '文字', '機率', '線性代數'], blurb: '八堂課，親手做一個迷你 GPT。它會背詩，也會一本正經地算錯。', since: '2026-05', color: '#cb4b16' }),
  lab({ id: 'lab-agent', title: 'AI Agent', href: '/lab/agent/', series: 'lab', order: 7, topics: ['AI', '文字', '演算法'], blurb: '八堂課，不用框架，手刻一個會自己查資料、用工具的 agent。', since: '2026-05', color: '#dc322f' }),
  lab({ id: 'lab-diffusion', title: '生成式影像', href: '/lab/diffusion/', series: 'lab', order: 8, topics: ['AI', '影像', '隨機'], blurb: '八堂課。先在雪花裡猜數字，最後讓模型把你的生日寫出來。', since: '2026-05', color: '#6c71c4' }),

  /* ---------------- 學・迷宮 ---------------- */
  { id: 'maze', title: '往迷宮倒水', href: '/maze/', door: 'learn', area: 'maze', topics: ['演算法', '隨機', '地圖'], blurb: '同一塊地，十種挖法。倒水下去，十種脾氣就看出來了。', since: '2026-02', color: '#db7350' },

  /* ---------------- 用 ---------------- */
  tool({ id: 'notepad', title: '快速記事本', href: '/tools/notepad/', topics: ['文字', '資料', '影像'], blurb: '打開就寫，截圖直接貼。關掉再開，字還在。', since: '2026-01', color: '#d8a200' }),
  tool({ id: 'todo', title: '免登入待辦清單', href: '/tools/todo/', topics: ['文字'], blurb: '想到什麼寫上去，做完用手指劃掉。不用註冊。', since: '2026-01', color: '#2e8b57' }),
  tool({ id: 'parking', title: '停車位置記錄器', href: '/tools/parking/', topics: ['地圖', '無線電'], blurb: '停好車按一下，找車時看地圖。', since: '2026-07', color: '#f2a900' }),
  tool({ id: 'pole', title: '電線桿知道你在哪', href: '/tools/pole/', topics: ['地圖', '編碼', '幾何'], blurb: '桿子上那串字是座標。照著打，就飛到桿子腳邊。', since: '2026-12', color: '#ffc648' }),
  tool({ id: 'qrcode', title: 'QR Code 工具', href: '/tools/qrcode/', topics: ['編碼', '影像'], blurb: '打字就變成一張。塗花它，看它還掃不掃得到。', since: '2025-05', color: '#22252b' }),
  tool({ id: 'image-lab', title: '圖片處理工廠', href: '/tools/image-lab/', topics: ['影像', '編碼', '幾何'], blurb: '圖太大傳不上去？夾扁就好，HEIC 也吃。', since: '2026-01', color: '#e2321f' }),
  tool({ id: 'id-photo', title: '省錢證件照', href: '/tools/id-photo/', topics: ['影像', '人臉'], blurb: '照片丟進來就對好頭，排滿一張 4×6 去印。', since: '2026-01', color: '#ffc61a' }),
  tool({ id: 'digit-recognition', title: '手寫數字辨識', href: '/tools/digit-recognition/', topics: ['AI', '影像', '機率'], blurb: '寫一個數字，十個搶著認。補一筆，騙它改口。', since: '2026-01', color: '#24362f' }),
  tool({ id: 'test-data', title: '測試假資料產生器', href: '/tools/test-data/', topics: ['編碼', '數論', '隨機'], blurb: '檢查碼對的假身分證與卡號，改一碼看它抓不抓得到。', since: '2026-06', color: '#5b7083' }),
  tool({ id: 'pikmin-t3', title: '皮克敏搶菇計時器', href: '/tools/pikmin-t3/', topics: ['時間', '反應'], blurb: '照抄數字，菇就種進土裡。時間到，自己冒出來。', since: '2026-04', color: '#ffc61a' }),
];

const byId = new Map(works.map((w) => [w.id, w]));

export const workById = (id: string): Work | undefined => byId.get(id);
export const worksByDoor = (door: DoorId): Work[] => works.filter((w) => w.door === door);
export const worksByArea = (area: Area): Work[] => works.filter((w) => w.area === area);

/** 某個專區的課，照順序 */
export const lessonsOf = (series: string): Work[] =>
  works.filter((w) => w.series === series).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

const trim = (path: string) => path.replace(/index\.html$/, '').replace(/\/+$/, '') || '/';

const byPath = new Map(works.map((w) => [trim(w.href), w]));
// /sudoku/ 是同一個數獨的全螢幕版，不另外算一件作品
byPath.set('/sudoku', byId.get('sudoku')!);

/** 用網址找作品，有沒有尾斜線都認得 */
export const workByPath = (path: string): Work | undefined => byPath.get(trim(path));

const DOOR_OF_SEGMENT: Record<string, DoorId> = {
  game: 'play', oracle: 'play', sudoku: 'play', 'office-smash': 'play',
  learn: 'learn', math: 'learn', physics: 'learn', lab: 'learn', maze: 'learn',
  tools: 'use',
  blog: 'read',
};

/** 這個網址屬於哪個入口；首頁、關於我不屬於任何一個 */
export const doorOfPath = (path: string): DoorId | undefined =>
  DOOR_OF_SEGMENT[path.split('/')[1] ?? ''];

/* ================= 接著玩 =================
 * 全站一次算完，不是每頁各挑各的：各挑各的話，主題最多的那幾件會出現在每一頁，
 * 冷門的永遠沒人走進去。所以每被推薦一次就扣分，最後再幫完全沒人推薦的補一扇門。
 * 沒有任何亂數，同一份清單永遠算出同一張表。
 */

/** 越少作品用的主題，共享時越有意義（兩件都談「量子」比兩件都談「AI」更相關） */
const topicWeight = new Map<string, number>();
for (const w of works) for (const t of w.topics) topicWeight.set(t, (topicWeight.get(t) ?? 0) + 1);
for (const [t, n] of topicWeight) topicWeight.set(t, 6 / Math.sqrt(n));

function affinity(from: Work, to: Work): number {
  const shared = from.topics.reduce((s, t) => s + (to.topics.includes(t) ? topicWeight.get(t)! : 0), 0);
  // 扣得比「太常被推薦」和「同一區」加起來還重：寧可重複一點，也不要兩件毫無關係
  if (!shared) return -20;
  // 連入口都不同（學 → 玩、用 → 學）比只是換一區更像「換換口味」
  return shared + (from.door !== to.door ? 0.8 : 0);
}

function buildDoors(n: number): Map<string, Work[]> {
  const load = new Map<string, number>(works.map((w) => [w.id, 0]));
  const add = (id: string, d: number) => load.set(id, load.get(id)! + d);
  const table = new Map<string, Work[]>();

  for (const from of works) {
    const picks: Work[] = [];
    const candidates = works.filter((w) => w.area !== from.area && w.id !== from.id);
    while (picks.length < n) {
      let best: Work | undefined;
      let bestScore = -Infinity;
      for (const to of candidates) {
        if (picks.includes(to)) continue;
        // 三扇門盡量通往三個不同的地方
        const sameArea = picks.some((p) => p.area === to.area) ? 2.5 : 0;
        const score = affinity(from, to) - load.get(to.id)! * 0.9 - sameArea;
        if (score > bestScore) [best, bestScore] = [to, score];
      }
      if (!best) break;
      picks.push(best);
      add(best.id, 1);
    }
    table.set(from.id, picks);
  }

  for (const lonely of works.filter((w) => load.get(w.id) === 0)) {
    let host: Work | undefined;
    let bestScore = -Infinity;
    for (const from of works) {
      const last = table.get(from.id)!.at(-1);
      if (!last || from.area === lonely.area || load.get(last.id)! < 2) continue;
      const score = affinity(from, lonely) - affinity(from, last);
      if (score > bestScore) [host, bestScore] = [from, score];
    }
    if (!host) continue;
    const picks = table.get(host.id)!;
    add(picks.at(-1)!.id, -1);
    picks[picks.length - 1] = lonely;
    add(lonely.id, 1);
  }
  return table;
}

const doorTables = new Map<number, Map<string, Work[]>>();

/** 玩完這件，接著推開哪幾扇門。結果固定。 */
export function nextDoors(id: string, n = 3): Work[] {
  if (!doorTables.has(n)) doorTables.set(n, buildDoors(n));
  return doorTables.get(n)!.get(id) ?? [];
}
