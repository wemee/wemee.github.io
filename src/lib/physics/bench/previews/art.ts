/**
 * 首頁八台機器的外殼，純 SVG 字串，正面平視。光從左上來：上緣一條亮、下緣一條暗，全部硬邊。
 * 會動的東西（螢幕、擺、帶盤、燈）由 screens.ts 用同一組座標畫在上面的 canvas，
 * 所以這裡只留洞；座標改了兩邊要一起改，共用的位置寫在 SPOT。
 */

export type MachineId =
  | 'physics-coupled-oscillator' | 'physics-ising' | 'physics-uncertainty'
  | 'physics-double-slit' | 'physics-tunneling' | 'physics-bell' | 'nbody' | 'traffic';

interface Box { x: number; y: number; w: number; h: number }

/** 外殼與畫面都要用到的位置 */
export const SPOT = {
  'physics-coupled-oscillator': { paper: { x: 20, y: 146, w: 226, h: 116 }, pivots: [112, 212], bar: 14, rod: 92 },
  'physics-ising': { eye: { x: 118, y: 104, r: 82 }, glass: { x: 34, y: 233, w: 126, h: 9 } },
  'physics-uncertainty': { reels: [[88, 80], [312, 80]], r: 60, crt: { x: 24, y: 173, w: 288, h: 67 } },
  'physics-double-slit': { film: { x: 22, y: 38, w: 288, h: 128 }, count: { x: 326, y: 40, w: 66, h: 24 }, lamp: { x: 352, y: 18 } },
  'physics-tunneling': { left: { x: 26, y: 92, w: 126, h: 62 }, right: { x: 248, y: 92, w: 126, h: 62 }, track: 62, wall: { x: 176, w: 48 }, lamp: { x: 386, y: 78 } },
  'physics-bell': { a: 62, b: 358, dome: 24, board: { x: 160, y: 54, w: 100, h: 46 } },
  nbody: { x: 215, y: 184, r: 148 },
  traffic: { ring: { x: 24, y: 26, w: 300, h: 300 }, map: { x: 344, y: 26, w: 132, h: 300 } },
} satisfies Record<MachineId, unknown>;

const PUTTY = '#d8d2c1';
const HI = '#efeadd';
const LO = '#a39c88';
const INK = '#26251f';

const rect = (b: Box, r: number, fill: string, more = '') =>
  `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${r}" fill="${fill}" ${more}/>`;
const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });

const screw = (x: number, y: number, turn: number, r = 4.4) =>
  `<g transform="translate(${x} ${y}) rotate(${turn})"><circle r="${r + 1}" fill="#00000045"/><circle r="${r}" fill="#beb7a4"/><path d="M${-r * 0.8} 0H${r * 0.8}" stroke="#4b473b" stroke-width="1.7"/></g>`;

/** 烤漆面板 */
const plate = (b: Box, r = 3, fill = PUTTY) =>
  rect(b, r, fill) +
  `<path d="M${b.x + r} ${b.y + 1}H${b.x + b.w - r}" stroke="${HI}" stroke-width="2"/>` +
  `<path d="M${b.x + r} ${b.y + b.h - 1}H${b.x + b.w - r}" stroke="${LO}" stroke-width="2"/>`;

/** 機櫃：皺紋漆的外殼，右側與下緣比較暗 */
const cabinet = (b: Box, r: number, fill: string) =>
  rect(b, r, fill) +
  rect(b, r, 'url(#ph-crackle)') +
  `<path d="M${b.x + r} ${b.y + 1.2}H${b.x + b.w - r}" stroke="#fff" stroke-opacity=".34" stroke-width="2.4"/>` +
  `<path d="M${b.x + r} ${b.y + b.h - 2}H${b.x + b.w - r}" stroke="#000" stroke-opacity=".34" stroke-width="4"/>` +
  `<path d="M${b.x + b.w - 2} ${b.y + r}V${b.y + b.h - r}" stroke="#000" stroke-opacity=".16" stroke-width="4"/>`;

/** 凹下去的窗：上緣與左緣有陰影，下緣有反光 */
const well = (b: Box, r = 4, fill = '#0c0c09') =>
  rect(box(b.x - 6, b.y - 6, b.w + 12, b.h + 12), r + 5, '#2b2a23') +
  `<path d="M${b.x - 2} ${b.y + b.h + 6.6}H${b.x + b.w + 2}" stroke="${HI}" stroke-width="1.6"/>` +
  rect(b, r, fill);

const feet = (w: number, y: number, inset = 26) =>
  rect(box(inset, y - 9, 40, 9), 2, '#1a1914') + rect(box(w - inset - 40, y - 9, 40, 9), 2, '#1a1914');

