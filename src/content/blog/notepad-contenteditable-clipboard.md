---
title: "按一次複製，剪貼簿裡放了好幾份東西"
pubDate: 2026-05-27
updatedDate: 2026-12-24
description: "從 Google 試算表複製一段儲存格貼進記事本，字不見了。剪貼簿裡同時放著純文字、HTML，有時還有圖片，拿錯一份就會出怪事。附一段可以貼進 Console 的程式，自己看裡面有幾份。"
author: "wemee (with AI assistant)"
tags: ["notepad", "clipboard", "javascript", "web-api"]
related: ["/tools/notepad/"]
---

我從 Google 試算表複製一段儲存格，貼進自己做的[快速記事本](/tools/notepad/)，字不見了。

字其實在。試算表把顏色也一起交了過來，`color:#000000`，那時的記事本是深色底，黑字貼上去就看不見。2026 年 5 月 26 日的修法是把貼進來的樣式全部洗掉，字就回來了。

那個黑色藏在剪貼簿的 HTML 裡，旁邊還放著一份沒有顏色的純文字。按一次複製，放進去的常常有好幾份，貼上的程式得自己挑。

## 自己看有幾份

打開瀏覽器的開發者工具，把這段貼進 Console：

```js
document.addEventListener('paste', ({ clipboardData: data }) => {
  for (const type of data.types) {
    console.log(type, type === 'Files' ? [...data.files] : data.getData(type));
  }
}, true);
```

第一次貼，Chrome 可能會要你[先打 `allow pasting`](https://developer.chrome.com/blog/self-xss?hl=zh-tw)。接著複製這篇的一段字，在頁面空白處點一下，按 Ctrl+V，Mac 按 ⌘V。

會印出兩份：`text/plain` 只有字，`text/html` 是同一段字，外面包著標籤和樣式。換成一張截圖，通常只有 `Files`，裡面是一個圖檔。

## 拿錯一份會怎樣

### Excel 多附了一張圖

有人在 Windows 上複製一塊 Excel 的儲存格，用筆記軟體 Obsidian 列出剪貼簿，[一共四份](https://forum.obsidian.md/t/paste-as-image-command-pick-the-image-flavor-when-the-clipboard-carries-several/118197)：純文字、HTML、RTF，還有一張把那塊格子畫出來的 PNG。

記事本在 2026 年 12 月改版以前，一看到有圖就當成截圖，交給瀏覽器自己貼，跳過洗樣式那一步，Excel 帶來的顏色和字級就沒有人洗。Obsidian 也遇過，有人回報[貼的是 Excel 表格，進來的是一張圖](https://forum.obsidian.md/t/pasting-from-excel-now-pastes-an-image-instead-of-a-markdown-table/113508)。

### Google 文件整包都是粗體

Google 文件複製出來的 HTML，[最外面包了一層 `<b>`](https://dev.ckeditor.com/ticket/13877)，再用樣式註明它不粗：

```html
<b style="font-weight:normal;" id="docs-internal-guid-…">
  <span style="font-weight:400">一般</span>
  <span style="font-weight:700">重點</span>
</b>
```

舊版記事本把樣式全部拿掉，剩下一個光禿禿的 `<b>`，整段變粗，「重點」反而分不出來。現在會先拆掉外面那層，把 `font-weight:700` 的字包進真的 `<b>`，然後才洗樣式。

### 截圖貼不進 Figma

這次出錯的是複製那一頭。在記事本選起一張貼進來的截圖，按 Ctrl+C，到 Figma 按 Ctrl+V，什麼都沒進去。那時記事本交出去的圖包在 HTML 的 `<img>` 裡，Figma 沒有拿。

後來多了一條規則：選起來的剛好是一張圖，就改放一份 `image/png`。JPEG 寫不進剪貼簿，硬寫會丟出 [`NotAllowedError`](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/write#exceptions)，所以別種格式要先在 canvas 上畫一次，轉成 PNG。這篇原本說 JPEG 會被默默吃掉，那是錯的。

## 現在怎麼挑

貼進來的時候，這六行決定用哪一份：

```ts
export function pasteAs(html: string, text: string, images: number): 'images' | 'html' | 'text' | null {
    const words = !!html && !!textOf(html).trim();
    if (images && !words) return 'images';
    if (html && !isBlank(html)) return 'html';
    return text ? 'text' : null;
}
```

看的是 HTML 裡有沒有字，`textOf` 就是把標籤拿掉、只留字。Excel 有字，就用 HTML，附的那張圖不要。截圖沒有字，就用圖。在網頁上對一張圖按「複製圖片」，HTML 裡只有一個 `<img>`，指向別人的網站，離線就看不到，所以也用圖。

現在的記事本是黃色的紙，黑字看得見了，樣式還是照洗。別人的字級一進來，字就壓不到紙上的橫線。

## 會跑的那一份

這篇原本還寫，洗樣式手寫 9 行就夠，不必裝 DOMPurify。那也是錯的，擋不住這一行：

```html
<img src=x onerror="alert(1)">
```

那 9 行拿掉的是 `<script>`、`<style>` 這幾種標籤，還有 `style` 和 `class` 屬性。這一行裡都沒有，所以原封不動通過。圖載不到，`onerror` 就執行；它跟著筆記存起來，下次打開再跑一次。

網頁可以在你按複製的時候[改掉要放進剪貼簿的內容](https://developer.mozilla.org/en-US/docs/Web/API/Element/copy_event)，所以你以為複製的是一段字，貼出來的可以是這個。編輯器 TinyMCE 就[補過一個從剪貼簿進來的洞](https://github.com/advisories/GHSA-27gm-ghr9-4v95)。

舊版連洗的地方都選錯了：

```ts
const container = document.createElement('div');
container.innerHTML = html; // 圖從這裡就開始載
```

這個 `<div>` 沒有接到頁面上，裡面的圖照樣會載，`onerror` 照樣會跑。放進 `<template>` 就[不跑程式、也不載圖](https://web.dev/articles/webcomponents-template)，可以洗乾淨了再拿出來：

```ts
const template = document.createElement('template');
template.innerHTML = html;
```

現在貼進來的東西，`on` 開頭的屬性、`<iframe>`，還有連結和圖片裡 `javascript:` 開頭的網址，都會先拿掉。這仍然是一張手寫的黑名單，漏掉一種寫法，貼進來的程式就讀得到你存在這個瀏覽器裡的筆記。自己寫一個的話，內容只要會存起來或給別人看，就用 [DOMPurify](https://github.com/cure53/DOMPurify)。

## 為什麼還在用 execCommand

洗好的 HTML 是這樣放進去的：

```ts
document.execCommand('insertHTML', false, html);
```

MDN 把 `execCommand` 標成 deprecated。用 `insertNode()` 也放得進去，但瀏覽器不會記進復原紀錄，貼錯了按 Ctrl+Z 收不回來。MDN 在同一頁也寫了，[這件事還沒有像樣的替代品](https://developer.mozilla.org/en-US/docs/Web/API/Document/execCommand)。

想確認的話，從別的地方複製一段字貼進[記事本](/tools/notepad/)，再按 Ctrl+Z。
