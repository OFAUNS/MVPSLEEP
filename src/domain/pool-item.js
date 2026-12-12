/**
 * Domain Layer — Canonical `PoolItem` Schema & Organic Surface-Tension Liquid Droplet Generator.
 *
 * Visual Philosophy (A + B + C):
 * - 100% pure smooth surface-tension liquid curves (`clipPathCss: 'none'` — zero sharp straight polygons).
 * - `'photo'`: Real user photo or pasted screenshot wrapped inside a glossy, jelly-deformable liquid membrane.
 * - `'thought'` | `'record'`: Pure translucent liquid-glass droplet (`imageUrl: ''`) letting live WebGL2
 *   water ripples & caustics refract directly through its body, with subtractive ephemeral text.
 */

import { POOL_TUNING } from '../config/tuning.js';

const ACCENT_PALETTE = [
  '#38bdf8', // Sky Cyan
  '#67e8f9', // Aqua Ice
  '#a78bfa', // Bioluminescent Violet
  '#34d399', // Seafoam Mint
  '#fb7185', // Coral Glow
  '#60a5fa', // Deep Azure
];

function hashString(input = '') {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function createSeededRng(seedInt) {
  let state = (Math.abs(seedInt) || 1234567) % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/**
 * Generate 100% smooth surface-tension fluid droplet silhouettes (zero straight-edge polygons).
 */
export function buildRandomShapeProfile(seedInt, tuning = POOL_TUNING) {
  const rng = createSeededRng(seedInt);
  const archetypes = ['droplet', 'jelly-blob', 'bubble', 'ovoid', 'liquid-pill'];
  const shapeType = archetypes[Math.floor(rng() * archetypes.length)];

  const minS = tuning.physics?.minSizeScale ?? 0.78;
  const maxS = tuning.physics?.maxSizeScale ?? 1.30;
  const sizeScale = Number((minS + rng() * (maxS - minS)).toFixed(3));
  const basePx = tuning.physics?.baseShapeSizePx ?? 118;

  let aspect = 1.0;
  let borderRadiusCss = '50%';
  const clipPathCss = 'none';

  if (shapeType === 'droplet') {
    aspect = 0.94 + rng() * 0.16;
    const a = Math.round(42 + rng() * 22);
    const b = Math.round(38 + rng() * 24);
    const c = Math.round(44 + rng() * 20);
    const d = Math.round(36 + rng() * 24);
    borderRadiusCss = `${a}% ${100 - a}% ${b}% ${100 - b}% / ${c}% ${d}% ${100 - d}% ${100 - c}%`;
  } else if (shapeType === 'jelly-blob') {
    aspect = 1.05 + rng() * 0.22;
    const r = Array.from({ length: 4 }, () => Math.round(37 + rng() * 26));
    borderRadiusCss = `${r[0]}% ${100 - r[0]}% ${r[1]}% ${100 - r[1]}% / ${r[2]}% ${r[3]}% ${100 - r[3]}% ${100 - r[2]}%`;
  } else if (shapeType === 'bubble') {
    aspect = 1.0;
    borderRadiusCss = '50%';
  } else if (shapeType === 'ovoid') {
    aspect = 0.88 + rng() * 0.18;
    const a = Math.round(50 + rng() * 16);
    const b = Math.round(40 + rng() * 18);
    borderRadiusCss = `${a}% ${100 - a}% ${b}% ${100 - b}% / ${b}% ${a}% ${100 - a}% ${100 - b}%`;
  } else {
    // 'liquid-pill'
    aspect = 1.26 + rng() * 0.22;
    borderRadiusCss = '999px';
  }

  const widthPx = Math.round(basePx * sizeScale * Math.sqrt(aspect));
  const heightPx = Math.round((basePx * sizeScale) / Math.sqrt(aspect));
  const collisionRadiusPx = Math.round(Math.sqrt(widthPx * heightPx) * 0.44);
  const mass = Number((sizeScale * sizeScale).toFixed(3));

  return Object.freeze({
    shapeType,
    sizeScale,
    widthPx,
    heightPx,
    collisionRadiusPx,
    mass,
    borderRadiusCss,
    clipPathCss,
  });
}

let autoSeq = 1;

/**
 * Normalize raw adapter data into an immutable `PoolItem`.
 */
export function createPoolItem(raw = {}) {
  const id = String(raw.id || `item-${Date.now()}-${autoSeq++}`);
  const title = String(raw.title || '睡前的一個念頭').replace(/\s+/g, ' ').trim().slice(0, 72);
  const sender = String(raw.sender || raw.badge || '日常碎片').replace(/\s+/g, ' ').trim().slice(0, 26);
  const timeLabel = String(raw.timeLabel || '').trim();
  const source = raw.source || 'theater';
  const hasRealImage = Boolean(raw.imageUrl && String(raw.imageUrl).trim());
  const kind = raw.kind || (hasRealImage ? 'photo' : 'thought');

  const chainKey = raw.chainKey ? String(raw.chainKey) : null;
  const parentChainKey = raw.parentChainKey ? String(raw.parentChainKey) : null;
  const tier = Number(raw.tier || 0);

  const seed = hashString(`${id}:${sender}:${title}`);
  const accentColor = raw.accentColor || ACCENT_PALETTE[seed % ACCENT_PALETTE.length];

  // Photo items carry their real image URL; thought/record items stay transparent for pure liquid-glass refraction
  const imageUrl = hasRealImage ? String(raw.imageUrl).trim() : '';

  const shape = raw.shape && Object.isFrozen(raw.shape)
    ? raw.shape
    : buildRandomShapeProfile(seed);

  return Object.freeze({
    id,
    kind,
    title,
    sender,
    timeLabel,
    imageUrl,
    hasRealImage,
    accentColor,
    source,
    chainKey,
    parentChainKey,
    tier,
    shape,
  });
}
