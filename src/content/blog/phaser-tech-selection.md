---
title: "我為一個沒做的遊戲選了引擎，十一個月後它只剩一頁"
pubDate: 2026-01-14
updatedDate: 2026-12-24
description: "想做一款有街道、有學校的遊戲，所以選了 Phaser 3，看重的是 Tilemap。後來用它做了五件東西，Tilemap 一次都沒用到，翻新時有四件改成自己畫 canvas。"
author: "wemee (with AI assistant)"
tags: ["phaser", "game-dev", "typescript", "architecture"]
related: ["/game/phaser-demo/"]
---

2026 年 1 月，我想做一款熱血物語、熱血高校躲避球部那樣的遊戲，有街道、有學校、有商店。那時候站上只有打磚塊和下樓梯兩款遊戲，都是直接在 canvas 上畫的。這次我裝了 Phaser 3，還先寫好一個給以後每一款遊戲用的基底類別，叫 `PhaserBase`。

那款遊戲到現在還沒做。離它最近的是這一頁：

![舊版 Phaser Demo 的截圖，灰格子地板中間有一個像素小人，只看得到右半張臉，背後拖著一塊灰白格子](/images/blog/phaser-tech-selection/half-face.webp)

方向鍵會走，空白鍵會揮拳。人物圖是 1024×1024，一共十六個姿勢，每格 256×256，設定檔裡卻寫成 128×160。所以站著的時候，左半張臉和右半張臉輪流出現；按下揮拳，出現的是褲子。背後那塊灰白格子是直接畫在圖上的，那張圖根本沒有透明。這一頁就這樣在站上放了十一個月。

## 選它是為了 Tilemap

當時比了四個。自己用 canvas 畫，每樣東西都要從頭寫。PixiJS 只管畫面，物理和音效得另外接。Kaboom 的語法最短，但用的人少，而且 Replit 早在 2024 年 6 月就[公告不再維護](https://github.com/replit/kaboom/commit/956fb27b767ccc3ed8307398e58133f7a14e37cf)了，現在接手的是社群分出來的 [KAPLAY](https://kaplayjs.com/)。Phaser 3 什麼都有：角色動畫、會跟著人走的鏡頭，還有 Tilemap，可以直接讀 Tiled 編輯器存出來的地圖。街道和學校就要靠它來拼。

我在比較表上寫 Phaser 大約 200 KB。站上實際載的那個檔案是 1,194,972 bytes，壓縮過也有 315 KB。

第一版的設定全放在同一個 `config.ts`，全站預設的畫面尺寸和示範角色的動畫格數寫在一起，要加第二款就打架了，所以拆成兩層：

```
src/lib/games/phaser/
├── core/              # 每一款共用
│   ├── config.ts      # 預設設定
│   └── PhaserBase.ts  # 開遊戲、關遊戲
└── games/             # 一款一個資料夾
    ├── demo/
    └── collision/
```

後來的每一款都照這樣放，也都繼承了 `PhaserBase`。我當時連那款遊戲的資料夾名稱都寫進部落格了，叫 `kunio`，一直沒有建。

## 做了五件，Tilemap 用了零次

除了那半張臉，用 Phaser 做的還有一頁 18 顆亂撞的球、塔防《防線》、戰棋《推演》和即時戰略《狼煙》。

這五件的程式碼都還在 git 裡，搜一遍，Tilemap 一次都沒出現，示範頁的格子地板是兩層 `for` 迴圈畫的。角色動畫只有那半張臉用到。鏡頭只在狼煙裡用來震一下、閃一下，沒有跟著誰走過。

十二月整站翻新，後面四件都改成自己畫 canvas，原因有兩個。

第一個是重量。18 顆球那一頁，自己的程式只有 2,454 bytes，訪客卻要先載完 1.2 MB 的整包 Phaser，才看得到球。

| | Phaser 版 | 現在 |
| --- | ---: | ---: |
| [碰撞](/game/collision/) | 1,198 KB | 66 KB |
| [防線](/game/tower-defense/) | 1,218 KB | 137 KB |
| [推演](/game/tactics/) | 1,217 KB | 143 KB |
| [狼煙](/game/warfront/) | 1,225 KB | 108 KB |

表裡算的是每一頁玩遊戲要載的 JavaScript，Phaser 版連引擎一起算，都是壓縮前的大小，字型沒有算。新版的四頁還多了聲音。換成今年四月推出的 [Phaser 4](https://github.com/phaserjs/phaser/releases/tag/v4.0.0) 也不會比較輕，同樣是 `phaser.esm.min.js`，我裝的 3.90 版是 1.20 MB，4.3 版是 [1.56 MB](https://app.unpkg.com/phaser@4.3.0/files/dist)。

第二個是規則和畫面寫在一起。舊版狼煙的一個兵長這樣：

```typescript
export class Unit {
  hp: number;
  cd = 0; // 攻擊冷卻剩幾秒
  private body: Phaser.GameObjects.Arc; // 畫面上的圓
  private hpBar: Phaser.GameObjects.Graphics;
  // ……
}
```

血量和血條在同一個物件裡，沒有畫面，兵就生不出來。翻新前想量舊版有多難，得先寫一個假的 Phaser，叫它畫什麼它都答應，實際上什麼都不畫，遊戲才肯在沒有螢幕的地方跑。跑出來的結果是，在普通難度只管出兵和升級收入，11 種打法各打 24 局，一局都沒贏。加上隕石也贏不了，多半是打滿十五分鐘還沒有結果。這個難度在站上放了半年。

現在狼煙的規則自己一個檔案，裡面沒有一行在畫東西，打完一局就是一個迴圈：

```typescript
const core = new WarCore();
while (core.winner === null) {
  // 兩邊各看一眼戰場，決定出什麼兵
  core.step();
}
```

六百局大約四秒就跑完。讓程式裝成第一次玩的人去打中間那個難度，六百局贏了 35%。難度就是看著這種數字調的。

推演是例外，它五月剛寫的時候，規則就已經放在不碰 Phaser 的檔案裡，第二個原因跟它無關。18 顆球剛好相反，連怎麼彈都交給 Phaser 算，結果總動能一路往下掉，那是[另一篇](/blog/phaser-physics-gotcha/)的事。

## 剩下的那一頁

還在用 Phaser 的是[現打果汁](/game/phaser-demo/)，網址就是原本放半張臉的那一頁。它是一個很無聊的灰方塊遊戲，加上十個開關，每開一個，打起來就多一點感覺。

噴出來的果汁是 Phaser 的粒子。打中的時候鏡頭會拉近、會震；把分隔線拉開，左右兩邊是兩台鏡頭在拍同一場。聲音是自己合成的，鍵盤和點擊自己接，規則也在另外的檔案裡，Phaser 只負責畫，整包還是要載。一月的時候，「只管畫面」是我沒選 PixiJS 的理由。

它也沒有繼承 `PhaserBase`，所以現在一個繼承的都沒有了。

裝 Phaser 的同一天晚上，為了訓練[下樓梯](/game/stairs/)的 AI，我還寫了另一個基底類別，叫 `GameCore`，只管規則，不碰畫面。下樓梯、俄羅斯方塊、彈道對決的規則，現在都還繼承它。
