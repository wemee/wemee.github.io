import { canSave, Core, Sorry } from './core';

let core: Core;
// 一次只做一件：下一件可能會把這一件正在用的圖丟掉
let last: Promise<unknown> = Promise.resolve();

self.onmessage = ({ data: { n, op, args } }: MessageEvent) => {
  if (op === 'start') return void (core = new Core(...(args as [number, number])));
  last = last.then(async () => {
    const reply = (message: object, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage({ n, ...message }, transfer);
    try {
      const out = op === 'canSave' ? await canSave(args[0]) : await (core as any)[op](...args);
      const view = out instanceof ImageBitmap ? out : out?.view;
      reply({ out }, view ? [view] : []);
    } catch (error) {
      reply({ error: String((error as Error)?.message ?? error), sorry: error instanceof Sorry });
    }
  });
};
