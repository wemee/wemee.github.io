/**
 * 菜市場的十二種菇。座標：腳底是 (0, 0)，往上是負的，長大後大約 100 高。
 * 都是畫的，沒有圖檔。順序存在使用者的資料裡（kind），只能往後加，不能換。
 */

export type Face = 'sleep' | 'push' | 'awake' | 'blink' | 'joy';

export interface Pose {
  /** 0 還是小菇蕾，1 全開 */
  open: number;
  face: Face;
  /** 眼睛看哪裡，-1～1 */
  look?: { x: number; y: number };
}

type G = CanvasRenderingContext2D;

const INK = '#1c1a2b';
const paths = new Map<string, Path2D>();
const fill = (g: G, color: string, d: string) => {
  let path = paths.get(d);
  if (!path) paths.set(d, (path = new Path2D(d)));
  g.fillStyle = color;
  g.fill(path);
};
const line = (g: G, color: string, width: number, d: string) => {
  let path = paths.get(d);
  if (!path) paths.set(d, (path = new Path2D(d)));
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.stroke(path);
};
const oval = (g: G, color: string, x: number, y: number, rx: number, ry: number, turn = 0) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  g.fill();
};

interface Species {
  name: string;
  /** 最胖的地方離中心多遠：菇蕾時、全開時。從畫出來的圖量的，改了造型要重量 */
  half: [number, number];
  /** 蕈傘接在柄的哪個高度 */
  neck: number;
  /** 蕈傘自己多高 */
  crown: number;
  stem?(g: G, open: number): void;
  cap(g: G): void;
  /** 臉長在哪；light 是深色皮膚用的淺色眼睛 */
  face: { on: 'stem' | 'cap'; x?: number; y: number; gap: number; size?: number; light?: boolean };
  /** 菇蕾時蕈傘縮到多寬 */
  bud?: number;
}

