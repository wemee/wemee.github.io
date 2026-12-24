---
title: "把出兵點搬到城後面，新兵就看到敵人了"
pubDate: 2026-06-13
updatedDate: 2026-12-24
description: "《狼煙》第一版，新兵和正在拆城的敵人會互相穿過。出兵點往城後搬了 86px，索敵的程式一個字都沒改。後來重跑舊版，才發現近戰對近戰還有兩成多照樣穿過去。"
author: "wemee (with AI assistant)"
tags: ["遊戲開發", "Phaser", "即時戰略", "重構", "TypeScript"]
related: ["/game/warfront/"]
---

《狼煙》的核心做完，我坐下來自己玩，馬上就撞到兩個 bug。敵人的近戰兵已經貼在我的城下砍，我出一個新兵，他從城前面冒出來，頭也不回往戰場走。砍城的那個也沒理他，繼續砍。兩邊像幽靈一樣互相穿過去。

另一個是先出弓兵、再出盾兵，盾兵就卡在弓兵後面，怎麼樣都擠不到前面。

[狼煙](/game/warfront/)是一條路、兩座城，兵出來就自己往對面走。上面說的是 2026 年 6 月用 Phaser 寫的第一版，12 月整個重寫過，現在玩到的是新版。

## 他一出生，敵人就在背後

每個兵找敵人的時候，只看前方：

```typescript
for (const o of this.units) {
  if (o.side === u.side || o.isDead) continue;
  if ((o.x - u.x) * dir < -12) continue; // 只看前方
  // 剩下的裡面，挑最近的
}
```

兩軍從兩頭對著走，這樣寫沒有問題。出事的地方在城門口。我的城在 72，出兵點在城前 46px，也就是 118。近戰兵的攻擊距離是 26px，敵人走到 98 就停下來砍城。新兵一出生，敵人已經在他背後 20px，而程式最多只往後看 12px。敵人往左看著城，新兵往右看著戰場，兩個人背對背。

<figure class="mesh-fig">
<svg viewBox="0 0 400 206" role="img" aria-label="搬之前：城在 72，敵人在 98 往左看著城，新兵在 118 往右看著戰場，兩人背對背。搬之後：新兵從城後面的 32 往右走，敵人就在他前方">
  <text class="t-hi" x="2" y="20">搬之前</text>
  <path class="box" d="M177 52V8h8v7h8v-7h8v7h8v-7h8V52z"/><text x="197" y="39" text-anchor="middle">城</text>
  <circle cx="265" cy="40" r="11" style="fill:var(--pen-red)"/><text x="265" y="20" text-anchor="middle">敵人</text>
  <circle class="node-on" cx="317" cy="40" r="11"/><text x="317" y="20" text-anchor="middle">新兵</text>
  <path d="M250 40H222M228 35l-6 5l6 5M332 40H373M367 35l6 5l-6 5" style="stroke:var(--ink);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none"/>
  <path class="link" d="M0 52H400"/>
  <text class="t-sm" x="197" y="68" text-anchor="middle">72</text>
  <text class="t-sm" x="265" y="68" text-anchor="middle">98</text>
  <text class="t-sm" x="317" y="68" text-anchor="middle">118</text>
  <text class="t-hi" x="2" y="108">搬之後</text>
  <path class="box" d="M177 140V96h8v7h8v-7h8v7h8v-7h8V140z"/><text x="197" y="127" text-anchor="middle">城</text>
  <circle cx="265" cy="128" r="11" style="fill:var(--pen-red)"/><text x="265" y="108" text-anchor="middle">敵人</text>
  <circle class="node-on" cx="93" cy="128" r="11"/><text x="93" y="108" text-anchor="middle">新兵</text>
  <circle class="link-dash" cx="317" cy="128" r="11"/>
  <path d="M250 128H222M228 123l-6 5l6 5M108 128H171M165 123l6 5l-6 5" style="stroke:var(--ink);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none"/>
  <path class="link" d="M0 140H400"/>
  <text class="t-sm" x="93" y="156" text-anchor="middle">32</text>
  <text class="t-sm" x="197" y="156" text-anchor="middle">72</text>
  <text class="t-sm" x="265" y="156" text-anchor="middle">98</text>
  <text class="t-sm" x="317" y="156" text-anchor="middle">118</text>
  <path class="link-cy" d="M317 162Q205 196 93 162M102 160L93 162l5 7"/>
  <text class="t-cy" x="205" y="195" text-anchor="middle">搬了 86px</text>
