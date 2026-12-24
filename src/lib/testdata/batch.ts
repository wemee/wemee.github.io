/** 整批的：產生、故意弄壞幾筆、寫成 CSV／JSON／SQL。 */
import type { Rng } from '@/lib/kit/rng';
import { type Kind, isValid, replaceAt } from './explain';
import { type Person, type PersonOptions, generatePerson } from './people';

export type Format = 'csv' | 'json' | 'sql';
export const MAX_ROWS = 10_000;

export const FIELDS = [
  { id: 'name', label: '姓名', columns: ['name'] },
  { id: 'birthday', label: '生日', columns: ['birthday'] },
  { id: 'id', label: '身分證', columns: ['national_id'] },
  { id: 'email', label: 'Email', columns: ['email'] },
  { id: 'tax', label: '統編', columns: ['tax_id'] },
  { id: 'card', label: '信用卡', columns: ['card_brand', 'card_number', 'card_exp', 'card_cvv'] },
] as const;
export type FieldId = (typeof FIELDS)[number]['id'];

export interface BatchOptions extends PersonOptions {
  count: number;
  /** 0～100，幾 % 的人有一個號碼是錯的 */
  wrong?: number;
}

export interface Row extends Person {
  /** 哪一個號碼是錯的，都對就是 null */
  bad: Kind | null;
}

const COLUMN_OF: Record<Kind, string> = { id: 'national_id', tax: 'tax_id', card: 'card_number' };

/** 改掉一碼，改到檢查碼抓得到為止（身分證和統編不是每一種改法都抓得到） */
export function spoil(rng: Rng, kind: Kind, number: string): string {
  for (;;) {
    const at = rng.int(kind === 'id' ? 1 : 0, number.length - 1);
    const changed = replaceAt(number, at, String(rng.int(0, 9)));
    if (!isValid(kind, changed)) return changed;
  }
}

export function generateBatch(rng: Rng, { count, wrong = 0, ...options }: BatchOptions, fields: readonly FieldId[]): Row[] {
  const spoilable = (['id', 'tax', 'card'] as const).filter((kind) => fields.includes(kind));
  const total = Math.min(Math.max(Math.round(count) || 0, 0), MAX_ROWS);
  // 先決定哪幾筆要壞，說 10% 就剛好 10%
  const broken = new Set(rng.shuffle(Array.from({ length: total }, (_, i) => i)).slice(0, spoilable.length ? Math.round((total * wrong) / 100) : 0));
  // 資料表常常有唯一鍵，重複的重抽
  const seen = new Set<string>();
  const fresh = (person: Person) => {
    const keys = [person.email, person.id, person.tax, person.card.number];
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  };

  return Array.from({ length: total }, (_, i) => {
    let person = generatePerson(rng, options);
    while (!fresh(person)) person = generatePerson(rng, options);
    if (!broken.has(i)) return { ...person, bad: null };
    const bad = rng.pick(spoilable);
    if (bad === 'card') person.card.number = spoil(rng, bad, person.card.number);
    else person[bad] = spoil(rng, bad, person[bad]);
    return { ...person, bad };
  });
}

/** 一筆資料攤成欄位名 → 值，全部是字串：號碼當數字存會掉開頭的 0，16 碼還會失真 */
function record(row: Row, fields: readonly FieldId[], answers: boolean): Record<string, string> {
  const all: Record<string, string> = {
    name: row.name,
    birthday: row.birthday,
    national_id: row.id,
    email: row.email,
    tax_id: row.tax,
    card_brand: row.card.brand,
    card_number: row.card.number,
    card_exp: row.card.exp,
    card_cvv: row.card.cvv,
  };
  const wanted = FIELDS.filter((f) => fields.includes(f.id)).flatMap((f) => f.columns);
  const out = Object.fromEntries(wanted.map((column) => [column, all[column]]));
  if (answers) out.expect = row.bad ? `reject ${COLUMN_OF[row.bad]}` : 'accept';
  return out;
}

const csvCell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
const sqlText = (text: string) => `'${text.replaceAll("'", "''")}'`;

export interface FileOptions {
  format: Format;
  fields: readonly FieldId[];
  /** 附上「這筆該不該過」的答案欄 */
  answers?: boolean;
  /** 複製到剪貼簿的不要 BOM */
  bom?: boolean;
}

export function serialize(rows: readonly Row[], { format, fields, answers = false, bom = false }: FileOptions): string {
  const records = rows.map((row) => record(row, fields, answers));
  if (format === 'json') return `[\n${records.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n]\n`;
  const columns = Object.keys(records[0] ?? {});
  if (format === 'csv') {
    const lines = [columns, ...records.map((r) => columns.map((c) => r[c]))].map((cells) => cells.map(csvCell).join(','));
    // 沒有 BOM，Excel 會把中文讀成亂碼
    return `${bom ? '\uFEFF' : ''}${lines.join('\r\n')}\r\n`;
  }
  const head = `INSERT INTO test_people (${columns.join(', ')}) VALUES\n`;
  const chunks: string[] = [];
  // SQL Server 一句 INSERT 最多 1000 筆
  for (let i = 0; i < records.length; i += 500) {
    chunks.push(`${head}${records.slice(i, i + 500).map((r) => `  (${columns.map((c) => sqlText(r[c])).join(', ')})`).join(',\n')};\n`);
  }
  return `-- 還沒有表的話，先跑這一行：\n-- CREATE TABLE test_people (${columns.map((c) => `${c} VARCHAR(64)`).join(', ')});\n${chunks.join('')}`;
}
