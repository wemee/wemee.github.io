/**
 * 掛在洞洞板上的實物。每件的 (0,0) 是掛鉤的位置，y 往下，40 個單位＝板子上一格洞距。
 *
 * - `sil`：剪影。牆上的麥克筆輪廓和塗黃的底從它長出來，所以只要蓋得住外形就好，不用細節。
 *   改了要重跑 `node src/components/tools/wall/outline.mjs`。
 * - `art`：東西本身。<g class="dangle"> 是掛在上面、晃起來會慢半拍的零件，
 *   旋轉中心寫在 style 的 transform-origin。
 * - `h`：最低點，標籤貼在它下面。
 *
 * 光從左上來。輪廓每件都要不一樣——遮住顏色也要認得出是哪一支。
 */
export interface Thing {
  sil: string;
  art: string;
  h: number;
  /** 平常掛歪的角度；被碰過就會正回來 */
  crooked?: number;
  /** 擺一下幾秒，越長越重 */
  period: number;
  /** 碰到的聲音 */
  sound: 'paper' | 'metal' | 'keys' | 'wood' | 'plastic' | 'bell';
}

const INK = '#1c1a2b';
const YELLOW = '#ffc61a';
const RED = '#e2321f';
const STEEL = '#c3c7d0';
const STEEL_DARK = '#7d8291';
const STEEL_LIGHT = '#eceef2';
const WOOD = '#dba362';
const WOOD_DARK = '#b0743a';

/** 內容是這一頁的網址，容錯 Q（25%），所以右下角貼了膠帶還是掃得到 */
const QR =
  'M0 0h7v1h-7zM9 0h1v1h-1zM12 0h1v1h-1zM14 0h1v1h-1zM16 0h5v1h-5zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h6v1h-6zM15 1h4v1h-4zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM8 2h1v1h-1zM12 2h1v1h-1zM16 2h1v1h-1zM18 2h1v1h-1zM20 2h1v1h-1zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM9 3h3v1h-3zM14 3h1v1h-1zM16 3h2v1h-2zM19 3h1v1h-1zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM9 4h1v1h-1zM12 4h3v1h-3zM19 4h1v1h-1zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM11 5h2v1h-2zM15 5h2v1h-2zM18 5h3v1h-3zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM9 7h2v1h-2zM14 7h2v1h-2zM17 7h1v1h-1zM1 8h3v1h-3zM5 8h2v1h-2zM11 8h1v1h-1zM13 8h1v1h-1zM15 8h1v1h-1zM17 8h3v1h-3zM26 8h2v1h-2zM0 9h2v1h-2zM3 9h1v1h-1zM7 9h1v1h-1zM9 9h1v1h-1zM12 9h2v1h-2zM19 9h6v1h-6zM26 9h1v1h-1zM28 9h1v1h-1zM2 10h2v1h-2zM5 10h2v1h-2zM11 10h2v1h-2zM16 10h3v1h-3zM22 10h1v1h-1zM26 10h2v1h-2zM0 11h1v1h-1zM4 11h2v1h-2zM7 11h1v1h-1zM9 11h2v1h-2zM12 11h1v1h-1zM14 11h1v1h-1zM16 11h1v1h-1zM18 11h1v1h-1zM20 11h1v1h-1zM24 11h1v1h-1zM28 11h1v1h-1zM0 12h3v1h-3zM6 12h1v1h-1zM8 12h2v1h-2zM12 12h3v1h-3zM17 12h1v1h-1zM19 12h1v1h-1zM21 12h1v1h-1zM23 12h1v1h-1zM25 12h4v1h-4zM0 13h1v1h-1zM12 13h4v1h-4zM17 13h1v1h-1zM19 13h1v1h-1zM22 13h2v1h-2zM25 13h2v1h-2zM28 13h1v1h-1zM0 14h3v1h-3zM5 14h3v1h-3zM10 14h1v1h-1zM12 14h2v1h-2zM15 14h3v1h-3zM19 14h3v1h-3zM23 14h3v1h-3zM27 14h2v1h-2zM0 15h3v1h-3zM4 15h1v1h-1zM7 15h1v1h-1zM14 15h3v1h-3zM19 15h2v1h-2zM22 15h1v1h-1zM24 15h2v1h-2zM27 15h1v1h-1zM0 16h1v1h-1zM3 16h5v1h-5zM9 16h2v1h-2zM13 16h1v1h-1zM16 16h1v1h-1zM20 16h1v1h-1zM23 16h3v1h-3zM27 16h1v1h-1zM4 17h2v1h-2zM9 17h1v1h-1zM11 17h2v1h-2zM16 17h1v1h-1zM20 17h1v1h-1zM23 17h1v1h-1zM0 18h1v1h-1zM3 18h1v1h-1zM6 18h1v1h-1zM9 18h1v1h-1zM11 18h1v1h-1zM14 18h3v1h-3zM22 18h1v1h-1zM25 18h1v1h-1zM2 19h1v1h-1zM8 19h1v1h-1zM10 19h1v1h-1zM13 19h1v1h-1zM17 19h2v1h-2zM21 19h2v1h-2zM24 19h3v1h-3zM28 19h1v1h-1zM1 20h2v1h-2zM6 20h1v1h-1zM8 20h2v1h-2zM11 20h4v1h-4zM16 20h2v1h-2zM19 20h9v1h-9zM8 21h1v1h-1zM12 21h1v1h-1zM14 21h1v1h-1zM16 21h5v1h-5zM24 21h2v1h-2zM28 21h1v1h-1zM0 22h7v1h-7zM9 22h4v1h-4zM14 22h1v1h-1zM16 22h1v1h-1zM18 22h3v1h-3zM22 22h1v1h-1zM24 22h1v1h-1zM26 22h2v1h-2zM0 23h1v1h-1zM6 23h1v1h-1zM8 23h1v1h-1zM11 23h1v1h-1zM14 23h2v1h-2zM18 23h1v1h-1zM20 23h1v1h-1zM24 23h1v1h-1zM27 23h2v1h-2zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM9 24h2v1h-2zM13 24h3v1h-3zM18 24h1v1h-1zM20 24h9v1h-9zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM8 25h2v1h-2zM11 25h2v1h-2zM14 25h1v1h-1zM16 25h1v1h-1zM19 25h1v1h-1zM24 25h1v1h-1zM26 25h2v1h-2zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM8 26h4v1h-4zM13 26h1v1h-1zM15 26h4v1h-4zM20 26h1v1h-1zM23 26h1v1h-1zM25 26h2v1h-2zM28 26h1v1h-1zM0 27h1v1h-1zM6 27h1v1h-1zM8 27h2v1h-2zM12 27h3v1h-3zM16 27h1v1h-1zM18 27h3v1h-3zM22 27h1v1h-1zM24 27h1v1h-1zM27 27h1v1h-1zM0 28h7v1h-7zM10 28h1v1h-1zM12 28h4v1h-4zM18 28h6v1h-6zM27 28h1v1h-1z';