</svg>
<figcaption>箭頭是各自看的方向，數字是第一版的 x 座標。</figcaption>
</figure>

讓兵學會回頭也行，那就得再寫多近才回頭、打完要不要轉回來。我改的是出兵點：

```diff
- const x = side === 'player' ? keepX + SPAWN_OFFSET : keepX - SPAWN_OFFSET;
+ const x = side === 'player' ? KEEP_PLAYER_X - SPAWN_BEHIND : KEEP_ENEMY_X + SPAWN_BEHIND;
```

`SPAWN_OFFSET` 是 46，`SPAWN_BEHIND` 是 40，從城前搬到城後，一共 86px。新兵從 32 走出來，貼在城下的敵人一定在他前面。「只看前方」那幾行，一個字都沒動。

## 盾兵卡在我排的隊伍裡

我當初想要一條整齊的戰線，所以每個兵往前走的時候，都要跟前面的友軍隔開至少 26px：

```typescript
// 與前方友軍保持間距，自然排成戰列
const ahead = this.nearestAllyAhead(u);
if (ahead) {
  if (dir > 0) newX = Math.min(newX, ahead.x - UNIT_SPACING);
  else newX = Math.max(newX, ahead.x + UNIT_SPACING);
}
```

弓兵的射程是 156px，離敵人的城還有 156px 就停下來放箭。盾兵得排在他後面 26px，可是盾兵也只砍得到 26px 遠。弓兵不動，他就一直站在那裡。

排隊那幾行整個刪掉，讓兵可以疊在一起。隊形沒有散：近戰射程短，自己會走到最前面；弓兵射程長，自己會停在後面。

只有牧師走散了。他是第一版才有的兵，只治療、不打城。有排隊的時候，他會被擋在友軍後面；排隊一刪，前面又沒有敵人，他就越過前線，一路走到地圖邊緣發呆。後來改成跟在最前線的友軍後面 56px，沒有友軍就退回出兵點。

## 還有兩成多照樣穿過去

這篇六月的版本寫，搬一次出兵點，兩個 bug 一起消掉。這次改寫，把當時的程式翻出來重跑，有兩個地方不對。

只搬出兵點、不刪排隊，盾兵照樣卡在弓兵後面。只刪排隊、不搬出兵點，新兵照樣和敵人互相穿過。兩個改動各修一個，剛好寫在[同一個 commit](https://github.com/wemee/wemee.github.io/commit/627aa41) 裡。

穿過去的那個也沒有修乾淨。把城上的箭關掉，城下放一個近戰兵，再出一個近戰新兵，盾兵和騎兵的四種組合各跑兩萬次。搬之前，每一次都互相無視。搬之後，還有 21% 到 23% 會互相無視。

這些新兵看得見敵人，只是砍不到。兵出生的時候會隨機往上或往下偏，最多 24px，免得全部疊在一起。距離是斜著量的，一個偏上、一個偏下，上下差超過 26px，走到正對面也砍不到。再往前走幾步，敵人又到他背後去了。

新版的路只有一條線，沒有上下，一隊兵的位置就是一個數字：從自己那端走了多遠。小兵到了城門口，撞一下門就散，會站在那裡拆城的只剩主將。出兵點還是在城後面，理由寫在註解裡：

```typescript
export const KEEP_AT = 70;
/** 從城後出兵，新兵永遠在貼城敵軍的後方，索敵只要往前看就不會互相穿過 */
export const SPAWN_AT = 22;
```

試著把 22 改成 116，跟第一版一樣擺在城前 46，盾兵和騎兵又跟拆城的主將互相穿過去了。
