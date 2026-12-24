/**
 * 一群節點怎麼把一則訊息傳開。純邏輯：給拓樸、規則、種子，一次算完，回傳整場的流水帳，畫面照著時間重播。
 *   const story = simulate(topo, { ...LONGFAST, mode: 'meshtastic' }, 7);
 *   story.shouts        // 誰在什麼時候開口、誰聽到、誰被撞掉
 *   story.heardAt[k]    // 第 k 個人什麼時候聽到，沒聽到是 Infinity
 *
 * 四種規矩：
 *   naive       聽到就轉，收過的也再轉（一個節點最多排三次，不然停不下來）
 *   dedupe      第一次聽到就馬上轉。MobiCom '99 那篇論文說的 flooding 就是這個，廣播風暴也是它吹起來的
 *   counter     dedupe＋先等一段隨機時間，等的時候聽到別人轉了就取消（論文的 counter-based，門檻 1）
 *   meshtastic  dedupe＋取消，但等多久看收到的 SNR：越弱等越短。照韌體的 getTxDelayMsecWeighted()
 * 另外有一種 queue：照 meshtastic 的順序等，但聽到別人轉了也不閉嘴。只拿來看「有排隊、沒取消」差在哪。
 *
 * 模型裡有：半雙工（講話時聽不到）、頻道忙就再等（搶著喊的不管）、隱藏節點、捕獲效應（強 captureDb 以上聽得到強的）。
 * 沒有：移動、確認與重送、ROUTER 角色、同時有別的訊息、多路徑。
 */
import { mulberry32 } from './radio';

export type MeshMode = 'naive' | 'dedupe' | 'counter' | 'meshtastic' | 'queue';

export const MESH_MODES: { id: MeshMode; label: string; blurb: string }[] = [
  { id: 'naive', label: '聽到就轉', blurb: '收過的也再轉一次' },
  { id: 'dedupe', label: '搶著喊', blurb: '第一次聽到就馬上轉' },
  { id: 'counter', label: '先等，聽到別人轉了就閉嘴', blurb: '等多久用抽的' },
  { id: 'meshtastic', label: 'Meshtastic', blurb: '聽得越小聲的越先轉，其他人閉嘴' },
];

/** 封包長度 → 佔用頻道多久，毫秒。Semtech 的 LoRa 空中時間公式，有標頭、有 CRC、4/5 編碼 */
export function airtimeMs(bytes: number, sf = 11, bandwidthHz = 250_000, preamble = 16): number {
  const symbol = (2 ** sf / bandwidthHz) * 1000;
  // 一個符元超過 16 毫秒時要開低速率最佳化，每個符元少帶兩個位元
  const slow = symbol > 16 ? 2 : 0;
  const payload = 8 + Math.max(0, Math.ceil((8 * bytes - 4 * sf + 28 + 16) / (4 * (sf - slow))) * 5);
  return (preamble + 4.25 + payload) * symbol;
}

/** 「我在這裡，我沒事」：UTF-8 24 位元組，加上 Meshtastic 的 16 位元組標頭 */
export const MESSAGE_BYTES = 24 + 16;

/** 韌體的 computeSlotTimeMsec()：偵測頻道 2.5 個符元，加上來回與處理時間 7.6 毫秒 */
export const slotMs = (sf = 11, bandwidthHz = 250_000): number => 2.5 * (2 ** sf / bandwidthHz) * 1000 + 7.6;

/** 韌體的競爭視窗：SNR −20 dB 對應 2³ 格，+10 dB 對應 2⁸ 格 */
const CW = { min: 3, max: 8, weak: -20, strong: 10 } as const;
export function windowSlots(snrDb: number): number {
  const t = (snrDb - CW.weak) / (CW.strong - CW.weak);
  return 2 ** Math.min(CW.max, Math.max(CW.min, Math.trunc(CW.min + t * (CW.max - CW.min))));
}

export interface Rules {
  mode: MeshMode;
  /** 最多被轉送幾次 */
  hopLimit: number;
  airtimeMs: number;
  slotMs: number;
  /** 不聽就喊的人，反應快慢差多少，毫秒 */
  jitterMs: number;
  /** 兩個訊號疊在一起，強的比其他的多幾 dB 就還聽得懂。Infinity＝撞到就全毀 */
  captureDb: number;
  /** 收音機聽一個封包的開頭聽多久就算跟定了，毫秒。跟定之後，再強的也只會把它蓋掉，不會改聽新的 */
  lockMs: number;
}

