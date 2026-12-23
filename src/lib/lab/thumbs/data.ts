/** 縮圖共用的小資料集。來源都寫在旁邊。 */

/** iris 的花瓣長、寬（×10 公釐），順序同 sklearn 的 load_iris().data[:, 2:4]，每 50 朵一種 */
const PETALS =
  '1421421321521421741431521421511521621411111221541341431731531721541021751921621641521421621621541511421521221321411321521331331321661941431621421521424714451549154013461545134716331046133914351042154010471436134414451541104515391148184013491547124313441448145017451535103811371039125116451545164715441341134013441246144012331042134212421343133011411360255119592156185822662145176318581861255120531955215020512453235518672269235015572349206720491857216018481849185621581661196420562251155614612356245518481854215624512351195923572552235019522054235118';
export const IRIS: { x: number; y: number; k: number }[] = parseIris();

function parseIris() {
  const out = [];
  // 前 50 朵的寬度都不到 1 公分，只佔一位
  for (let i = 0, at = 0; at < PETALS.length; i++) {
    const len = i < 50 ? 1 : 2;
    out.push({ x: Number(PETALS.slice(at, at + 2)) / 10, y: Number(PETALS.slice(at + 2, at + 2 + len)) / 10, k: Math.floor(i / 50) });
    at += 2 + len;
  }
  return out;
}

/** 鐵達尼號 891 筆（seaborn 的 titanic）：性別 × 艙等的人數與生還人數 */
export const TITANIC = [
  { label: '女一等', n: 94, alive: 91 },
  { label: '女二等', n: 76, alive: 70 },
  { label: '女三等', n: 144, alive: 72 },
  { label: '男一等', n: 122, alive: 45 },
  { label: '男二等', n: 108, alive: 17 },
  { label: '男三等', n: 347, alive: 47 },
];

/** 120 張 MNIST 訓練集的數字（0～9 各 12 張），4 bit 灰階，兩個像素一個 byte */
export function unpackDigits(bytes: Uint8Array): Float32Array[] {
  const size = 28 * 28;
  return Array.from({ length: (bytes.length * 2) / size }, (_, n) => {
    const out = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const b = bytes[(n * size + i) >> 1];
      out[i] = (i % 2 ? b & 15 : b >> 4) / 7.5 - 1;
    }
    return out;
  });
}

export const loadDigits = async (): Promise<Float32Array[]> => {
  const res = await fetch('/lab/data/digits-120.bin');
  if (!res.ok) throw new Error(`數字資料載不到（${res.status}）`);
  return unpackDigits(new Uint8Array(await res.arrayBuffer()));
};

export const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => fail(new Error(`圖載不到：${src}`));
    img.src = src;
  });
