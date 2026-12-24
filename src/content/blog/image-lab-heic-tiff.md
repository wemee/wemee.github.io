---
title: "照片打開變成螢光綠，程式卻說它成功了"
pubDate: 2026-05-27
updatedDate: 2026-12-24
description: "一張 TIFF 打開之後，紅屋頂變成螢光綠，沒有任何錯誤訊息。拿 118 種存法去試，有 44 種解錯了也不說。現在顏色自己換，不認得的存法就直接說不會。"
author: "wemee (with AI assistant)"
tags: ["image-lab", "heic", "tiff", "debugging"]
related: ["/tools/image-lab/"]
---

下面兩邊是同一個檔案。左邊是它本來的樣子，右邊是[圖片處理工廠](/tools/image-lab/)翻新前會打開的樣子：紅屋頂變成螢光綠，天空變成粉紅。沒有錯誤訊息，長寬也都對。

![左右兩張湖邊小木屋。左邊是紅屋頂、藍天、雪山；右邊的屋頂和樹是螢光綠，天空、雪山、湖面都是粉紅](/images/blog/image-lab-heic-tiff/green-cabin.webp)

檔案沒有壞，拿 macOS 內建的 `sips` 轉檔，出來就是左邊那張。它是一張 TIFF，這個工具從 2026 年 5 月 27 日開始收 TIFF，到 12 月 24 日翻新才改好。

## 紅色怎麼變成綠色

