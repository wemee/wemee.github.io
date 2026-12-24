// 程式實驗室共用工具：Colab / GitHub URL 組裝、課程查詢。

import { getCollection, type CollectionEntry } from 'astro:content';

// notebook 的單一真相來源：repo 裡的 notebooks/ 目錄。
// Colab 透過 GitHub 路徑直接開檔，不經過任何人的 Google Drive。
const GH = {
  owner: 'wemee',
  repo: 'wemee.github.io',
  branch: 'main',
  dir: 'notebooks',
} as const;

/** notebook 相對 notebooks/ 的路徑，例如 'python/matplotlib/01-basics.ipynb' */
export const colabUrl = (notebook: string): string =>
  `https://colab.research.google.com/github/${GH.owner}/${GH.repo}/blob/${GH.branch}/${GH.dir}/${notebook}`;

export const githubUrl = (notebook: string): string =>
  `https://github.com/${GH.owner}/${GH.repo}/blob/${GH.branch}/${GH.dir}/${notebook}`;

export type LabLesson = CollectionEntry<'lab'>;

/** 取得某模組所有「非草稿」課程，依 order 排序 */
export async function getLessons(
  track: string,
  module: string
): Promise<LabLesson[]> {
  const all = await getCollection('lab');
  return all
    .filter(
      (l) => l.data.track === track && l.data.module === module && !l.data.draft
    )
    .sort((a, b) => a.data.order - b.data.order);
}

/** 把 lesson collection id ('python/matplotlib/01-basics') 拆成路由參數 */
export function lessonParams(id: string): {
  track: string;
  module: string;
  lesson: string;
} {
  const [track, module, ...rest] = id.split('/');
  return { track, module, lesson: rest.join('/') };
}

export const lessonHref = (id: string): string => `/lab/${id}/`;

/** 檔案總管裡的名字：'03-self-attention' */
export const lessonFile = (id: string): string => lessonParams(id).lesson;

/**
 * 預覽圖大多是白底的線圖，在深色頁面上會翻成深底（.shot）。
 * 這幾張翻了會壞：熱圖的明暗會顛倒、照片會變底片。它們留在白紙上。
 */
const PHOTOS = ['llm/from-scratch/03-self-attention', 'ml/pytorch/08-capstone', 'cv/deep-vision/01-images-as-tensors', 'cv/deep-vision/02-cnn-cifar', 'cv/deep-vision/04-data-augmentation', 'cv/deep-vision/05-object-detection', 'cv/deep-vision/06-segmentation', 'cv/deep-vision/07-grad-cam', 'cv/deep-vision/08-project'];
export const onPaper = (id: string): boolean => id.startsWith('python/') || id.startsWith('diffusion/') || PHOTOS.includes(id);
