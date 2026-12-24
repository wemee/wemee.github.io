/**
 * 把一支 TypeScript 包成一段字，直接塞進 HTML：
 *   const code = await inlineScript('src/pages/tools/parking/_quick.ts');
 *   <script is:inline set:html={code} />
 * 給「網路很爛也要馬上能用」的頁面。一般頁面用普通的 <script> 就好。
 */
import path from 'node:path';
import { build } from 'esbuild';

export async function inlineScript(entry: string): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [entry],
    alias: { '@': path.resolve('src') },
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: ['safari15', 'chrome100', 'firefox100'],
    charset: 'utf8',
  });
  return outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}
