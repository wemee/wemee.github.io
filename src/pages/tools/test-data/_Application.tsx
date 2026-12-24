/** 測試假資料申請表：左邊一個人，右邊整批。資料都在瀏覽器裡產生，什麼都不存。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Intake, copy, createIntake, say } from '@/components/tools/shared';
import { createRng } from '@/lib/kit/rng';
import { debug } from '@/lib/kit/debug';
import { reducedMotion } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { BRAND_IDS, CARD_BRANDS, cardLabel, generateCard, groupStarts } from '@/lib/testdata/creditCard';
import { type Kind, changeOf, explain, holeKey, holes, noteHole, replaceAt, sniff, waysToChange, whyNot } from '@/lib/testdata/explain';
import { type Person, generatePerson, rocDate } from '@/lib/testdata/people';
import { generateTaxId, isValidTaxId } from '@/lib/testdata/taxId';
import { REGION_LETTERS, REGION_NAMES, generateTwId } from '@/lib/testdata/twId';
import { SCAN_MS, drawDirt, drawDropout, fit, prepareScan } from './_copier';
import Digits from './_Digits';
import * as noises from './_sounds';
import Stub from './_Stub';
import { NO_WISHES, type Wishes, optionsOf } from './_wishes';

const LABEL: Record<Kind, string> = { id: '身分證字號', card: '信用卡號', tax: '公司統編' };
const KINDS: Kind[] = ['id', 'card', 'tax'];
const BLANKS: Record<Kind, number> = { id: 10, card: 16, tax: 8 };

const rng = createRng();
type Numbers = Record<Kind, string>;
const numbersOf = (p: Person): Numbers => ({ id: p.id, card: p.card.number, tax: p.tax });
const NOTHING: Numbers = { id: '', card: '', tax: '' };
const NONE_FOUND: Record<Kind, readonly string[]> = { id: [], card: [], tax: [] };

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

export default function Application() {
  const [person, setPerson] = useState<Person | null>(null);
  /** 印出來的樣子 */
  const [original, setOriginal] = useState<Numbers>(NOTHING);
  /** 改過之後的樣子 */
  const [now, setNow] = useState<Numbers>(NOTHING);
  /** 哪幾列是別人帶來驗的，不是這裡產生的 */
  const [pasted, setPasted] = useState<Kind[]>([]);
  const [copies, setCopies] = useState(0);
  /** 攤開直式的有哪幾列 */
  const [open, setOpen] = useState<Kind[]>(['card']);
  const [answers, setAnswers] = useState<Kind[]>([]);
  const [found, setFound] = useState(NONE_FOUND);
  const [stamps, setStamps] = useState<Record<string, number>>({});
  const [ghost, setGhost] = useState<{ at: number; number: string } | null>(null);
  const [wishes, setWishes] = useState<Wishes>(NO_WISHES);
  /** 「驗號碼」那一格裡的字，和看不懂時要說的話 */
  const [draft, setDraft] = useState('');
  const [trouble, setTrouble] = useState('');
  /** 剛驗好的那一列，捲過去並且用燈掃一下 */
  const [landed, setLanded] = useState<{ kind: Kind; times: number } | null>(null);
  const [muted, setMuted] = useState(false);

  const sheet = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const ask = useRef<HTMLInputElement>(null);
  /** 上一次是用 Tab 走過來的，還是用滑鼠、手指點的 */
  const tabbed = useRef(false);
  /** 剛按過複製、焦點還在上面的那顆 */
  const justCopied = useRef<Element | null>(null);
  const lightUp = useRef<(() => void) | null>(null);

  /* ---- 下一位 ---- */
  const next = useCallback(() => {
    if (!reducedMotion() && sheet.current) lightUp.current = prepareScan(sheet.current);
    const fresh = generatePerson(rng, optionsOf(wishes));
    setPerson(fresh);
    setOriginal(numbersOf(fresh));
    setNow(numbersOf(fresh));
    setPasted([]);
    setFound(NONE_FOUND);
    setStamps({});
    setAnswers([]);
    setTrouble('');
    setLanded(null);
    setGhost(null);
    justCopied.current = null;
    setCopies((n) => n + 1);
    noises.scan(SCAN_MS / 1000);
  }, [wishes]);

  // 新的內容畫好了，燈才開始走
  useEffect(() => {
    lightUp.current?.();
    lightUp.current = null;
  }, [copies]);

  // 伺服器輸出的是空白表格，資料一律在瀏覽器裡印，兩邊才不會對不起來
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    next();
  }, [next]);

  /* ---- 紙有多髒 ---- */
  useEffect(() => {
    const paint = () => {
      const narrow = innerWidth < 900;
      if (under.current) fit(under.current, (g, w, h) => drawDirt(g, w, h, copies, narrow));
      if (over.current) fit(over.current, (g, w, h) => drawDropout(g, w, h, copies));
    };
    paint();
    const watch = new ResizeObserver(paint);
    if (under.current) watch.observe(under.current);
    return () => watch.disconnect();
  }, [copies]);

  /* ---- 只換一格的內容（勾了條件） ---- */
  const wish = (patch: Partial<Wishes>, kind: Kind) => {
    const merged = { ...wishes, ...patch };
    setWishes(merged);
    if (!person) return;
    const options = optionsOf(merged);
    const card = kind === 'card' ? generateCard(rng, options.brands) : person.card;
    const number = kind === 'id' ? generateTwId(rng, options) : kind === 'tax' ? generateTaxId(rng, options.taxRule) : card.number;
    setPerson({ ...person, card });
    put(kind, number);
    noises.pencil();
  };

  /** 換上一組全新的號碼 */
  const put = (kind: Kind, number: string) => {
    setOriginal((o) => ({ ...o, [kind]: number }));
    setNow((n) => ({ ...n, [kind]: number }));
    setFound((f) => ({ ...f, [kind]: [] }));
    setStamps((s) => ({ ...s, [kind]: 0, exp: 0, cvv: 0 }));
    setPasted((p) => p.filter((k) => k !== kind));
    setAnswers((a) => a.filter((k) => k !== kind));
  };

  /** 只收起下面的，上面的留著：上面一收，正在點的這一列就從手指底下跑掉了 */
  const unfold = (kind: Kind) => {
    if (open.at(-1) === kind) return;
    const above = (k: Kind) => KINDS.indexOf(k) < KINDS.indexOf(kind);
    setOpen([...open.filter(above), kind]);
    setAnswers(answers.filter(above));
  };

  /* ---- 改一碼 ---- */
  const edit = (kind: Kind, number: string) => {
    if (number === now[kind]) return;
    const before = explain(kind, now[kind]);
    const after = explain(kind, number);
    setNow((n) => ({ ...n, [kind]: number }));
    setStamps((s) => ({ ...s, [kind]: 0 }));
    noises.pencil();
    const change = changeOf(original[kind], number);
    if (!after.pass) {
      if (before.pass) noises.redPen();
      say(after.broken ?? `抓到了，檢查碼不對`);
    } else if (!explain(kind, original[kind]).pass) {
      say('檢查碼對了');
    } else if (change.type === 'one') {
      const all = holes(kind, original[kind]).length;
      const list = noteHole(kind, original[kind], number, found[kind]);
      setFound((f) => ({ ...f, [kind]: list }));
      if (list.length === all && list.length > found[kind].length) noises.allFound();
      else noises.slipped();
      say(`沒抓到。騙得過的改法找到 ${list.length} 種，一共 ${all} 種`);
    } else if (change.type === 'swap') noises.slipped();
    else say('檢查碼對了');
  };

  /* ---- 複製，蓋章 ---- */
  const take = async (field: string, text: string) => {
    if (!text) return;
    justCopied.current = document.activeElement;
    const ok = await copy(text);
    if (!ok) return say('複製不了，請手動選取');
    noises.stamp();
    setStamps((s) => ({ ...s, [field]: (s[field] ?? 0) + 1 }));
    say('已複製');
  };

  /* ---- 拿一組來驗：⌘V、拖進來、洞洞板、按「貼上」、自己打，都走這裡 ---- */
  const byHand = (why: string) => {
    setTrouble(why);
    ask.current?.focus();
    ask.current?.scrollIntoView({ block: 'center' });
  };
  const receive = useRef<(text: string) => void>(() => {});
  receive.current = (text) => {
    const hit = sniff(text);
    if (!hit) {
      setDraft(text.trim().slice(0, 40));
      return byHand(whyNot(text));
    }
    setDraft('');
    setTrouble('');
    put(hit.kind, hit.number);
    setPasted((p) => [...p, hit.kind]);
    unfold(hit.kind);
    setLanded((l) => ({ kind: hit.kind, times: (l?.times ?? 0) + 1 }));
    // 手機的鍵盤要收起來，不然答案在鍵盤後面
    if (matchMedia('(hover: none)').matches) ask.current?.blur();
    const pass = explain(hit.kind, hit.number).pass;
    if (!pass) noises.redPen();
    say(`${LABEL[hit.kind]}，檢查碼${pass ? '是對的' : '不對'}`);
  };
  const pasteIn = async () => {
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      return byHand('這個瀏覽器不讓我自己讀剪貼簿。長按這一格貼上，或直接打。');
    }
    receive.current(text);
  };
  // 答案不一定在看得到的地方：手機上那一列在好幾個螢幕上面
  useEffect(() => {
    if (landed) sheet.current?.querySelector(`[data-kind="${landed.kind}"].row`)?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [landed]);
  useEffect(() => {
    let intake: Intake | null = createIntake({ tool: 'test-data', onText: (text) => receive.current(text) });
    return () => {
      intake?.destroy();
      intake = null;
    };
  }, []);

  /* ---- 沒人動的時候自己示範一次被抓到 ---- */
  const touched = useRef(false);
  useEffect(() => {
    const stop = () => {
      touched.current = true;
      setGhost(null);
    };
    const events = ['pointerdown', 'keydown', 'paste'] as const;
    events.forEach((type) => addEventListener(type, stop, { capture: true }));
    return () => events.forEach((type) => removeEventListener(type, stop, { capture: true }));
  }, []);
  useEffect(() => {
    if (!person || touched.current) return;
    const spots = [9, 5, 13];
    const timers: number[] = [];
    spots.forEach((at, round) => {
      const start = 1900 + round * 6200;
      timers.push(
        window.setTimeout(() => {
          if (touched.current || document.hidden || pastedNow.current) return;
          const number = person.card.number;
          const spot = Math.min(at, number.length - 2);
          setGhost({ at: spot, number: replaceAt(number, spot, String((Number(number[spot]) + 3) % 10)) });
        }, start),
        window.setTimeout(() => setGhost(null), start + 3400),
      );
    });
    return () => timers.forEach(clearTimeout);
  }, [person]);
  const pastedNow = useRef(false);
  pastedNow.current = pasted.length > 0;

  /* ---- 鍵盤、聲音、驗收用 ---- */
  const nextRef = useRef(next);
  nextRef.current = next;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        tabbed.current = true;
        justCopied.current = null;
      }
      if (e.key !== 'Enter' || e.isComposing || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const at = e.target as HTMLElement;
      // 點過空白處，焦點會在 body 或外殼的 main 上。捲到下面看說明的時候就不要換
      const nowhere = (at === document.body || at.id === 'main') && sheet.current!.getBoundingClientRect().bottom > 0;
      if (!nowhere && !at.closest('.tool-stage')) return;
      if (at.matches('select, input:not([type="checkbox"], [type="radio"])')) return;
      // 用 Tab 走到按鈕上的人，Enter 是要按那顆按鈕；剛複製完的那顆再按一次才是換人
      if (tabbed.current && at.closest('button') && at !== justCopied.current) return;
      e.preventDefault();
      nextRef.current();
    };
    const point = () => (tabbed.current = false);
    document.addEventListener('pointerdown', point, true);
    document.addEventListener('keydown', key);
    setMuted(sound.muted);
    const off = sound.onChange(() => setMuted(sound.muted));
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', point, true);
      off();
    };
  }, []);
  useEffect(() => {
    debug({ next, put, edit, person, now, original, found, holes: (kind: Kind) => holes(kind, original[kind]) });
  });

  const shown = (kind: Kind) => (kind === 'card' && ghost ? ghost.number : now[kind]);

  const digits = (kind: Kind) => {
    const number = shown(kind);
    const working = number ? explain(kind, number) : null;
    const isOpen = open.includes(kind);
    return (
      <Digits
        kind={kind}
        label={LABEL[kind]}
        number={number}
        blanks={BLANKS[kind]}
        original={original[kind]}
        working={working}
        starts={kind === 'card' ? groupStarts(number || '4'.repeat(16)) : kind === 'id' ? [1] : []}
        open={isOpen}
        answers={answers.includes(kind) ? holes(kind, original[kind]).map((h) => ({ ...h, known: found[kind].includes(holeKey(h)) })) : null}
        ghost={kind === 'card' ? (ghost?.at ?? null) : null}
        wrong={!!working && !working.pass}
        onChange={(n) => edit(kind, n)}
        onOpen={() => unfold(kind)}
        onCopy={() => void take(kind, now[kind])}
      />
    );
  };

  const verdict = (kind: Kind) =>
    open.includes(kind) && (
      <Verdict
        kind={kind}
        number={shown(kind)}
        original={original[kind]}
        demo={kind === 'card' && !!ghost}
        pasted={pasted.includes(kind)}
        found={found[kind].length}
        answers={answers.includes(kind)}
        onAnswers={() => setAnswers(toggle(answers, kind))}
        onPut={(n) => edit(kind, n)}
        onRestore={() => {
          setNow((n) => ({ ...n, [kind]: original[kind] }));
          noises.pencil();
        }}
      />
    );

  const row = (kind: Kind, extra: React.ReactNode, aside?: React.ReactNode) => {
    const wrong = !!now[kind] && !explain(kind, now[kind]).pass;
    return (
      <div className="row row-number" data-kind={kind} data-open={open.includes(kind) || undefined}>
        <span className="label">
          {LABEL[kind]}
          {aside}
        </span>
        {digits(kind)}
        {open.includes(kind) && (
          <span className="legend" aria-hidden="true">
            <i>乘</i>
            <i>得</i>
            {answers.includes(kind) && <i>騙得過</i>}
          </span>
        )}
        {extra && <div className="wishes">{extra}</div>}
        <CopyCell name={LABEL[kind]} stamps={stamps[kind]} wrong={wrong} onClick={() => take(kind, now[kind])} />
        {verdict(kind)}
        {landed?.kind === kind && <i key={landed.times} className="sweep" aria-hidden="true" />}
      </div>
    );
  };

  const region = now.id ? REGION_NAMES[now.id[0]] : '';
  const blank = '\u00a0';

  return (
    <div className="desk">
      <canvas ref={under} className="dirt" aria-hidden="true" />
      <div className="form">
        <div className="sheet" ref={sheet}>
          <header className="head">
            <p className="title">
              測試用假資料<span>申請表</span>
            </p>
            <i className="seal" aria-hidden="true">
              假的
            </i>
            <p className="warning">全是亂數湊的，只保證過得了檢查碼。不能付款，也別拿去冒充誰。</p>
          </header>

          <div className="row row-text">
            <Text label="姓名" text={person?.name} stamps={stamps.name} onCopy={(t) => take('name', t)} big />
            <Text label="生日" text={person?.birthday} stamps={stamps.birthday} onCopy={(t) => take('birthday', t)} />
            <Text label="民國" text={person && rocDate(person.birthday)} stamps={stamps.roc} onCopy={(t) => take('roc', t)} />
          </div>

          {row(
            'id',
            <>
              <Tick label="男" on={wishes.sexes.includes('male')} set={() => wish({ sexes: toggle(wishes.sexes, 'male') }, 'id')} />
              <Tick label="女" on={wishes.sexes.includes('female')} set={() => wish({ sexes: toggle(wishes.sexes, 'female') }, 'id')} />
              <Tick label="居留證" on={wishes.resident} set={() => wish({ resident: !wishes.resident }, 'id')} />
            </>,
            // 沒指定的時候，選單上寫的就是現在這個人的縣市；點它可以指定
            <select className="pick" aria-label="登記的縣市" value={wishes.region} onChange={(e) => {
              wish({ region: e.target.value }, 'id');
              if (!tabbed.current) e.target.blur(); // 選完就放手，Enter 才會是換下一位
            }}>
              <option value="">{wishes.region ? '縣市都可以' : region || '縣市'}</option>
              {REGION_LETTERS.map((letter) => (
                <option key={letter} value={letter}>
                  {letter} {REGION_NAMES[letter]}
                </option>
              ))}
            </select>,
          )}

          {row('card', null, <em>{now.card ? cardLabel(now.card) : blank}</em>)}

          <div className="row row-text row-card">
            <div className="wishes brands">
              {BRAND_IDS.map((id) => (
                <Tick key={id} label={CARD_BRANDS[id].label} on={wishes.brands.includes(id)} set={() => wish({ brands: toggle(wishes.brands, id) }, 'card')} />
              ))}
            </div>
            <Text label="有效期限" text={person?.card.exp} stamps={stamps.exp} onCopy={(t) => take('exp', t)} />
            <Text label="安全碼" text={person?.card.cvv} stamps={stamps.cvv} onCopy={(t) => take('cvv', t)} />
          </div>

          {row(
            'tax',
            <>
              <Tick label="舊規則也過" on={wishes.taxRules.includes('old')} set={() => wish({ taxRules: wishes.taxRules.includes('old') ? [] : ['old'] }, 'tax')} />
              <Tick label="只有新規則過" on={wishes.taxRules.includes('new')} set={() => wish({ taxRules: wishes.taxRules.includes('new') ? [] : ['new'] }, 'tax')} />
            </>,
            <em>{now.tax ? (isValidTaxId(now.tax, 10) ? '新舊規則都過' : isValidTaxId(now.tax) ? '只有新規則過' : '都不過') : blank}</em>,
          )}

          <div className="row row-text">
            <Text label="Email" text={person?.email} stamps={stamps.email} onCopy={(t) => take('email', t)} />
          </div>

          <form
            className="row ask"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) receive.current(draft);
            }}
          >
            <label className="label" htmlFor="ask">
              驗號碼
              <em>手上有一組？</em>
            </label>
            <input
              ref={ask}
              id="ask"
              value={draft}
              placeholder="貼上身分證、統編或卡號"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              aria-describedby="ask-trouble"
              onChange={(e) => {
                setDraft(e.target.value);
                setTrouble('');
              }}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text/plain');
                if (!sniff(text)) return; // 可能只貼了一段，照平常那樣貼進去
                e.preventDefault();
                receive.current(text);
              }}
            />
            {draft.trim() ? (
              <button className="copy">驗</button>
            ) : (
              <button type="button" className="copy" onClick={pasteIn}>
                貼上
              </button>
            )}
          </form>
          <p className="trouble" id="ask-trouble" role="alert">
            {trouble}
          </p>

          <footer className="foot">
            <span className="count">
              假表 001 號，第 <b>{copies || 1}</b> 次影印
            </span>
            <Tick
              label="出聲"
              on={!muted}
              set={() => {
                sound.muted = !sound.muted;
                noises.stamp();
              }}
            />
          </footer>
        </div>

        <div className="call">
          <span className="keys">按 Enter 換下一位</span>
          <button type="button" className="ask-here" onClick={pasteIn}>
            貼號碼來驗
          </button>
          <button type="button" className="next" onClick={next}>
            下一位
          </button>
        </div>
      </div>

      <Stub wishes={wishes} onAnyone={() => setWishes(NO_WISHES)} />
      <canvas ref={over} className="dropout" aria-hidden="true" />
    </div>
  );
}

