/**
 * Adapter Layer — Local Image File Drop Adapter
 * Converts dropped or selected local image files into floating `PoolItem` objects.
 */

import { createPoolItem } from '../domain/pool-item.js';

export function convertImageFilesToPoolItems(fileList) {
  const files = Array.from(fileList || []).filter((f) => f && /^image\//i.test(f.type || ''));
  const now = new Date();
  const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return files.map((file, idx) => {
    const objectUrl = URL.createObjectURL(file);
    const cleanName = (file.name || '圖片').replace(/\.[^.]+$/, '');
    return createPoolItem({
      id: `local-img-${Date.now()}-${idx}`,
      title: cleanName,
      sender: '本機圖片',
      timeLabel,
      imageUrl: objectUrl,
      source: 'local-image',
    });
  });
}
