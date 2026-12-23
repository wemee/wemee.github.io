/**
 * 旁邊那句提示：每一發之後該說什麼。純文字、不碰 DOM，
 * 因為 balance.sim.test.ts 的模擬新手只准讀這裡和標籤寫出來的字——畫面沒教的事，他不能會。
 *
 * 一般的提示用得到的時候說一次就好；被山擋住的每次都要說，不然人會一直加力道撞同一面牆。
 */
import { metres, type Fix, type Reading } from './plan';

export interface Landed {
    reading: Pick<Reading, 'error' | 'blocked' | 'fix'>;
    hit: boolean;
    /** 這位玩家一共打了幾發 */
    count: number;
    /** 被打的那邊滑了幾公尺，正的是往右 */
    drift: number;
}

export interface Coach {
    /** 我這一發落地。給一句話，沒話說就是 null */
    mine(shot: Landed): string | null;
    /** 對手打中我，把我推走了 */
    pushed(drift: number): string | null;
    /** 又輪到我了：這時候手上最用得到的那句 */
    turn(): string | null;
    /** 換了一座山，上一座的事不用再提 */
    fresh(): void;
}

const RULER = '力道差 1，大約差 10 公尺。';

export function createCoach(touch: boolean): Coach {
    const told = new Map<string, number>();
    /** 說過 times 次就不再說 */
    const once = (key: string, text: string, times = 1): string | null => {
        const n = told.get(key) ?? 0;
        if (n >= times) return null;
        told.set(key, n + 1);
        return text;
    };
    const key = (keys: string) => (touch ? '' : `，或按 ${keys}`);

    const tooHigh = `丟太高了，放低一點：往左多拉、往下少拉${key('↓')}。`;

    const steer = ({ up, more }: Fix): string => {
        if (up < 0) return tooHigh;
        if (up === 0) return `撞山了，再大力就過得去：同一個方向拉長${key('→')}。`;
        if (more > 6) return `撞山了，再高、再大力：直直往下多拉${key('↑ 和 →')}。`;
        return `撞山了，丟高一點：往下多拉、往左少拉${key('↑')}。`;
    };

    let next: string | null = null;
    let wall = false;

    return {
        mine({ reading: { error, blocked, fix }, hit, count, drift }) {
            wall = false;
            if (hit) {
                const slid = Math.abs(drift) <= 2 ? null
                    : once(`foe${Math.sign(drift)}`, drift > 0 ? `牠往後滑了 ${drift} 公尺，同一組數字會不夠遠。` : `牠被炸過來 ${-drift} 公尺，同一組數字會太遠。`);
                // 只是擦到的話，還是要知道怎麼把差的那一截補起來
                return (next = slid ?? (metres(error ?? 0) >= 12 ? once('ruler', RULER, 3) : null));
            }
            if (blocked) {
                wall = true;
                return (next = steer(fix ?? { up: 5, more: 0 }));
            }
            if (fix && fix.up !== 0) {
                wall = true;
                return (next = fix.up > 0 ? touch ? '這角度不是撞山就是太遠，要丟高一點。' : '這個角度不是撞山就是太遠，要丟高一點：往下多拉，或按 ↑。' : tooHigh);
            }
            if (count === 1) return (next = `天上那條線是你剛打的，這次比它${error !== null && error < 0 ? '多' : '少'}拉一點。`);
            next = once('ruler', RULER, 3);
            if (next) return next;
            return count >= 3 ? once('sound', '爆炸聲慢一拍，因為聲音一秒只走 340 公尺。') : null;
        },
        pushed(drift) {
            if (Math.abs(drift) <= 2) return null;
            // 兩座砲離得越遠就要越多力，誰被推都一樣
            const text = once(`me${Math.sign(drift)}`, drift < 0 ? `你被往後推 ${-drift} 公尺，同一組數字會不夠遠。` : `你被往前推 ${drift} 公尺，同一組數字會太遠。`);
            if (text && !wall) next = text;
            return text;
        },
        turn: () => next,
        fresh() {
            next = null;
            wall = false;
        },
    };
}
