---
title: "石像不存表情，只存十三個數字"
pubDate: 2026-05-30
updatedDate: 2026-12-24
description: "一張臉寫成十三個數字，從生氣到笑就是這些數字走 420 毫秒。七分笑、三分疑算得出來，後來整個畫面從 SVG 換成 WebGL2 石刻，表情也不用重調。"
author: "wemee (with AI assistant)"
tags: ["oracle", "face-rig", "svg", "webgl", "animation", "typescript"]
related: ["/oracle/"]
---

很多年前，我在一塊 128×64 的單色 OLED 上做過一張會變表情的臉。純黑白，硬切：要笑就換一張笑臉的點陣圖，要哭就換一張哭臉，從生氣到笑是一格跳過去的。

後來想做一個網頁的完整版，就是[神諭](/oracle/)那尊石像。照 OLED 的做法，就得一種情緒準備一張圖，換的時候頂多加個淡出淡入。可是我還想要七分笑、三分疑的臉，圖就不夠用了：

<figure class="mesh-fig">
<svg viewBox="0 0 400 285" role="img" aria-label="兩張臉。左邊是兩張圖疊在一起，有兩張嘴、四條眉毛；右邊把數字混在一起，只有一張嘴、兩條眉毛">
  <g transform="translate(100 4) scale(0.62) translate(-200 -52)" style="fill:none;stroke:var(--ink);stroke-width:4;stroke-linejoin:round;stroke-linecap:round"><path d="M108,96Q200,34 292,96L304,250Q308,362 268,420Q200,472 132,420Q92,362 96,250ZM186,206L178,298Q178,316 200,318Q222,316 222,298L214,206" style="stroke:var(--faint);stroke-width:3.5"/><g opacity="0.3"><clipPath id="rig-1"><path d="M112,222.8Q148,214.54 184,222Q148,230.85 112,222.8ZM288,222.8Q252,206.68 216,222Q252,237.53 288,222.8Z"/></clipPath><g clip-path="url(#rig-1)" style="fill:var(--color-accent-cyan);stroke:none"><circle cx="148" cy="222" r="7.35"/><circle cx="252" cy="222" r="8.26"/></g><path d="M108,170.7Q143,164.7 178,174.7M292,154.7Q257,146.7 222,152.7" style="stroke-width:10"/><path d="M112,222.8Q148,214.54 184,222Q148,230.85 112,222.8ZM288,222.8Q252,206.68 216,222Q252,237.53 288,222.8ZM142,366.4Q200,360.2 258,366.4Q200,370.2 142,366.4Z"/></g><g opacity="0.7"><clipPath id="rig-2"><path d="M112,215.2Q148,198.9 184,222Q148,220.3 112,215.2ZM288,215.2Q252,198.9 216,222Q252,220.3 288,215.2Z"/></clipPath><g clip-path="url(#rig-2)" style="fill:var(--color-accent-cyan);stroke:none"><circle cx="148" cy="222" r="8.5"/><circle cx="252" cy="222" r="8.5"/></g><path d="M108,167.4Q143,161.4 178,167.4M292,167.4Q257,161.4 222,167.4" style="stroke-width:10"/><path d="M112,215.2Q148,198.9 184,222Q148,220.3 112,215.2ZM288,215.2Q252,198.9 216,222Q252,220.3 288,215.2ZM142,342.2Q200,346.78 258,342.2Q200,368.66 142,342.2Z"/></g></g>
  <g transform="translate(300 4) scale(0.62) translate(-200 -52)" style="fill:none;stroke:var(--ink);stroke-width:4;stroke-linejoin:round;stroke-linecap:round"><path d="M108,96Q200,34 292,96L304,250Q308,362 268,420Q200,472 132,420Q92,362 96,250ZM186,206L178,298Q178,316 200,318Q222,316 222,298L214,206" style="stroke:var(--faint);stroke-width:3.5"/><g><clipPath id="rig-3"><path d="M112,217.48Q148,203.91 184,222Q148,223.2 112,217.48ZM288,217.48Q252,201.23 216,222Q252,225.47 288,217.48Z"/></clipPath><g clip-path="url(#rig-3)" style="fill:var(--color-accent-cyan);stroke:none"><circle cx="148" cy="222" r="8.12"/><circle cx="252" cy="222" r="8.43"/></g><path d="M108,168.39Q143,162.39 178,169.59M292,163.59Q257,156.99 222,162.99" style="stroke-width:10"/><path d="M112,217.48Q148,203.91 184,222Q148,223.2 112,217.48ZM288,217.48Q252,201.23 216,222Q252,225.47 288,217.48ZM142,349.46Q200,350.81 258,349.46Q200,369.12 142,349.46Z"/></g></g>
  <text x="100" y="278.2" text-anchor="middle">兩張圖疊起來</text>
  <text x="300" y="278.2" text-anchor="middle">數字混起來</text>
