/**
 * 聲音，全部即時合成。
 * 兩件事是刻意的：爆炸聲要走一段路才到（由遊戲那邊決定何時呼叫 boom），
 * 以及砲彈在最高點時哨音和環境聲一起退掉，靜到只剩你自己知道會不會中。
 */
import { sound } from '@/lib/kit/sound';
import type { FoeId } from './foes';
import type { Ambience } from './scenes';

type Loop = { voice: ReturnType<typeof sound.noise>; level: (t: number) => number };

const VOICES: Record<FoeId, { freq: number; type: OscillatorType; spread: number; speed: number }> = {
    goat: { freq: 250, type: 'sawtooth', spread: 60, speed: 0.12 },
    monkey: { freq: 640, type: 'square', spread: 190, speed: 0.07 },
    magpie: { freq: 980, type: 'sawtooth', spread: 160, speed: 0.1 },
    pangolin: { freq: 560, type: 'sine', spread: 90, speed: 0.09 },
    mynah: { freq: 820, type: 'triangle', spread: 260, speed: 0.08 },
    bear: { freq: 96, type: 'sawtooth', spread: 14, speed: 0.22 },
};

const PENTATONIC = ['G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5'];

export function createAudio() {
    let place: Ambience | null = null;
    let loops: Loop[] = [];
    let clock = 0;
    let nextEvent = 1;
    /** 1 平常、0 完全安靜 */
    let hush = 1;
    let hushGoal = 1;
    let whistle: ReturnType<typeof sound.tone> | null = null;

    const running = () => sound.ctx?.state === 'running';
    const noiseLoop = (filter: Parameters<typeof sound.noise>[0] & object, level: (t: number) => number): Loop => ({
        voice: sound.noise({ ...filter, hold: Infinity, gain: 0.0001, id: `loop${Math.random()}` }),
        level,
    });

    const openLoops = () => {
        switch (place) {
            case 'cicadas':
                loops = [
                    noiseLoop({ filter: { type: 'bandpass', freq: 4300, q: 7 } }, (t) => (0.05 + 0.05 * Math.sin(t * 0.7)) * (0.6 + 0.4 * Math.sin(t * 88))),
                    noiseLoop({ filter: { type: 'bandpass', freq: 5600, q: 9 } }, (t) => 0.035 * Math.max(0, Math.sin(t * 0.43 + 2))),
                ];
                break;
            case 'storm':
                loops = [
                    noiseLoop({ filter: { type: 'highpass', freq: 1500 } }, () => 0.028),
                    noiseLoop({ filter: { freq: 420 } }, (t) => 0.07 + 0.02 * Math.sin(t * 0.8)),
                ];
                break;
            case 'sea':
                loops = [
                    noiseLoop({ filter: { freq: 480 } }, (t) => 0.05 + 0.07 * Math.max(0, Math.sin(t * 0.8)) ** 2),
                    noiseLoop({ filter: { type: 'bandpass', freq: 2100, q: 0.8 } }, (t) => 0.022 * Math.max(0, Math.sin(t * 0.8 - 0.7)) ** 3),
                ];
                break;
            default:
                loops = [noiseLoop({ filter: { freq: 300 } }, (t) => 0.03 + 0.012 * Math.sin(t * 0.5))];
        }
    };

    const event = () => {
        const r = Math.random;
        const pan = r() * 1.6 - 0.8;
        switch (place) {
            case 'birds': {
                const base = 2300 + r() * 1500;
                const n = 2 + Math.floor(r() * 4);
                for (let i = 0; i < n; i++) sound.tone({ freq: base * (1 + r() * 0.2), to: base * (r() > 0.5 ? 1.35 : 0.8), release: 0.08, gain: 0.03, delay: i * 0.12, pan, id: `bird${i}` });
                return 1.2 + r() * 3;
            }
            case 'crickets':
                for (let i = 0; i < 3; i++) sound.tone({ freq: 4150 + pan * 260, release: 0.035, gain: 0.02, delay: i * 0.055, pan, id: `cricket${i}` });
                return 0.35 + r() * 0.7;
            case 'drips':
                if (r() > 0.6) sound.tone({ freq: 640 + r() * 90, to: 500, type: 'triangle', attack: 0.001, release: 0.09, gain: 0.08, pan });
                else sound.tone({ freq: 1100 + r() * 900, to: 2300, release: 0.07, gain: 0.025, pan });
                return 0.8 + r() * 2.2;
            case 'festival':
                if (r() > 0.55) sound.pluck(PENTATONIC[Math.floor(r() * PENTATONIC.length)], { gain: 0.09, pan });
                else for (let i = 0; i < 7; i++) sound.noise({ release: 0.03, gain: 0.03, delay: i * (0.05 + r() * 0.04), pan, filter: { type: 'bandpass', freq: 1500 + r() * 900, q: 2 }, id: `fire${i}` });
                return 0.7 + r() * 1.6;
            default:
                return 4;
        }
    };

    return {
        /** 每一步呼叫一次。解鎖之前什麼都不會響，解鎖後自動接上環境聲 */
        update(dt: number) {
            clock += dt;
            hush += (hushGoal - hush) * Math.min(1, dt * 7);
            if (!running() || !place) return;
            if (!loops.length) openLoops();
            for (const loop of loops) loop.voice.volume(Math.max(0.0001, loop.level(clock) * hush), 0.06);
            if (clock > nextEvent) nextEvent = clock + (hush > 0.6 ? event() : 0.3);
        },
        ambience(next: Ambience | null) {
            for (const loop of loops) loop.voice.stop(0.8);
            loops = [];
            place = next;
        },
        /** 0 是全靜 */
        hush(level: number) {
            hushGoal = level;
        },

        ratchet(power: number) {
            sound.click({ freq: 620 + power * 15, gain: 0.1, id: 'ratchet', gap: 24 });
        },
        fire(near: boolean) {
            sound.thud({ freq: near ? 105 : 80, gain: near ? 0.85 : 0.35, release: near ? 0.4 : 0.6 });
            sound.noise({ release: near ? 0.5 : 0.8, gain: near ? 0.42 : 0.13, filter: { freq: near ? 2400 : 420, to: 90 }, id: 'fire' });
            if (near) sound.tone({ freq: 640, to: 590, type: 'triangle', release: 0.5, gain: 0.05 });
        },
        /** 哨音：速度越快越尖。lift 是垂直速度占初速的比例（1 剛射出、0 最高點、-1 落地前） */
        whistle(lift: number, pan: number) {
            if (!running()) return;
            whistle ??= sound.tone({ freq: 900, hold: Infinity, gain: 0.0001, pan, id: `whistle${clock}` });
            const speed = Math.min(1, Math.abs(lift));
            whistle.glide(lift > 0 ? 560 + speed * 760 : 1180 - speed * 640, 0.05);
            whistle.volume(0.0001 + 0.055 * speed ** 1.6, 0.05);
        },
        endWhistle() {
            whistle?.stop(0.03);
            whistle = null;
        },
        /** distance：離你幾個單位；power 0~1 */
        boom(distance: number, power: number) {
            const near = Math.max(0, 1 - distance / 620);
            const pan = Math.min(0.75, distance / 900);
            sound.thud({ freq: 62 + near * 26, gain: 0.55 + near * 0.4 * power, release: 0.75, pan });
            sound.noise({ release: 0.95, gain: 0.3 + near * 0.3, pan, filter: { freq: 520 + near * 2600, to: 70 }, id: 'boom' });
            // 山谷的回音
            for (const [delay, gain, freq] of [[0.42, 0.13, 420], [0.93, 0.07, 300], [1.5, 0.035, 220]]) {
                sound.noise({ delay, release: 0.7, gain, pan: -pan * 0.6, filter: { freq, to: 70 }, id: `echo${delay}` });
            }
        },
        /** 紙被撕開 */
        tear() {
            for (const [delay, f] of [[0, 2600], [0.07, 3600], [0.13, 2200]]) {
                sound.noise({ delay, release: 0.09, gain: 0.16, filter: { type: 'bandpass', freq: f, to: f * 1.6, q: 1.4 }, id: `tear${delay}` });
            }
        },
        /** 遠遠看到落地，還沒聽到爆炸之前那一小聲：標籤插進紙裡 */
        pin() {
            sound.click({ freq: 1300, gain: 0.12 });
        },
        splash(distance: number) {
            const gain = 0.3 * Math.max(0.25, 1 - distance / 900);
            sound.noise({ attack: 0.02, release: 0.7, gain, filter: { type: 'bandpass', freq: 1500, to: 420, q: 0.7 }, id: 'splash' });
            sound.tone({ freq: 210, to: 70, release: 0.3, gain });
        },
        thunder() {
            sound.noise({ attack: 0.05, release: 2.2, gain: 0.2, filter: { freq: 340, to: 60 }, id: 'thunder' });
            sound.noise({ delay: 0.5, attack: 0.1, release: 1.8, gain: 0.12, filter: { freq: 200, to: 50 }, id: 'thunder2' });
        },
        flutter() {
            for (let i = 0; i < 9; i++) sound.noise({ delay: i * 0.055, release: 0.035, gain: 0.06 * (1 - i / 10), filter: { type: 'bandpass', freq: 900, q: 1 }, id: `wing${i}` });
        },
        talk(foe: FoeId, text: string) {
            const v = VOICES[foe];
            const n = Math.min(7, Math.max(1, text.replace(/[^\u4e00-\u9fff]/g, '').length));
            for (let i = 0; i < n; i++) {
                const freq = v.freq + (Math.random() - 0.5) * v.spread;
                sound.tone({ freq, to: freq * (foe === 'goat' ? 0.86 : 0.94), type: v.type, attack: 0.008, release: v.speed * 0.8, gain: 0.05, delay: i * v.speed, pan: 0.5, filter: { freq: v.freq * 4 }, id: `talk${i}` });
            }
        },
        bark(times = 2) {
            for (let i = 0; i < times; i++) sound.tone({ freq: 520, to: 240, type: 'sawtooth', attack: 0.004, release: 0.1, gain: 0.15, delay: i * 0.19, pan: -0.5, filter: { freq: 1500 }, id: `bark${i}` });
        },
        whine() {
            sound.tone({ freq: 760, to: 520, attack: 0.05, hold: 0.08, release: 0.32, gain: 0.05, pan: -0.5 });
        },
        /** 換一張紙 */
        shuffle(delay = 0) {
            sound.noise({ delay, attack: 0.05, release: 0.18, gain: 0.07, filter: { type: 'bandpass', freq: 1700, to: 3200, q: 0.8 }, id: `paper${delay}` });
        },
        opening() {
            for (const [i, note] of ['D4', 'G4', 'A4'].entries()) sound.pluck(note, { delay: 0.3 + i * 0.14, gain: 0.26 });
        },
        won() {
            for (const [i, note] of ['G4', 'A4', 'C5', 'D5', 'G5'].entries()) sound.pluck(note, { delay: i * 0.11, gain: 0.32 });
            sound.chord(['G3', 'D4'], { delay: 0.55, release: 1.6, gain: 0.16, type: 'triangle' });
        },
        lost() {
            for (const [i, note] of ['E4', 'D4', 'C4', 'A3'].entries()) sound.pluck(note, { delay: i * 0.3, gain: 0.3 });
        },
    };
}

export type Audio = ReturnType<typeof createAudio>;