export const SPECIES: Species[] = [
  {
    name: '香菇',
    half: [33, 55],
    neck: -44,
    crown: 60,
    stem(g) {
      fill(g, '#f3e2c0', 'M-17 0C-20-18-15-32-15-50H15C15-32 20-18 17 0 9 4-9 4-17 0Z');
      fill(g, '#dcc297', 'M5 2.6C9-16 7-32 7-50H15C15-32 20-18 17 0 13 1.8 9 2.6 5 2.6Z');
    },
    cap(g) {
      fill(g, '#e8cf9e', 'M-46-4C-32 9 32 9 46-4 30-12-30-12-46-4Z');
      fill(g, '#cfb07c', 'M-20 3.6C-8 5.6 8 5.6 20 3.6L14-6H-14Z');
      fill(g, '#8a4d2b', 'M-54-7C-57-41-28-60 0-60S57-41 54-7C49 2 32-4 0-4S-49 2-54-7Z');
      fill(g, '#6f3a20', 'M54-7C49 2 32-4 0-4-10-4-19-3.4-27-2.6 18-10 40-22 40-44 51-34 55-21 54-7Z');
      fill(g, '#a9673b', 'M-49-17C-49-39-28-54-6-56-25-49-39-36-42-15-43-11-49-12-49-17Z');
      // 花菇那個星形刀痕
      for (const d of ['M-27-37C-10-43 10-43 27-37 10-31-10-31-27-37Z', 'M-15-52C-3-46 8-36 15-22 3-28-8-38-15-52Z', 'M15-52C3-46-8-36-15-22-3-28 8-38 15-52Z']) fill(g, '#f8e9cb', d);
    },
    face: { on: 'stem', y: -22, gap: 14, size: 0.92 },
  },
  {
    name: '杏鮑菇',
    half: [37, 35],
    neck: -80,
    crown: 29,
    bud: 0.82,
    stem(g) {
      fill(g, '#fbf1dd', 'M-18 0C-34-12-33-40-24-60-20-70-18-78-18-86H18C18-78 20-70 24-60 33-40 34-12 18 0 9 5-9 5-18 0Z');
      fill(g, '#e2d0b0', 'M6 3.4C20-14 19-44 11-62 8-70 7-78 7-86H18C18-78 20-70 24-60 33-40 34-12 18 0 14 2.4 10 3.2 6 3.4Z');
      line(g, '#e9dabf', 2, 'M-17-58C-22-46-24-34-23-24M-9-62C-11-55-12-49-13-43');
    },
    cap(g) {
      fill(g, '#efe0c4', 'M-28-2C-18 7 18 7 28-2 16-7-16-7-28-2Z');
      fill(g, '#b08c66', 'M-34-3C-38-20-19-29 0-29S38-20 34-3C26 2 14-2 0-2S-26 2-34-3Z');
      fill(g, '#8f6c4a', 'M34-3C26 2 14-2 0-2 16-7 24-13 26-23 34-18 36-11 34-3Z');
      fill(g, '#c9a883', 'M-29-9C-29-18-17-24-5-25-15-21-22-16-24-9Z');
    },
    face: { on: 'stem', y: -36, gap: 20 },
  },
  {
    name: '金針菇',
    half: [38, 46],
    neck: -30,
    crown: 78,
    bud: 0.86,
    stem(g) {
      fill(g, '#f3dca2', 'M-25 0C-30-12-26-28-22-40H22C26-28 30-12 25 0 14 5-14 5-25 0Z');
      fill(g, '#dcbb74', 'M9 3.4C15-10 15-26 12-40H22C26-28 30-12 25 0 20 2.2 14 3.2 9 3.4Z');
    },
    cap(g) {
      const stalks: [number, number, number, number][] = [
        [-20, -38, -44, 7], [19, 37, -46, 7], [-15, -27, -60, 8], [15, 25, -62, 8], [-6, -10, -70, 9], [8, 9, -56, 8], [-12, -19, -36, 7.5], [13, 20, -34, 7.5], [0, 1, -42, 9],
      ];
      for (const [from, to, y, r] of stalks) {
        line(g, '#e9cf92', 7, `M${from} 2C${from} ${y * 0.5} ${to} ${y * 0.45} ${to} ${y}`);
        line(g, '#fdf0cb', 3.6, `M${from - 1} 2C${from - 1} ${y * 0.5} ${to - 1} ${y * 0.45} ${to - 1} ${y}`);
        oval(g, '#d9b365', to, y + 1.4, r, r * 0.8);
        oval(g, '#fbe7ae', to - 0.8, y - 0.8, r * 0.94, r * 0.76);
      }
      fill(g, '#f3dca2', 'M-23 2C-12-9-4-3 0-7 6-2 13-8 23 2Z');
    },
    face: { on: 'stem', y: -19, gap: 19 },
  },
  {
    name: '猴頭菇',
    half: [34, 48],
    neck: 0,
    crown: 86,
    bud: 0.7,
    cap(g) {
      // 一層一層往下掛的白毛，從下往上蓋
      const rows = [
        [-12, 24, 14, '#cdb894'], [-20, 34, 16, '#dac7a5'], [-31, 41, 18, '#e6d6b8'], [-43, 43, 18, '#efe3ca'], [-55, 39, 17, '#f7eedc'], [-66, 30, 16, '#fcf6ea'], [-75, 17, 14, '#fffdf6'],
      ] as const;
      oval(g, '#e6d6b8', 0, -44, 41, 38);
      oval(g, '#fffdf6', 0, -70, 24, 14);
      for (const [y, half, drop, color] of rows) {
        const n = Math.round(half / 5.4);
        for (let i = -n; i <= n; i++) {
          const x = (i / n) * half;
          // 越靠邊越低，球才是圓的
          const sag = (i / n) ** 2 * 9 - 2;
          const len = drop * (0.82 + 0.18 * Math.sin(i * 2.7 + y));
          g.fillStyle = color;
          g.beginPath();
          g.moveTo(x - 4.6, y + sag - 9);
          g.quadraticCurveTo(x * 1.05 - 3.4, y + sag + len * 0.5, x * 1.06, y + sag + len * 0.62);
          g.quadraticCurveTo(x * 1.05 + 3.4, y + sag + len * 0.5, x + 4.6, y + sag - 9);
          g.quadraticCurveTo(x, y + sag - 14, x - 4.6, y + sag - 9);
          g.fill();
        }
      }
      oval(g, '#fffdf6', 0, -40, 18, 11);
    },
    face: { on: 'cap', y: -40, gap: 17 },
  },
  {
    name: '竹笙',
    half: [28, 43],
    neck: -84,
    crown: 34,
    bud: 0.9,
    stem(g, open) {
      fill(g, '#fffaf0', 'M-12 0C-14-30-11-64-10-90H10C11-64 14-30 12 0Z');
      fill(g, '#e6dcc8', 'M3 0C6-30 5-64 4-90H10C11-64 14-30 12 0Z');
      // 網子裙，頂出來才會放下
      g.save();
      const drop = Math.max(0, open * 1.7 - 0.7);
      g.translate(0, -86);
      g.scale(0.3 + 0.7 * drop, drop);
      g.translate(0, 86);
      fill(g, 'rgba(240,222,170,.34)', 'M-10-86C-22-66-34-46-41-23-30-14-14-19 0-15 14-19 30-14 41-23 34-46 22-66 10-86Z');
      line(g, '#e9d196', 2.6, 'M-10-86C-22-66-34-46-41-23-30-14-14-19 0-15 14-19 30-14 41-23 34-46 22-66 10-86');
      line(g, '#e9d196', 1.9, 'M-18-73C-8-69 8-69 18-73M-27-57C-12-51 12-51 27-57M-35-40C-16-33 16-33 35-40M-6-86C-12-64-20-42-27-18M0-86V-16M6-86C12-64 20-42 27-18M-14-76C-6-56 4-36 14-18M14-76C6-56-4-36-14-18M-25-60C-18-44-10-30-4-17M25-60C18-44 10-30 4-17');
      g.restore();
      fill(g, '#d9bd92', 'M-22 1C-27-9-18-19-9-20-4-15 4-15 9-20 18-19 27-9 22 1 12 6-12 6-22 1Z');
      fill(g, '#b89768', 'M6 4C16-2 17-12 11-20 19-18 27-9 22 1 17 3.4 12 4.2 6 4Z');
    },
    cap(g) {
      fill(g, '#a69a4e', 'M-21 6C-25-14-13-32 0-33S25-14 21 6C12 12-12 12-21 6Z');
      fill(g, '#80763a', 'M21 6C16 9.4 9 10.6 3 10.6 14 2 13-16 6-31 17-26 24-8 21 6Z');
      fill(g, '#c4b96a', 'M-16-2C-17-14-11-24-4-27-8-18-10-10-10-1Z');
      oval(g, '#fffaf0', 0, -32, 5, 2.4);
    },
    face: { on: 'cap', y: -9, gap: 15, size: 0.86 },
  },
  {
    name: '玫瑰菇',
    half: [51, 72],
    neck: -8,
    crown: 82,
    bud: 0.7,
    stem(g) {
      fill(g, '#fbd9d3', 'M-14 0C-18-10-16-24-20-40H20C16-24 18-10 14 0 7 4-7 4-14 0Z');
      fill(g, '#eebab6', 'M4 3C8-10 6-24 8-40H20C16-24 18-10 14 0 11 1.8 8 2.6 4 3Z');
    },
    cap(g) {
      const fan = (x: number, y: number, s: number, turn: number, dark: string, main: string, light: string) => {
        g.save();
        g.translate(x, y);
        g.rotate(turn);
        g.scale(s, s);
        fill(g, dark, 'M0 6C-14 2-40-8-46-28-50-42-38-46-32-54-22-62-12-56-2-62 10-58 22-64 32-54 42-48 50-40 46-26 38-6 14 2 0 6Z');
        fill(g, main, 'M0 6C-14 2-40-10-44-28-47-40-36-44-30-51-21-58-12-52-2-57 9-54 21-59 30-50 39-45 46-38 43-26 35-8 14 0 0 6Z');
        fill(g, light, 'M0 6C-10 0-30-14-35-29-36-37-29-38-25-43-16-49-10-44-2-48 7-46 17-50 24-43 32-39 36-34 34-27 27-12 11-2 0 6Z');
        line(g, main, 1.8, 'M-2 2C-10-10-18-20-27-32M0 2C-4-14-8-28-14-43M1 2C1-14 1-30 0-45M3 2C8-14 12-28 17-43M4 2C13-10 21-20 29-31');
        g.restore();
      };
      fan(-24, -18, 0.78, -0.62, '#b94a63', '#dd6f82', '#f0a0a6');
      fan(25, -20, 0.8, 0.6, '#b94a63', '#dd6f82', '#f0a0a6');
      fan(0, -24, 1, 0, '#c9566e', '#ee8794', '#fbc0bf');
    },
    face: { on: 'cap', y: -46, gap: 19 },
  },
  {
    name: '靈芝',
    half: [44, 58],
    neck: -40,
    crown: 61,
    bud: 0.76,
    stem(g) {
      fill(g, '#7c2f22', 'M-10 0C-14-14-6-28-8-48H9C7-30 14-14 11 0 5 3-5 3-10 0Z');
      fill(g, '#a8492f', 'M-6 1C-9-14-2-28-4-48H0C2-28-5-14-1 2Z');
    },
    cap(g) {
      fill(g, '#5e1f18', 'M0 9C-38 14-61-4-57-29-53-55-24-62 0-54 24-62 53-55 57-29 61-4 38 14 0 9Z');
      fill(g, '#fbe6bd', 'M0 5C-37 10-60-8-56-31-52-56-24-64 0-56 24-64 52-56 56-31 60-8 37 10 0 5Z');
      fill(g, '#e98b3a', 'M0 1C-33 6-53-10-49-31-46-51-21-58 0-50 21-58 46-51 49-31 53-10 33 6 0 1Z');
      fill(g, '#bf4427', 'M0-3C-28 1-45-12-42-30-39-46-18-52 0-45 18-52 39-46 42-30 45-12 28 1 0-3Z');
      fill(g, '#97301f', 'M0-8C-21-5-34-15-32-28-30-40-14-45 0-39 14-45 30-40 32-28 34-15 21-5 0-8Z');
      fill(g, '#ffd9a0', 'M-39-38C-34-47-24-51-14-50-24-47-30-42-33-35-36-31-41-33-39-38Z');
    },
    face: { on: 'cap', y: -24, gap: 20, light: true },
  },
  {
    name: '雞油菇',
    half: [33, 47],
    neck: 0,
    crown: 89,
    bud: 0.72,
    cap(g) {
      fill(g, '#c9760f', 'M-40-70C-30-60 30-60 42-70 50-80 36-90 26-84 16-94 4-90-2-86-12-93-24-91-30-83-42-88-49-78-40-70Z');
      fill(g, '#f5ad33', 'M-13 0C-17-24-20-44-43-66-52-76-42-88-31-81-25-88-12-90-2-83 6-90 20-90 27-82 38-88 51-77 43-66 20-44 17-24 13 0 6 4-6 4-13 0Z');
      fill(g, '#de8a1c', 'M4 3C9-24 14-42 32-64 40-74 36-82 27-82 38-88 51-77 43-66 20-44 17-24 13 0 10 2 7 2.8 4 3Z');
      fill(g, '#fcc862', 'M-31-81C-42-88-52-76-43-66-36-59-30-52-26-45-28-56-36-64-38-71-38-77-35-79-31-81Z');
      line(g, '#d2801a', 2.4, 'M-31-66C-22-55-16-46-13-37M-17-70C-12-60-9-52-7-44M0-70V-48M17-70C13-60 10-52 8-44M31-66C23-55 18-47 14-38');
    },
    face: { on: 'cap', y: -25, gap: 15, size: 0.92 },
  },
  {
    name: '羊肚菇',
    half: [27, 34],
    neck: -36,
    crown: 70,
    bud: 0.8,
    stem(g) {
      fill(g, '#f5e7ca', 'M-18 0C-22-12-15-26-15-42H15C15-26 22-12 18 0 9 4-9 4-18 0Z');
      fill(g, '#dcc79d', 'M6 2.8C11-12 7-26 7-42H15C15-26 22-12 18 0 14 1.8 10 2.6 6 2.8Z');
    },
    cap(g) {
      fill(g, '#c89a5b', 'M-32 1C-40-28-20-66 0-70S40-28 32 1C20 9-20 9-32 1Z');
      fill(g, '#a87a40', 'M32 1C25 5.6 16 7.4 6 7.6 22-10 20-40 6-67 24-58 39-26 32 1Z');
      const pits: [number, number, number, number][] = [
        [-20, -5, 7, 7], [-4, -4, 7.4, 7], [13, -5, 7.4, 7], [26, -7, 4.6, 6.6], [-27, -21, 4.6, 7], [-13, -21, 7, 7.6], [4, -21, 7.4, 7.6], [20, -22, 6.4, 7.4],
        [-21, -37, 4.8, 7], [-6, -38, 6.4, 7.6], [10, -38, 6.2, 7.4], [22, -38, 3.6, 6], [-12, -53, 4.2, 6], [2, -54, 5.4, 6.4], [13, -53, 3.4, 5.6],
      ];
      for (const [x, y, rx, ry] of pits) {
        oval(g, '#68411f', x, y, rx, ry, x / 90);
        oval(g, '#8a5a2c', x + rx * 0.2, y + ry * 0.28, rx * 0.66, ry * 0.6, x / 90);
      }
    },
    face: { on: 'stem', y: -17, gap: 14, size: 0.92 },
  },
  {
    name: '洋菇',
    half: [31, 52],
    neck: -26,
    crown: 64,
    stem(g) {
      fill(g, '#f4e9d8', 'M-17 0C-21-10-17-22-16-34H16C17-22 21-10 17 0 9 4-9 4-17 0Z');
      fill(g, '#d9c8ae', 'M5 2.8C10-10 8-22 7-34H16C17-22 21-10 17 0 13 1.8 9 2.6 5 2.8Z');
    },
    cap(g) {
      fill(g, '#b98f7b', 'M-40-3C-26 9 26 9 40-3 26-9-26-9-40-3Z');
      fill(g, '#fffaf0', 'M-51-9C-55-44-29-64 0-64S55-44 51-9C46 1 28-3 0-3S-46 1-51-9Z');
      fill(g, '#e5d7c1', 'M51-9C46 1 28-3 0-3-12-3-23-2.4-32-2 14-8 39-20 38-48 49-38 53-24 51-9Z');
      oval(g, '#efe3cf', -23, -50, 4, 2.6, -0.5);
      oval(g, '#efe3cf', -12, -57, 2.4, 1.7, -0.3);
    },
    face: { on: 'cap', y: -26, gap: 22 },
  },
  {
    name: '鴻喜菇',
    half: [43, 57],
    neck: 0,
    crown: 92,
    bud: 0.76,
    cap(g) {
      const one = (x: number, y: number, s: number, lean: number) => {
        g.save();
        g.translate(x, 0);
        g.rotate(lean);
        g.scale(s, s);
        g.translate(0, y);
        fill(g, '#f6ead2', `M-11 ${-y}C-13 ${-y * 0.6} -10 14 -9 0H9C10 14 13 ${-y * 0.6} 11 ${-y}Z`);
        fill(g, '#dfcba6', `M3 ${-y}C6 ${-y * 0.6} 4 14 3 0H9C10 14 13 ${-y * 0.6} 11 ${-y}Z`);
        fill(g, '#e8d5b0', 'M-22 0C-14 7 14 7 22 0Z');
        fill(g, '#a8764a', 'M-27-2C-29-22-14-31 0-31S29-22 27-2C23 3 14 0 0 0S-23 3-27-2Z');
        fill(g, '#84552f', 'M27-2C23 3 14 0 0 0 14-3 21-11 20-25 27-19 28-11 27-2Z');
        line(g, '#e3c08f', 2, 'M-15-19 -9-22 -10-27M-9-22-2-19 1-25M-2-19 5-15 13-19M5-15 3-9M-15-19-18-13-12-9');
        g.restore();
      };
      one(-23, -44, 0.9, -0.2);
      one(24, -47, 0.88, 0.2);
      one(0, -58, 1.02, 0);
      fill(g, '#f6ead2', 'M-27 0C-27-9-20-14-12-14H12C20-14 27-9 27 0 15 4-15 4-27 0Z');
      fill(g, '#dfcba6', 'M10 2.8C15-3 16-10 13-14 21-13 27-8 27 0 22 1.8 16 2.6 10 2.8Z');
    },
    face: { on: 'cap', y: -40, gap: 11, size: 0.76 },
  },
  {
    name: '木耳',
    half: [40, 57],
    neck: 0,
    crown: 75,
    bud: 0.72,
    cap(g) {
      fill(g, '#c08a72', 'M-8 3C-34 2-58-14-57-38-56-58-38-66-26-60-20-76 2-80 12-68 30-76 52-64 54-42 56-16 32 4-8 3Z');
      fill(g, '#6b4038', 'M-8 0C-33-1-54-16-53-38-52-55-37-61-25-54-18-71 2-75 11-62 29-70 48-60 50-41 52-18 30 1-8 0Z');
      fill(g, '#4d2b28', 'M-8-3C-29-5-45-18-43-35-41-46-31-49-21-42-12-58 3-61 11-48 25-55 39-49 40-37 41-19 24-3-8-3Z');
      line(g, '#8d5a4c', 3, 'M-25-54C-18-46-15-38-14-28M11-62C8-52 9-44 14-36M-44-24C-36-22-30-18-26-12M43-26C36-24 30-19 27-13');
      fill(g, '#e3b49c', 'M-51-42C-49-52-41-57-32-55-40-52-45-47-46-40-47-36-52-37-51-42Z');
    },
    face: { on: 'cap', y: -25, gap: 20, light: true },
  },
];

