/** 練好的模型，用到才下載，每個只下載一次。怎麼練、怎麼轉：ml-training/tank-rl/README.md */
import { Brain } from './brain';

const loaded = new Map<string, Promise<Brain>>();

/** first、thick、gate、hunt：在那套規矩下練到最後的；age-*：在 first 底下練到一半的 */
export function loadBrain(name: string): Promise<Brain> {
  let brain = loaded.get(name);
  if (!brain) {
    brain = fetch(`/models/tanks/${name}.bin`).then(async (file) => {
      if (!file.ok) throw new Error(`坦克模型 ${name} 載入失敗：HTTP ${file.status}`);
      return new Brain(await file.arrayBuffer());
    });
    // 失敗的不留著，下次再按可以重試
    brain.catch(() => loaded.delete(name));
    loaded.set(name, brain);
  }
  return brain;
}
