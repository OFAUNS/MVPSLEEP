/**
 * Adapter Layer — One-Click Google Identity Services OAuth 2.0 + Gmail Readonly Adapter.
 *
 * Includes strict pre-flight validation (`normalizeAndValidateClientId`) to prevent
 * `401: invalid_client (The OAuth client was not found)` caused by malformed strings,
 * API keys, desktop credentials, or stale bad localStorage values, plus automatic
 * extraction of public `web.client_id` from downloaded Google Cloud OAuth JSON files.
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

const CLIENT_ID_REGEX = /^\d{6,}-[a-z0-9_-]{8,}\.apps\.googleusercontent\.com$/i;
const PLACEHOLDER_REGEX = /^123456789-(xxx|abc)/i;

let memoryAccessToken = null;
let memoryTokenExpiryMs = 0;

/**
 * Validate and extract a genuine Google Web OAuth Client ID from user text or Google OAuth JSON.
 * Never retains `client_secret`.
 */
export function normalizeAndValidateClientId(rawInput = '') {
  let candidate = String(rawInput || '').trim();
  if (!candidate) {
    return {
      valid: false,
      clientId: '',
      reason: '請貼入 Google Web OAuth Client ID，或選取從 Google Cloud 下載的 OAuth .json 檔。',
    };
  }

  // 1. Check if user pasted or uploaded a Google Cloud `client_secret_*.json` JSON object
  if (candidate.startsWith('{')) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed?.installed?.client_id && !parsed?.web?.client_id) {
        return {
          valid: false,
          clientId: '',
          reason:
            '這份憑證是「電腦版 / 桌面應用程式 (installed)」類型，網頁無法使用。請在 Google Cloud 改建「網頁應用程式 (Web application)」類型，並在已授權的 JavaScript 來源加入 http://localhost:4173。',
        };
      }
      const extracted = parsed?.web?.client_id || parsed?.client_id || '';
      if (!extracted) {
        return {
          valid: false,
          clientId: '',
          reason: '此 JSON 檔案中找不到 web.client_id 欄位，請確認是否為 Google OAuth 用戶端憑證檔。',
        };
      }
      candidate = String(extracted).trim();
    } catch {
      return {
        valid: false,
        clientId: '',
        reason: 'JSON 格式無法解析，請直接貼上結尾為 .apps.googleusercontent.com 的用戶端 ID。',
      };
    }
  }

  // 2. Strip surrounding quotes or URL query fragments (`client_id=...&`)
  candidate = candidate.replace(/^["'`]+|["'`,;]+$/g, '').trim();
  const urlParamMatch = candidate.match(/[?&]client_id=([^&\s]+)/i);
  if (urlParamMatch) {
    candidate = decodeURIComponent(urlParamMatch[1]).trim();
  }

  // 3. Diagnose common mistakes that trigger Google 401 invalid_client
  if (/^AIza[0-9A-Za-z_-]{20,}/.test(candidate)) {
    return {
      valid: false,
      clientId: '',
      reason:
        '你貼的是「API 金鑰 (AIza 開頭)」，不是 OAuth Client ID！請到 Google Cloud「憑證 → 建立憑證 → OAuth 用戶端 ID（網頁應用程式）」複製 .apps.googleusercontent.com 結尾的編號。',
    };
  }

  if (candidate.includes('@') && !candidate.endsWith('.apps.googleusercontent.com')) {
    return {
      valid: false,
      clientId: '',
      reason:
        '這裡不能填 Gmail 信箱地址；請填入 Google Cloud Console 產生的「OAuth 2.0 用戶端 ID」（格式：數字-亂碼.apps.googleusercontent.com）。',
    };
  }

  if (PLACEHOLDER_REGEX.test(candidate)) {
    return {
      valid: false,
      clientId: '',
      reason: '這是範例佔位文字，請替換成你在 Google Cloud Console 實際建立的 OAuth Client ID。',
    };
  }

  if (!CLIENT_ID_REGEX.test(candidate)) {
    return {
      valid: false,
      clientId: '',
      reason:
        '格式不符（這會導致 Google 報 401 invalid_client）。正確的 Web Client ID 必須是「數字專案編號-英數碼.apps.googleusercontent.com」。',
    };
  }

  return {
    valid: true,
    clientId: candidate,
    reason: '',
  };
}

/**
 * Read configured Client ID from `tuning.js` or `localStorage`, automatically purging
 * any corrupted/invalid cached string so the user is never stuck in a 401 loop!
 */
export function resolveConfiguredClientId(tuning = POOL_TUNING) {
  const fromConfig = String(tuning?.oauth?.defaultClientId || '').trim();
  if (fromConfig) {
    const check = normalizeAndValidateClientId(fromConfig);
    if (check.valid) return check.clientId;
  }

  if (typeof localStorage !== 'undefined') {
    const rawSaved = String(localStorage.getItem(tuning?.oauth?.storageKeyClientId) || '').trim();
    if (rawSaved) {
      const check = normalizeAndValidateClientId(rawSaved);
      if (check.valid) {
        return check.clientId;
      }
      // Auto-clean invalid cached ID from earlier versions!
      localStorage.removeItem(tuning?.oauth?.storageKeyClientId);
    }
  }
  return '';
}

export function saveClientIdLocally(rawInput, tuning = POOL_TUNING) {
  const check = normalizeAndValidateClientId(rawInput);
  if (!check.valid) {
    return check;
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(tuning.oauth.storageKeyClientId, check.clientId);
  }
  return check;
}

export function clearSavedClientId(tuning = POOL_TUNING) {
  memoryAccessToken = null;
  memoryTokenExpiryMs = 0;
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(tuning.oauth.storageKeyClientId);
  }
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

  const check = normalizeAndValidateClientId(clientId);
  if (!check.valid) {
    throw new Error(check.reason);
  }

  await ensureGoogleIdentityScript();

  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: check.clientId,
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
        reject(new Error(`Google 登入視窗已取消或出現設定錯誤 (${err?.type || 'closed'})，若看到 401 invalid_client 請點右上角 ⚙ 重新確認 Client ID。`));
      },
    });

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

  onProgress?.(`正在將 ${stubs.length} 封信件化為異形水面物件……`);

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
