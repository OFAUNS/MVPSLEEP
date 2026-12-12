/**
 * Adapter Layer — Google Identity Services OAuth 2.0 + Gmail Readonly Adapter.
 *
 * Security & Privacy Invariants:
 * - Requests ONLY `https://www.googleapis.com/auth/gmail.readonly`.
 * - Never stores access tokens to disk/localStorage; token lives strictly in JS memory.
 * - Pure parser `parseGmailMessagesToPoolItems()` is 100% decoupled from network/DOM
 *   so unit tests can verify MIME traversal, image extraction, and tracking-pixel filtering.
 */

import { createPoolItem } from '../domain/pool-item.js';

const TRACKING_OR_TINY_PATTERNS = [
  /1x1/i,
  /spacer/i,
  /pixel/i,
  /beacon/i,
  /track/i,
  /open\?/i,
  /mailtrack/i,
  /doubleclick/i,
  /google-analytics/i,
  /gstatic\.com\/images\/icons/i,
  /cleardot\.gif/i,
];

function decodeBase64UrlToBytes(b64url = '') {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);

  if (typeof atob === 'function') {
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

function decodeBase64UrlToUtf8(b64url = '') {
  if (!b64url) return '';
  try {
    return new TextDecoder('utf-8').decode(decodeBase64UrlToBytes(b64url));
  } catch {
    return '';
  }
}

function getHeader(headers = [], targetName) {
  const lower = targetName.toLowerCase();
  const found = headers.find((h) => String(h?.name || '').toLowerCase() === lower);
  return found?.value || '';
}

function cleanSenderName(fromHeader = '') {
  if (!fromHeader) return 'Gmail';
  const namePart = fromHeader.split('<')[0].replace(/["']/g, '').trim();
  if (namePart) return namePart.slice(0, 22);
  const emailMatch = fromHeader.match(/([^@<\s]+)@/);
  return emailMatch ? emailMatch[1].slice(0, 22) : 'Gmail';
}

function formatShortTime(internalDateMs) {
  const ts = Number(internalDateMs);
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

function walkMimeParts(part, collector) {
  if (!part || typeof part !== 'object') return;
  const mime = String(part.mimeType || '').toLowerCase();

  if (mime.startsWith('image/')) {
    collector.images.push({
      mimeType: mime,
      filename: part.filename || '',
      attachmentId: part.body?.attachmentId || null,
      inlineData: part.body?.data || null,
      size: Number(part.body?.size || 0),
    });
  } else if (mime === 'text/html' && part.body?.data) {
    collector.htmlBodies.push(decodeBase64UrlToUtf8(part.body.data));
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      walkMimeParts(child, collector);
    }
  }
}

/**
 * Extract the best candidate hero image URL from an HTML email body,
 * skipping 1x1 tracking pixels, spacer gifs, and tiny 16px/24px footer icons.
 */
export function extractHeroImageFromHtml(html = '') {
  if (!html) return null;
  const imgTagRegex = /<img\b[^>]*>/gi;
  let match;

  while ((match = imgTagRegex.exec(html)) !== null) {
    const tag = match[0];
    const srcMatch = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch) continue;

    const src = srcMatch[1].replace(/&amp;/g, '&').trim();
    if (!/^https?:\/\//i.test(src) && !/^data:image\//i.test(src)) continue;
    if (TRACKING_OR_TINY_PATTERNS.some((re) => re.test(src))) continue;

    const widthMatch = tag.match(/\bwidth\s*=\s*["']?(\d+)/i);
    const heightMatch = tag.match(/\bheight\s*=\s*["']?(\d+)/i);
    const w = widthMatch ? Number(widthMatch[1]) : null;
    const h = heightMatch ? Number(heightMatch[1]) : null;

    if ((w !== null && w <= 36) || (h !== null && h <= 36)) continue;
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(tag)) continue;

    return src;
  }

  return null;
}

/**
 * Pure transformer: convert raw Gmail API `users.messages.get` objects into canonical `PoolItem[]`.
 * @param {Array<Object>} messages
 * @param {Map<string, string>} resolvedAttachmentUrls - key `${msgId}:${attachmentId}` -> Blob/Data URL
 */
export function parseGmailMessagesToPoolItems(messages = [], resolvedAttachmentUrls = new Map()) {
  const poolItems = [];

  for (const msg of messages) {
    if (!msg || typeof msg !== 'object') continue;
    const headers = msg.payload?.headers || [];
    const subject = getHeader(headers, 'Subject') || msg.snippet || '（無主旨信件）';
    const sender = cleanSenderName(getHeader(headers, 'From'));
    const timeLabel = formatShortTime(msg.internalDate);

    const collector = { images: [], htmlBodies: [] };
    walkMimeParts(msg.payload, collector);

    let imageUrl = null;

    // 1. Prefer real inline/attached image larger than tiny icons
    for (const imgPart of collector.images) {
      if (imgPart.size > 0 && imgPart.size < 900) continue;
      if (imgPart.inlineData) {
        const bytes = decodeBase64UrlToBytes(imgPart.inlineData);
        if (typeof Blob !== 'undefined' && typeof URL?.createObjectURL === 'function') {
          imageUrl = URL.createObjectURL(new Blob([bytes], { type: imgPart.mimeType }));
        } else {
          const b64 = Buffer.from(bytes).toString('base64');
          imageUrl = `data:${imgPart.mimeType};base64,${b64}`;
        }
        break;
      }
      if (imgPart.attachmentId) {
        const key = `${msg.id}:${imgPart.attachmentId}`;
        if (resolvedAttachmentUrls.has(key)) {
          imageUrl = resolvedAttachmentUrls.get(key);
          break;
        }
      }
    }

    // 2. Fallback to hero <img src="https://..."> inside HTML email body
    if (!imageUrl) {
      for (const html of collector.htmlBodies) {
        const found = extractHeroImageFromHtml(html);
        if (found) {
          imageUrl = found;
          break;
        }
      }
    }

    poolItems.push(
      createPoolItem({
        id: `gmail-${msg.id}`,
        title: subject,
        sender,
        timeLabel,
        imageUrl,
        source: 'gmail',
      })
    );
  }

  return poolItems;
}

let gisScriptPromise = null;

function ensureGoogleIdentityScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google 登入僅支援於瀏覽器環境執行'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (!gisScriptPromise) {
    gisScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisScriptPromise = null;
        reject(new Error('無法載入 Google Identity Services SDK，請確認網路連線'));
      };
      document.head.appendChild(script);
    });
  }
  return gisScriptPromise;
}

export async function requestGmailReadonlyToken({ clientId, scope }) {
  const trimmedId = String(clientId || '').trim();
  if (!trimmedId) {
    throw new Error('請先輸入 Google OAuth Client ID（結尾為 .apps.googleusercontent.com）');
  }

  await ensureGoogleIdentityScript();

  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: trimmedId,
      scope: scope || 'https://www.googleapis.com/auth/gmail.readonly',
      callback: (resp) => {
        if (resp?.error) {
          reject(new Error(`Google 授權未完成：${resp.error_description || resp.error}`));
          return;
        }
        if (!resp?.access_token) {
          reject(new Error('未取得 Google Access Token'));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(`Google 登入視窗關閉或失敗：${err?.message || err?.type || 'unknown'}`));
      },
    });

    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
}