</svg>
<figcaption>兩邊都是三成的「疑」加七成的「喜」。</figcaption>
</figure>

左邊是淡出淡入走到七成的樣子，一張臉上有兩張嘴、四條眉毛。右邊先把數字混好，再畫一次，所以只有一張嘴。

## 一張臉，十三個數字

這十三個數字是眼皮、眼形、眉頭、眉尾、眉高、嘴角、嘴巴、看左右、看上下、歪臉、咬牙、眼淚、眼神（眼睛多亮）。一種表情就是一組設定，「喜」長這樣：

```typescript
// 喜：笑眼上拱、眉微抬、嘴角大幅上揚
happy: preset({
  eyeOpenness: 0.5,
  eyeCurve: 0.85,
  browRaise: 0.3,
  mouthCurve: 0.9,
  mouthOpen: 0.22,
  glow: 0.7,
}),
```

沒寫到的七個，照平常那張臉。要畫的時候再從數字算出線條，像眼睛是上下兩條弧線，「眼皮」越大，兩條就拉得越開。

七分笑、三分疑，就是每個數字拿七成的喜、三成的疑。嘴角一邊是 0.9，一邊是 −0.2，混出來 0.57。歪臉一邊是 0，一邊是 1，混出來 0.3，所以上面右圖的右眉還留著一點挑高。

## 從生氣走到笑，420 毫秒

換表情的時候，十三個數字各自從現在的值走到新的值，頭尾慢、中間快。在一秒更新 60 次的螢幕上，OLED 一格跳完的事，這裡走了大約 25 格。

