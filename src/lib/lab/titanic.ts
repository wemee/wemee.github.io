/** ds 模組八堂課共用的 891 個人：seaborn 內建的 titanic，一人一列。原始資料由 notebooks/gen_ds_cells.py 產生。 */
import { ROWS } from './titanic.data';

export interface Passenger {
  /** DataFrame 的 index */
  i: number;
  alive: boolean;
  pclass: 1 | 2 | 3;
  sex: 'female' | 'male';
  /** 同行的手足與配偶、父母與子女 */
  sibsp: number;
  parch: number;
  port: 'S' | 'C' | 'Q' | null;
  /** 177 個人不詳 */
  age: number | null;
  /** 英鎊 */
  fare: number;
}

export const PEOPLE: Passenger[] = ROWS.split(';').map((row, i) => {
  const [head, fare] = row.split(',');
  const [alive, pclass, sex, sibsp, parch, port] = head;
  const age = head.slice(6);
  return {
    i,
    alive: alive === '1',
    pclass: Number(pclass) as Passenger['pclass'],
    sex: sex === 'f' ? 'female' : 'male',
    sibsp: Number(sibsp),
    parch: Number(parch),
    port: port === '-' ? null : (port as Passenger['port']),
    age: age === '?' ? null : Number(age),
    fare: Number(fare),
  };
});

/** df["age"].median()，notebook 用它補那 177 個空格 */
export const MEDIAN_AGE = 28;
export const familySize = (p: Passenger) => p.sibsp + p.parch + 1;
/** df["who"]：未滿 16 歲算小孩，年齡不詳的照性別算 */
export const who = (p: Passenger) => (p.age !== null && p.age < 16 ? 'child' : p.sex === 'female' ? 'woman' : 'man');
export const CLASSES = ['First', 'Second', 'Third'] as const;
export const TOWNS = { S: 'Southampton', C: 'Cherbourg', Q: 'Queenstown' } as const;

export const rate = (people: Passenger[]) => people.filter((p) => p.alive).length / people.length;

/** df["a"].corr(df["b"])。有一欄全都一樣時沒有答案，pandas 也是給 NaN */
export function corr(a: number[], b: number[]): number {
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const [ma, mb] = [mean(a), mean(b)];
  let ab = 0;
  let aa = 0;
  let bb = 0;
  a.forEach((x, i) => {
    ab += (x - ma) * (b[i] - mb);
    aa += (x - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  });
  return aa * bb ? ab / Math.sqrt(aa * bb) : NaN;
}

const AGES = (age: number) => (age < 1 ? '不到 1 歲' : `${Math.floor(age)} 歲`);
/** 點到一個人時的三行字 */
export function describe(p: Passenger): string[] {
  const kin = p.sibsp + p.parch;
  return [
    `${'一二三'[p.pclass - 1]}等艙，${p.sex === 'female' ? '女' : '男'}，${p.age === null ? '年齡不詳' : AGES(p.age)}`,
    `${kin ? `和 ${kin} 位家人同行` : '一個人上船'}，票價 ${p.fare.toFixed(2)} 英鎊`,
    p.alive ? '活下來了' : '沒有活下來',
  ];
}
