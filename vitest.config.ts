import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    test: {
        environment: 'jsdom',
        // *.sim.test.ts 是平衡與統計模擬，動輒幾十秒，平常不跑：npm run test:sim
        include: process.env.SIM ? ['src/**/*.sim.test.ts'] : ['src/**/*.test.ts'],
        exclude: process.env.SIM ? [] : ['src/**/*.sim.test.ts'],
        // 60 秒是給機器滿載時的餘裕，不是測試可以慢的意思
        testTimeout: process.env.SIM ? 180_000 : 60_000,
        hookTimeout: 60_000,
        maxWorkers: 4,
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, './src'),
        },
    },
});
