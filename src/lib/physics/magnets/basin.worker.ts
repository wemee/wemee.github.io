import { compute, type Task } from './field';

self.onmessage = ({ data }: MessageEvent<Task>) => {
  const result = compute(data);
  self.postMessage(result, { transfer: [result.who.buffer, result.steps.buffer] });
};
