/**
 * 誰掛在牆上哪裡。單位是洞距，桌機的板子 32 格寬。
 * (x, y) 是掛鉤插的那個洞，一定是整數；label 是標籤的上緣，一定是「幾格半」——
 * 標籤是白的、會蓋住洞，落在兩排洞的正中間才不會把洞切成半顆。
 *
 * 陣列順序就是手機兩欄的順序，也是 Tab 的順序：桌機上排、下排，由左到右。
 * 收檔案的四支在上排、離標題近，拖東西進來時一眼看得到。
 */
export const SPOTS: { id: string; x: number; y: number; label: number }[] = [
  { id: 'notepad', x: 9, y: 1, label: 6.5 },
  { id: 'image-lab', x: 14, y: 1, label: 6.5 },
  { id: 'qrcode', x: 19, y: 2, label: 7.5 },
  { id: 'id-photo', x: 24, y: 1, label: 6.5 },
  { id: 'pole', x: 29, y: 1, label: 6.5 },
  { id: 'todo', x: 9, y: 10, label: 15.5 },
  { id: 'parking', x: 14, y: 10, label: 15.5 },
  { id: 'digit-recognition', x: 19, y: 11, label: 15.5 },
  { id: 'test-data', x: 24, y: 11, label: 15.5 },
  { id: 'pikmin-t3', x: 29, y: 10, label: 15.5 },
];

/** 說明只在標點後面換行，不要把「直接貼」拆開 */
export const CLAUSES = /(?<=[，、。？！])/;
