/**
 * Thin Composition Root (`src/app.js`)
 * Wires together the 4 decoupled layers:
 *   Layer 1 (Adapters) -> Layer 2 (Domain Polymorphic Deck) -> Layer 3 (View-2 Dive-Follow PoolWorld) -> Layer 4 (WebGL2 Abyssal Water & Ray-Traced Chrome Sphere + Polymorphic DOM View + Audio)
 */

import { POOL_TUNING } from './config/tuning.js';
import { ItemDeck } from './domain/item-deck.js';
import { loadMockMailPoolItems } from './adapters/mock-mail-adapter.js';
import { convertImageFilesToPoolItems } from './adapters/image-drop-adapter.js';
import {
  clearSavedClientId,
  normalizeAndValidateClientId,
  resolveConfiguredClientId,
  saveClientIdLocally,
  signInAndPourGmail,
} from './adapters/gmail-adapter.js';
import { PoolWorld } from './physics/pool-world.js';
import { WaterWebGLRenderer } from './render/water-webgl.js';
import { PoolDomView } from './render/pool-dom-view.js';
import { WaterSoundEngine } from './audio/water-sound.js';

const deck = new ItemDeck({ initialActiveCount: POOL_TUNING.deck.initialActiveCount });
const world = new PoolWorld({
  width: window.innerWidth,
  height: window.innerHeight,
  tuning: POOL_TUNING,
});

const waterRenderer = new WaterWebGLRenderer(
  document.getElementById('water-webgl-canvas'),
  POOL_TUNING
);

const domView = new PoolDomView({
  cardsLayerEl: document.getElementById('pool-cards-layer'),
  orbHitEl: document.getElementById('focus-orb'),
  depthBadgeEl: document.getElementById('orb-depth-badge'),
});

const sound = new WaterSoundEngine();

let currentDatasetItems = loadMockMailPoolItems();
let toastTimer = null;

function showToast(message, durationMs = 3800) {
  const banner = document.getElementById('toast-banner');
  if (!banner) return;
  banner.textContent = message;
  banner.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  if (durationMs > 0) {
    toastTimer = setTimeout(() => {
      banner.hidden = true;
    }, durationMs);
  }
}

function updateHudCounters() {
  const activeEl = document.getElementById('count-active');
  const reserveEl = document.getElementById('count-reserve');
  if (activeEl) activeEl.textContent = String(world.bodies.length);
  if (reserveEl) reserveEl.textContent = String(deck.getReserveCount());
}

function loadDatasetIntoPool(items) {
  currentDatasetItems = items;
  const initialSurface = deck.loadBatch(items, POOL_TUNING.deck.initialActiveCount);
  world.seedInitialItems(initialSurface);
  domView.syncBodies(world.bodies);
  waterRenderer.dropRipple(0.5, 0.5, 0.1, 0.55, true);
  updateHudCounters();
}

function handleOrbExplosion(explosion) {
  if (!explosion?.exploded) return;
  const newlyPopped = deck.popNextForSplash(explosion.spawnCount);
  world.eruptItemsFromCenter(newlyPopped, explosion.energyLog);
  domView.syncBodies(world.bodies);
  waterRenderer.triggerExplosionWave(explosion.energyLog);
  sound.playReboundSplash(explosion.spawnCount);
  updateHudCounters();
  document.getElementById('interaction-whisper')?.classList.add('is-faded');
}

// 1. Seed initial varied-shape objects & auto-clean any corrupted localStorage Client ID on boot!
loadDatasetIntoPool(currentDatasetItems);
const hadRawStored = Boolean(localStorage.getItem(POOL_TUNING.oauth.storageKeyClientId));
const bootValidClientId = resolveConfiguredClientId(POOL_TUNING);
if (hadRawStored && !bootValidClientId) {
  showToast('已自動清除先前格式不符的舊 Client ID 快取，點「使用 Google 登入」可重新綁定。', 4800);
}

// 2. Viewport resize
window.addEventListener('resize', () => {
  world.resize(window.innerWidth, window.innerHeight);
  waterRenderer.resize(window.innerWidth, window.innerHeight);
});