<figure class="mesh-fig">
<svg viewBox="0 0 480 182" role="img" aria-label="五張臉排成一列，從怒到喜：眉頭一路抬起來，嘴角從下垂走到上揚，眼珠從紅的變回青的">
  <g transform="translate(48 4) scale(0.37) translate(-200 -52)" style="fill:none;stroke:var(--ink);stroke-width:4;stroke-linejoin:round;stroke-linecap:round"><path d="M108,96Q200,34 292,96L304,250Q308,362 268,420Q200,472 132,420Q92,362 96,250ZM186,206L178,298Q178,316 200,318Q222,316 222,298L214,206" style="stroke:var(--faint);stroke-width:3.5"/><g><clipPath id="rig-4"><path d="M112,223.6Q148,195.32 184,222Q148,249.7 112,223.6ZM288,223.6Q252,195.32 216,222Q252,249.7 288,223.6Z"/></clipPath><g clip-path="url(#rig-4)" style="fill:color-mix(in srgb,var(--red) 88%,var(--color-accent-cyan));stroke:none"><circle cx="148" cy="222" r="9.64"/><circle cx="252" cy="222" r="9.64"/></g><path d="M108,176.7Q143,170.7 178,199.7M292,176.7Q257,170.7 222,199.7" style="stroke-width:10"/><path d="M112,223.6Q148,195.32 184,222Q148,249.7 112,223.6ZM288,223.6Q252,195.32 216,222Q252,249.7 288,223.6ZM142,377.4Q200,364.98 258,377.4Q200,381.46 142,377.4Z"/></g></g>
  <g transform="translate(144 4) scale(0.37) translate(-200 -52)" style="fill:none;stroke:var(--ink);stroke-width:4;stroke-linejoin:round;stroke-linecap:round"><path d="M108,96Q200,34 292,96L304,250Q308,362 268,420Q200,472 132,420Q92,362 96,250ZM186,206L178,298Q178,316 200,318Q222,316 222,298L214,206" style="stroke:var(--faint);stroke-width:3.5"/><g><clipPath id="rig-5"><path d="M112,221.5Q148,196.22 184,222Q148,242.35 112,221.5ZM288,221.5Q252,196.22 216,222Q252,242.35 288,221.5Z"/></clipPath><g clip-path="url(#rig-5)" style="fill:color-mix(in srgb,var(--red) 62%,var(--color-accent-cyan));stroke:none"><circle cx="148" cy="222" r="9.36"/><circle cx="252" cy="222" r="9.36"/></g><path d="M108,174.38Q143,168.38 178,191.63M292,174.38Q257,168.38 222,191.63" style="stroke-width:10"/><path d="M112,221.5Q148,196.22 184,222Q148,242.35 112,221.5ZM288,221.5Q252,196.22 216,222Q252,242.35 288,221.5ZM142,368.6Q200,360.43 258,368.6Q200,378.26 142,368.6Z"/></g></g>
  <g transform="translate(240 4) scale(0.37) translate(-200 -52)" style="fill:none;stroke:var(--ink);stroke-width:4;stroke-linejoin:round;stroke-linecap:round"><path d="M108,96Q200,34 292,96L304,250Q308,362 268,420Q200,472 132,420Q92,362 96,250ZM186,206L178,298Q178,316 200,318Q222,316 222,298L214,206" style="stroke:var(--faint);stroke-width:3.5"/><g><clipPath id="rig-6"><path d="M112,219.4Q148,197.11 184,222Q148,235 112,219.4ZM288,219.4Q252,197.11 216,222Q252,235 288,219.4Z"/></clipPath><g clip-path="url(#rig-6)" style="fill:color-mix(in srgb,var(--red) 36%,var(--color-accent-cyan));stroke:none"><circle cx="148" cy="222" r="9.07"/><circle cx="252" cy="222" r="9.07"/></g><path d="M108,172.05Q143,166.05 178,183.55M292,172.05Q257,166.05 222,183.55" style="stroke-width:10"/><path d="M112,219.4Q148,197.11 184,222Q148,235 112,219.4ZM288,219.4Q252,197.11 216,222Q252,235 288,219.4ZM142,359.8Q200,355.88 258,359.8Q200,375.06 142,359.8Z"/></g></g>
  <g transform="translate(336 4) scale(0.37) translate(-200 -52)" style="fill:none;stroke:var(--ink);stroke-width:4;stroke-linejoin:round;stroke-linecap:round"><path d="M108,96Q200,34 292,96L304,250Q308,362 268,420Q200,472 132,420Q92,362 96,250ZM186,206L178,298Q178,316 200,318Q222,316 222,298L214,206" style="stroke:var(--faint);stroke-width:3.5"/><g><clipPath id="rig-7"><path d="M112,217.3Q148,198.01 184,222Q148,227.65 112,217.3ZM288,217.3Q252,198.01 216,222Q252,227.65 288,217.3Z"/></clipPath><g clip-path="url(#rig-7)" style="fill:color-mix(in srgb,var(--red) 10%,var(--color-accent-cyan));stroke:none"><circle cx="148" cy="222" r="8.79"/><circle cx="252" cy="222" r="8.79"/></g><path d="M108,169.73Q143,163.73 178,175.48M292,169.73Q257,163.73 222,175.48" style="stroke-width:10"/><path d="M112,217.3Q148,198.01 184,222Q148,227.65 112,217.3ZM288,217.3Q252,198.01 216,222Q252,227.65 288,217.3ZM142,351Q200,351.33 258,351Q200,371.86 142,351Z"/></g></g>
  <g transform="translate(432 4) scale(0.37) translate(-200 -52)" style="fill:none;stroke:var(--ink);stroke-width:4;stroke-linejoin:round;stroke-linecap:round"><path d="M108,96Q200,34 292,96L304,250Q308,362 268,420Q200,472 132,420Q92,362 96,250ZM186,206L178,298Q178,316 200,318Q222,316 222,298L214,206" style="stroke:var(--faint);stroke-width:3.5"/><g><clipPath id="rig-8"><path d="M112,215.2Q148,198.9 184,222Q148,220.3 112,215.2ZM288,215.2Q252,198.9 216,222Q252,220.3 288,215.2Z"/></clipPath><g clip-path="url(#rig-8)" style="fill:var(--color-accent-cyan);stroke:none"><circle cx="148" cy="222" r="8.5"/><circle cx="252" cy="222" r="8.5"/></g><path d="M108,167.4Q143,161.4 178,167.4M292,167.4Q257,161.4 222,167.4" style="stroke-width:10"/><path d="M112,215.2Q148,198.9 184,222Q148,220.3 112,215.2ZM288,215.2Q252,198.9 216,222Q252,220.3 288,215.2ZM142,342.2Q200,346.78 258,342.2Q200,368.66 142,342.2Z"/></g></g>
  <text x="48" y="175.7" text-anchor="middle" style="font-size:clamp(13px,24px - 1vw,20px)">0</text>
  <text x="144" y="175.7" text-anchor="middle" style="font-size:clamp(13px,24px - 1vw,20px)">167</text>
  <text x="240" y="175.7" text-anchor="middle" style="font-size:clamp(13px,24px - 1vw,20px)">210</text>
  <text x="336" y="175.7" text-anchor="middle" style="font-size:clamp(13px,24px - 1vw,20px)">253</text>
  <text x="432" y="175.7" text-anchor="middle" style="font-size:clamp(13px,24px - 1vw,20px)">420</text>
