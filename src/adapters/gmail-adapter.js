/**
 * Adapter Layer — One-Click Google Identity Services OAuth 2.0 + Gmail Readonly Adapter.
 *
 * Security & Privacy Invariants:
 * - Requests ONLY `https://www.googleapis.com/auth/gmail.readonly`.
 * - Access token lives strictly in JS session memory (never persisted to storage).
 * - Pure parser `parseGmailMessagesToPoolItems()` is 100% decoupled from network/DOM.
 */

import { POOL_TUNING } from '../config/tuning.js';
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

let memoryAccessToken = null;
let memoryTokenExpiryMs = 0;

export function resolveConfiguredClientId(tuning = POOL_TUNING) {
  const fromConfig = String(tuning?.oauth?.defaultClientId || '').trim();
  if (fromConfig) return fromConfig;
  if (typeof localStorage !== 'undefined') {
    return String(localStorage.getItem(tuning?.oauth?.storageKeyClientId) || '').trim();
  }
  return '';
}

export function saveClientIdLocally(clientId, tuning = POOL_TUNING) {
  const clean = String(clientId || '').trim();
  if (clean && typeof localStorage !== 'undefined') {
    localStorage.setItem(tuning.oauth.storageKeyClientId, clean);
  }
  return clean;
}

export function hasActiveGmailSession() {
  return Boolean(memoryAccessToken && Date.now() < memoryTokenExpiryMs - 15_000);
}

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
 * Extract the best hero image URL from an HTML email body, skipping 1x1 tracking pixels & tiny icons.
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
 * Pure transformer: convert raw Gmail API `users.messages.get` objects into polymorphic `PoolItem[]`.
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
        reject(new Error('無法載入 Google Identity Services SDK，請檢查網路連線'));
      };
      document.head.appendChild(script);
    });
  }
  return gisScriptPromise;
}

export async function requestGmailReadonlyToken({ clientId, scope, reuseSession = true }) {
  if (reuseSession && hasActiveGmailSession()) {
    return memoryAccessToken;
  }

  const trimmedId = String(clientId || '').trim();
  if (!trimmedId) {
    throw new Error('MISSING_CLIENT_ID');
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
        memoryAccessToken = resp.access_token;
        const expiresInSec = Number(resp.expires_in || 3500);
        memoryTokenExpiryMs = Date.now() + expiresInSec * 1000;
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(`Google 登入視窗已取消或關閉 (${err?.type || 'closed'})`));
      },
    });

    // Empty prompt lets returning authorized users sign in with 1 account click!
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

export async function signInAndPourGmail({
  clientId,
  tuning = POOL_TUNING,
  fetchImpl = fetch,
  onProgress,
}) {
  const activeClientId = String(clientId || resolveConfiguredClientId(tuning)).trim();
  const accessToken = await requestGmailReadonlyToken({
    clientId: activeClientId,
    scope: tuning.oauth.gmailScope,
  });

  const authHeaders = { Authorization: `Bearer ${accessToken}` };
  const maxMessages = tuning.oauth.maxMessagesToFetch || 28;
  onProgress?.('已連結 Google，正在自動讀取信箱……');

  const listRes = await fetchImpl(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${encodeURIComponent(maxMessages)}`,
    { headers: authHeaders }
  );

  if (listRes.status === 401) {
    memoryAccessToken = null;
    memoryTokenExpiryMs = 0;
    throw new Error('授權已過期，請再點一次重新登入');
  }
  if (!listRes.ok) {
    throw new Error(`Gmail API 回應 HTTP ${listRes.status}，請確認 Google Cloud 已啟用 Gmail API`);
  }

  const listJson = await listRes.json();
  const stubs = Array.isArray(listJson?.messages) ? listJson.messages : [];
  if (stubs.length === 0) return [];

  onProgress?.(`正在將 ${stubs.length} 封信件化為水面物件……`);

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
        // Non-fatal fallback
      }
    })
  );

  return parseGmailMessagesToPoolItems(validMessages, resolvedAttachments);
}
