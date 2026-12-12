/**
 * Domain Layer — Canonical `PoolItem` Schema, Polymorphic Random Shape Generator,
 * and Everyday Life / Late-Night Inner-Theater Backdrop Generator.
 *
 * Supports two distinct visual presentation modes via `kind`:
 * - `'photo'`: Real user photo or screenshot -> clean unobstructed full-bleed imagery
 * - `'thought'` | `'record'`: Everyday inner-theater thought, custom typed worry, or local
 *   ChatGPT/Google history snippet -> atmospheric glass artwork + readable face text!
 */

import { POOL_TUNING } from '../config/tuning.js';

const ACCENT_PALETTE = [
  '#38bdf8', // Sky Cyan
  '#f59e0b', // Amber Gold
  '#a78bfa', // Violet Glow
  '#34d399', // Emerald Mint
  '#fb7185', // Coral Rose
  '#60a5fa', // Sapphire Blue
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

function buildCrystalPolygonCss(rng, vertexCount = 7) {
  const pts = [];
  for (let i = 0; i < vertexCount; i += 1) {
    const baseAngle = (i / vertexCount) * Math.PI * 2;
    const jitterAngle = baseAngle + (rng() - 0.5) * (Math.PI / vertexCount) * 0.72;
    const rad = 44 + rng() * 6;
    const x = (50 + Math.cos(jitterAngle) * rad).toFixed(1);
    const y = (50 + Math.sin(jitterAngle) * rad).toFixed(1);
    pts.push(`${x}% ${y}%`);
  }
  return `polygon(${pts.join(', ')})`;
}

export function buildRandomShapeProfile(seedInt, tuning = POOL_TUNING) {
  const rng = createSeededRng(seedInt);
  const archetypes = ['blob', 'shard', 'circle', 'pebble', 'capsule', 'gem'];
  const shapeType = archetypes[Math.floor(rng() * archetypes.length)];

  const minS = tuning.physics?.minSizeScale ?? 0.78;
  const maxS = tuning.physics?.maxSizeScale ?? 1.32;
  const sizeScale = Number((minS + rng() * (maxS - minS)).toFixed(3));
  const basePx = tuning.physics?.baseShapeSizePx ?? 122;

  let aspect = 1.0;
  let borderRadiusCss = '26px';
  let clipPathCss = 'none';

  if (shapeType === 'blob') {
    aspect = 1.06 + rng() * 0.22;
    const r = Array.from({ length: 4 }, () => Math.round(35 + rng() * 32));
    borderRadiusCss = `${r[0]}% ${100 - r[0]}% ${r[1]}% ${100 - r[1]}% / ${r[2]}% ${r[3]}% ${100 - r[3]}% ${100 - r[2]}%`;
  } else if (shapeType === 'pebble') {
    aspect = 0.88 + rng() * 0.18;
    const a = Math.round(52 + rng() * 20);
    const b = Math.round(38 + rng() * 22);
    borderRadiusCss = `${a}% ${100 - a}% ${b}% ${100 - b}% / ${b}% ${a}% ${100 - a}% ${100 - b}%`;
  } else if (shapeType === 'circle') {
    aspect = 1.0;
    borderRadiusCss = '50%';
  } else if (shapeType === 'capsule') {
    aspect = 1.32 + rng() * 0.22;
    borderRadiusCss = '999px';
  } else if (shapeType === 'shard') {
    aspect = 0.96 + rng() * 0.22;
    borderRadiusCss = '0px';
    clipPathCss = buildCrystalPolygonCss(rng, 7);
  } else {
    aspect = 0.95 + rng() * 0.2;
    borderRadiusCss = '0px';
    clipPathCss = buildCrystalPolygonCss(rng, 6);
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

/**
 * Generate soft, atmospheric abstract glass backdrop SVG so text overlaid on `thought` / `record`
 * stones remains effortlessly legible while glowing like jewel-toned river glass.
 */
export function buildThoughtBackdropDataUri({ seed = 0, isDerivative = false }) {
  const variant = Math.abs(seed) % 6;
  const palettes = [
    ['#0b1d35', '#0e4f79', '#38bdf8'],
    ['#1d1642', '#4c1d95', '#c084fc'],
    ['#082f2c', '#0f5e59', '#34d399'],
    ['#36102c', '#831843', '#fb7185'],
    ['#2b1c0c', '#78350f', '#fbbf24'],
    ['#0f1e45', '#1e3a8a', '#60a5fa'],
  ];
  const [bg0, bg1, glow] = palettes[variant];
  const orbOpacity = isDerivative ? '0.32' : '0.24';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220" width="260" height="220">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg0}"/>
        <stop offset="100%" stop-color="${bg1}"/>
      </linearGradient>
    </defs>
    <rect width="260" height="220" fill="url(#g)"/>
    <circle cx="196" cy="54" r="58" fill="${glow}" opacity="${orbOpacity}"/>
    <circle cx="52" cy="176" r="64" fill="${glow}" opacity="0.14"/>
    <path d="M0 148 Q85 124 170 148 T260 146 L260 220 L0 220 Z" fill="${bg0}" opacity="0.52"/>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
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

  const imageUrl = hasRealImage
    ? String(raw.imageUrl).trim()
    : buildThoughtBackdropDataUri({ seed, isDerivative: tier > 0 });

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
