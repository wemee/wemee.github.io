/**
 * 3×3 卷積是 U-Net 九成的工作，用 WebAssembly SIMD 四個像素一起算，大約快四倍，手機上才跟得上手指。
 * 原始碼與重編的指令在 conv3.as.txt。瀏覽器太舊、沒有 SIMD 就回傳 null，unet.ts 會改用自己的迴圈。
 */
const CODE = `AGFzbQEAAAABCgFgBn9/f39/fwADAgEABQMBAAgHEgIFY29udjMAAAZtZW1vcnkCAAqNAwGKAwIKfwl7IAVBAmoiBkECdCIKIAZsIQsDQCAEIAxKBEBBACEIA0AgAyAISgRAIAH9CQIAIRAgAf0JAgQhESAB/QkCCCESIAH9CQIMIRMgAf0JAhAhFCAB/QkCFCEVIAH9CQIYIRYgAf0JAhwhFyAB/QkCICEYIAAgCCALbGohDUEBIQkDQCAFIAlPBEAgCSAKbCIGIAJqQQRqIQcgBiANaiEGIAcgBUECdGohDgNAIAcgDkkEQCAHIBAgBiAKayIP/QAEAP3mASARIA/9AAQE/eYB/eQBIBIgD/0ABAj95gH95AEgEyAG/QAEAP3mAf3kASAUIAb9AAQE/eYB/eQBIBUgBv0ABAj95gH95AEgFiAGIApqIg/9AAQA/eYB/eQBIBcgD/0ABAT95gH95AEgGCAP/QAECP3mAf3kASAH/QAEAP3kAf0LBAAgB0EQaiEHIAZBEGohBgwBCwsgCUEBaiEJDAELCyAIQQFqIQggAUEkaiEBDAELCyAMQQFqIQwgAiALaiECDAELCws=`;

export type Conv3 = (x: Float32Array, w: Float32Array, cin: number, cout: number, n: number) => Float32Array;

export function loadConv3(): Conv3 | null {
  try {
    const bytes = Uint8Array.from(atob(CODE), (c) => c.charCodeAt(0));
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(bytes));
    const memory = new Float32Array((exports.memory as WebAssembly.Memory).buffer);
    const run = exports.conv3 as (x: number, w: number, o: number, cin: number, cout: number, n: number) => void;
    return (x, w, cin, cout, n) => {
      const at = x.length + w.length;
      const size = cout * (n + 2) ** 2;
      memory.set(x, 0);
      memory.set(w, x.length);
      memory.fill(0, at, at + size);
      run(0, x.length * 4, at * 4, cin, cout, n);
      return memory.slice(at, at + size);
    };
  } catch {
    return null;
  }
}
