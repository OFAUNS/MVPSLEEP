/**
 * Adapter Layer — Zero-Dependency Local History Archive Adapter
 * Parses locally dropped or selected:
 * 1. ChatGPT Export (`.zip` or `conversations.json` — strictly human `author.role === "user"`)
 * 2. Google Takeout (`.zip`, `MyActivity.json` / `我的活動.json`, or default `MyActivity.html` / `我的活動.html`
 *    covering Gemini Apps, Google Search, and YouTube)
 * Completely in local browser memory using native `DecompressionStream("deflate-raw")`.
 */

import { createPoolItem } from '../domain/pool-item.js';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

const TAKEOUT_PREFIXES = [
  /^Prompted\s+/i,
  /^Searched for\s+/i,
  /^Watched\s+/i,
  /^Visited\s+/i,
  /^Used\s+/i,
  /^輸入提示[：:\s]*/,
  /^查詢了[「"]?/,
  /^搜尋了[「"]?/,
  /^觀看了\s*/,
  /^造訪了\s*/,
];

async function inflateRaw(compressedUint8) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writeDone = writer
    .write(compressedUint8)
    .then(() => writer.close())
    .catch(() => {});

  const chunks = [];
  let total = 0;
  const reader = ds.readable.getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await writeDone;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function extractActivityEntriesFromZip(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);
  const decoder = new TextDecoder('utf-8');

  let eocdPos = -1;
  const minPos = Math.max(0, view.byteLength - 65557);
  for (let p = view.byteLength - 22; p >= minPos; p -= 1) {
    if (view.getUint32(p, true) === EOCD_SIG) {
      eocdPos = p;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('無法辨識 ZIP 結構');
  }

  const cdSize = view.getUint32(eocdPos + 12, true);
  const cdOffset = view.getUint32(eocdPos + 16, true);
  const cdEnd = Math.min(view.byteLength, cdOffset + cdSize);

  const extracted = [];
  let ptr = cdOffset;

  while (ptr + 46 <= cdEnd) {
    if (view.getUint32(ptr, true) !== CD_SIG) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const lfhOffset = view.getUint32(ptr + 42, true);

    const entryName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    const lower = entryName.toLowerCase();
    const isRelevantText =
      !entryName.endsWith('/') &&
      (lower.endsWith('.json') || lower.endsWith('.html') || lower.endsWith('.htm')) &&
      (/conversations(-\d+)?\.json$/i.test(lower) ||
        /my\s*activity|myactivity|我的活動|活動記錄|gemini|search|搜尋|youtube/i.test(lower));

    if (!isRelevantText) continue;
    if (lfhOffset + 30 > view.byteLength || view.getUint32(lfhOffset, true) !== LFH_SIG) continue;

    const lfhNameLen = view.getUint16(lfhOffset + 26, true);
    const lfhExtraLen = view.getUint16(lfhOffset + 28, true);
    const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > view.byteLength) continue;

    const slice = bytes.subarray(dataStart, dataEnd);
    let plainBytes;
    if (method === 0) {
      plainBytes = slice;
    } else if (method === 8) {
      plainBytes = await inflateRaw(slice);
    } else {
      continue;
    }

    let text = decoder.decode(plainBytes);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    extracted.push({ name: entryName, text });
  }

  return extracted;
}

function formatClock(tsMs) {
  if (!Number.isFinite(tsMs)) return '';
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

function isLateNightHour(tsMs) {
  const h = new Date(tsMs).getHours();
  return h >= 22 || h <= 4;
}

function parseChatGptJsonToRawRecords(parsed) {
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.conversations)
      ? parsed.conversations
      : [];
  const out = [];

  for (const conv of list) {
    if (!conv?.mapping) continue;
    const fallbackTitle = typeof conv.title === 'string' ? conv.title : '';
    for (const node of Object.values(conv.mapping)) {
      const msg = node?.message;
      if (!msg || msg?.author?.role !== 'user') continue;
      if (msg?.metadata?.is_user_system_message === true) continue;
      if (msg?.content?.content_type === 'user_editable_context') continue;

      const ts = msg.create_time;
      if (typeof ts !== 'number' || !Number.isFinite(ts) || ts < 946684800) continue;

      const parts = Array.isArray(msg.content?.parts) ? msg.content.parts : [];
      const text = parts
        .map((p) => (typeof p === 'string' ? p : p?.text || ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      const snippet = (text || fallbackTitle || '').slice(0, 52);
      if (!snippet) continue;

      out.push({
        timestampMs: Math.round(ts * 1000),
        badge: '🤖 ChatGPT',
        accentColor: '#34d399',
        title: snippet,
      });
    }
  }
  return out;
}

function classifyGoogleHeader(header = '', products = []) {
  const joined = `${header} ${(products || []).join(' ')}`.toLowerCase();
  if (/(gemini|bard)/i.test(joined)) return { badge: '✨ Gemini', accentColor: '#60a5fa' };
  if (/youtube/i.test(joined)) return { badge: '▶️ YouTube', accentColor: '#fb7185' };
  if (/(search|搜尋|chrome)/i.test(joined)) return { badge: '🔍 Google 搜尋', accentColor: '#f59e0b' };
  return { badge: '🌐 Google 紀錄', accentColor: '#38bdf8' };
}

function cleanTakeoutTitle(raw = '') {
  let t = String(raw).replace(/\s+/g, ' ').trim();
  for (const re of TAKEOUT_PREFIXES) {
    t = t.replace(re, '');
  }
  return t.replace(/[」"]$/, '').trim().slice(0, 52);
}

function parseTakeoutTimestamp(line = '') {
  const norm = line.replace(/[\u202f\u00a0]/g, ' ').trim();
  const zh = norm.match(
    /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(午夜|凌晨|清晨|早上|上午|中午|下午|傍晚|晚上)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(?:(?:GMT|UTC)\s*([+-]\d{1,2})(?::?(\d{2}))?)?/i
  );
  if (zh) {
    let hour = Number(zh[5]);
    const period = zh[4] || '';
    if ((period === '下午' || period === '傍晚' || period === '晚上') && hour < 12) hour += 12;
    else if (period === '中午' && hour < 11) hour += 12;
    else if ((period === '午夜' || period === '凌晨' || period === '清晨' || period === '早上' || period === '上午') && hour === 12) hour = 0;
    const tzH = zh[8] !== undefined ? Number(zh[8]) : 8;
    const tzM = zh[9] !== undefined ? Number(zh[9]) : 0;
    const totalOffsetMin = tzH * 60 + (tzH < 0 ? -1 : 1) * tzM;
    return (
      Date.UTC(Number(zh[1]), Number(zh[2]) - 1, Number(zh[3]), hour, Number(zh[6]), Number(zh[7] || 0)) -
      totalOffsetMin * 60000
    );
  }

  const cleanedEn = norm.replace(/\bGMT([+-]\d{1,2})(?::(\d{2}))?\b/i, (_, h, m) => {
    const sign = h.startsWith('-') ? '-' : '+';
    return `${sign}${String(Math.abs(Number(h))).padStart(2, '0')}:${m || '00'}`;
  });
  const parsed = Date.parse(cleanedEn);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function parseTakeoutJsonToRawRecords(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item?.time) continue;
    const ts = Date.parse(item.time);
    if (!Number.isFinite(ts)) continue;
    const title = cleanTakeoutTitle(item.title || item.header || '');
    if (!title) continue;
    const { badge, accentColor } = classifyGoogleHeader(item.header, item.products);
    out.push({ timestampMs: ts, badge, accentColor, title });
  }
  return out;
}

function decodeEntities(html = '') {
  return html
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function parseTakeoutHtmlToRawRecords(htmlText, fallbackHeader = '') {
  const blocks = htmlText.includes('outer-cell')
    ? htmlText.split(/<div[^>]*class="[^"]*outer-cell[^"]*"[^>]*>/i).slice(1)
    : [htmlText];
  const out = [];

  for (const block of blocks) {
    const headerMatch = block.match(/class="[^"]*mdl-typography--title[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
    const header = headerMatch
      ? decodeEntities(headerMatch[1].replace(/<[^>]+>/g, ' ')).trim()
      : fallbackHeader;

    const contentMatch = block.match(/<div[^>]*class="[^"]*content-cell[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    if (!contentMatch) continue;

    const lines = contentMatch[1]
      .split(/<br\s*\/?>/i)
      .map((l) => decodeEntities(l.replace(/<[^>]+>/g, ' ')).trim())
      .filter(Boolean);

    if (lines.length < 2) continue;

    let ts = NaN;
    let timeIdx = -1;
    for (let i = lines.length - 1; i >= 1; i -= 1) {
      const cand = parseTakeoutTimestamp(lines[i]);
      if (Number.isFinite(cand)) {
        ts = cand;
        timeIdx = i;
        break;
      }
    }
    if (!Number.isFinite(ts)) continue;

    const title = cleanTakeoutTitle(lines.slice(0, timeIdx).join(' '));
    if (!title) continue;
    const { badge, accentColor } = classifyGoogleHeader(header);
    out.push({ timestampMs: ts, badge, accentColor, title });
  }
  return out;
}

function parseTextEntry(name, text) {
  const trimmed = text.charCodeAt(0) === 0xfeff ? text.slice(1).trim() : text.trim();
  if (!trimmed) return [];

  const lower = name.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm') || trimmed.startsWith('<')) {
    const parts = name.split(/[\\/]/);
    const folder = parts.length >= 2 ? parts[parts.length - 2] : '';
    return parseTakeoutHtmlToRawRecords(trimmed, folder);
  }

  const parsed = JSON.parse(trimmed);
  const sample = Array.isArray(parsed) ? parsed[0] : parsed?.conversations?.[0];
  if (sample && (sample.mapping || sample.conversation_id)) {
    return parseChatGptJsonToRawRecords(parsed);
  }
  if (Array.isArray(parsed) && parsed[0]?.time) {
    return parseTakeoutJsonToRawRecords(parsed);
  }
  return [];
}

async function readAsArrayBuffer(fileLike) {
  if (fileLike.buffer instanceof ArrayBuffer) return fileLike.buffer;
  if (typeof fileLike.arrayBuffer === 'function') return fileLike.arrayBuffer();
  throw new Error('無法讀取檔案內容');
}

async function readAsText(fileLike) {
  if (typeof fileLike.content === 'string') return fileLike.content;
  if (typeof fileLike.text === 'function') return fileLike.text();
  return new TextDecoder('utf-8').decode(await readAsArrayBuffer(fileLike));
}

/**
 * Convert dropped/selected `.zip`, `.json`, or `.html` history exports into polymorphic `PoolItem[]`,
 * prioritizing late-night (22:00–04:59) and recent records (capped to most relevant 80 items for smooth play).
 */
export async function parseArchiveFilesToPoolItems(fileList, { maxItems = 80 } = {}) {
  const files = Array.from(fileList || []).filter((f) =>
    /\.(zip|json|html|htm)$/i.test(f?.name || '')
  );
  const rawRecords = [];

  for (const file of files) {
    const name = file.name || 'export';
    if (name.toLowerCase().endsWith('.zip')) {
      const ab = await readAsArrayBuffer(file);
      const entries = await extractActivityEntriesFromZip(ab);
      for (const entry of entries) {
        rawRecords.push(...parseTextEntry(entry.name, entry.text));
      }
    } else {
      const text = await readAsText(file);
      rawRecords.push(...parseTextEntry(name, text));
    }
  }

  // Deduplicate & prioritize late-night thoughts + most recent timestamps
  const seen = new Set();
  const unique = [];
  for (const rec of rawRecords) {
    const key = `${rec.badge}:${Math.floor(rec.timestampMs / 1000)}:${rec.title.slice(0, 16)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(rec);
  }

  unique.sort((a, b) => {
    const aLate = isLateNightHour(a.timestampMs) ? 1 : 0;
    const bLate = isLateNightHour(b.timestampMs) ? 1 : 0;
    if (aLate !== bLate) return bLate - aLate;
    return b.timestampMs - a.timestampMs;
  });

  return unique.slice(0, maxItems).map((rec, idx) =>
    createPoolItem({
      id: `record-${rec.timestampMs}-${idx}`,
      kind: 'record',
      sender: rec.badge,
      title: rec.title,
      timeLabel: formatClock(rec.timestampMs),
      accentColor: rec.accentColor,
      source: 'local-archive',
    })
  );
}