TIFF 是個箱子，裡面裝什麼都行，也可以塞一張 JPEG 進去。JPEG 通常不直接存紅、綠、藍，存的是一個亮度加兩個色差（YCbCr），打開的時候再換算回來。可是直接存紅綠藍也合規格，拿 Pillow 和 ImageMagick 各存一張 JPEG 壓縮的 TIFF，兩個都是這樣。裝的是哪一種，[規格](https://libtiff.gitlab.io/libtiff/specification/technote2.html)說要寫在箱子外面的標籤上，這張寫的是 RGB。

翻新前用的解碼器是 UTIF 3.1.0，它解 JPEG 的時候沒照那張標籤做。JPEG 裡每一點有三個數字，它就當成 YCbCr，多換算了一次：

| 本來的 RGB | 多換算一次 |
|---|---|
| 黑 (0, 0, 0) | 深綠 (0, 135, 0) |
| 白 (255, 255, 255) | 粉紅 (255, 121, 255) |
| 紅 (200, 20, 10) | 螢光綠 (35, 255, 9) |

單獨一張 JPEG 這樣猜，通常是對的。猜錯的時候也沒有東西會攔它：三個 0 到 255 的數字，換完還是三個 0 到 255 的數字，每一步都算得出來。

## 118 種存法，44 種錯了不說

同一間小木屋，換兩種存法，UTIF 3.1.0 打開是這樣：

![左邊的圖變成兩間縮扁的灰色小木屋，右邊三分之一全黑；右邊的圖切成五條直欄，整片都是彩色橫紋](/images/blog/image-lab-heic-tiff/planar-and-tiled.webp)

左邊那張把紅、綠、藍分成三份存。右邊那張切成 256×256 的磚，每一點只記和左邊那點差多少。畫面上一樣沒有錯誤訊息。左邊那種，UTIF 其實有在瀏覽器的 console 印一行 `PlanarConfiguration 2 should not be used!`，印完照樣把圖交出來。

後來拿一張照片存成 118 種 TIFF：黑白、灰階、16 位元、CMYK，各種壓縮，分份的、切磚的，再混幾種本來就不打算支援的。照舊版的做法整份交給 UTIF，打開之後一點一點跟原圖比：

| | 對 | 錯了不說 | 沒交出圖 |
|---|---|---|---|
| UTIF 3.1.0（npm） | 73 | 44 | 1 |
| UTIF（GitHub，2026 年 11 月） | 87 | 23 | 8 |
| 現在的工具 | 111 | 0 | 7 |

有超過 1% 的點，色差大於 24（最大是 255），或是長寬不對，就算錯。跑了 8 秒還沒跑完，算沒交出圖，GitHub 那份沒交出的 8 種裡，有 7 種是這樣。這 118 種專挑刁的，比例不代表平常會碰到多少。

會有中間那列，是因為 npm 上的 `utif` 停在 2019 年 6 月，沒有標成 deprecated，安裝時不會提醒。這個顏色錯 [2018 年就有人回報](https://github.com/photopea/UTIF.js/issues/42)，中間修過一次沒修完，GitHub 上的原始碼到 [2026 年 2 月](https://github.com/photopea/UTIF.js/pull/141)才修好。

換成 GitHub 那份，小木屋的三張都會對。可是還有 23 種錯了不說，像 ZSTD 壓縮的，兩份都是在 console 印一行，然後交出一張全黑的圖。

## 不認得就說不會

所以現在只借 UTIF 讀標籤和解壓縮，圖一次只給它一塊。怎麼切塊、怎麼拼回去、顏色怎麼換，都自己照標籤做。JPEG 裡有個 Adobe 標記可以寫要不要換算，解開之前先替它補一個，照箱子外面寫的填。

動手之前先確認存法認得，不認得就停：

```ts
const CAN = [1, 3, 4, 5, OLD_JPEG, JPEG, 8, 32946, 32773]; // 不壓、傳真 G3／G4、LZW、JPEG、ZIP（新舊兩個編號）、PackBits
// …
if (!CAN.includes(zip)) throw new Unsupported('壓縮方式');
if (list(T.sampleFormat)?.some((f) => f !== 1 && f !== 4)) throw new Unsupported('浮點數的顏色');
// …
if (photo === YCC && (planar || (zip !== JPEG && zip !== OLD_JPEG))) throw new Unsupported('YCbCr 的存法');
// …
if (!colors || samples < colors || (photo === PALETTE && bits > 8)) throw new Unsupported('顏色的存法');
```

ZSTD 那張現在會看到一句話：「這種 TIFF 我不會開（壓縮方式比較特別）。先另存成一般的 TIFF 或 PNG 再丟進來」。118 種裡沒交出圖的 7 種，6 種是這樣，另一種是故意弄壞的檔案。

這 118 種就是修的時候拿來對答案的，一種都沒解錯，本來就是應該的。清單以外的存法，還是可能有錯。

很多頁的 TIFF 也一樣。以前只開第一頁，後面的不提，這篇的舊版還把「靜默忽略」寫成刻意的設計。現在畫面上會寫「這份 TIFF 有 3 頁，只處理第 1 頁」。

## 檔名也不能信

把 `.jpg` 改名成 `.heic`，裡面還是一張普通的 JPEG。舊版只看檔名和瀏覽器報的類型，看到 `.heic` 就送進 HEIC 解碼器，解碼器在裡面找不到 HEIC，畫面就說「解碼失敗」。這次有說，只是說錯了，那張照片好好的。

現在看檔案最前面幾個位元組：

```ts
if (head[0] === 0xff && head[1] === 0xd8) return 'jpeg';
// … PNG、GIF、WebP、BMP、ICO 也是這樣認
if (['II*\0', 'MM\0*'].includes(ascii(head, 0, 4))) return 'tiff';
if (ascii(head, 4, 8) === 'ftyp') {
  // mif1 是共用的外殼，裡面到底是 AV1 還是 HEVC 要看相容清單
  const brands = ascii(head, 8, Math.min(head.length, 64));
  if (/avi[fs]/.test(brands)) return 'avif';
  if (/hei[cxms]|hev[cxms]|mif1|msf1/.test(brands)) return 'heic';
}
```

## 3.2 MB 的解碼器，差點人人都下載

真的是 HEIC 的，Safari 從 17 起[自己會開](https://webkit.org/blog/14445/webkit-features-in-safari-17-0/)，Chrome、Edge、Firefox 到 2026 年 12 月[都還不會](https://caniuse.com/heif)，要另外下載解碼器：3.2 MB，傳輸時壓成 0.8 MB。TIFF 也是[只有 Safari 會開](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types)，這篇的舊版說沒有任何瀏覽器支援，寫錯了。

這麼大的東西要碰到才載，所以寫成 `await import('heic-to')`。翻新的第一版也這樣寫，只是寫在 worker 裡。[Vite 預設](https://vite.dev/config/worker-options)把 worker 打包成一整個檔（`iife`），沒辦法晚點再載，動態 import 的東西就直接塞進去了。打包出來的 worker 有 3,327,195 位元組，一進頁面就下載，連只想縮一張 JPG 的人也要。

這件事在畫面上看不出來，要去看打包出來的檔案多大才知道。那一版沒有上線。現在 HEIC 的解碼器由頁面載，TIFF 的放在另一個 worker，原本那個剩 16,017 位元組。只把 `worker.format` 改成 `es` 也拆得開，量起來是 17,606。
