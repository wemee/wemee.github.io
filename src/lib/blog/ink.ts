/** 印在色塊上的字該用墨還是紙色。theme.test.ts 用同一份算式檢查整區的對比。 */
export const INK = '#1c1a2b';
export const PAPER = '#f4f3ee';

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

export const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

export const inkOn = (color: string): string => (contrast(INK, color) >= contrast(PAPER, color) ? INK : PAPER);