</svg>
<figcaption>從「怒」到「喜」，走到 0、四分之一、一半、四分之三和走完的樣子，底下標的是毫秒。</figcaption>
</figure>

七分笑、三分疑的那張臉，石像也會這樣路過。寫一題是非題，擲到陰筊，同一題馬上再擲一次，它會瞇起眼睛盯著筊，橫批刻著「方才問過」，那就是「疑」。這次要是擲出聖筊，它抬眼看你、換成笑臉的路上，第 243 毫秒左右就是那張。筊是怎麼丟的，寫在[另一篇](/blog/fair-moon-blocks/)。

走到一半要再換也可以。笑到一半被你戳，它就從笑到一半的那張臉開始嚇一跳。

## 眨眼不能寫回去

眨眼、轉眼珠、說話時嘴巴開合，動的也是這十三個數字。它們隨時會來，做完就走，所以不能寫進表情裡。每一格先算好現在的表情，抄一份，再加在抄出來的那份上：

```typescript
const p = this.current; // 這一刻的表情
return {
  ...p,
  eyeOpenness: p.eyeOpenness * this.blinkFactor(),
  gazeX: clamp(this.gazeX, -1, 1),
  gazeY: clamp(this.gazeY, -1, 1),
  mouthOpen: this.speakingMouth(p.mouthOpen) + shake * 0.05 * (1 + jitter),
  mouthCurve: p.mouthCurve + jitter * 0.1,
  browRaise: p.browRaise + jitter * 0.09,
};
```

`blinkFactor()` 在 150 毫秒裡從 1 掉到 0，再回到 1。如果眨眼直接把 `this.current` 的眼皮改成 0，眨到一半剛好被戳，下一張臉就會從閉著的眼睛開始走。`shake` 和 `jitter` 是忍笑時的發抖，也只加在抄出來的那份上。

## 五月是 SVG，十二月是石頭

![同一張笑臉的兩個版本：左邊是深藍底、線條簡單的 SVG 面具，右邊是油燈照著的石雕，眉毛、眼睛、嘴角的位置相同](/images/blog/oracle-face-rig/svg-to-stone.webp)

*兩張都是「喜」，用同一組數字。左邊是五月上線時的 SVG，右邊是十二月用 WebGL2 刻的石頭。*

五月的函式從數字算出弧線，接著就拼成 SVG 的路徑字串。十二月把它從中間拆開，前半只算弧線的控制點，後半才拼字串。石像拿前半的結果交給 shader，在牆的高度圖上把眉毛墊高，把眼睛和嘴挖下去，再讓圖裡那盞油燈去照。五月的九種表情，一個數字都沒重調。

十二月又加了九種，現在有十八種，每一種都只是再填一組數字。忍笑的眼形已經彎到 0.8，跟「喜」的 0.85 差不多，嘴角只肯給 0.42。裝睡時偷看你，用的是本來替「疑」做的歪臉，調到 0.9，左眼幾乎閉上，右眼留一條縫。

打噴嚏更省。戳它的鼻子三下，它會先擠著眼睛抖一秒，再噴出來。噴的那一下是五月就有的打哈欠，把 420 毫秒改成 70 毫秒：

```typescript
rig.feel('yawn', Infinity, 70);
```

有些臉它做不出來。歪臉只會瞇你看過去的左眼，所以它沒辦法只閉右眼。眼淚也只有一個數字，永遠從左眼流下來。想要別的，就得加第十四個數字。

[神諭](/oracle/)的下半頁有線條版的同一張臉，旁邊十三根拉桿，一根管一個數字。拉的時候，臉上歸它管的地方會變黃，放手半秒內就彈回去。先拉「歪臉」。
