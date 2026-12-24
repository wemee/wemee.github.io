/** `<track>/<module>` → 首頁上那一格現場 */
import type { Thumb } from './types';

const LOAD: Record<string, () => Promise<{ default: Thumb }>> = {
  'python/matplotlib': () => import('./python'),
  'ds/data-analysis': () => import('./ds'),
  'ml/scikit-learn': () => import('./sklearn'),
  'ml/boosting': () => import('./boosting'),
  'ml/pytorch': () => import('./pytorch'),
  'rl/from-scratch': () => import('./rl'),
  'cv/deep-vision': () => import('./cv'),
  'llm/from-scratch': () => import('./llm'),
  'agent/from-scratch': () => import('./agent'),
  'diffusion/from-scratch': () => import('./diffusion'),
};

export const loadThumb = async (id: string): Promise<Thumb | undefined> => (await LOAD[id]?.())?.default;
