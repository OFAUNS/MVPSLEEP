/**
 * Domain Layer — Canonical `PoolItem` Schema & Procedural Visual Artwork Cover Generator.
 *
 * Seam rule: Every upstream adapter (Gmail API, local dropped image, mock dataset, or future APIs)
 * MUST output objects normalized through `createPoolItem()`. Downstream physics and renderers
 * depend ONLY on this shape.
 */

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
 * Generate a rich, photographic/illustration-style SVG data-URI cover for emails
 * that don't carry an external raster image, so floating objects always look like
 * vivid visual postcards/tiles rather than plain text boxes.
 */
export function buildVisualPosterDataUri({ title = '', sender = '', accentColor = '#38bdf8', seed = 0 }) {
  const variant = Math.abs(seed) % 5;
  const palettes = [
    ['#0f172a', '#0284c7', '#38bdf8', '#bae6fd'],
    ['#1e1b4b', '#6d28d9', '#c084fc', '#fde68a'],
    ['#064e3b', '#0d9488', '#5eead4', '#fef08a'],
    ['#3b0764', '#be185d', '#fb7185', '#fed7aa'],
    ['#172554', '#1d4ed8', '#fbbf24', '#e0f2fe'],
  ];
  const [bg0, bg1, c1, c2] = palettes[variant];
  const shortTag = escapeXml((sender || 'MAIL').slice(0, 12));

  let motifSvg = '';
  if (variant === 0) {
    // Horizon sun/moon reflection over waves
    motifSvg = `
      <circle cx="195" cy="64" r="30" fill="${c2}" opacity="0.9"/>
      <path d="M0 112 Q70 94 140 112 T280 112 L280 180 L0 180 Z" fill="${c1}" opacity="0.45"/>
      <path d="M0 134 Q90 118 180 134 T280 134 L280 180 L0 180 Z" fill="${bg0}" opacity="0.72"/>
      <rect x="172" y="118" width="46" height="4" rx="2" fill="${c2}" opacity="0.7"/>
      <rect x="180" y="128" width="30" height="3" rx="1.5" fill="${c2}" opacity="0.45"/>
    `;
  } else if (variant === 1) {
    // Geometric parcel / shopping / ticket artwork
    motifSvg = `
      <rect x="148" y="34" width="96" height="112" rx="14" fill="${c1}" opacity="0.28" transform="rotate(8 196 90)"/>
      <rect x="136" y="38" width="94" height="106" rx="14" fill="${c2}" opacity="0.85" transform="rotate(-6 183 91)"/>
      <circle cx="183" cy="84" r="22" fill="${bg1}"/>
      <path d="M173 84 L181 92 L196 76" stroke="${c2}" stroke-width="5" fill="none" stroke-linecap="round"/>
    `;
  } else if (variant === 2) {
    // Audio / waveform / streaming media poster
    motifSvg = `
      <circle cx="190" cy="90" r="54" fill="${c1}" opacity="0.22"/>
      <circle cx="190" cy="90" r="36" fill="${c1}" opacity="0.42"/>
      <polygon points="182,72 182,108 210,90" fill="${c2}"/>
      <rect x="26" y="128" width="10" height="24" rx="4" fill="${c1}" opacity="0.7"/>
      <rect x="44" y="112" width="10" height="40" rx="4" fill="${c2}" opacity="0.85"/>
      <rect x="62" y="120" width="10" height="32" rx="4" fill="${c1}" opacity="0.7"/>
      <rect x="80" y="132" width="10" height="20" rx="4" fill="${c1}" opacity="0.5"/>
    `;
  } else if (variant === 3) {
    // Late-night notification / calendar skyline
    motifSvg = `
      <rect x="136" y="54" width="34" height="126" rx="4" fill="${c1}" opacity="0.4"/>
      <rect x="176" y="34" width="44" height="146" rx="4" fill="${c1}" opacity="0.65"/>
      <rect x="226" y="72" width="32" height="108" rx="4" fill="${c1}" opacity="0.35"/>
      <circle cx="72" cy="62" r="20" fill="${c2}" opacity="0.88"/>
      <circle cx="80" cy="56" r="17" fill="${bg1}"/>
    `;
  } else {
    // Abstract glowing glass prisms
    motifSvg = `
      <polygon points="150,28 242,62 204,154 122,126" fill="${c1}" opacity="0.42"/>
      <polygon points="178,40 256,88 212,162 146,118" fill="${c2}" opacity="0.68"/>
      <circle cx="164" cy="68" r="14" fill="#ffffff" opacity="0.8"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 180" width="280" height="180">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg0}"/>
        <stop offset="100%" stop-color="${bg1}"/>
      </linearGradient>
    </defs>
    <rect width="280" height="180" fill="url(#g)"/>
    ${motifSvg}
    <rect x="18" y="18" width="96" height="24" rx="12" fill="rgba(15,23,42,0.58)"/>
    <circle cx="32" cy="30" r="5" fill="${escapeXml(accentColor)}"/>
    <text x="44" y="34" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="11" font-weight="600">${shortTag}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

let autoSeq = 1;

/**
 * Normalize raw adapter data into an immutable `PoolItem`.
 */
export function createPoolItem(raw = {}) {
  const id = String(raw.id || `item-${Date.now()}-${autoSeq++}`);
  const title = String(raw.title || '未命名信件').replace(/\s+/g, ' ').trim().slice(0, 64);
  const sender = String(raw.sender || 'Inbox').replace(/\s+/g, ' ').trim().slice(0, 28);
  const timeLabel = String(raw.timeLabel || '').trim();
  const source = raw.source || 'mock';
  const seed = hashString(`${id}:${sender}:${title}`);
  const accentColor = raw.accentColor || ACCENT_PALETTE[seed % ACCENT_PALETTE.length];

  const hasRealImage = Boolean(raw.imageUrl && String(raw.imageUrl).trim());
  const imageUrl = hasRealImage
    ? String(raw.imageUrl).trim()
    : buildVisualPosterDataUri({ title, sender, accentColor, seed });

  return Object.freeze({
    id,
    title,
    sender,
    timeLabel,
    imageUrl,
    hasRealImage,
    accentColor,
    source,
  });
}
