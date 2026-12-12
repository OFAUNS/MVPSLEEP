/**
 * Domain Layer — Canonical `PoolItem` Schema, Polymorphic Random Shape Generator,
 * and Procedural Visual Poster Generator.
 *
 * Seam rule: Every upstream adapter outputs objects normalized through `createPoolItem()`.
 * Each `PoolItem` carries an organic or faceted `shape` descriptor (`blob`, `circle`,
 * `shard`, `capsule`, `pebble`) with its own dimensions, collision radius, and physical mass.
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

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hashString(input = '') {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministic PRNG from integer seed so unit tests are reproducible while every item gets a unique silhouette.
 */
function createSeededRng(seedInt) {
  let state = (Math.abs(seedInt) || 1234567) % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

/**
 * Build a convex irregular crystal/glass polygon CSS `clip-path` with `vertexCount` vertices.
 */
function buildCrystalPolygonCss(rng, vertexCount = 7) {
  const pts = [];
  for (let i = 0; i < vertexCount; i += 1) {
    const baseAngle = (i / vertexCount) * Math.PI * 2;
    const jitterAngle = baseAngle + (rng() - 0.5) * (Math.PI / vertexCount) * 0.85;
    const rad = 43 + rng() * 7; // 43%..50% from center (50%, 50%)
    const x = (50 + Math.cos(jitterAngle) * rad).toFixed(1);
    const y = (50 + Math.sin(jitterAngle) * rad).toFixed(1);
    pts.push(`${x}% ${y}%`);
  }
  return `polygon(${pts.join(', ')})`;
}

/**
 * Generate a unique random physical shape profile (silhouette + dimensions + collision radius + mass).
 */
export function buildRandomShapeProfile(seedInt, tuning = POOL_TUNING) {
  const rng = createSeededRng(seedInt);
  const archetypes = ['blob', 'shard', 'circle', 'pebble', 'capsule', 'gem'];
  const shapeType = archetypes[Math.floor(rng() * archetypes.length)];

  const minS = tuning.physics?.minSizeScale ?? 0.74;
  const maxS = tuning.physics?.maxSizeScale ?? 1.34;
  const sizeScale = Number((minS + rng() * (maxS - minS)).toFixed(3));
  const basePx = tuning.physics?.baseShapeSizePx ?? 112;

  let aspect = 1.0;
  let borderRadiusCss = '26px';
  let clipPathCss = 'none';

  if (shapeType === 'blob') {
    aspect = 1.04 + rng() * 0.22;
    const r = Array.from({ length: 8 }, () => Math.round(33 + rng() * 36));
    borderRadiusCss = `${r[0]}% ${100 - r[0]}% ${r[1]}% ${100 - r[1]}% / ${r[2]}% ${r[3]}% ${100 - r[3]}% ${100 - r[2]}%`;
  } else if (shapeType === 'pebble') {
    aspect = 0.84 + rng() * 0.18;
    const a = Math.round(54 + rng() * 20);
    const b = Math.round(36 + rng() * 24);
    borderRadiusCss = `${a}% ${100 - a}% ${b}% ${100 - b}% / ${b}% ${a}% ${100 - a}% ${100 - b}%`;
  } else if (shapeType === 'circle') {
    aspect = 1.0;
    borderRadiusCss = '50%';
  } else if (shapeType === 'capsule') {
    aspect = 1.34 + rng() * 0.24;
    borderRadiusCss = '999px';
  } else if (shapeType === 'shard') {
    aspect = 0.94 + rng() * 0.24;
    borderRadiusCss = '0px';
    clipPathCss = buildCrystalPolygonCss(rng, 7);
  } else {
    // 'gem' (6-sided irregular faceted glass)
    aspect = 0.92 + rng() * 0.22;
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
 * Generate a rich visual SVG data-URI artwork for mails without external raster images.
 */
export function buildVisualPosterDataUri({ sender = '', accentColor = '#38bdf8', seed = 0 }) {
  const variant = Math.abs(seed) % 5;
  const palettes = [
    ['#0b192c', '#0369a1', '#38bdf8', '#e0f2fe'],
    ['#1e1b4b', '#6d28d9', '#c084fc', '#fde68a'],
    ['#064e3b', '#0d9488', '#5eead4', '#fef08a'],
    ['#3b0764', '#be185d', '#fb7185', '#fed7aa'],
    ['#172554', '#1d4ed8', '#fbbf24', '#bae6fd'],
  ];
  const [bg0, bg1, c1, c2] = palettes[variant];
  const shortTag = escapeXml((sender || 'MAIL').slice(0, 10));

  let motifSvg = '';
  if (variant === 0) {
    motifSvg = `
      <circle cx="170" cy="70" r="34" fill="${c2}" opacity="0.9"/>
      <path d="M0 124 Q70 98 140 124 T260 124 L260 220 L0 220 Z" fill="${c1}" opacity="0.5"/>
      <path d="M0 148 Q90 128 180 148 T260 148 L260 220 L0 220 Z" fill="${bg0}" opacity="0.76"/>
    `;
  } else if (variant === 1) {
    motifSvg = `
      <rect x="76" y="42" width="108" height="122" rx="18" fill="${c1}" opacity="0.34" transform="rotate(11 130 103)"/>
      <rect x="68" y="46" width="104" height="116" rx="18" fill="${c2}" opacity="0.88" transform="rotate(-7 120 104)"/>
      <circle cx="120" cy="102" r="24" fill="${bg1}"/>
      <path d="M109 102 L118 111 L134 93" stroke="${c2}" stroke-width="5.5" fill="none" stroke-linecap="round"/>
    `;
  } else if (variant === 2) {
    motifSvg = `
      <circle cx="130" cy="108" r="58" fill="${c1}" opacity="0.26"/>
      <circle cx="130" cy="108" r="38" fill="${c1}" opacity="0.48"/>
      <polygon points="121,88 121,128 152,108" fill="${c2}"/>
    `;
  } else if (variant === 3) {
    motifSvg = `
      <rect x="64" y="76" width="36" height="140" rx="6" fill="${c1}" opacity="0.45"/>
      <rect x="108" y="48" width="46" height="168" rx="6" fill="${c1}" opacity="0.72"/>
      <rect x="162" y="88" width="34" height="128" rx="6" fill="${c1}" opacity="0.4"/>
      <circle cx="82" cy="52" r="18" fill="${c2}" opacity="0.9"/>
    `;
  } else {
    motifSvg = `
      <polygon points="118,32 214,74 172,176 62,142" fill="${c1}" opacity="0.46"/>
      <polygon points="142,46 226,102 178,184 92,134" fill="${c2}" opacity="0.72"/>
      <circle cx="130" cy="84" r="16" fill="#ffffff" opacity="0.82"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220" width="260" height="220">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg0}"/>
        <stop offset="100%" stop-color="${bg1}"/>
      </linearGradient>
    </defs>
    <rect width="260" height="220" fill="url(#g)"/>
    ${motifSvg}
    <text x="130" y="196" text-anchor="middle" fill="rgba(248,250,252,0.88)" font-family="system-ui,sans-serif" font-size="12" font-weight="600">${shortTag}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

let autoSeq = 1;

/**
 * Normalize raw adapter data into an immutable `PoolItem` with a polymorphic `shape`.
 */
export function createPoolItem(raw = {}) {
  const id = String(raw.id || `item-${Date.now()}-${autoSeq++}`);
  const title = String(raw.title || '未命名信件').replace(/\s+/g, ' ').trim().slice(0, 68);
  const sender = String(raw.sender || 'Inbox').replace(/\s+/g, ' ').trim().slice(0, 28);
  const timeLabel = String(raw.timeLabel || '').trim();
  const source = raw.source || 'mock';
  const seed = hashString(`${id}:${sender}:${title}`);
  const accentColor = raw.accentColor || ACCENT_PALETTE[seed % ACCENT_PALETTE.length];

  const hasRealImage = Boolean(raw.imageUrl && String(raw.imageUrl).trim());
  const imageUrl = hasRealImage
    ? String(raw.imageUrl).trim()
    : buildVisualPosterDataUri({ sender, accentColor, seed });

  const shape = raw.shape && Object.isFrozen(raw.shape)
    ? raw.shape
    : buildRandomShapeProfile(seed);

  return Object.freeze({
    id,
    title,
    sender,
    timeLabel,
    imageUrl,
    hasRealImage,
    accentColor,
    source,
    shape,
  });
}