export const LONGFAST: Omit<Rules, 'mode'> = { hopLimit: 3, airtimeMs: airtimeMs(MESSAGE_BYTES), slotMs: slotMs(), jitterMs: 250, captureDb: 6, lockMs: 11.25 * 8.192 };

/** snr[a][b]：a 講話時 b 收到的 SNR，dB；聽不到是 -Infinity */
export interface Topology {
  size: number;
  snr: Float64Array[];
}

export interface Shout {
  from: number;
  start: number;
  end: number;
  /** 第幾棒，0 是原本那個人 */
  hop: number;
  /** 聽懂的人、其中第一次聽到的人、被撞掉的人 */
  heard: number[];
  fresh: number[];
  lost: number[];
}

export interface Story {
  mode: MeshMode;
  shouts: Shout[];
  /** 本來要轉、聽到別人轉了就閉嘴的人 */
  hushed: { node: number; at: number }[];
  heardAt: Float64Array;
  /** 從誰那裡聽到的，-1 是沒聽到或自己就是源頭 */
  parent: Int32Array;
  endMs: number;
}

interface Waiting {
  node: number;
  at: number;
  hop: number;
  left: number;
  snr: number;
}

export function simulate(topo: Topology, rules: Rules, seed: number, source = 0): Story {
  const { mode, hopLimit, airtimeMs: air, slotMs: slot, jitterMs, captureDb, lockMs } = rules;
  const { size, snr } = topo;
  const rnd = mulberry32(seed);
  /** 先聽頻道有沒有人在講；排的順序看 SNR；聽到別人轉了就取消 */
  const listens = mode === 'counter' || mode === 'meshtastic' || mode === 'queue';
  const ordered = mode === 'meshtastic' || mode === 'queue';
  const hushes = mode === 'counter' || mode === 'meshtastic';
  const shouts: Shout[] = [];
  const active: (Shout & { left: number })[] = [];
  const hushed: Story['hushed'] = [];
  const heardAt = new Float64Array(size).fill(Infinity);
  const parent = new Int32Array(size).fill(-1);
  let waiting: Waiting[] = [{ node: source, at: 0, hop: 0, left: hopLimit, snr: Infinity }];
  heardAt[source] = 0;

  const delay = (heardSnr: number): number => {
    if (!listens) return rnd() * jitterMs;
    // 前面 16 格是留給 ROUTER 的
    if (ordered) return (2 * CW.max + Math.floor(rnd() * windowSlots(heardSnr))) * slot;
    return rnd() * 2 * air;
  };
  const audible = (from: number, to: number) => snr[from][to] > -Infinity;

  /** 這次喊完了，算誰聽懂 */
  const settle = (shout: Shout & { left: number }) => {
    const clash = shouts.filter((s) => s !== shout && s.start < shout.end && s.end > shout.start);
    for (let to = 0; to < size; to++) {
      if (to === shout.from || !audible(shout.from, to)) continue;
      const power = snr[shout.from][to];
      const ruins = (s: Shout) => s.from === to || (audible(s.from, to) && (power < snr[s.from][to] + captureDb || s.start < shout.start - lockMs));
      if (clash.some(ruins)) {
        shout.lost.push(to);
        continue;
      }
      shout.heard.push(to);
      const again = heardAt[to] < Infinity;
      if (!again) {
        shout.fresh.push(to);
        heardAt[to] = shout.end;
        parent[to] = shout.from;
      } else if (hushes) {
        const mine = waiting.find((w) => w.node === to);
        if (mine) hushed.push({ node: to, at: shout.end });
        waiting = waiting.filter((w) => w.node !== to);
      }
      if (shout.left <= 0 || (again && (mode !== 'naive' || waiting.filter((w) => w.node === to).length >= 3))) continue;
      waiting.push({ node: to, at: shout.end + delay(power), hop: shout.hop + 1, left: shout.left - 1, snr: power });
    }
  };

  // naive 會一直回音，跳數上限讓它一定會停；這個上限只是保險
  for (let guard = 0; guard < 5000 && (waiting.length || active.length); guard++) {
    const next = waiting.length ? waiting.reduce((a, b) => (b.at < a.at ? b : a)) : null;
    const ending = active.length ? active.reduce((a, b) => (b.end < a.end ? b : a)) : null;
    if (ending && (!next || ending.end <= next.at)) {
      active.splice(active.indexOf(ending), 1);
      settle(ending);
      continue;
    }
    if (!next) break;
    const busy = active.filter((s) => s.from === next.node || (listens && audible(s.from, next.node)));
    if (busy.length) {
      // 自己在講，或聽到頻道有人：等他講完，重新抽一次
      next.at = Math.max(...busy.map((s) => s.end)) + (listens ? delay(next.snr) : 0.001);
      continue;
    }
    waiting.splice(waiting.indexOf(next), 1);
    const shout = { from: next.node, start: next.at, end: next.at + air, hop: next.hop, left: next.left, heard: [], fresh: [], lost: [] };
    shouts.push(shout);
    active.push(shout);
  }
  return { mode, shouts, hushed, heardAt, parent, endMs: Math.max(0, ...shouts.map((s) => s.end)) };
}