const engraved = (x: number, y: number, text: string, more = '') =>
  `<text x="${x}" y="${y}" text-anchor="middle" fill="${INK}" font-size="14" font-weight="500" letter-spacing="1" ${more}>${text}</text>`;

const vents = (x: number, y: number, w: number, rows: number, gap = 8) =>
  Array.from({ length: rows }, (_, i) => `<path d="M${x} ${y + i * gap}h${w}" stroke="#000" stroke-opacity=".5" stroke-width="3.2" stroke-linecap="round"/><path d="M${x} ${y + i * gap + 2.6}h${w}" stroke="#fff" stroke-opacity=".22" stroke-width="1"/>`).join('');

/** 面板上真的能轉的旋鈕。位置、大小和 SVG 同一組單位；轉了之後怎樣寫在 screens.ts 的 tune */
export interface Dial {
  name: string;
  /** 刻在旋鈕下面的字。由 Knob 自己刻，不要畫進 svg：外殼整片是連結，點到字就離開這一頁了 */
  label: string;
  x: number;
  y: number;
  size: number;
  min: number;
  max: number;
  value: number;
  color?: 'black' | 'red';
}

type Art = { w: number; h: number; svg: string; /** 撥桿中心與高度 */ switch: { x: number; y: number; size: number }; dials?: Dial[]; /** 操作台：旋鈕與撥桿排在一起的那一塊 */ deck?: Box };

