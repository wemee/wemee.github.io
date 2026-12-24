/** 一格一格的號碼。點一格加一，拖一格跟隔壁對調，也可以直接打字；輪到它的時候底下攤開直式。 */
import { useEffect, useRef, useState } from 'react';
import { type Kind, type Working, choicesAt, replaceAt, swapAt } from '@/lib/testdata/explain';

interface Props {
  kind: Kind;
  label: string;
  /** 空字串＝表格還沒印 */
  number: string;
  /** 沒印之前要畫幾格 */
  blanks: number;
  original: string;
  working: Working | null;
  /** 哪幾碼前面畫粗線 */
  starts: number[];
  open: boolean;
  /** 攤開答案時，每一格改成哪些字騙得過 */
  answers: { at: number; to: string; known: boolean }[] | null;
  /** 示範中的那一格 */
  ghost: number | null;
  wrong: boolean;
  onChange(next: string, at: number): void;
  onOpen(): void;
  onCopy(): void;
}

/** 第 2 碼只會是這四個，直接在裡面輪 */
const HOLDERS = '1289';

function step(kind: Kind, number: string, at: number, by: 1 | -1): string {
  const char = number[at];
  const ring = kind === 'id' && at === 1 && HOLDERS.includes(char) ? HOLDERS : choicesAt(kind, at);
  return replaceAt(number, at, ring[(ring.indexOf(char) + by + ring.length) % ring.length]);
}

export default function Digits(props: Props) {
  const { kind, label, number, blanks, original, working, starts, open, answers, ghost, wrong, onChange, onOpen, onCopy } = props;
  const box = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState(0);
  const [held, setHeld] = useState<{ at: number; dx: number } | null>(null);
  const drag = useRef<{ id: number; at: number; x: number; moved: boolean } | null>(null);
  // 拖曳一次會連續換好幾格，要拿最新的號碼
  const latest = useRef(number);
  latest.current = number;

  const cells = number ? [...number] : Array.from({ length: blanks }, () => '');
  const last = cells.length - 1;
  useEffect(() => setTab((t) => Math.min(t, last)), [last]);

  const cell = (at: number) => box.current?.querySelector<HTMLElement>(`[data-at="${at}"]`);
  const focus = (at: number) => {
    const next = Math.min(Math.max(at, 0), last);
    setTab(next);
    cell(next)?.focus();
  };
  const change = (next: string, at: number) => {
    latest.current = next;
    onChange(next, at);
  };

  const swappable = (at: number) => at >= (kind === 'id' ? 1 : 0) && at < last;

  const down = (e: React.PointerEvent, at: number) => {
    if (!number || e.button) return;
    drag.current = { id: e.pointerId, at, x: e.clientX, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    setTab(at);
    onOpen();
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const width = cell(d.at)!.offsetWidth;
    let dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 8) return;
    d.moved = true;
    const way = dx > 0 ? 1 : -1;
    const left = way > 0 ? d.at : d.at - 1;
    // 手機上一列放不下會折行，不要跨行對調
    const sameLine = cell(d.at + way)?.offsetTop === cell(d.at)?.offsetTop;
    if (Math.abs(dx) > width * 0.6 && swappable(left) && sameLine) {
      change(swapAt(latest.current, left), d.at + way);
      d.at += way;
      d.x += way * width;
      dx -= way * width;
      setTab(d.at);
    }
    setHeld({ at: d.at, dx: Math.max(-width * 0.6, Math.min(width * 0.6, dx)) });
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setHeld(null);
    if (e.type === 'pointerup' && !d.moved) change(step(kind, latest.current, d.at, 1), d.at);
  };

  const key = (e: React.KeyboardEvent, at: number) => {
    if (!number) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && !getSelection()?.toString()) {
      e.preventDefault();
      return onCopy();
    }
    if (e.metaKey || e.ctrlKey) return;
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const left = e.key === 'ArrowRight' ? at : at - 1;
      if (!swappable(left)) return;
      change(swapAt(number, left), e.key === 'ArrowRight' ? at + 1 : at - 1);
      return focus(e.key === 'ArrowRight' ? at + 1 : at - 1);
    }
    const typed = e.key.toUpperCase();
    if (choicesAt(kind, at).includes(typed)) {
      e.preventDefault();
      change(replaceAt(number, at, typed), at);
      return focus(at + 1);
    }
    const moves: Record<string, () => void> = {
      ArrowLeft: () => focus(at - 1),
      ArrowRight: () => focus(at + 1),
      Home: () => focus(0),
      End: () => focus(last),
      ArrowUp: () => change(step(kind, number, at, 1), at),
      ArrowDown: () => change(step(kind, number, at, -1), at),
      ' ': () => change(step(kind, number, at, 1), at),
      Backspace: () => change(replaceAt(number, at, original[at] ?? number[at]), at),
    };
    if (!moves[e.key]) return;
    e.preventDefault();
    moves[e.key]();
  };

  return (
    <div
      ref={box}
      className="digits"
      role="group"
      aria-label={`${label}，每一碼都可以改`}
      data-kind={kind}
      data-long={cells.length > 16 || undefined}
      data-fill={cells.length >= 16 || undefined}
      style={{ '--n': cells.length } as React.CSSProperties}
    >
      {cells.map((char, at) => {
        const choices = choicesAt(kind, at);
        const was = original[at];
        const changed = !!number && was !== undefined && was !== char;
        const shift = held?.at === at ? held.dx : 0;
        const col = open ? working?.columns[at] : undefined;
        return (
          <div key={at} className="col" data-start={(at > 0 && starts.includes(at)) || undefined}>
            <span
              className="cell"
              data-at={at}
              data-changed={changed || undefined}
              data-held={held?.at === at || undefined}
              data-ghost={ghost === at || undefined}
              role="spinbutton"
              tabIndex={number && tab === at ? 0 : -1}
              aria-label={at === last ? `第 ${at + 1} 碼，檢查碼` : `第 ${at + 1} 碼`}
              aria-valuenow={Math.max(choices.indexOf(char), 0)}
              aria-valuemin={0}
              aria-valuemax={choices.length - 1}
              aria-valuetext={changed ? `${char}，原本是 ${was}` : char || '空白'}
              style={shift ? { transform: `translateX(${shift}px)` } : undefined}
              onPointerDown={(e) => down(e, at)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onKeyDown={(e) => key(e, at)}
              onFocus={() => {
                setTab(at);
                if (!drag.current) onOpen();
              }}
            >
              {changed && <s aria-hidden="true">{was}</s>}
              <b key={char}>{char}</b>
              {at === last && wrong && <RedRing key={number} />}
            </span>
            {open && (
              <>
                <i className="times">{col?.times ?? '\u00a0'}</i>
                <i className="gives" data-long={(col?.gives.length ?? 0) > 3 || undefined}>{col?.gives ?? '\u00a0'}</i>
                {answers && (
                  <i className="holes">
                    {answers.filter((a) => a.at === at).map((a) => <b key={a.to} data-known={a.known || undefined}>{a.to}</b>)}
                  </i>
                )}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** 紅筆急急忙忙圈一圈半，收尾甩出去 */
function RedRing() {
  return (
    <svg className="ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path pathLength="1" d="M70 9C44-1 17 12 8 40 1 68 21 93 52 95 82 96 98 72 94 45 90 17 62 3 35 11 24 15 15 23 9 33" />
      <path pathLength="1" d="M91 36C93 13 66 1 44 4" />
    </svg>
  );
}
