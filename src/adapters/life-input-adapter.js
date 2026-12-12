/**
 * Adapter Layer — Local Everyday Life Inputs (Photos, `Ctrl+V` Screenshots, and Typed Worries).
 * 100% browser-local memory (`URL.createObjectURL`), zero network transmission.
 */

import { createPoolItem } from '../domain/pool-item.js';

let customCounter = 1;

function currentClockLabel() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Convert selected or pasted image files/blobs into clean full-bleed `kind: 'photo'` PoolItems.
 */
export function createItemsFromImageFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f && /^image\//i.test(f.type || ''));
  const timeLabel = currentClockLabel();

  return files.map((file) => {
    const seq = customCounter++;
    const objectUrl =
      typeof URL?.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : `data:${file.type};base64,`;
    const rawName = (file.name || '').replace(/\.[^.]+$/, '').trim();
    const title = rawName && rawName !== 'image' ? rawName : `生活截圖 #${seq}`;

    return createPoolItem({
      id: `user-photo-${Date.now()}-${seq}`,
      kind: 'photo',
      title,
      sender: '🖼️ 生活畫面',
      timeLabel,
      imageUrl: objectUrl,
      source: 'local-photo',
    });
  });
}

/**
 * Turn a user-typed thought/worry into a primary floating stone PLUS 2 hidden causal
 * chain-split echoes waiting underwater so pressing & releasing the center metallic ball
 * multiplies the user's own worry too!
 */
export function createThoughtWithSplits(rawText = '') {
  const cleaned = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const seq = customCounter++;
  const rootKey = `custom-thought-${Date.now()}-${seq}`;
  const shortCore = cleaned.length > 22 ? `${cleaned.slice(0, 22)}…` : cleaned;
  const timeLabel = currentClockLabel();

  const surfaceItem = createPoolItem({
    id: rootKey,
    kind: 'thought',
    sender: '💭 今晚念頭',
    title: cleaned.slice(0, 56),
    timeLabel,
    accentColor: '#38bdf8',
    source: 'user-thought',
    chainKey: rootKey,
    parentChainKey: null,
    tier: 0,
  });

  const split1Key = `${rootKey}-s1`;
  const hiddenSplits = [
    createPoolItem({
      id: split1Key,
      kind: 'thought',
      sender: '💭 腦內回音',
      title: `越告訴自己別想「${shortCore}」就越清醒…`,
      timeLabel,
      accentColor: '#a78bfa',
      source: 'user-thought',
      chainKey: split1Key,
      parentChainKey: rootKey,
      tier: 1,
    }),
    createPoolItem({
      id: `${rootKey}-s2`,
      kind: 'thought',
      sender: '💭 衍生小劇場',
      title: `「${shortCore}」明天白天再處理真的不會怎樣嗎？`,
      timeLabel,
      accentColor: '#fb7185',
      source: 'user-thought',
      chainKey: `${rootKey}-s2`,
      parentChainKey: split1Key,
      tier: 2,
    }),
  ];

  return { surfaceItem, hiddenSplits };
}