// 3. Center 3D Metallic Sphere Interaction (Unbounded dive + off-center 3D rolling torque)
const orbHitBtn = document.getElementById('focus-orb');
if (orbHitBtn) {
  orbHitBtn.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    orbHitBtn.setPointerCapture?.(ev.pointerId);

    const rect = orbHitBtn.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const halfR = Math.max(20, rect.width * 0.5);
    const normOffsetX = Math.max(-1, Math.min(1, (ev.clientX - cx) / halfR));
    const normOffsetY = Math.max(-1, Math.min(1, (ev.clientY - cy) / halfR));

    world.pointerDownOrb(performance.now(), normOffsetX, normOffsetY);
    waterRenderer.injectDisplacedRimWave();
    sound.playSinkPulse(Math.min(1, world.orb.targetDepth * 0.25));
  });

  const onGlobalOrbRelease = () => {
    if (!world.orb.isHeld) return;
    const immediateExplosion = world.pointerUpOrb(performance.now());
    if (immediateExplosion) {
      handleOrbExplosion(immediateExplosion);
    }
  };

  window.addEventListener('pointerup', onGlobalOrbRelease);
  window.addEventListener('pointercancel', onGlobalOrbRelease);
  window.addEventListener('blur', onGlobalOrbRelease);
}

// 4. Stirring water & brushing over the 3D sphere to roll it freely
let lastPtr = null;
document.getElementById('pool-viewport')?.addEventListener('pointermove', (ev) => {
  const now = performance.now();
  const x = ev.clientX;
  const y = ev.clientY;

  if (lastPtr) {
    const dt = Math.max(8, now - lastPtr.time) / 1000;
    const vx = (x - lastPtr.x) / dt;
    const vy = (y - lastPtr.y) / dt;
    const speed = Math.hypot(vx, vy);

    if (speed > 32) {
      world.stirWaterAt(x, y, vx, vy);
      waterRenderer.dropRipple(
        x / window.innerWidth,
        y / window.innerHeight,
        0.026,
        Math.min(0.28, speed / 2600),
        false
      );
    }
  }
  lastPtr = { x, y, time: now };
});

// 5. Local Image Drop / Picker
const imageInput = document.getElementById('local-image-input');
document.getElementById('btn-add-local-images')?.addEventListener('click', () => {
  imageInput?.click();
});

function ingestLocalFiles(files, dropX = window.innerWidth * 0.5, dropY = window.innerHeight * 0.35) {
  const newItems = convertImageFilesToPoolItems(files);
  if (newItems.length === 0) return;
  deck.appendDirectItems(newItems);
  world.dropItemsAt(newItems, dropX, dropY);
  domView.syncBodies(world.bodies);
  waterRenderer.dropRipple(dropX / window.innerWidth, dropY / window.innerHeight, 0.07, 0.65, false);
  updateHudCounters();
}

imageInput?.addEventListener('change', () => {
  ingestLocalFiles(imageInput.files);
  imageInput.value = '';
});

window.addEventListener('dragover', (ev) => ev.preventDefault());
window.addEventListener('drop', (ev) => {
  ev.preventDefault();
  if (ev.dataTransfer?.files?.length) {
    ingestLocalFiles(ev.dataTransfer.files, ev.clientX, ev.clientY);
  }
});

// 6. Reset & Sound controls
document.getElementById('btn-reset-pool')?.addEventListener('click', () => {
  loadDatasetIntoPool(currentDatasetItems);
});

document.getElementById('btn-sound-toggle')?.addEventListener('click', async (ev) => {
  const btn = ev.currentTarget;
  const on = await sound.toggle();
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '🔊 水聲開啟' : '🔇 水聲';
});

// 7. Intuitive One-Click Google Login + Pre-Flight Validator & OAuth JSON Auto-Extractor
const googleSignInBtn = document.getElementById('btn-google-signin');
const googleBtnLabel = document.getElementById('google-btn-label');
const oauthModal = document.getElementById('oauth-setup-modal');
const clientIdInput = document.getElementById('input-google-client-id');
const validationMsgEl = document.getElementById('oauth-validation-msg');
const oauthJsonInput = document.getElementById('oauth-json-file-input');

function renderValidationFeedback(checkResult) {
  if (!validationMsgEl) return;
  if (!checkResult) {
    validationMsgEl.hidden = true;
    return;
  }
  validationMsgEl.hidden = false;
  validationMsgEl.classList.toggle('is-ok', checkResult.valid);
  validationMsgEl.textContent = checkResult.valid
    ? `✓ 格式正確：${checkResult.clientId}`
    : `⚠ ${checkResult.reason}`;
}