/* ---- 零件 ---- */

function Tick({ label, on, set }: { label: string; on: boolean; set(): void }) {
  return (
    <label className="tick">
      <input type="checkbox" checked={on} onChange={set} />
      <span>{label}</span>
    </label>
  );
}

/** 蓋章。每蓋一次歪的角度都不一樣 */
function Stamp({ times }: { times?: number }) {
  if (!times) return null;
  return (
    <i key={times} className="stamp" style={{ '--tilt': `${[-9, 5, -4, 11, -13][times % 5]}deg` } as React.CSSProperties}>
      已複製
    </i>
  );
}

/** 「複製」兩個字；蓋過章之後，章就蓋在這兩個字的位置上，不碰旁邊的內容 */
function Do({ stamps }: { stamps?: number }) {
  return (
    <span className="do" data-stamped={!!stamps || undefined} aria-hidden="true">
      <span>複製</span>
      <Stamp times={stamps} />
    </span>
  );
}

function CopyCell({ name, stamps, wrong, onClick }: { name: string; stamps?: number; wrong?: boolean; onClick(): void }) {
  return (
    <button type="button" className="copy" onClick={onClick} aria-label={`複製${name}${wrong ? '（檢查碼是錯的）' : ''}`}>
      <Do stamps={stamps} />
    </button>
  );
}

