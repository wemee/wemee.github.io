/** 右邊沿虛線撕下來的領據：一次領一整批 */
import { useEffect, useMemo, useState } from 'react';
import { copy, download, formatBytes, say } from '@/components/tools/shared';
import { createRng } from '@/lib/kit/rng';
import { FIELDS, type FieldId, type Format, MAX_ROWS, generateBatch, serialize } from '@/lib/testdata/batch';
import { stamp, tear } from './_sounds';
import { type Wishes, optionsOf, wordsOf } from './_wishes';

const FORMATS: Format[] = ['csv', 'json', 'sql'];
const MIME: Record<Format, string> = { csv: 'text/csv', json: 'application/json', sql: 'text/plain' };
const rng = createRng();

export default function Stub({ wishes, onAnyone }: { wishes: Wishes; onAnyone(): void }) {
  const [count, setCount] = useState('100');
  const [wrong, setWrong] = useState('0');
  const [format, setFormat] = useState<Format>('csv');
  const [nasty, setNasty] = useState(false);
  const [fields, setFields] = useState<FieldId[]>(FIELDS.map((f) => f.id));
  const [last, setLast] = useState<{ how: string; size: string; times: number } | null>(null);

  const n = Math.min(Math.max(Math.round(Number(count)) || 0, 0), MAX_ROWS);
  const bad = Math.min(Math.max(Math.round(Number(wrong)) || 0, 0), 100);
  const badRows = fields.some((f) => f === 'id' || f === 'tax' || f === 'card') ? Math.round((n * bad) / 100) : 0;
  const make = (rows: number) => generateBatch(rng, { count: rows, wrong: bad, nasty, ...optionsOf(wishes) }, fields);
  const write = (rows: number, bom = false) => serialize(make(rows), { format, fields, answers: badRows > 0, bom });

  // 先給看幾筆長什麼樣子。等進了瀏覽器才產生，不然和伺服器輸出的亂數對不起來
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const sample = useMemo(
    () => (mounted && fields.length ? write(9) : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mounted, format, fields, nasty, wishes, badRows > 0],
  );

  const only = wordsOf(wishes, fields).join('、');
  const ready = n > 0 && fields.length > 0;
  const done = (how: string, text: string) => setLast((l) => ({ how, size: formatBytes(new Blob([text]).size), times: (l?.times ?? 0) + 1 }));

  const save = () => {
    const text = write(n, format === 'csv');
    download(new Blob([text], { type: `${MIME[format]};charset=utf-8` }), `fake-people-${n}.${format}`);
    tear();
    done('已領走', text);
    say(`${n} 筆已下載`);
  };
  const copyAll = async () => {
    const text = write(n);
    if (!(await copy(text))) return say('複製不了，改用下載');
    stamp();
    done('已複製', text);
    say(`${n} 筆已複製`);
  };

  return (
    <section className="stub" aria-label="整批領取">
      <div className="slip" key={last?.times ?? 0} data-fresh={!!last || undefined}>
        <h2>整批領據</h2>
        <p className="receipt">
          茲領到假人
          <input inputMode="numeric" aria-label="幾個人" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 5))} onBlur={() => setCount(String(n))} />
          名，
          <br />
          其中
          <input inputMode="numeric" className="short" aria-label="百分之幾故意寫錯" value={wrong} onChange={(e) => setWrong(e.target.value.replace(/\D/g, '').slice(0, 3))} onBlur={() => setWrong(String(bad))} />
          % 故意寫錯。
        </p>
        {only && (
          <p className="only">
            <span key={only}>只要：{only}。</span>
            <button type="button" onClick={onAnyone}>
              不限
            </button>
          </p>
        )}
        {badRows > 0 && (
          <p className="aside">
            錯 {badRows} 筆，多附一欄 <code>expect</code> 當答案。
          </p>
        )}

        <fieldset className="formats">
          <legend>存成</legend>
          {FORMATS.map((f) => (
            <label key={f} className="tick">
              <input type="radio" name="format" checked={format === f} onChange={() => setFormat(f)} />
              <span>{f.toUpperCase()}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="fields">
          <legend>要哪些</legend>
          {FIELDS.map((f) => (
            <label key={f.id} className="tick">
              <input
                type="checkbox"
                checked={fields.includes(f.id)}
                onChange={() => setFields((all) => FIELDS.map((x) => x.id).filter((id) => (id === f.id ? !all.includes(id) : all.includes(id))))}
              />
              <span>{f.label}</span>
            </label>
          ))}
          <label className="tick wide">
            <input type="checkbox" checked={nasty} onChange={() => setNasty((v) => !v)} />
            <span>混進難搞的名字</span>
          </label>
        </fieldset>

        <pre className="sample" aria-label="內容預覽" tabIndex={0}>{fields.length ? sample : '至少勾一欄。'}</pre>

        <button type="button" className="save" disabled={!ready} onClick={save}>
          {n > 0 ? `領走 ${n.toLocaleString('en-US')} 筆` : '要幾筆？'}
        </button>
        <div className="under">
          <button type="button" disabled={!ready} onClick={copyAll}>
            全部複製
          </button>
          <span>{last ? `${last.how} ${last.size}` : '此據'}</span>
        </div>
      </div>
    </section>
  );
}