async function triggerOneClickGmailImport(explicitClientId) {
  const cid = explicitClientId || resolveConfiguredClientId(POOL_TUNING);
  if (!cid) {
    if (oauthModal) {
      if (clientIdInput) clientIdInput.value = '';
      renderValidationFeedback(null);
      oauthModal.hidden = false;
      clientIdInput?.focus();
    }
    return;
  }

  if (oauthModal) oauthModal.hidden = true;
  if (googleSignInBtn) googleSignInBtn.disabled = true;

  try {
    showToast('正在開啟 Google 登入並自動讀取最近信件……', 0);
    const gmailItems = await signInAndPourGmail({
      clientId: cid,
      tuning: POOL_TUNING,
      onProgress: (msg) => showToast(msg, 0),
    });

    if (gmailItems.length === 0) {
      showToast('已登入 Google，但信箱內沒有可顯示的近期信件。', 4200);
    } else {
      loadDatasetIntoPool(gmailItems);
      if (googleBtnLabel) googleBtnLabel.textContent = '同步最新 Gmail';
      showToast(`已自動倒入 ${gmailItems.length} 封 Gmail 異形物件！`, 4500);
    }
  } catch (err) {
    showToast(err?.message || 'Google 登入未完成', 5600);
  } finally {
    if (googleSignInBtn) googleSignInBtn.disabled = false;
  }
}

googleSignInBtn?.addEventListener('click', () => {
  triggerOneClickGmailImport();
});

document.getElementById('btn-oauth-gear')?.addEventListener('click', () => {
  if (!oauthModal) return;
  if (clientIdInput) {
    clientIdInput.value = resolveConfiguredClientId(POOL_TUNING);
  }
  renderValidationFeedback(null);
  oauthModal.hidden = !oauthModal.hidden;
});

document.getElementById('btn-close-oauth-modal')?.addEventListener('click', () => {
  if (oauthModal) oauthModal.hidden = true;
});

clientIdInput?.addEventListener('input', () => {
  const raw = clientIdInput.value.trim();
  if (!raw) {
    renderValidationFeedback(null);
    return;
  }
  renderValidationFeedback(normalizeAndValidateClientId(raw));
});

document.getElementById('btn-pick-oauth-json')?.addEventListener('click', () => {
  oauthJsonInput?.click();
});

oauthJsonInput?.addEventListener('change', async () => {
  const file = oauthJsonInput.files?.[0];
  oauthJsonInput.value = '';
  if (!file) return;

  const text = await file.text();
  const check = saveClientIdLocally(text, POOL_TUNING);
  renderValidationFeedback(check);
  if (check.valid && clientIdInput) {
    clientIdInput.value = check.clientId;
  }
});

document.getElementById('btn-save-and-login')?.addEventListener('click', () => {
  const check = saveClientIdLocally(clientIdInput?.value || '', POOL_TUNING);
  renderValidationFeedback(check);
  if (!check.valid) return;
  triggerOneClickGmailImport(check.clientId);
});

document.getElementById('btn-clear-client-id')?.addEventListener('click', () => {
  clearSavedClientId(POOL_TUNING);
  if (clientIdInput) clientIdInput.value = '';
  if (googleBtnLabel) googleBtnLabel.textContent = '使用 Google 登入';
  renderValidationFeedback({
    valid: true,
    clientId: '已清除本機儲存的 Client ID 快取，請貼上新的 Web Client ID 或選取 .json 檔。',
  });
});

// 8. Main 60fps Loop
let prevFrameMs = performance.now();

function frame(nowMs) {
  const dt = (nowMs - prevFrameMs) / 1000;
  prevFrameMs = nowMs;

  const { explosion, ripples } = world.step(dt, nowMs);

  if (explosion) {
    handleOrbExplosion(explosion);
  }

  for (const r of ripples) {
    waterRenderer.dropRipple(r.normX, r.normY, r.radius, r.strength, Boolean(r.isRing));
  }

  waterRenderer.syncOrbFromWorld(world.orb);
  sound.updateSinkPressure(world.orb.diveDarkness);

  waterRenderer.render(world.timeSec);
  domView.render(world);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