export const ART: Record<MachineId, Art> = {
  /* 雙筆條帶記錄器：上面吊著兩個真的擺，下面一捲紙 */
  'physics-coupled-oscillator': {
    w: 330, h: 290, switch: { x: 283, y: 204, size: 54 },
    svg: (() => {
      const { paper } = SPOT['physics-coupled-oscillator'];
      const post = (x: number) => `<path d="M${x} 12V140" stroke="#6f6b5e" stroke-width="9"/><path d="M${x - 2.4} 12V140" stroke="#e8e3d4" stroke-width="2.4"/>`;
      return post(38) + post(286) +
        rect(box(22, 4, 280, 12), 3, '#3a382f') + `<path d="M26 5.6H298" stroke="#fff" stroke-opacity=".4" stroke-width="1.6"/>` +
        cabinet(box(0, 128, 330, 153), 7, '#a8624a') + feet(330, 290) +
        plate(box(10, 136, 310, 136)) + well(paper, 2, '#efe7d2') +
        screw(312, 268, 74, 3.4) + screw(312, 144, 130, 3.4);
    })(),
  },

  /* 恆溫槽＋目鏡：一個大圓，下面橫著一支溫度計 */
  'physics-ising': {
    w: 236, h: 262, switch: { x: 195, y: 230, size: 40 },
    svg: (() => {
      const { eye, glass } = SPOT['physics-ising'];
      const knurl = Array.from({ length: 60 }, (_, i) => `<path d="M0 ${-eye.r - 20}V${-eye.r - 13}" transform="rotate(${i * 6})" stroke="#000" stroke-width="3.4"/>`).join('');
      return cabinet(box(10, 74, 216, 180), 12, '#5d6f5c') + feet(236, 262, 22) +
        plate(box(18, 200, 200, 46), 3) +
        `<g transform="translate(${eye.x} ${eye.y})"><circle cx="2" cy="5" r="${eye.r + 21}" fill="#0005"/><circle r="${eye.r + 21}" fill="#35342b"/>${knurl}` +
        `<circle r="${eye.r + 13}" fill="#1b1a15"/><path d="M${-(eye.r + 9) * 0.94} ${-(eye.r + 9) * 0.34}A${eye.r + 9} ${eye.r + 9} 0 0 1 ${(eye.r + 9) * 0.1} ${-(eye.r + 9) * 0.995}" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="3.4" stroke-linecap="round"/><circle r="${eye.r}" fill="#0b0909"/></g>` +
        rect(box(glass.x - 7, glass.y - 4, glass.w + 14, glass.h + 8), 8, '#f4efe2') + `<circle cx="${glass.x}" cy="${glass.y + 4.5}" r="9" fill="#b8281a"/>` +
        Array.from({ length: 9 }, (_, i) => `<path d="M${glass.x + 18 + i * 13} ${glass.y - 8}v${i % 4 === 0 ? -8 : -4.5}" stroke="${INK}" stroke-width="1.5"/>`).join('');
    })(),
  },

  /* 盤式錄音機：兩個會轉的帶盤，下面一條示波器 */
  'physics-uncertainty': {
    w: 400, h: 264, switch: { x: 356, y: 204, size: 46 },
    dials: [{ name: 'speed', label: '帶速', x: 200, y: 55, size: 36, min: 0, max: 10, value: 5 }],
    svg: (() => {
      const { crt } = SPOT['physics-uncertainty'];
      return cabinet(box(0, 4, 400, 252), 13, '#41606c') + feet(400, 264) +
        plate(box(11, 14, 378, 234), 5) +
        /* 磁頭座：磁帶從這裡經過 */
        rect(box(164, 116, 72, 32), 4, '#2b2a23') + rect(box(172, 122, 16, 20), 2, '#b9b3a2') + rect(box(192, 122, 16, 20), 2, '#efe9da') + rect(box(212, 122, 16, 20), 2, '#b9b3a2') +
        well(crt, 9, '#04130e') +
        engraved(crt.x + crt.w * 0.25, 162, '聲音') + engraved(crt.x + crt.w * 0.75, 162, '音高') +
        screw(22, 25, 30, 3.8) + screw(378, 25, 100, 3.8) + screw(378, 237, 10, 3.8);
    })(),
  },

  /* 暗房底片盒：整面底片，頂上一顆紅色安全燈 */
  'physics-double-slit': {
    w: 410, h: 200, switch: { x: 359, y: 122, size: 48 },
    svg: (() => {
      const { film, count, lamp } = SPOT['physics-double-slit'];
      return `<path d="M${lamp.x - 21} 26V${lamp.y + 2}A21 21 0 0 1 ${lamp.x + 21} ${lamp.y + 2}V26Z" fill="#7c1e12"/><path d="M${lamp.x - 14} 22V${lamp.y + 1}A14 14 0 0 1 ${lamp.x - 4} 6" fill="none" stroke="#ff9d8a" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/>` +
        cabinet(box(0, 24, 410, 167), 8, '#2d2c25') + feet(410, 200) +
        well(film, 2, '#080505') + plate(box(320, 32, 80, 148), 4) +
        rect(box(count.x - 3, count.y - 3, count.w + 6, count.h + 6), 3, '#15140f') +
        engraved(359, 84, '打了幾顆') +
        /* 抽片的金屬拉手 */
        `<path d="M6 82h9v36h-9z" fill="#d6d0bf"/><path d="M6 82h9" stroke="#fff" stroke-width="1.6"/><path d="M6 118h9" stroke="#000" stroke-opacity=".5" stroke-width="2"/>`;
    })(),
  },

  /* 兩個計數器夾一道牆 */
  'physics-tunneling': {
    w: 400, h: 226, switch: { x: 200, y: 178, size: 46 },
    svg: (() => {
      const { left, right, track, wall } = SPOT['physics-tunneling'];
      const groove = (x: number, w: number) => rect(box(x, track + 10, w, 5), 2, '#3a382f') + `<path d="M${x} ${track + 10.6}h${w}" stroke="#fff" stroke-opacity=".34"/>`;
      const stripes = Array.from({ length: 5 }, (_, i) => `<path d="M${wall.x - 14 + i * 16} 22l14 -16h9l-14 16z" fill="#1d1c17"/>`).join('');
      return cabinet(box(0, 76, 400, 141), 7, '#6b7f86') + feet(400, 226) +
        plate(box(9, 84, 160, 125), 4) + plate(box(231, 84, 160, 125), 4) + groove(6, 168) + groove(226, 168) +
        well(left, 3, '#14130e') + well(right, 3, '#14130e') +
        engraved(89, 190, '撞了幾次') + engraved(311, 190, '跑到這邊幾次') +
        /* 鉛牆 */
        rect(box(wall.x, 4, wall.w, 213), 2, '#4c5154') + `<path d="M${wall.x + 2} 6V216" stroke="#a9b0b2" stroke-width="3"/><path d="M${wall.x + wall.w - 3} 6V216" stroke="#25282a" stroke-width="6"/>` +
        `<clipPath id="ph-hazard"><rect x="${wall.x}" y="6" width="${wall.w}" height="16"/></clipPath><g clip-path="url(#ph-hazard)">${rect(box(wall.x, 6, wall.w, 16), 0, '#e9b51c')}${stripes}</g>` +
        screw(200, 36, 40, 4) + screw(200, 128, 95, 4);
    })(),
  },

  /* 兩個隔開的作答盒，中間一塊輝光管計分板 */
  'physics-bell': {
    w: 420, h: 190, switch: { x: 210, y: 148, size: 38 },
    svg: (() => {
      const { a, b, dome, board } = SPOT['physics-bell'];
      const booth = (cx: number, name: string) =>
        rect(box(cx - 26, dome + 4, 52, 14), 3, '#3a382f') +
        cabinet(box(cx - 62, 38, 124, 144), 8, '#a5916b') + plate(box(cx - 54, 46, 108, 128), 4) +
        `<text x="${cx}" y="72" text-anchor="middle" fill="${INK}" font-size="17" font-weight="700">${name}</text>` +
        `<path d="M${cx - 38} 82h76" stroke="${INK}" stroke-opacity=".5"/>` +
        engraved(cx - 25, 160, '圈') + engraved(cx + 25, 160, '叉') + rect(box(cx - 46, 182, 20, 8), 2, '#1a1914') + rect(box(cx + 26, 182, 20, 8), 2, '#1a1914');
      const cord = (x1: number, x2: number) => `<path d="M${x1} 158C${x1} 196 ${x2} 196 ${x2} 160" fill="none" stroke="#1d1c17" stroke-width="5"/><path d="M${x1} 156C${x1} 194 ${x2} 194 ${x2} 158" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="1.4"/>`;
      return cord(122, 150) + cord(298, 270) + booth(a, '甲') + booth(b, '乙') +
        cabinet(box(142, 32, 136, 150), 8, '#2d2c25') + plate(box(150, 40, 120, 134), 4) + well(board, 5, '#120b07') + engraved(210, 122, '答對幾成') +
        rect(box(158, 182, 22, 8), 2, '#1a1914') + rect(box(240, 182, 22, 8), 2, '#1a1914');
    })(),
  },

  /* 大型圓幕：落地的，下面一張斜面操作台 */
  nbody: {
    w: 430, h: 556, switch: { x: 214, y: 408, size: 60 }, deck: box(30, 366, 370, 88),
    dials: [
      { name: 'pace', label: '快慢', x: 104, y: 400, size: 44, min: 0, max: 10, value: 5 },
      { name: 'tail', label: '尾巴', x: 324, y: 400, size: 44, min: 0, max: 10, value: 7, color: 'red' },
    ],
    svg: (() => {
      const { x, y, r } = SPOT.nbody;
      return cabinet(box(46, 200, 338, 350), 10, '#31475a') + vents(96, 478, 238, 6, 11) +
        `<circle cx="${x + 3}" cy="${y + 7}" r="${r + 34}" fill="#0004"/><circle cx="${x}" cy="${y}" r="${r + 34}" fill="#31475a"/><circle cx="${x}" cy="${y}" r="${r + 34}" fill="url(#ph-crackle)"/>` +
        `<path d="M${-(r + 31)} 0A${r + 31} ${r + 31} 0 0 1 0 ${-(r + 31)}" transform="translate(${x} ${y}) rotate(14)" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3" stroke-linecap="round"/>` +
        `<circle cx="${x}" cy="${y}" r="${r + 20}" fill="${PUTTY}"/><circle cx="${x}" cy="${y}" r="${r + 19}" fill="none" stroke="${LO}" stroke-width="2"/>` +
        Array.from({ length: 72 }, (_, i) => `<path d="M0 ${-r - 15}V${-r - (i % 6 ? 11 : 6)}" transform="translate(${x} ${y}) rotate(${i * 5})" stroke="${INK}" stroke-width="${i % 6 ? 1.2 : 2.2}"/>`).join('') +
        `<circle cx="${x}" cy="${y}" r="${r + 5}" fill="#1b1a15"/><circle cx="${x}" cy="${y}" r="${r}" fill="#03050c"/>` +
        `<path d="M34 366H396L416 452H14Z" fill="${PUTTY}"/><path d="M35 367.4H395" stroke="${HI}" stroke-width="2.6"/><path d="M14 451H416" stroke="${LO}" stroke-width="3"/><path d="M14 453h402v12h-402z" fill="#1f2f3d"/>` +
        screw(44, 378, 30, 4) + screw(386, 378, 80, 4);
    })(),
  },

  /* 空拍交通監看台：左邊俯視，右邊把環剪開攤平，最新的一刻在最下面，舊的往上捲 */
  traffic: {
    w: 500, h: 478, switch: { x: 250, y: 396, size: 56 }, deck: box(18, 360, 280, 90),
    dials: [
      { name: 'cars', label: '幾台車', x: 74, y: 394, size: 40, min: 10, max: 22, value: 22, color: 'red' },
      { name: 'pace', label: '快轉', x: 166, y: 394, size: 40, min: 1, max: 12, value: 4 },
    ],
    svg: (() => {
      const { ring, map } = SPOT.traffic;
      return `<path d="M60 456h34l-8 22h-30zM406 456h34l4 22h-30z" fill="#1a1914"/>` +
        cabinet(box(0, 0, 500, 462), 14, '#b08a3e') + plate(box(11, 11, 478, 440), 6) +
        well(ring, 14, '#07080a') + well(map, 14, '#07080a') +
        engraved(ring.x + ring.w / 2, 353, '空拍') + engraved(map.x + map.w / 2, 353, '攤平，往下是時間') +
        vents(330, 380, 130, 6, 9) +
        screw(22, 440, 150, 4) + screw(478, 440, 45, 4);
    })(),
  },
};
