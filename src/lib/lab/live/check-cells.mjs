/**
 * 真的開瀏覽器，把一格的每個操作都做一遍。jsdom 沒有版面，下面這些只有這裡抓得到：
 *   - 每個可以動的地方，觸控範圍至少 44×44（含折行的每一段），滑鼠點得到整段字
 *   - 片段點一下拿掉、再點同一個地方就放回來
 *   - 拖完放手，沒有東西蓋住隔壁；接著拖隔壁，改到的真的是隔壁
 *   - 滑鼠拖的時候，刻度沒有蓋到任何黃字
 *   - 不捲動就同時看得到程式碼、那句話和整張圖（1280、1024、390 三種寬）
 *   - 手機的頁寬一直沒被撐開：示範從頭演到尾、每個選項、每個數字的兩端
 *   - 手機上每個數字一次就拖得到最大和最小
 * 用法（dev 或 preview 要先開著）：
 *   $W/bin/pw src/lib/lab/live/check-cells.mjs <port> home llm/from-scratch/03-self-attention …
 */
/** 用 CDP 送真的觸控，跟手指走一樣的路（含瀏覽器自己決定要不要捲頁） */
const finger = async (page, x0, y0, x1 = x0, y1 = y0, steps = x1 === x0 && y1 === y0 ? 0 : 14) => {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await send('touchStart', x0, y0);
  for (let i = 1; i <= steps; i++) {
    await send('touchMove', x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
    await page.waitForTimeout(16);
  }
  await send('touchEnd');
  await cdp.detach();
};
const mouse = async (page, x0, y0, x1 = x0, y1 = y0) => {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  if (x1 !== x0 || y1 !== y0) await page.mouse.move(x1, y1, { steps: 12 });
  await page.mouse.up();
};

export default async ({ open, wait, args }) => {
  const [port, ...ids] = args;
  const wrong = [];
  const sizes = {};
  const still = [];
  for (const id of ids) {
    const url = `http://127.0.0.1:${port}/lab/${id === 'home' ? '' : `${id}/`}?debug`;
    for (const [screen, size] of [['桌機', {}], ['小筆電', { w: 1024, h: 768 }], ['手機', { mobile: true }]]) {
      const mobile = !!size.mobile;
      const bad = (text) => wrong.push(`${id} ${screen}：${text}`);
      const page = await open(url, size);
      const act = mobile ? finger : mouse;
      await page.waitForFunction(() => window.__work?.cell);
      await page.evaluate(() => document.fonts.ready);
      if (mobile) {
        // 0. 讓它自己示範完，整段都不能撐寬頁面（假手指跑出畫面、變長的字都算）
        const most = await page.evaluate(
          () =>
            new Promise((done) => {
              const from = performance.now();
              let [wide, seen] = [0, false];
              const timer = setInterval(() => {
                wide = Math.max(wide, document.documentElement.scrollWidth - innerWidth);
                const on = !!document.querySelector('.cell .ghost[data-on]');
                seen ||= on;
                if ((seen && !on) || performance.now() - from > 20000) (clearInterval(timer), done({ wide, seen }));
              }, 50);
            }),
        );
        if (!most.seen) still.push(id); // 有幾課故意寫 demo: []，不算錯，列出來對一下
        if (most.wide > 0) bad(`示範的時候頁面被撐寬 ${most.wide}px`);
      }
      await page.evaluate(() => (window.__work.cell.stop(), window.__work.cell.reset()));
      await wait(200);
      const values = () => page.evaluate(() => ({ ...window.__work.cell.values }));
      const fresh = () => page.evaluate(() => window.__work.cell.reset());
      const slots = await page.evaluate(() =>
        [...document.querySelectorAll('.cell .code [data-slot]')].map((el, n) => {
          el.dataset.n = String(n);
          const kind = el.matches('.num') ? 'num' : el.matches('.sw') ? 'snip' : el.matches('input') ? 'text' : el.classList[1];
          return { n, kind, name: el.dataset.slot };
        }),
      );
      const rects = (n) =>
        page.evaluate((n) => {
          const el = document.querySelector(`.cell [data-n="${n}"]`);
          const box = el.matches('.sw, input') ? el.parentElement : el;
          return [...box.getClientRects()].map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
        }, n);

      // 1. 第一屏放得下，而且沒有水平捲軸
      const fold = await page.evaluate(() => {
        const box = (q) => document.querySelector(`.cell ${q}`)?.getBoundingClientRect();
        const pic = document.querySelector('.cell [data-out]').firstElementChild?.getBoundingClientRect();
        return { say: box('[data-say]').bottom, out: pic?.bottom ?? 0, high: innerHeight, wide: document.documentElement.scrollWidth - innerWidth };
      });
      if (fold.say > fold.high) bad(`那句話在第一屏外（底 ${Math.round(fold.say)}）`);
      if (fold.out > fold.high) bad(`圖的底部在第一屏外（底 ${Math.round(fold.out)}，螢幕 ${fold.high}）`);
      if (fold.wide > 0) bad(`水平溢出 ${fold.wide}px`);
      if (screen === '小筆電') {
        await page.context().close();
        continue;
      }

      if (mobile) {
        const stretched = await page.evaluate(async () => {
          const { cell } = window.__work;
          const found = [];
          const look = async (name, value) => {
            const home = cell.values[name];
            cell.set(name, value);
            await new Promise(requestAnimationFrame);
            const wide = document.documentElement.scrollWidth - innerWidth;
            if (wide > 0) found.push(`${name} 是 ${cell.values[name]} 的時候頁面被撐寬 ${wide}px`);
            cell.set(name, home);
          };
          for (const el of document.querySelectorAll('.cell .code [data-slot]')) {
            const name = el.dataset.slot;
            if (el.matches('.num')) for (const v of [-1e9, 1e9]) await look(name, v);
            if (!el.matches('.pick')) continue;
            el.click();
            const wide = document.documentElement.scrollWidth - innerWidth;
            if (wide > 0) found.push(`${name} 的選單把頁面撐寬 ${wide}px`);
            const all = [...document.querySelectorAll('.cell .menu li')].map((li) => li.dataset.value);
            el.click();
            for (const v of all) await look(name, v);
          }
          return found;
        });
        stretched.forEach(bad);

        // 從字的正中間一路拖到螢幕邊，要到得了底
        for (const { n, name } of slots.filter((s) => s.kind === 'num')) {
          for (const right of [true, false]) {
            await fresh();
            await wait(60);
            const [r] = await rects(n);
            await finger(page, r.x + r.w / 2, r.y + r.h / 2, right ? 389 : 1, r.y + r.h / 2);
            await wait(60);
            const short = await page.evaluate(([n, right]) => {
              const el = document.querySelector(`.cell [data-n="${n}"]`);
              const goal = right ? el.ariaValueMax : '0';
              return el.ariaValueNow === goal ? '' : `只到第 ${el.ariaValueNow} 格，底是第 ${goal} 格`;
            }, [n, right]);
            if (short) bad(`${name} 往${right ? '右' : '左'}拖不到底：${short}`);
          }
        }
      }

      // 2. 每一段字的正中間、左端、右端都點得到自己；手機再量觸控範圍
      const reach = await page.evaluate(
        ({ slots, mobile }) => {
          const code = document.querySelector('.cell .code');
          // 事件是 .code 收的：先確定瀏覽器真的會把這一點交給它
          const press = (x, y) => (code.contains(document.elementFromPoint(x, y)) ? window.__work.cell.at(x, y, mobile)?.dataset.n : undefined);
          return slots.map(({ n, kind }) => {
            const el = document.querySelector(`.cell [data-n="${n}"]`);
            const box = el.matches('.sw, input') ? el.parentElement : el;
            return [...box.getClientRects()].filter((r) => r.width > 4).map((r) => {
              const mine = (x, y) => press(x, y) === String(n);
              const y = r.top + r.height / 2;
              const x = r.left + r.width / 2;
              const spread = (dx, dy) => {
                let k = 0;
                while (k < 90 && mine(x + dx * (k + 1), y + dy * (k + 1))) k++;
                return k;
              };
              // 片段裡可以再放數字，那些點讓給它
              const ends = kind === 'snip' ? [r.left + 3, x] : [r.left + 2, x, r.right - 2];
              return { hit: ends.every((at) => mine(at, y)), w: spread(-1, 0) + spread(1, 0) + 1, h: spread(0, -1) + spread(0, 1) + 1, covered: !code.contains(document.elementFromPoint(x, y)) && y < innerHeight };
            });
          });
        },
        { slots, mobile },
      );
      reach.forEach((parts, i) =>
        parts.forEach((r, k) => {
          const name = `${slots[i].name}${parts.length > 1 ? ` 第 ${k + 1} 段` : ''}`;
          if (!r.hit) bad(`${name} 有地方點不到`);
          if (r.covered) bad(`${name} 被別的東西蓋住`);
          if (mobile && (r.w < 44 || r.h < 44)) bad(`${name} 觸控範圍只有 ${r.w}×${r.h}`);
          if (mobile) sizes[`${id} ${name}`] = `${r.w}×${r.h}`;
        }),
      );

      // 3. 片段：每一段文字點下去拿掉，再點同一點放回來
      for (const { n, name } of slots.filter((s) => s.kind === 'snip')) {
        for (const [k, r] of (await rects(n)).filter((r) => r.w > 4).entries()) {
          await fresh();
          await wait(60);
          const at = [r.x + r.w * 0.6, r.y + r.h / 2];
          const seen = [(await values())[name]];
          for (let i = 0; i < 2; i++) {
            await act(page, ...at);
            await wait(120);
            seen.push((await values())[name]);
          }
          if (seen[1] === seen[0] || seen[2] !== seen[0]) bad(`${name} 第 ${k + 1} 段點兩下是 ${seen.join(' → ')}`);
        }
      }

      // 只點一下數字也要有反應，而且只改到它
      for (const { n, name } of slots.filter((s) => s.kind === 'num')) {
        await fresh();
        await wait(60);
        const [r] = await rects(n);
        const before = await values();
        await act(page, r.x + r.w * 0.75, r.y + r.h / 2);
        await wait(60);
        const after = await values();
        const moved = Object.keys(after).filter((k) => after[k] !== before[k]);
        if (moved.join() !== name) bad(`點一下 ${name}，改到的是 ${moved.join('、') || '沒有東西'}`);
      }

      if (!mobile) {
        for (const { n, name } of slots.filter((s) => s.kind === 'num')) {
          await fresh();
          const [r] = await rects(n);
          await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2);
          await page.mouse.down();
          await page.mouse.move(r.x + r.w / 2 + 12, r.y + r.h / 2, { steps: 4 });
          const under = await page.evaluate(() => {
            const rail = document.querySelector('.cell .rail').getBoundingClientRect();
            if (!rail.width) return ['（刻度沒出現）'];
            return [...document.querySelectorAll('.cell .code [data-slot]')]
              .filter((el) => [...el.getClientRects()].some((s) => s.left < rail.right && s.right > rail.left && s.top < rail.bottom && s.bottom > rail.top))
              .map((el) => el.dataset.slot);
          });
          await page.mouse.up();
          if (under.length) bad(`拖 ${name} 時刻度蓋到 ${under.join('、')}`);
        }
      }

      // 4. 拖一個數字，放手，接著拖別的數字：只能改到那一個
      const nums = slots.filter((s) => s.kind === 'num');
      for (const a of nums) {
        for (const b of nums.filter((s) => s.n !== a.n)) {
          await fresh();
          await wait(60);
          const pull = async ({ n }) => {
            const [r] = await rects(n);
            const before = await values();
            const x = r.x + r.w / 2;
            const low = await page.evaluate((n) => {
              const el = document.querySelector(`.cell [data-n="${n}"]`);
              return el.ariaValueNow < el.ariaValueMax / 2;
            }, n);
            await act(page, x, r.y + r.h / 2, x + (low ? 40 : -40), r.y + r.h / 2);
            await wait(60);
            const after = await values();
            return Object.keys(after).filter((k) => after[k] !== before[k]);
          };
          const first = await pull(a);
          const second = await pull(b);
          if (first.join() !== a.name) bad(`拖 ${a.name} 改到的是 ${first.join('、') || '沒有東西'}`);
          if (second.join() !== b.name) bad(`拖完 ${a.name} 再拖 ${b.name}，改到的是 ${second.join('、') || '沒有東西'}`);
        }
      }
      if (await page.evaluate(() => !document.querySelector('.cell .rail').hidden)) bad('放手後刻度沒收起來');
      await page.context().close();
    }
  }
  return { 觸控範圍: sizes, ...(still.length && { 沒有自己示範: still }), 問題: wrong.length ? wrong : '沒有' };
};
