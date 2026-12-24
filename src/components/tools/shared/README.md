# 工具的共用機能

只管行為，不管長相。每個工具自己決定要長什麼樣子，這裡只負責「檔案怎麼進來、結果怎麼出去」。
全部從一個地方拿：

```ts
import { createIntake, copyButton, download, fileName, formatBytes, say } from '@/components/tools/shared';
```

## 五分鐘接上

```astro
---
import ToolLayout from '@/layouts/ToolLayout.astro';
---
<ToolLayout workId="qrcode" title="…" description="…" faq={[{ q: '…', a: '…' }]}>
  <!-- 第一屏整個是你的。這裡沒有任何預設樣式 -->
  <Fragment slot="about"><h2>怎麼用</h2><p>…</p></Fragment>
</ToolLayout>
```

- 第一屏（`.tool-stage`）至少一個螢幕高；h1、承諾、說明、問答自動排在它下面。
- 工具畫面裡自己有 `<h1>` 就傳 `heading={false}`，一頁只能有一個。
- 預設承諾是「檔案不會離開你的瀏覽器…沒有上傳這一步」。**會連到別人伺服器的（地圖圖磚、CDN 模型）一定要用 `promise` 改寫，講實情。**
- `faq` 是純文字，會同時輸出成 `FAQPage` 結構化資料。
- 「最近用過」和過期交接的清理由 ToolLayout 做，不用自己呼叫。

## 拿檔案：`createIntake`

拖放、貼上、選檔、洞洞板交來的，四條路都進同一個 `onFiles`。

```ts
const intake = createIntake({
  tool: 'image-lab',          // works.ts 的 id。給了才會接洞洞板交來的東西
  accept: 'image/*,.heic,.heif', // 跟 <input accept> 同一套；拖進來、貼上的也照它過濾
  multiple: true,             // 預設只給第一個
  onFiles: (files, from) => open(files),   // from：'drop' | 'paste' | 'pick' | 'wall'
  onText: (text, from) => {},              // 拖進來或貼上的純文字；在輸入框裡貼的不會送來
  onReject: (files, some) => {},           // 不符合 accept 的那幾個，跟使用者說一聲。some：同一批也有收下的，已經先進 onFiles 了
  onDrag: (hover) => {},                   // 拖在上面時一直叫，離開或放手給 null
});
button.onclick = intake.pick; // 一定要在點擊的處理函式裡叫
```

React：

```tsx
const intake = useRef<Intake>(null);
useEffect(() => {
  intake.current = createIntake({ tool: 'image-lab', accept: ACCEPT, onFiles: (files) => openRef.current(files) });
  return () => intake.current?.destroy();
}, []);
```

- StrictMode 或重新掛載多跑一次也沒關係：洞洞板交來的東西只會送一次，送給還活著的那一個。
- HEIC、TIFF 的 `file.type` 常常是空字串，`accept` 要連副檔名一起寫。
- 拖曳途中瀏覽器只給 MIME，不給檔名；`onDrag` 的 `types` 裡空字串代表「還不知道」，整個空陣列代表連有幾個都不說（Safari），都先當作可能會。
- 拖曳請交給 `createIntake`，不要自己另外聽 `dragover`。只擋 `dragover` 不擋 `dragenter` 的話，底下的東西會動時，有時放手完全沒反應（實測兩成以上）。
- 檔案掉在沒人接的地方不會把頁面蓋掉（已擋掉瀏覽器預設的開啟）。
- 自己處理貼上的（例如 contenteditable）傳 `paste: false`。

## 從洞洞板帶檔案進來

使用者把東西放到牆上的工具，牆就把它暫存、換頁；目的頁領走，領完就刪。
**你只要在 `createIntake` 給 `tool`，就接好了。** 進頁後直接開始處理，不要再叫使用者按一次「開始」。

牆會交什麼給誰（來源是 `src/lib/tools/kinds.ts`，以它為準）：

| 工具 | 會收到 | 哪個 callback |
|---|---|---|
| image-lab | 圖片、HEIC、TIFF、SVG，可能一次好幾個 | `onFiles` |
| id-photo | 圖片、HEIC、TIFF，可能一次好幾個 | `onFiles` |
| qrcode | 圖片（要讀 QR） | `onFiles` |
| qrcode | 網址，或 300 字以內的文字（要產生 QR） | `onText` |
| digit-recognition | 看起來像手寫的圖片 | `onFiles` |
| notepad | `.txt .md .html .csv .json …` 檔案 | `onFiles` |
| notepad | 貼上的文字、網址、號碼 | `onText` |
| test-data | 12～19 位的號碼、身分證字號（含新式居留證），或檢查碼對的統編 | `onText` |

混著丟的時候整包都會交過去，所以 `accept` 還是要寫，不會的會被濾掉、送進 `onReject`。

不想用 `createIntake` 也可以自己領：

```ts
const handed = await takeHandoff('notepad'); // { files: File[], text: string } | null
```

### 格式與保證

- 內容在 IndexedDB `wemee-tools-handoff`（store `items`，keyPath `key`）：
  `{ key, tool, at, text, files: [{ name, type, lastModified, data: ArrayBuffer }] }`。
  存 ArrayBuffer 不存 File，因為 Safari 無痕視窗不能把 Blob 放進去。
- 鑰匙在 sessionStorage `wemee:tools:handoff`：`{ key, tool }`。只有同一個分頁的下一頁拿得到，別的分頁搶不走。
- 領到就刪，重新整理不會再出現一次。鑰匙是給別的工具的（中途改去別頁）就作廢，一樣刪掉。
- 沒人領的 5 分鐘過期，下次打開任何工具頁或回到牆前就清掉。裡面可能是證件照，所以不要改成長期保存。
- 一包超過 150 MB 牆就不交，請使用者進去再選一次。`putHandoff` 回 `false`（空間不足、瀏覽器不給用）也一樣。
- 全程同源、沒有網路請求。

自己測：在 `/tools/?debug` 的 console 執行 `await __work.putHandoff('qrcode', { text: 'https://example.com' })`，再用同一個分頁打開你的頁面。

## 複製

```ts
copyButton(button, () => output.value);          // 按鈕自己變「已複製」再變回來
copyButton(button, () => makePngBlob());          // 圖片：回傳 Promise<Blob>（PNG），Safari 也能用
if (await copy({ text, html })) { … }             // 要自己畫回饋時
```

- 成功時按鈕有 `data-copied="yes"`、失敗是 `"no"`，長相自己用 CSS 寫。
- 按鈕裡有圖示，把字包在 `<span data-copy-label>`，只會換那段字。
- LINE、Facebook 內建瀏覽器不給用 Clipboard API，文字會自動改走舊方法。

## 下載

```ts
download(blob, fileName(file.name, blob, '-small')); // IMG_2041.HEIC → IMG_2041-small.jpg
formatBytes(4_812_000);                              // '4.8 MB'
```

副檔名會照內容真正的格式改。Safari 不會輸出 WebP，會默默給 PNG；照原本想的副檔名存，別人就打不開。

## 說給聽不見畫面的人

`say('轉好了，312 KB')`：畫面上已經看得到、焦點沒動的變化，念給螢幕報讀軟體聽。`copyButton` 已經會念。