export async function fetchRecentGmailPoolItems({
  accessToken,
  maxMessages = 24,
  fetchImpl = fetch,
  onProgress,
}) {
  const authHeaders = { Authorization: `Bearer ${accessToken}` };
  onProgress?.('正在讀取最近信件清單……');

  const listRes = await fetchImpl(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${encodeURIComponent(maxMessages)}`,
    { headers: authHeaders }
  );
  if (!listRes.ok) {
    throw new Error(`Gmail API 讀取失敗 (HTTP ${listRes.status})，請確認已啟用 Gmail API 且帳號在 Test Users 中`);
  }

  const listJson = await listRes.json();
  const stubs = Array.isArray(listJson?.messages) ? listJson.messages : [];
  if (stubs.length === 0) return [];

  onProgress?.(`正在載入 ${stubs.length} 封信件圖片與摘要……`);

  const fullMessages = await Promise.all(
    stubs.map(async (stub) => {
      const r = await fetchImpl(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(stub.id)}?format=full`,
        { headers: authHeaders }
      );
      return r.ok ? r.json() : null;
    })
  );

  const validMessages = fullMessages.filter(Boolean);
  const resolvedAttachments = new Map();

  // Fetch first substantial image attachment per message (if message doesn't already have inline data)
  await Promise.all(
    validMessages.map(async (msg) => {
      const collector = { images: [], htmlBodies: [] };
      walkMimeParts(msg.payload, collector);
      const candidate = collector.images.find(
        (img) => img.attachmentId && !img.inlineData && img.size >= 1200 && img.size <= 4_500_000
      );
      if (!candidate) return;

      try {
        const attRes = await fetchImpl(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msg.id)}/attachments/${encodeURIComponent(candidate.attachmentId)}`,
          { headers: authHeaders }
        );
        if (!attRes.ok) return;
        const attJson = await attRes.json();
        if (attJson?.data) {
          const bytes = decodeBase64UrlToBytes(attJson.data);
          const blobUrl = URL.createObjectURL(new Blob([bytes], { type: candidate.mimeType }));
          resolvedAttachments.set(`${msg.id}:${candidate.attachmentId}`, blobUrl);
        }
      } catch {
        // Non-fatal: falls back to HTML hero image or generated poster
      }
    })
  );

  return parseGmailMessagesToPoolItems(validMessages, resolvedAttachments);
}
