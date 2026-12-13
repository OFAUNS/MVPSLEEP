/**
 * Zero-dependency Shared Pet Core Synchronizer & PNG Icon Generator (`scripts/sync-pet-core.mjs`)
 *
 * 1. Copies `src/pet-core/*.js` -> `extensions/chrome-orb-pet/core/` (and `desktop/web/core/` when Phase 2 exists)
 *    so `src/pet-core/` remains the single source of truth across Chrome Extension & Windows Desktop Pet.
 * 2. Generates crisp translucent chrome-orb RGBA PNG icons (`icon-16.png`, `icon-48.png`, `icon-128.png`)
 *    using Node's built-in `zlib.deflateSync` (zero npm dependencies).
 */

import { mkdirSync, readdirSync, readFileSync, copyFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync, deflateRawSync } from 'node:zlib';

const ROOT = resolve(import.meta.dirname, '..');
const CORE_SRC = join(ROOT, 'src', 'pet-core');
const CHROME_EXT_DIR = join(ROOT, 'extensions', 'chrome-orb-pet');
const CHROME_CORE_DST = join(CHROME_EXT_DIR, 'core');
const CHROME_ICONS_DST = join(CHROME_EXT_DIR, 'icons');
const DESKTOP_DIR = join(ROOT, 'desktop');
const DOWNLOADS_DIR = join(ROOT, 'downloads');
const EXTENSION_ZIP_DST = join(DOWNLOADS_DIR, 'mvpsleep-orb-pet.zip');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(typeStr, dataBuf) {
  const typeBuf = Buffer.from(typeStr, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

/**
 * Render a minimal 3D translucent chrome-sphere RGBA PNG icon of `size x size`.
 */
function buildOrbIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = (size - 1) * 0.5;
  const cy = (size - 1) * 0.5;
  const r = size * 0.42;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // PNG filter type 0 (None)
    for (let x = 0; x < size; x += 1) {
      const dx = (x - cx) / r;
      const dy = (y - cy) / r;
      const d = Math.hypot(dx, dy);
      const px = rowStart + 1 + x * 4;

      if (d <= 1.04) {
        const edge = Math.max(0, Math.min(1, (1.04 - d) / 0.12));
        const sz = Math.sqrt(Math.max(0, 1 - Math.min(1, d * d)));
        // Specular key highlight upper-left + cyan chrome rim
        const hl = Math.exp(-((dx + 0.34) ** 2 + (dy + 0.36) ** 2) * 5.2);
        const rim = Math.pow(1 - sz, 1.8);
        const groove = 0.5 + 0.5 * Math.sin((dy * 10 + dx * 3) * 1.4);

        const red = Math.min(255, Math.round(28 + rim * 125 + hl * 225 + groove * 16));
        const green = Math.min(255, Math.round(115 + rim * 125 + hl * 165 + groove * 24));
        const blue = Math.min(255, Math.round(175 + rim * 80 + hl * 120 + groove * 26));
        const alpha = Math.round((0.84 + rim * 0.16) * edge * 255);

        raw[px] = red;
        raw[px + 1] = green;
        raw[px + 2] = blue;
        raw[px + 3] = alpha;
      } else if (d <= 1.32) {
        const halo = Math.exp(-(((d - 1.04) / 0.16) ** 2)) * 0.38;
        raw[px] = 72;
        raw[px + 1] = 205;
        raw[px + 2] = 252;
        raw[px + 3] = Math.round(halo * 255);
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function syncCoreTo(targetDir) {
  mkdirSync(targetDir, { recursive: true });
  const files = readdirSync(CORE_SRC).filter((f) => f.endsWith('.js'));
  for (const file of files) {
    copyFileSync(join(CORE_SRC, file), join(targetDir, file));
  }
  return files.length;
}

const syncedCount = syncCoreTo(CHROME_CORE_DST);
mkdirSync(CHROME_ICONS_DST, { recursive: true });
for (const size of [16, 48, 128]) {
  writeFileSync(join(CHROME_ICONS_DST, `icon-${size}.png`), buildOrbIconPng(size));
}

if (existsSync(DESKTOP_DIR)) {
  syncCoreTo(join(DESKTOP_DIR, 'web', 'core'));
  const desktopIconsDst = join(DESKTOP_DIR, 'icons');
  mkdirSync(desktopIconsDst, { recursive: true });
  for (const size of [32, 256]) {
    writeFileSync(join(desktopIconsDst, `icon-${size}.png`), buildOrbIconPng(size));
  }
}

function collectFilesRecursive(dir, relPrefix = '') {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    const rel = relPrefix ? `${relPrefix}/${name}` : name;
    if (statSync(full).isDirectory()) {
      out.push(...collectFilesRecursive(full, rel));
    } else {
      out.push({ full, rel });
    }
  }
  return out;
}

/**
 * Package `extensions/chrome-orb-pet/` into a standard cross-platform ZIP archive
 * (`downloads/mvpsleep-orb-pet.zip`) using pure Node `zlib.deflateRawSync`.
 */
function buildStandardZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.zipPath, 'utf8');
    const rawBytes = readFileSync(entry.full);
    const compressed = deflateRawSync(rawBytes, { level: 9 });
    const crc = crc32(rawBytes);

    const lfh = Buffer.alloc(30 + nameBytes.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(8, 8);      // Deflate
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(rawBytes.length, 22);
    lfh.writeUInt16LE(nameBytes.length, 26);
    nameBytes.copy(lfh, 30);

    const localOffset = offset;
    localParts.push(lfh, compressed);
    offset += lfh.length + compressed.length;

    const cd = Buffer.alloc(46 + nameBytes.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(rawBytes.length, 24);
    cd.writeUInt16LE(nameBytes.length, 28);
    cd.writeUInt32LE(localOffset, 42);
    nameBytes.copy(cd, 46);
    centralParts.push(cd);
  }

  const cdOffset = offset;
  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

mkdirSync(DOWNLOADS_DIR, { recursive: true });
const extFiles = collectFilesRecursive(CHROME_EXT_DIR).map((f) => ({
  full: f.full,
  zipPath: `mvpsleep-orb-pet/${f.rel}`,
}));
const zipBuf = buildStandardZip(extFiles);
writeFileSync(EXTENSION_ZIP_DST, zipBuf);

console.log(
  `Synced ${syncedCount} shared pet-core modules, generated 3 PNG icons, and packaged ${extFiles.length} files into downloads/mvpsleep-orb-pet.zip (${zipBuf.length} bytes).`
);