export interface Tally {
  mode: MeshMode;
  /** 聽到的人佔幾成 */
  deliveryRatio: number;
  /** 指定的那個人聽到的機率 */
  targetRatio: number;
  transmissions: number;
  collisions: number;
  airtimeMs: number;
  completionMs: number;
}

export function tally(story: Story, target = story.heardAt.length - 1): Omit<Tally, 'mode'> {
  const times = [...story.heardAt].filter((t) => t < Infinity);
  return {
    deliveryRatio: times.length / story.heardAt.length,
    targetRatio: story.heardAt[target] < Infinity ? 1 : 0,
    transmissions: story.shouts.length,
    collisions: story.shouts.reduce((n, s) => n + s.lost.length, 0),
    airtimeMs: story.shouts.reduce((n, s) => n + s.end - s.start, 0),
    completionMs: Math.max(...times),
  };
}

/** 四種規矩跑同一批拓樸、同一批種子再平均，比較才公平。單獨一次的結果多半只是運氣 */
export function compareModes(topology: (run: number) => Topology, runs: number, rules: Omit<Rules, 'mode'> = LONGFAST, seed = 1, target?: number): Tally[] {
  const maps = Array.from({ length: runs }, (_, r) => topology(r));
  return MESH_MODES.map(({ id }) => {
    const sum: Tally = { mode: id, deliveryRatio: 0, targetRatio: 0, transmissions: 0, collisions: 0, airtimeMs: 0, completionMs: 0 };
    maps.forEach((topo, r) => {
      const one = tally(simulate(topo, { ...rules, mode: id }, seed + r * 7919), target);
      for (const k of Object.keys(one) as (keyof typeof one)[]) sum[k] += one[k] / runs;
    });
    return sum;
  });
}

/** 沒有山的空地：n 個人隨便站，range 以內聽得到（場地邊長 100）。0 號站在左邊正中央 */
export function openField(n: number, range: number, seed: number): Topology {
  const rnd = mulberry32(seed);
  const at = Array.from({ length: n }, (_, i) => (i ? { x: 6 + rnd() * 88, y: 6 + rnd() * 88 } : { x: 8, y: 50 }));
  return {
    size: n,
    snr: at.map((a, i) => Float64Array.from(at, (b, j) => {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      // 剛好在邊上的時候是 SF11 的門檻
      return i === j || d > range ? -Infinity : -17.5 + 20 * Math.log10(range / Math.max(d, 1));
    })),
  };
}

/** 從 source 出發、最多轉 hopLimit 次，理論上到得了誰（沒有任何碰撞） */
export function reachable(topo: Topology, hopLimit: number, source = 0): boolean[] {
  const seen = Array.from({ length: topo.size }, (_, i) => i === source);
  let edge = [source];
  for (let hop = 0; hop <= hopLimit; hop++) {
    edge = edge.flatMap((a) => [...topo.snr[a].keys()].filter((b) => topo.snr[a][b] > -Infinity && !seen[b] && (seen[b] = true)));
  }
  return seen;
}