/** 這一刻從腳底到頭頂多高（單位同上） */
export const heightOf = (kind: number, open: number): number =>
  -SPECIES[kind].neck * (0.34 + 0.66 * open) + SPECIES[kind].crown * (0.78 + 0.22 * open);

/** 這一刻從中心到最胖的地方多寬 */
export const halfOf = (kind: number, open: number): number => {
  const [bud, full] = SPECIES[kind].half;
  return bud + (full - bud) * open;
};

/** 腳底在原點，長大後約 100 高。大小、位置、壓扁由呼叫的人用 transform 決定 */
export function drawMushroom(g: G, kind: number, { open, face, look }: Pose): void {
  const s = SPECIES[kind];
  const grow = 0.34 + 0.66 * open;
  const wide = (s.bud ?? 0.6) + (1 - (s.bud ?? 0.6)) * open;
  const onStem = s.face.on === 'stem';
  const small = 1.22 - 0.22 * open;

  g.save();
  g.scale(small, grow);
  s.stem?.(g, open);
  g.restore();
  // 菇蕾時柄被壓短，臉不能跟著被壓扁，所以另外畫
  if (onStem) features(g, s, face, look, s.face.y * grow, small);

  g.save();
  g.translate(0, s.neck * grow);
  g.scale(wide, 0.78 + 0.22 * open);
  s.cap(g);
  g.restore();
  if (!onStem) features(g, s, face, look, s.neck * grow + s.face.y * (0.78 + 0.22 * open), 0.5 + 0.5 * wide);
}

