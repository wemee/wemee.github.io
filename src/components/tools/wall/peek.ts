/** 偷看一眼剛掛上來的圖：裡面有沒有 QR 碼、像不像手寫字。全部在這一頁算，圖不會離開 */

type JsQR = (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null;
declare global {
  interface Window {
    // QR 工具頁也宣告了 window.jsQR，型別要一致
    jsQR: JsQR;
  }
}

let loading: Promise<JsQR> | null = null;
/** 130 KB，真的有人掛圖片上來才載 */
function loadJsQR(): Promise<JsQR> {
  loading ??= new Promise<JsQR>((resolve, reject) => {
    if (window.jsQR) return resolve(window.jsQR);
    const script = document.createElement('script');
    script.src = '/tools/qrcode/jsQR.min.js';
    script.onload = () => resolve(window.jsQR);
    script.onerror = () => reject(new Error('jsQR 載不到'));
    document.head.append(script);
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

function pixels(bitmap: ImageBitmap, longest: number): ImageData {
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff'; // 去背的 QR 碼，透明的地方要當成白紙
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * 像不像一個手寫字：幾乎沒有彩色、筆畫只占一點點、其他是一整片底。
 * 只用來決定要不要亮「手寫數字辨識」，猜錯沒關係。
 */
export function looksLikeScribble({ data }: Pick<ImageData, 'data'>): boolean {
  let colorful = 0;
  let dark = 0;
  let light = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i], data[i + 1], data[i + 2]);
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    if (max - min > 50) colorful++;
    if (max < 100) dark++;
    else if (min > 165) light++;
  }
  const ink = Math.min(dark, light) / n;
  return colorful / n < 0.06 && (dark + light) / n > 0.85 && ink > 0.01 && ink < 0.3;
}

export async function peek(file: Blob): Promise<{ qr: string | null; scribble: boolean }> {
  const bitmap = await createImageBitmap(file);
  try {
    const scribble = looksLikeScribble(pixels(bitmap, 64));
    const jsQR = await loadJsQR();
    // 先看縮小的（快、也抗雜訊），掃不到再看大一點的：截圖裡的 QR 可能只占一角
    for (const longest of [800, 1800]) {
      const image = pixels(bitmap, longest);
      const found = jsQR(image.data, image.width, image.height);
      if (found?.data) return { qr: found.data, scribble };
      if (Math.max(bitmap.width, bitmap.height) <= longest) break;
    }
    return { qr: null, scribble };
  } finally {
    bitmap.close();
  }
}