function Text({ label, text, stamps, onCopy, big }: { label: string; text?: string | null; stamps?: number; onCopy(text: string): void; big?: boolean }) {
  return (
    <button type="button" className="text" data-big={big || undefined} onClick={() => text && onCopy(text)} aria-label={text ? `複製${label}：${text}` : label}>
      <span className="label">{label}</span>
      <span className="value">{text ?? '\u00a0'}</span>
      <Do stamps={stamps} />
    </button>
  );
}

interface VerdictProps {
  kind: Kind;
  number: string;
  original: string;
  demo: boolean;
  pasted: boolean;
  found: number;
  answers: boolean;
  onAnswers(): void;
  onPut(number: string): void;
  onRestore(): void;
}

function Verdict({ kind, number, original, demo, pasted, found, answers, onAnswers, onPut, onRestore }: VerdictProps) {
  const total = useMemo(() => (original ? holes(kind, original).length : 0), [kind, original]);
  if (!number) return <div className="verdict" />;
  const w = explain(kind, number);
  const change = changeOf(original, number);
  const sum = w.sums.find((s) => s % w.divisor === 0) ?? w.sums[0];
  const originalPass = change.type === 'none' ? w.pass : explain(kind, original).pass;
  const slipped = w.pass && originalPass && (change.type === 'one' || change.type === 'swap');
  const lastAt = number.length - 1;
  const ways = waysToChange(kind, original);

  let title: string;
  let note: string;
  if (w.broken) {
    title = '這個不用算。';
    note = `${w.broken}：國民的男、女，和居留證的男、女。`;
  } else if (!w.pass) {
    title = `多出 ${sum % w.divisor}，抓到了。`;
    note = `要剛好是 ${w.divisor} 的倍數。最後一碼得是 ${w.fixes.join(' 或 ')} 才對。`;
  } else if (slipped && change.type === 'one') {
    title = found === total ? '全部騙過！' : '沒抓到！';
    const what = kind === 'id' && !change.at ? `${change.from} 改成 ${change.to}，${REGION_NAMES[change.from]}變${REGION_NAMES[change.to]}` : `第 ${change.at + 1} 碼 ${change.from} 改成 ${change.to}`;
    note = found === total ? `${total} 種騙得過的改法，一個都沒漏。它只防手滑，不防你。` : `${what}，還是 ${w.divisor} 的倍數。還有 ${total - found} 種。`;
  } else if (slipped && change.type === 'swap') {
    title = '沒抓到！';
    note = `第 ${change.at + 1}、${change.at + 2} 碼對調了，加起來一樣是 ${w.divisor} 的倍數。`;
  } else if (change.type !== 'none') {
    title = `是 ${w.divisor} 的倍數，過。`;
    note = originalPass ? '改過好幾碼了，現在是另外一組會過的號碼。' : '這樣就對得上了。';
  } else {
    title = `是 ${w.divisor} 的倍數，過。`;
    if (kind === 'card') {
      const pair = /09|90/.exec(number)?.[0];
      note = pair
        ? `改一碼，它每次都抓得到。但是把 ${pair} 拖成 ${pair[1]}${pair[0]}，它看不出來。`
        : '點一格改掉它，或拖一格跟隔壁對調。改一碼，它每次都抓得到。';
    }
    else if (found === total) note = `${total} 種騙得過的改法，全被你找到了。`;
    else note = `改一碼有 ${ways} 種改法，其中 ${total} 種騙得過它。找得到嗎？`;
  }
  if (pasted && change.type === 'none') {
    if (w.pass) {
      title = `是 ${w.divisor} 的倍數，對的。`;
      note = '這只代表沒打錯，不代表真的有這個號碼。';
    } else if (!w.broken) {
      title = `多出 ${sum % w.divisor}，不對。`;
      // 銀聯不保證照 Luhn，Braintree 的 card-validator 預設就不驗它；綠界的測試卡號也過不了
      if (kind === 'card' && cardLabel(number) === '銀聯') note = '不過銀聯有些卡本來就不照這套算，不能只憑這個說它錯。';
      else note = `多半是哪一碼打錯了，照前面的算，最後一碼得是 ${w.fixes.join(' 或 ')}。${kind === 'card' ? '有些金流的測試卡號則是本來就過不了。' : ''}`;
    }
  }
  if (answers && change.type === 'none' && found < total) note = `每一格底下寫的，是改成它也不會被抓到的字。${found ? '黃底的你還沒找到。' : ''}`;
  if (demo) note = '隨便改一碼，最後那碼就對不上了。換你。';

  return (
    <div className="verdict" data-state={w.pass ? (slipped ? 'slipped' : 'pass') : 'caught'}>
      <p className="sum">
        <span>加起來</span>
        <b key={sum}>{sum}</b>
      </p>
      <p className="says">
        <strong>{title}</strong>
        <span>{note}</span>
        {total > 0 && originalPass && !w.broken && (
          <span className="tally" role="img" aria-label={`騙得過的改法找到 ${found} 種，一共 ${total} 種`}>
            {Array.from({ length: total }, (_, i) => (
              <i key={i} data-on={i < found || undefined} />
            ))}
          </span>
        )}
      </p>
      <p className="acts">
        {!w.pass && !demo && w.fixes.length > 0 && (
          <button type="button" onClick={() => onPut(number.slice(0, lastAt) + w.fixes[0])}>
            補正成 {w.fixes[0]}
          </button>
        )}
        {change.type !== 'none' && !demo && (
          <button type="button" onClick={onRestore}>
            改回來
          </button>
        )}
        {change.type === 'none' && total > 0 && w.pass && (
          <button type="button" aria-pressed={answers} onClick={onAnswers}>
            {answers ? '收起答案' : '看答案'}
          </button>
        )}
      </p>
    </div>
  );
}
