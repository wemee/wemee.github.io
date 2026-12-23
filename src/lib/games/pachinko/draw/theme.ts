/** 三台的配色與招牌 */
import type { MachineId } from '../session';

export interface Theme {
  title: string;
  /** 外殼壓克力：底、暗、亮、邊條 */
  shell: string;
  shellDark: string;
  shellLight: string;
  trim: string;
  /** 盤面 */
  field: string;
  fieldAlt: string;
  accent: string;
  paper: string;
  bulb: string;
  bulb2: string;
}

export const THEMES: Record<MachineId, Theme> = {
  digipachi: {
    title: '財神到',
    shell: '#c9241a', shellDark: '#7d0f12', shellLight: '#f0563a', trim: '#f7b733',
    field: '#d6331f', fieldAlt: '#bf2418', accent: '#13a07c', paper: '#fff1cf',
    bulb: '#fff3b0', bulb2: '#ffb52e',
  },
  hanemono: {
    title: '藍鵲號',
    shell: '#0f7f8c', shellDark: '#07434f', shellLight: '#3fb6b8', trim: '#f4e6c3',
    field: '#f2e4c4', fieldAlt: '#e9d6ab', accent: '#e4572e', paper: '#fffaf0',
    bulb: '#fff6d8', bulb2: '#ff8a5c',
  },
  mix: {
    title: '三太子',
    shell: '#1a141f', shellDark: '#0a070d', shellLight: '#43364f', trim: '#ff2d86',
    field: '#231a2b', fieldAlt: '#1a1320', accent: '#e8ff3a', paper: '#fff',
    bulb: '#ff7ab5', bulb2: '#2ae6c8',
  },
};

export const INK = '#2a0d10';
/** 特粗的招牌字：只有三台的名字、數字和 V（public/fonts/pachinko.woff2 裡也只留了這些） */
export const FONT = "'Pachinko', 'Noto Sans TC', 'PingFang TC', sans-serif";
/** 其他的字都用這套：筆畫鬆一點，縮小也不會黏成一團（public/fonts/pachinko-small.woff2） */
export const SMALL = "'Pachinko Small', 'Noto Sans TC', 'PingFang TC', sans-serif";
/** X 光片 */
export const FILM = { bg: '#04161b', mid: '#0a2c34', line: '#a9e4ea', bright: '#eafdff', dim: '#3f7d86', hot: '#ffc61a', no: '#ff5a43' };