/** 證件照上的小人，x、y 是左上角 */
const face = (x: number, y: number) =>
  `<!--in--><g transform="translate(${x} ${y})"><path fill="#cfe0ea" d="M0 0h20v27H0z"/><path fill="#454a63" d="M1.5 27c0-6 3-8.5 8.5-8.5s8.5 2.5 8.5 8.5z"/><path fill="#fff" d="m7.5 18.6 2.5 3.4 2.5-3.4z"/><ellipse cx="10" cy="12.5" rx="4.7" ry="5.7" fill="#f2c6a2"/><path fill="${INK}" d="M4.8 12.5C4 5.5 7 4.5 10.3 4.5c4 0 5.8 2.5 4.9 8-.7-3-1.5-4-2.4-4.5-2 1-5.3.8-6.7.7-.5.8-1 2-1.3 3.8z"/></g><!--/in-->`;

export const THINGS: Record<string, Thing> = {
  /* 黃色法律紙，旁邊用繩子綁一支鉛筆 */
  notepad: {
    h: 196,
    period: 1.35,
    sound: 'paper',
    sil: `<path d="M-68-15H66V164L44 188H-68Z"/><path d="M76 66h13v98l-6.5 15L76 164z"/>`,
    art: `
      <g class="dangle" style="transform-origin:0 0">
        <path d="M0 0C40 10 80 24 82 66" fill="none" stroke="#f4efe2" stroke-width="3"/>
        <path d="M0 0C40 10 80 24 82 66" fill="none" stroke="#b9ad92" stroke-width="3" stroke-dasharray="2 3"/>
        <path fill="${RED}" d="M76.5 66h12v11h-12z"/><path fill="${STEEL}" d="M76.5 77h12v8h-12z"/>
        <path fill="#2f7a55" d="M76.5 85h12v72h-12z"/><path fill="#4b9a72" d="M76.5 85h4v72h-4z"/><path fill="#225c40" d="M84.5 85h4v72h-4z"/>
        <path fill="#f0d3a4" d="m76.5 157 6 17 6-17z"/><path fill="${INK}" d="m80.6 168.7 1.9 5.8 1.9-5.8z"/>
      </g>
      <path fill="#d79f00" d="M-66 8H66v156l-22 24H-66z"/>
      <path fill="#f2b90a" d="M-66 8H66v152l-22 24H-66z"/>
      <path fill="#ffdf5e" d="M-66 6H66v148l-26 26H-66z"/>
      <path fill="none" stroke="#5b9bc9" stroke-opacity=".75" stroke-width="1.3" d="M-66 46H66M-66 63H66M-66 80H66M-66 97H66M-66 114H66M-66 131H66M-66 148H66M-66 165H54"/>
      <path fill="none" stroke="${RED}" stroke-opacity=".7" stroke-width="1.3" d="M-44 10V180M-40.5 10V180"/>
      <path fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" d="M-31 30c6-1 13-2 20-2M-20 20c0 7 0 14-1 21M0 25c5-1 9-1 13-1M-3 38c7-1 14-2 20-1M28 21c0 6-1 13-1 20M28 21c6-1 11-1 13 0s0 13-1 20M28 30c4-1 8-1 11-1M27 40h13"/>
      <path fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M-32 60c3-6 5 2 8-2s3-5 6 0 5-6 8-1 4 2 7-2 5 5 8 1 6-4 8 0 6 3 9-2 6 3 11 1M-32 77c4-5 6 3 9-1s4-5 7-1 4 3 7-1 6 4 9 0 4-3 7 1M-32 94c3-6 6 2 9-2s4-3 7 1 5-5 8 0 5 1 8-2 7 4 10 0 4-4 8 1 5 1 8-1"/>
      <path fill="#fff3c0" d="M66 154c-9-2-18 0-24 3 2 7 1 15-2 23 12-5 22-16 26-26z"/>
      <path fill="#c98f00" fill-opacity=".45" d="M42 157c2 7 1 15-2 23l-7 0c5-7 7-15 9-23z"/>
      <path fill="${INK}" d="M-68-15q0-3 3-3H63q3 0 3 3V13H-68z"/><path fill="#46435c" d="M-68-15q0-3 3-3H63q3 0 3 3v2H-68z"/>
      <circle r="6.5" fill="#fff"/>`,
  },

  /* 長尾夾夾著一條長清單，前三件劃掉了 */
  todo: {
    h: 206,
    period: 1.15,
    sound: 'metal',
    sil: `<path d="M-15-8H15L21 34H40L48 64H42V204H-42V64H-48L-40 34H-21Z"/>`,
    art: `
      <path fill="#dcd8cb" d="M-39 58H45V202l-7 4z"/>
      <path fill="#fffdf6" d="M-41 56H41V197l-6 5-6-5-7 5-6-5-7 5-6-5-7 5-6-5-7 5-6-5-7 5-6-5-5 4z"/>
      <path fill="${YELLOW}" d="M-35 150c20-3 48 1 68-2l1 18c-22 2-46-1-69 2z"/>
      <g fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"><path d="M-32 84h9v9h-9zM-32 106h9v9h-9zM-32 128h9v9h-9zM-32 153h9v9h-9zM-32 177h9v9h-9z"/></g>
      <path fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" d="M-15 90c3-6 5 2 8-2s3-4 6 0 5-6 8-1 5 2 8-2 5 4 9 1M-15 112c4-6 6 2 9-2s4-3 7 1 5-5 8 0M-15 134c3-6 5 2 8-2s4-4 7 0 5-4 8-1 4 2 7-1 6 3 10 0M-15 159c4-6 6 2 9-2s4-3 7 1 5-5 8 0 6 1 9-1 5 2 8 1M-15 183c4-5 6 2 9-2s4-3 7 1 4-4 7-1"/>
      <path fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round" d="M-36 91c20-5 44 2 71-4M-35 110c14 4 34-2 56 1M-36 134c22-6 46 1 72-5"/>
      <path fill="none" stroke="#5d6170" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" d="m-20 38 6-38c1-6 4-9 14-9S13-6 14 0l6 38"/>
      <path fill="none" stroke="${STEEL}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" d="m-20.5 38 6-38c1-6 4-9 14-9s13 3 14 9l6 38"/>
      <path fill="${INK}" d="M-34 33h68q4 0 5 4l7 24q1 5-4 5h-84q-5 0-4-5l7-24q1-4 5-4z"/>
      <path fill="#55516e" d="M-34 33h68q4 0 5 4l1 4h-80l1-4q1-4 5-4z"/>
      <path fill="#0e0d17" d="M-46 60h92q1 6-4 6h-84q-5 0-4-6z"/>
      <path fill="none" stroke="#5d6170" stroke-width="5" stroke-linecap="round" d="M-17 63l3 12c1 4 4 5 14 5s13-1 14-5l3-12"/>
      <path fill="none" stroke="${STEEL}" stroke-width="3" stroke-linecap="round" d="M-17 62l3 12c1 4 4 5 14 5s13-1 14-5l3-12"/>`,
  },

  /* 車鑰匙和停車場的號碼牌 */
  parking: {
    h: 188,
    period: 0.95,
    sound: 'keys',
    sil: `<circle cy="22" r="28"/><path d="M-34 30-3 42-14 96-24 152-34 164-50 158-46 142-49 140-44 118-39 90-55 82-48 40Z"/><path d="M8 40 25 30 62 40 86 164 78 174 12 186 4 180-8 66Z"/>`,
    art: `
      <g class="dangle" style="transform-origin:-6px 40px">
        <g transform="translate(-14 40) rotate(14)">
          <path fill="${STEEL_DARK}" d="M-6 50H9v62l-7 11-8-8v-6l5-4-5-5v-7l5-4-5-5z"/>
          <path fill="${STEEL_LIGHT}" d="M-6 50H5v60l-3 9-8-7v-5l5-4-5-5v-7l5-4-5-5z"/>
          <path fill="none" stroke="${STEEL_DARK}" stroke-width="1.6" d="M1.5 56v54"/>
          <path fill="#0e0d17" d="M-20 6q0-14 14-14H10Q24-8 24 6V44q0 13-13 13H-7Q-20 57-20 44z"/>
          <path fill="#312e45" d="M-22 4q0-14 14-14H8Q22-10 22 4V42q0 13-13 13H-9Q-22 55-22 42z"/>
          <path fill="#fff" fill-opacity=".14" d="M-22 4q0-14 14-14H0L-10 55Q-22 54-22 42z"/>
          <circle cx="0" cy="-1" r="5" fill="#fff"/>
          <rect x="-13" y="13" width="26" height="15" rx="4" fill="#55516e"/><rect x="-13" y="32" width="26" height="15" rx="4" fill="${RED}"/>
          <path fill="none" stroke="#fff" stroke-width="1.8" d="M-3.5 20.5v-2a3.5 3.5 0 0 1 7 0v2"/><path fill="#fff" d="M-5 20.5H5v5H-5zM-1 36h2v4h-2zm0 5h2v2h-2z"/>
        </g>
      </g>
      <g class="dangle slow" style="transform-origin:14px 38px">
        <g transform="translate(16 40) rotate(-10)">
          <path fill="#c79200" d="M-23 4 -9-10H27L41 4V134q0 6-6 6H-15q-6 0-6-6z"/>
          <path fill="${YELLOW}" d="M-25 2-11-12H25L39 2V130q0 6-6 6H-19q-6 0-6-6z"/>
          <circle cx="7" cy="1" r="6.5" fill="#fff"/><circle cx="7" cy="1" r="6.5" fill="none" stroke="#c79200" stroke-width="2"/>
          <!--in--><g fill="${INK}" text-anchor="middle" font-family="'Arial Black','Helvetica Neue',Arial,sans-serif" font-weight="900"><text x="7" y="60" font-size="45" textLength="54">B2</text><text x="7" y="112" font-size="29" textLength="52">C17</text></g><!--/in-->
          <path fill="${INK}" d="M-18 72h50v4h-50z"/>
        </g>
      </g>
      <circle cy="21" r="24" fill="none" stroke="#5d6170" stroke-width="6.5"/><circle cy="20" r="24" fill="none" stroke="${STEEL}" stroke-width="4"/>
      <path fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" d="M-22 12A24 24 0 0 1-6-3"/>`,
  },

  /* 一小截電線桿：橫擔、三顆礙子，桿牌只鎖一顆螺絲所以會晃。桿號就是那一頁的範例 */
  pole: {
    h: 204,
    period: 1.6,
    sound: 'metal',
    sil: `<path d="M-15-8H15V204H-15Z"/><path d="M-84 30H84V46H-84Z"/><path d="M-76 6h18v26h-18zM58 6h18v26h-18z"/><path d="M-52 66H52V166H-52Z"/>`,
    art: `
      <path fill="#8f8d86" d="M-13-8H15V204H-13z"/><path fill="#b9b6ac" d="M-15-8H9V204H-15z"/><path fill="#d3d0c6" d="M-15-8H-7V204H-15z"/>
      <!--in--><path fill="${YELLOW}" d="M-15 172H15v26H-15z"/><path fill="${INK}" d="m-15 184 12-12h12l-24 24zM-5 198l20-20v12l-8 8z"/><!--/in-->
      <path fill="#5d6170" d="M-82 34H86V48H-82z"/><path fill="#8b90a0" d="M-84 31H84V44H-84z"/><path fill="${STEEL}" d="M-84 31H84v4H-84z"/>
      <path fill="#7a3f28" d="M-70 24h6v8h-6zM64 24h6v8h-6z"/>
      <path fill="#a9573a" d="M-76 21q0-5 4-6-2-9 5-9t5 9q4 1 4 6v4h-18zM58 21q0-5 4-6-2-9 5-9t5 9q4 1 4 6v4H58z"/>
      <path fill="#d08a6c" d="M-73 20q0-4 4-5-1-7 2-7-1 5 0 8-3 1-4 4zM61 20q0-4 4-5-1-7 2-7-1 5 0 8-3 1-4 4z"/>
      <g class="dangle" style="transform-origin:0 73px">
        <rect x="-50" y="68" width="104" height="101" rx="7" fill="#0d2759"/>
        <rect x="-52" y="66" width="104" height="100" rx="7" fill="#f4f6fa"/>
        <rect x="-48.5" y="69.5" width="97" height="93" rx="4.5" fill="#1c4a97"/>
        <!--in--><path fill="#fff" fill-opacity=".1" d="M-44 69.5H8L-34 162.5H-44q-4.5 0-4.5-4.5V74q0-4.5 4.5-4.5z"/>
        <g fill="#f4f6fa" text-anchor="middle" font-family="'Helvetica Neue',Arial,sans-serif" font-weight="700"><text x="0" y="116" font-size="32" textLength="86">B9560</text><text x="0" y="150" font-size="32" textLength="70">AD43</text></g><!--/in-->
        <circle cy="77" r="4.5" fill="${STEEL_DARK}"/><circle cx="-.6" cy="76.4" r="3.4" fill="${STEEL_LIGHT}"/>
      </g>
      <circle cy="0" r="9" fill="#5d6170"/><circle cy="-1" r="6" fill="#fff"/>`,
  },

  /* 一塊角朝下掛的 QR 牌。真的掃得到 */
  qrcode: {
    h: 176,
    period: 1.2,
    sound: 'plastic',
    sil: `<path transform="scale(.94)" d="M0-18Q7-18 13-12L93 68Q103 78 93 88L10 171Q0 181-10 171L-93 88Q-103 78-93 68L-13-12Q-7-18 0-18Z"/>`,
    art: `<g transform="scale(.94)">
      <path fill="#a9adb9" d="M3-13Q10-13 15-8L93 70Q103 80 93 90L13 170Q3 180-7 170L-88 90-13-8Q-7-13 3-13z"/>
      <path fill="#fff" d="M0-17Q7-17 12-12L91 67Q101 77 91 87L10 168Q0 178-10 168L-91 87Q-101 77-91 67L-12-12Q-7-17 0-17z"/>
      <path fill="none" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round" d="M0-10Q5-10 9-6L86 71Q92 77 86 83L6 163Q0 169-6 163L-86 83Q-92 77-86 71L-9-6Q-5-10 0-10z"/>
      <!--in--><g transform="translate(0 81) rotate(45) translate(-48.72 -48.72) scale(3.36)"><path fill="${INK}" shape-rendering="crispEdges" d="${QR}"/></g><!--/in-->
      <path fill="${YELLOW}" fill-opacity=".94" d="m-19 142 38-3 2 22-39 3z"/><path fill="#fff" fill-opacity=".35" d="m-19 142 38-3 .5 5-38 3z"/>
      <circle r="8" fill="${STEEL_DARK}"/><circle r="8" cy="-1" fill="${STEEL}"/><circle r="4.5" fill="#fff"/></g>`,
  },

  /* 把一張照片夾扁的 C 型夾 */
  'image-lab': {
    h: 201,
    period: 1.6,
    sound: 'metal',
    sil: `<path transform="scale(0.95)" d="M-46-16H42Q54-16 54-4V22C68 14 80 8 88 5V102C78 98 64 90 52 78V126H60V152H46V188H70V202H8V188H30V152H-42Q-78 152-78 116V16Q-78-16-46-16Z"/>`,
    art: `<g transform="scale(0.95)">
      <path fill="${STEEL_DARK}" d="M31 70h16v126H31z"/><path fill="${STEEL}" d="M31 70h12v126H31z"/>
      <path fill="none" stroke="#5d6170" stroke-width="2" d="m31 82 16 5m-16 1 16 5m-16 1 16 5m-16 1 16 5m-16 1 16 5m-16 1 16 5m-16 32 16 5m-16 1 16 5m-16 1 16 5"/>
      <path fill="#fff" d="M-44 6C-14 10 12 34 39 34C58 34 72 18 86 9V100C72 92 58 70 39 70S-14 96-44 100z"/>
      <path fill="#8cc6e8" d="M-38 13C-10 18 14 39 39 39C56 39 68 26 80 18V65C68 62 56 55 39 55S-10 62-38 64z"/>
      <path fill="${YELLOW}" d="M66 35a7 7 0 1 0 .1 0z"/>
      <path fill="#3d6b58" d="M-38 60C-28 50-20 40-13 41S6 53 14 50 32 46 39 47 54 49 62 47 74 50 80 57V90C68 84 56 65 39 65S-12 88-38 92z"/>
      <path fill="#2c4f41" d="M-38 74C-14 70 12 58 39 57S68 63 80 72V90C68 84 56 65 39 65S-12 88-38 92z"/>
      <path fill="#0f0e18" fill-opacity=".18" d="M22 32c6 2 11 2 17 2s11 0 17-2v40c-6-2-11-2-17-2s-11 0-17 2z"/>
      <path fill="#8f1d10" d="M-44-12H42q12 0 12 12v26H28V14H-42q-8 0-8 8V114q0 8 8 8H58v28H-42q-34 0-34-34V20q0-32 32-32z"/>
      <path fill="${RED}" d="M-46-16H40q12 0 12 12V22H26V10H-44q-8 0-8 8V112q0 8 8 8H56v26H-44q-34 0-34-34V16q0-32 32-32z"/>
      <path fill="none" stroke="#ff7b66" stroke-width="3" stroke-linecap="round" d="M-72 104V18q0-28 28-28H-10"/>
      <path fill="none" stroke="#b32416" stroke-width="7" stroke-linecap="round" d="M-65 34v74q0 24 24 25H8"/>
      <path fill="#5d6170" d="M24 22h30v11H24z"/><path fill="${STEEL}" d="M24 22h26v8H24z"/>
      <path fill="#5d6170" d="M23 71h32v11H23z"/><path fill="${STEEL}" d="M23 71h28v7H23z"/>
      <rect x="6" y="186" width="66" height="12" rx="6" fill="#5d6170"/><rect x="6" y="186" width="66" height="7" rx="3.5" fill="${STEEL_LIGHT}"/>
      <circle r="7" fill="#7d170b"/><circle r="5" cy="1" fill="#fff"/></g>`,
  },

  /* 相機下面吐出一張排好的相紙 */
  'id-photo': {
    h: 208,
    period: 1.45,
    sound: 'plastic',
    sil: `<path transform="scale(0.94)" d="M0-9C40-9 64 18 66 52Q80 54 80 68V136Q80 150 66 150H56V220H-56V150H-66Q-80 150-80 136V68Q-80 54-66 52C-64 18-40-9 0-9Z"/>`,
    art: `<g transform="scale(0.94)">
      <path fill="none" stroke="#3b3850" stroke-width="7" d="M-62 62C-62 22-34-4 0-4S62 22 62 62"/>
      <path fill="none" stroke="#6d6988" stroke-width="1.8" stroke-dasharray="4 3" d="M-62 62C-62 22-34-4 0-4S62 22 62 62"/>
      <path fill="#dbd9d2" d="M-49 146H54V221H-49z"/><path fill="#fff" d="M-52 146H51V218H-52z"/>
      ${[-46.5, -22, 2.5, 27].map((x) => face(x, 152.5) + face(x, 184)).join('')}
      <path fill="#a7a396" d="M-60 54H64q14 0 14 14v66q0 14-14 14H-60q-14 0-14-14V68q0-14 14-14z"/>
      <path fill="#f3efe4" d="M-64 50H62q14 0 14 14v66q0 14-14 14H-64q-14 0-14-14V64q0-14 14-14z"/>
      <path fill="${YELLOW}" d="M-78 104H76V116H-78z"/><path fill="${INK}" d="M-78 116H76v5H-78z"/>
      <path fill="${RED}" d="M44 43h18q3 0 3 3v4H41v-4q0-3 3-3z"/>
      <rect x="-64" y="60" width="27" height="17" rx="3" fill="${INK}"/><rect x="-61" y="63" width="21" height="11" rx="1.5" fill="#dff1fa"/><path fill="#fff" d="M-61 74l10-11h7l-10 11z"/>
      <rect x="42" y="60" width="22" height="16" rx="3" fill="${INK}"/><circle cx="53" cy="68" r="4.5" fill="#5b7fa6"/>
      <circle cx="0" cy="100" r="37" fill="#a7a396"/><circle cx="-1" cy="97" r="37" fill="${INK}"/><circle cx="-1" cy="97" r="30" fill="none" stroke="#5a5675" stroke-width="2.5"/>
      <circle cx="-1" cy="97" r="23" fill="#2b3f66"/><circle cx="-1" cy="97" r="14" fill="#14192e"/><path fill="none" stroke="#9fd0ee" stroke-width="5" stroke-linecap="round" d="M-16 92a16 16 0 0 1 11-11"/><circle cx="8" cy="107" r="3.5" fill="#7fb4dc"/>
      <path fill="${INK}" d="M-58 140H56v6H-58z"/></g>`,
  },

  /* 掛歪的小黑板，粉筆用繩子吊著 */
  'digit-recognition': {
    h: 166,
    crooked: -7,
    period: 1.3,
    sound: 'wood',
    sil: `<path d="M0-8 74 38H84V162H-80V38H-70Z"/>`,
    art: `
      <path fill="none" stroke="#8d8570" stroke-width="3" stroke-linejoin="round" d="M-60 46 0-2 62 46"/>
      <path fill="#8a5626" d="M-74 44H84V162H-74z"/><path fill="${WOOD}" d="M-78 40H80V158H-78z"/>
      <path fill="${WOOD_DARK}" d="M-78 40l14 14H66l14-14z" fill-opacity=".25"/><path fill="${WOOD_DARK}" d="M80 40V158L66 144V54zM-78 158l14-14H66l14 14z" fill-opacity=".55"/>
      <path fill="none" stroke="#8a5626" stroke-width="1.3" d="m-78 40 14 14m130 0 14-14M66 144l14 14m-144-14-14 14"/>
      <path fill="#26332f" d="M-64 54H66v90H-64z"/><path fill="#fff" fill-opacity=".06" d="M-64 54h70l-40 90h-30z"/>
      <path fill="#fff" fill-opacity=".09" d="M-52 122c20-14 34 8 60-6s30-4 44-10l4 14c-20 10-34-2-52 8s-40-2-54 6z"/>
      <!--in--><g fill="none" stroke="#f7f6ee" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="8.5" d="M-20 66c-9 14-18 26-27 38 16-2 34-3 52-2M-8 74c-1 18-2 36-5 58"/><path stroke-width="3" d="M26 72c-1-9 14-10 14-1 0 6-8 7-8 14m0 7v.5"/></g><!--/in-->
      <g class="dangle" style="transform-origin:72px 46px"><path fill="none" stroke="#cdbf98" stroke-width="2.2" d="M72 46C74 66 60 84 60 104"/><path fill="#1a2421" fill-opacity=".5" d="M57 106h12v36q-6 5-12 0z"/><path fill="#cfccc0" d="M54 102h12v36q-6 5-12 0z"/><path fill="#fff" d="M54 102h8v38q-4 1-8-2z"/><path fill="${YELLOW}" d="M54 102h12v7H54z"/></g>`,
  },

  /* 戴著假鼻子眼鏡的信用卡 */
  'test-data': {
    h: 142,
    period: 1.05,
    sound: 'plastic',
    sil: `<path d="M-78-18H78Q88-18 88-8V84Q88 94 78 94H58C52 120 22 124 0 112C-22 124-52 120-58 94H-78Q-88 94-88 84V-8Q-88-18-78-18Z"/>`,
    art: `
      <path fill="#2b5b86" d="M-74-13H82q9 0 9 9V89q0 9-9 9H-74z"/>
      <path fill="#5ea2d6" d="M-78-17H78q9 0 9 9V84q0 9-9 9H-78q-9 0-9-9V-8q0-9 9-9z"/>
      <path fill="#82bce6" d="M-87 52C-40 66 30 30 87-8q0-9-9-9H-78q-9 0-9 9z"/>
      <rect x="-13" y="-6" width="26" height="11" rx="5.5" fill="#fff"/>
      <rect x="-76" y="-2" width="25" height="19" rx="3.5" fill="#e9c25a"/><path fill="none" stroke="#a37a1c" stroke-width="1.3" d="M-76 4.5h8v6h-8m25-6h-8v6h8m-17-12.5v19m9-19v19"/>
      <!--in--><g fill="#fff" font-family="ui-monospace,'SF Mono',Menlo,Consolas,monospace" font-weight="700" font-size="13"><text x="-79" y="82" textLength="36">4242</text><text x="45" y="82" textLength="36">4242</text></g><!--/in-->
      <path fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round" d="M-60 40-80 33M60 40l20-7M-13 38c8-7 18-7 26 0"/>
      <circle cx="-36" cy="44" r="23" fill="#fff" fill-opacity=".86"/><circle cx="36" cy="44" r="23" fill="#fff" fill-opacity=".86"/>
      <circle cx="-36" cy="44" r="23" fill="none" stroke="${INK}" stroke-width="7.5"/><circle cx="36" cy="44" r="23" fill="none" stroke="${INK}" stroke-width="7.5"/>
      <path fill="none" stroke="${INK}" stroke-width="2" stroke-opacity=".25" d="m-48 52 14-20m56 20 14-20"/>
      <g class="brow"><path fill="${INK}" d="M-62 21C-54 6-28 4-14 17l-4 6C-32 14-48 16-58 27zM62 21C54 6 28 4 14 17l4 6C32 14 48 16 58 27z"/></g>
      <path fill="#d98d72" d="M-8 42C-9 56-22 62-20 75-18 87-4 85 2 82 10 87 23 85 22 74 21 62 10 56 9 42z"/>
      <path fill="#f0ab8f" d="M-8 42C-9 56-22 61-20 73-18 84-5 82 0 79 8 83 18 80 16 71 13 62 5 56 4 42z"/><ellipse cx="-9" cy="66" rx="4" ry="6" fill="#fbd0bd" transform="rotate(24 -9 66)"/>
      <path fill="${INK}" d="M0 82C-12 74-34 78-42 90c-6 8-14 8-20 5 4 16 24 24 40 18 10-3 17-8 22-14 5 6 12 11 22 14 16 6 36-2 40-18-6 3-14 3-20-5C34 78 12 74 0 82z"/>
      <path fill="none" stroke="#5a5675" stroke-width="1.8" stroke-linecap="round" d="M-10 90c-8 8-18 14-30 14m46-14c8 8 18 14 30 14M-14 86c-8 4-16 7-24 7m52-7c8 4 16 7 24 7"/>`,
  },

  /* 菇形的廚房計時器，5 那一格是紅的：規則就是加五分鐘 */
  'pikmin-t3': {
    h: 186,
    period: 1.1,
    sound: 'bell',
    sil: `<circle r="13"/><path d="M0 4C50 4 88 36 88 78 88 100 70 112 46 118 48 140 56 150 54 166 52 184-52 184-54 166-56 150-48 140-46 118-70 112-88 100-88 78-88 36-50 4 0 4Z"/>`,
    art: `
      <circle r="8" cy="1" fill="none" stroke="#5d6170" stroke-width="5"/><circle r="8" fill="none" stroke="${STEEL}" stroke-width="3.5"/>
      <path fill="#cdbf9f" d="M-38 96C-40 128-52 146-49 164-46 184 54 184 53 164 53 146 42 128 42 96z"/>
      <path fill="#f7efd9" d="M-42 96C-44 128-55 146-52 162-49 180 44 180 46 162 48 146 38 128 38 96z"/>
      <path fill="#fffaf0" d="M-32 116c-1 18-10 32-8 46 2 8 12 9 12 0 0-14 4-26 4-46z"/>
      <path fill="#7c4527" d="M-84 84C-84 108-50 120 2 120S86 108 86 84z"/>
      <path fill="#fffaf0" d="M-84 78C-84 102-50 115 0 115S84 102 84 78z"/>
      <!--in--><g fill="none" stroke="${INK}" stroke-width="2.2"><path d="M-70 82v10M-58 86v6M-46 88v6M-35 90v6M-12 92v6M12 92v6M35 90v6M46 88v6M58 86v6M70 82v10"/><path stroke-width="3" d="M-24 91v7M0 92v7"/><path stroke="${RED}" stroke-width="4.5" d="M24 91v7"/></g>
      <g fill="${INK}" text-anchor="middle" font-family="'Helvetica Neue',Arial,sans-serif" font-weight="800" font-size="12.5"><text x="-49" y="107">50</text><text x="-24" y="110">55</text><text x="0" y="111.5">0</text><text x="24" y="110" fill="${RED}">5</text><text x="48" y="107">10</text></g><!--/in-->
      <path fill="#b4673a" d="M0 8C48 8 84 36 84 70 84 84 50 91 0 91S-84 84-84 70C-84 36-48 8 0 8z"/>
      <path fill="#8e4b27" d="M64 32C77 43 84 56 84 70 84 84 50 91 0 91-30 91-54 88.5-68 84 10 88 64 76 64 32z"/>
      <path fill="#cf8250" d="M-6 14C-40 16-68 36-72 62-60 41-36 29-6 25z"/>
      <g fill="#f3dfb8"><path d="M-44 42c8-7 20-7 22 0s-6 14-15 14-14-8-7-14zM6 24c8-5 22-2 23 5s-9 11-18 9-12-10-5-14zM42 52c8-4 17 0 17 8s-10 11-17 7-8-11 0-15zM-8 58c7-5 18-3 19 4s-8 11-16 9-10-9-3-13zM-66 66c5-4 12-2 12 3s-7 8-12 6-5-6 0-9z"/></g>
      <path fill="${RED}" d="m0 121 8 14H-8z"/>`,
  },
};

/** 你的檔案：空鉤子上等著的那張紙 */
export const SHEET = `<path d="M-98-14H66L98 18V206H-98Z"/>`;

/**
 * 東西落在板子上的影子：同一張圖塗成單色。不直接用剪影，因為背帶、C 型夾、繩子
 * 中間是空的，影子也要是空的。<!--in--> 之間是只有正面看得到的細節，影子不需要。
 */
export const shadeOf = (art: string): string =>
  art
    .replace(/<!--in-->[\s\S]*?<!--\/in-->/g, '')
    .replace(/(fill|stroke)="(?!none)[^"]*"/g, '$1="#1c1a2b"')
    .replace(/ (fill|stroke)-opacity="[^"]*"/g, '');

/** 剪影的指紋：outlines.ts 記著它，剪影改了卻忘了重描，測試會說 */
export const silKey = (sil: string): string => {
  let h = 5381;
  for (const c of sil) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
};
