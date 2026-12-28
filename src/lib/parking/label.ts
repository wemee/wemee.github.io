/** 備註：一行普通的字，「B2 C17」「綠區 3-14」「全聯對面」 */

/** 舊版備註欄的上限，沿用 */
export const LABEL_MAX = 60;

export const cleanLabel = (raw: string) => raw.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX);
