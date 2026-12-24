/** 地上那行字，存的永遠是一行普通的字，跟舊版一樣：「B2 C17」「綠區 3-14」「全聯對面」 */

/** 舊版備註欄的上限，沿用 */
export const LABEL_MAX = 60;

export const cleanLabel = (raw: string) => raw.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX);

/** 開頭的樓層，排字時讓它自己一行 */
export const floorOf = (label: string) => /^(?:RF|B\d{1,2}F?|\d{1,2}F)(?=\s)/i.exec(label)?.[0] ?? '';