function features(g: G, s: Species, face: Face, look: Pose['look'], y: number, scale: number): void {
  const { x = 0, gap, size = 1, light } = s.face;
  const color = light ? '#ffeccb' : INK;
  g.save();
  g.translate(x + (look?.x ?? 0) * 1.6, y + (look?.y ?? 0) * 1.6);
  g.scale(size * scale, size * scale);
  const half = gap / 2 / size;
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 2.7;
  g.lineCap = g.lineJoin = 'round';
  for (const side of [-1, 1]) {
    const ex = side * half;
    g.beginPath();
    if (face === 'sleep' || face === 'blink') {
      g.moveTo(ex - 4, -0.6);
      g.quadraticCurveTo(ex, 3.4, ex + 4, -0.6);
      g.stroke();
    } else if (face === 'push') {
      g.moveTo(ex - side * 3.6 * -1, -3.8);
      g.lineTo(ex - side * 3, 0);
      g.lineTo(ex + side * 3.6, 3.8);
      g.stroke();
    } else if (face === 'joy') {
      g.moveTo(ex - 4, 1.8);
      g.quadraticCurveTo(ex, -4.4, ex + 4, 1.8);
      g.stroke();
    } else {
      g.ellipse(ex, 0, 3.5, 4.3, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = light ? '#4d2b28' : '#fff';
      g.beginPath();
      g.arc(ex + 1.1, -1.5, 1.25, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = color;
    }
  }
  g.lineWidth = 2.2;
  g.beginPath();
  if (face === 'awake' || face === 'joy') {
    g.moveTo(-3, 5.4);
    g.quadraticCurveTo(0, 8.6, 3, 5.4);
    g.stroke();
  } else if (face === 'push') {
    g.moveTo(-3.4, 7.4);
    g.quadraticCurveTo(-1.7, 5.2, 0, 7.2);
    g.quadraticCurveTo(1.7, 9.2, 3.4, 7);
    g.stroke();
  }
  g.restore();
}
