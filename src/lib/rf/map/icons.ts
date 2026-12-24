/**
 * 放在地圖上的小東西，SVG 字串，畫布 48×60、腳底在 (24, 57)。
 * 線條一律墨色 2px；橘色只出現在「正在發射」的地方（class="on"，由 CSS 決定亮不亮）。
 */
const INK = '#2b2f2a';
const line = `stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
const shadow = '<ellipse cx="24" cy="57" rx="12" ry="2.6" fill="#1c1a2b" opacity=".28"/>';
/** 手上或桿子上冒出來的兩道電波 */
const buzz = (x: number, y: number) =>
  `<g class="on" fill="none" stroke="#e8590c" stroke-width="2.4" stroke-linecap="round"><path d="M${x + 4} ${y - 4}a5.6 5.6 0 0 1 0 8"/><path d="M${x + 8} ${y - 8}a11 11 0 0 1 0 16"/></g>`;

export const ICONS = {
  /** 稜線上的你：黃背包、一手舉著無線電 */
  hiker: `${shadow}
    <path d="M19 41 17 55h5l2.5-10L27 55h5l-1.5-14z" fill="#3f5a78" ${line}/>
    <rect x="9.5" y="21" width="12" height="19" rx="4.5" fill="#ffc61a" ${line}/>
    <path d="M12 21.5c0-3 7-3 7 0" fill="none" ${line}/>
    <path d="M17.5 24c0-3 3-4.5 7-4.5s7 1.5 7 5V42H17.5z" fill="#e9e2cf" ${line}/>
    <path d="M30.5 25.5 38 18" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
    <path d="M30.5 25.5 38 18" fill="none" stroke="#e9e2cf" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M36.2 9.5h4.6v9h-4.6z" fill="${INK}"/><path d="M37.2 9.5V3" ${line}/>
    <circle cx="24.5" cy="13" r="6.4" fill="#f3cfa6" ${line}/>
    <path d="M16.5 11.8c1-6 4-7.3 8-7.3s7 1.3 8 7.3c-5 1.6-11 1.6-16 0z" fill="#2f7a56" ${line}/>
    ${buzz(38, 6)}`,
  /** 登山口的留守人：坐在折疊椅上看手機，收到訊息會跳起來（class="is-glad"） */
  keeper: `${shadow}
    <path d="M12 34v21M34 42v13M12 43h22" fill="none" ${line}/>
    <path d="M16 38h15l2 17h-5l-2-11H16z" fill="#6d4c7d" ${line}/>
    <path d="M14.5 24c0-3 3-4.5 7-4.5s6.5 1.5 6.5 5V41H14.5z" fill="#d9584a" ${line}/>
    <path d="m26 28 7 3" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="m26 28 7 3" fill="none" stroke="#d9584a" stroke-width="3.4" stroke-linecap="round"/>
    <rect x="32" y="24" width="5.5" height="9" rx="1.2" fill="${INK}" transform="rotate(12 35 28)"/>
    <circle cx="21.5" cy="13" r="6.4" fill="#f3cfa6" ${line}/>
    <path d="M15 12c-.5-5 2.5-7.5 6.5-7.5S28.5 7 28 12c-2-2.5-3.5-3-6.5-3S17 9.5 15 12z" fill="#3a2a22" ${line}/>`,
  /** 山屋：窗戶亮不亮用 class="lamp" */
  hut: `<ellipse cx="24" cy="56" rx="20" ry="3" fill="#1c1a2b" opacity=".28"/>
    <path d="M8 34h32v21H8z" fill="#b98a58" ${line}/><path d="M8 41h32M8 48h32" stroke="${INK}" stroke-width="1" opacity=".4"/>
    <path d="M3.5 35.5 24 18l20.5 17.5z" fill="#a8362c" ${line}/><path d="M33 25.5V17h5v13" fill="#8b8577" ${line}/>
    <rect x="12" y="39" width="8.5" height="8" class="lamp" fill="#4a5a60" ${line}/><path d="M26 55V40h8.5v15" fill="#5c4028" ${line}/>`,
  /** LoRa 節點：桿子上的小盒子加天線 */
  node: `<ellipse cx="24" cy="57" rx="8" ry="2.2" fill="#1c1a2b" opacity=".28"/>
    <path d="M24 57V36" ${line} stroke-width="3"/>
    <rect x="14.5" y="22" width="19" height="16" rx="3" fill="#f4efe0" ${line}/><path d="M29 22V6" ${line} stroke-width="3"/><circle cx="29" cy="6" r="2" fill="${INK}"/>
    <path d="M18 27.5h7M18 32h4" fill="none" ${line} stroke-width="1.6"/><circle cx="29" cy="32" r="2" class="led" fill="#8b8577"/>${buzz(30, 9)}`,
  /** 一根天線：可以拔高的桿子，下面三腳架 */
  antenna: `<ellipse cx="24" cy="57" rx="13" ry="2.6" fill="#1c1a2b" opacity=".28"/>
    <path d="M24 38 13 56M24 38l11 18M24 38v18" fill="none" ${line}/>
    <path d="M24 40V9" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M24 26V9" stroke="#f4efe0" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M17 15h14" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="7.5" r="3" fill="#f4efe0" ${line}/>${buzz(27, 9)}`,
  /** 登山口的基地台 */
  tower: `<ellipse cx="24" cy="57" rx="10" ry="2.4" fill="#1c1a2b" opacity=".28"/>
    <path d="M16 57 22.5 14h3L32 57M17.5 47h13M19 37h10M20.5 27h7M17.5 47 29 37M30.5 47 19 37M20.5 27 29 37M27.5 27 19 37" fill="none" ${line}/>
    <path d="M24 14V5" ${line}/><path d="M16.5 12v10M31.5 12v10" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>${buzz(30, 8)}`,
} as const;

export type IconName = keyof typeof ICONS;

export const iconSvg = (name: IconName, extra = ''): string =>
  `<svg viewBox="0 0 48 60" aria-hidden="true" class="rf-icon rf-icon-${name}" ${extra}>${ICONS[name]}</svg>`;
