/**
 * Thin Composition Root (`src/app.js`)
 * Wires together the 4 decoupled layers without embedding business, parser, or shader math:
 *   Layer 1 (Adapters) -> Layer 2 (Domain Deck) -> Layer 3 (PoolWorld Physics) -> Layer 4 (WebGL2 Water + DOM View + Audio)
 */

import { POOL_TUNING } from './config/tuning.js';
import { ItemDeck } from './domain/item-deck.js';
import { loadMockMailPoolItems } from './adapters/mock-mail-adapter.js';
import { convertImageFilesToPoolItems } from './adapters/image-drop-adapter.js';
import {
  fetchRecentGmailPoolItems,
  requestGmailReadonlyToken,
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
  stageEl: document.getElementById('pool-camera-stage'),
  cardsLayerEl: document.getElementById('pool-cards-layer'),
  orbEl: document.getElementById('focus-orb'),
  orbRingEl: document.getElementById('focus-orb-ring'),
  tuning: POOL_TUNING,
});

const sound = new WaterSoundEngine();

// Track active dataset source so "Reset" resets the current dataset (Gmail or Preloaded Mock)
let currentDatasetItems = loadMockMailPoolItems();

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
  waterRenderer.dropRipple(0.5, 0.5, 0.09, 0.55);
  updateHudCounters();
}

function handleOrbExplosion(explosion) {
  if (!explosion?.exploded) return;
  const newlyPopped = deck.popNextForSplash(explosion.spawnCount);
  world.eruptItemsFromCenter(newlyPopped, explosion.releaseDepth);
  domView.syncBodies(world.bodies);
  waterRenderer.triggerExplosionWave(explosion.releaseDepth);
  sound.playReboundSplash(explosion.spawnCount);
  updateHudCounters();

  document.getElementById('interaction-whisper')?.classList.add('is-faded');
}

// 1. Seed initial pool immediately on page open (100% full-screen living water pool at second 0)
loadDatasetIntoPool(currentDatasetItems);

// 2. Resize handling
window.addEventListener('resize', () => {
  world.resize(window.innerWidth, window.innerHeight);
  waterRenderer.resize(window.innerWidth, window.innerHeight);
});

// 3. Central Focus Orb interaction (Click combo AND Press-and-Hold both supported!)
const orbBtn = document.getElementById('focus-orb');
if (orbBtn) {
  orbBtn.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    orbBtn.setPointerCapture?.(ev.pointerId);
    world.pointerDownOrb(performance.now());
    waterRenderer.dropRipple(0.5, 0.5, 0.065, -0.35);
    sound.playSinkPulse(world.orb.targetDepth);
  });

  const onOrbRelease = (ev) => {
    ev.stopPropagation();
    const immediateExplosion = world.pointerUpOrb(performance.now());
    if (immediateExplosion) {
      handleOrbExplosion(immediateExplosion);
    }
  };

  orbBtn.addEventListener('pointerup', onOrbRelease);
  orbBtn.addEventListener('pointercancel', onOrbRelease);
}

// 4. Direct water surface stirring with pointer / touch
let lastPtr = null;
const viewportEl = document.getElementById('pool-viewport');
viewportEl?.addEventListener('pointermove', (ev) => {
  const now = performance.now();
  const x = ev.clientX;
  const y = ev.clientY;

  if (lastPtr) {
    const dt = Math.max(8, now - lastPtr.time) / 1000;
    const vx = (x - lastPtr.x) / dt;
    const vy = (y - lastPtr.y) / dt;
    const speed = Math.hypot(vx, vy);

    if (speed > 35) {
      world.stirWaterAt(x, y, vx, vy);
      waterRenderer.dropRipple(
        x / window.innerWidth,
        y / window.innerHeight,
        0.026,
        Math.min(0.28, speed / 2600)
      );
    }
  }
  lastPtr = { x, y, time: now };
});

// 5. Drag & drop or pick local images directly onto the pool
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
  waterRenderer.dropRipple(dropX / window.innerWidth, dropY / window.innerHeight, 0.07, 0.65);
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

// 7. Google Gmail Readonly OAuth Drawer
const drawerEl = document.getElementById('gmail-drawer');
const clientIdInput = document.getElementById('input-google-client-id');
const statusMsgEl = document.getElementById('gmail-status-msg');
const connectBtn = document.getElementById('btn-connect-gmail');

const savedClientId = localStorage.getItem(POOL_TUNING.oauth.storageKeyClientId) || '';
if (clientIdInput && savedClientId) {
  clientIdInput.value = savedClientId;
}

document.getElementById('btn-toggle-gmail-drawer')?.addEventListener('click', () => {
  if (drawerEl) drawerEl.hidden = !drawerEl.hidden;
});

document.getElementById('btn-close-drawer')?.addEventListener('click', () => {
  if (drawerEl) drawerEl.hidden = true;
});

connectBtn?.addEventListener('click', async () => {
  const clientId = clientIdInput?.value.trim() || '';
  if (!clientId) {
    if (statusMsgEl) statusMsgEl.textContent = '請先貼上你在 Google Cloud 建立的 Web OAuth Client ID。';
    return;
  }

  localStorage.setItem(POOL_TUNING.oauth.storageKeyClientId, clientId);
  connectBtn.disabled = true;

  try {
    if (statusMsgEl) statusMsgEl.textContent = '正在開啟 Google 授權視窗……';
    const token = await requestGmailReadonlyToken({
      clientId,
      scope: POOL_TUNING.oauth.gmailScope,
    });

    const gmailItems = await fetchRecentGmailPoolItems({
      accessToken: token,
      maxMessages: POOL_TUNING.oauth.maxMessagesToFetch,
      onProgress: (msg) => {
        if (statusMsgEl) statusMsgEl.textContent = msg;
      },
    });

    if (gmailItems.length === 0) {
      if (statusMsgEl) statusMsgEl.textContent = '信箱中未找到可顯示的近期信件。';
    } else {
      loadDatasetIntoPool(gmailItems);
      const withImgCount = gmailItems.filter((i) => i.hasRealImage).length;
      if (statusMsgEl) {
        statusMsgEl.textContent = `成功倒入 ${gmailItems.length} 封最近 Gmail（含 ${withImgCount} 張信件圖片）！多餘信件已潛伏於水底等待你點球釋放。`;
      }
      setTimeout(() => {
        if (drawerEl) drawerEl.hidden = true;
      }, 1600);
    }
  } catch (err) {
    if (statusMsgEl) statusMsgEl.textContent = err?.message || 'Google 登入失敗';
  } finally {
    connectBtn.disabled = false;
  }
});

// 8. Main 60fps Simulation & Optical Water Render Loop
let prevFrameMs = performance.now();

function frame(nowMs) {
  const dt = (nowMs - prevFrameMs) / 1000;
  prevFrameMs = nowMs;

  const { explosion, ripples } = world.step(dt, nowMs);

  if (explosion) {
    handleOrbExplosion(explosion);
  }

  for (const r of ripples) {
    waterRenderer.dropRipple(r.normX, r.normY, r.radius, r.strength);
  }

  waterRenderer.setOrbState(world.orb.depth);
  sound.updateSinkPressure(world.orb.depth);

  waterRenderer.render(world.timeSec);
  domView.render(world);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
