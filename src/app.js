/**
 * Thin Composition Root (`src/app.js`)
 * 100% Zero-Login, Zero-Network, Privacy-First 4-Layer Architecture:
 *   Layer 1 (Inner-Theater + Local Photos/Thoughts + Local ChatGPT/Google Archives)
 *   -> Layer 2 (Causal Chain-Split ItemDeck)
 *   -> Layer 3 (View-2 Dive-Follow 3D Rolling PoolWorld)
 *   -> Layer 4 (WebGL2 Abyssal Water & Ray-Traced Chrome Sphere + Dual-Mode Polymorphic DOM View + Audio)
 */

import { POOL_TUNING } from './config/tuning.js';
import { ItemDeck } from './domain/item-deck.js';
import { loadInnerTheaterScenario } from './adapters/inner-theater-adapter.js';
import {
  createItemsFromImageFiles,
  createThoughtWithSplits,
} from './adapters/life-input-adapter.js';
import { parseArchiveFilesToPoolItems } from './adapters/archive-drop-adapter.js';
import { PoolWorld } from './physics/pool-world.js';
import { WaterWebGLRenderer } from './render/water-webgl.js';
import { PoolDomView } from './render/pool-dom-view.js';
import { WaterSoundEngine } from './audio/water-sound.js';
import { PET_CONFIG } from './pet-core/pet-config.js';
import { mountPetWidget } from './pet-core/pet-widget.js';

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

let toastTimer = null;

function showToast(message, durationMs = 3600) {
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

function bootDefaultInnerTheater() {
  const scenario = loadInnerTheaterScenario();
  const initialSeeds = deck.loadTheaterScenario(scenario);
  world.seedInitialItems(initialSeeds);
  domView.syncBodies(world.bodies);
  waterRenderer.dropRipple(0.5, 0.5, 0.1, 0.55, true);
  updateHudCounters();
}

function handleOrbExplosion(explosion) {
  if (!explosion?.exploded) return;

  // Sort active items by proximity to the center sphere right as it releases so the thoughts
  // you sucked closest into the dark abyss split out their direct inner-monologue children!
  const cx = world.orb.x;
  const cy = world.orb.y;
  const prioritizedActiveItems = [...world.bodies]
    .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))
    .map((b) => b.item);

  const newlyPopped = deck.popNextForSplash(explosion.spawnCount, prioritizedActiveItems);
  world.eruptItemsFromCenter(newlyPopped, explosion.energyLog);
  domView.syncBodies(world.bodies);
  waterRenderer.triggerExplosionWave(explosion.energyLog);
  sound.playReboundSplash(explosion.spawnCount);
  updateHudCounters();

  document.getElementById('interaction-whisper')?.classList.add('is-faded');
}

// 1. Open immediately with Everyday Late-Night Inner-Theater Seeds
bootDefaultInnerTheater();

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

    world.pointerDownOrb(performance.now(), normOffsetX, normOffsetY, ev.clientX, ev.clientY);
    waterRenderer.syncOrbFromWorld(world.orb);
    waterRenderer.injectDisplacedRimWave();
    sound.playSinkPulse(Math.min(1, world.orb.targetDepth * 0.25));
  });

  window.addEventListener('pointermove', (ev) => {
    if (!world.orb.isHeld) return;
    const wake = world.pointerMoveOrb(ev.clientX, ev.clientY, performance.now());
    if (wake) {
      waterRenderer.dropRipple(wake.normX, wake.normY, wake.radius, wake.strength, false);
    }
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

// 4. Water surface stirring & brushing across the 3D sphere to roll it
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

// 5. All-In-One Local Life Fragment Importer (Typed Thoughts + Photos/Ctrl+V + ChatGPT/Google Archives)
const importModal = document.getElementById('life-import-modal');
const customThoughtInput = document.getElementById('input-custom-thought');
const photoFileInput = document.getElementById('photo-file-input');
const archiveFileInput = document.getElementById('archive-file-input');

document.getElementById('btn-open-importer')?.addEventListener('click', () => {
  if (!importModal) return;
  const petModal = document.getElementById('pet-guide-modal');
  if (petModal) petModal.hidden = true;
  importModal.hidden = !importModal.hidden;
  if (!importModal.hidden) {
    customThoughtInput?.focus();
  }
});

// 5b. Desktop Pet Modal (Instant PiP Mini-Orb + Free Chrome Extension .zip) & First-Visit Auto-Hint
const petGuideModal = document.getElementById('pet-guide-modal');

document.getElementById('btn-open-pet-modal')?.addEventListener('click', () => {
  if (!petGuideModal) return;
  if (importModal) importModal.hidden = true;
  petGuideModal.hidden = !petGuideModal.hidden;
});

document.getElementById('btn-close-pet-modal')?.addEventListener('click', () => {
  if (petGuideModal) petGuideModal.hidden = true;
});

let activePipWindow = null;
document.getElementById('btn-launch-pip-pet')?.addEventListener('click', async () => {
  if (!('documentPictureInPicture' in window)) {
    showToast('目前瀏覽器不支援置頂迷你窗，建議改用下方 Chrome 擴充包 (.zip) 或用 Chrome/Edge 開啟！', 5200);
    return;
  }

  try {
    if (activePipWindow && !activePipWindow.closed) {
      activePipWindow.focus();
      return;
    }

    const pipWin = await window.documentPictureInPicture.requestWindow({
      width: 380,
      height: 380,
    });
    activePipWindow = pipWin;
    pipWin.document.title = '透明金屬球迷你桌寵';
    pipWin.document.body.style.cssText =
      'margin:0;width:100vw;height:100vh;overflow:hidden;background:radial-gradient(circle at 50% 45%,#0b2b49 0%,#030b16 100%);font-family:system-ui,sans-serif;';

    const hint = pipWin.document.createElement('div');
    hint.textContent = '長按金屬球蓄力噴反彈水滴（5秒消失）· 拖曳可亂甩';
    hint.style.cssText =
      'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);width:92%;text-align:center;font-size:11px;color:rgba(186,230,253,0.75);pointer-events:none;';
    pipWin.document.body.appendChild(hint);

    const pipConfig = {
      ...PET_CONFIG,
      burstDroplets: {
        ...PET_CONFIG.burstDroplets,
        baseSizePx: 88,
        minSpeedPx: 460,
        maxSpeedPx: 880,
      },
    };

    const pipPet = mountPetWidget({
      win: pipWin,
      container: pipWin.document.body,
      bedtime: '23:30',
      forceLateNight: false,
      visible: true,
      config: pipConfig,
      onOpenPool: () => window.focus(),
    });
    pipPet.state.x = 190;
    pipPet.state.y = 180;

    pipWin.addEventListener('pagehide', () => {
      pipPet.destroy();
      activePipWindow = null;
    });

    if (petGuideModal) petGuideModal.hidden = true;
    showToast('置頂迷你金屬球已彈出！切去其他分頁也能長按蓄力噴水滴', 4000);
  } catch (err) {
    showToast(`無法開啟置頂迷你窗：${err?.message || '請再試一次'}`, 4000);
  }
});

// One-time friendly first-visit nudge so new visitors immediately know the floating orb pet exists
try {
  const hintKey = 'mvpsleep_pet_hint_seen_v1';
  if (!window.localStorage.getItem(hintKey)) {
    setTimeout(() => {
      showToast('🫧 想讓這顆透明金屬球陪你滑任何網頁嗎？點右上角「🫧 取得桌寵」免費體驗！', 6500);
      window.localStorage.setItem(hintKey, '1');
    }, 2400);
  }
} catch {
  // Ignore storage restrictions
}

document.getElementById('btn-close-importer')?.addEventListener('click', () => {
  if (importModal) importModal.hidden = true;
});

function dropCustomThoughtOntoPool(text, dropX = window.innerWidth * 0.5, dropY = window.innerHeight * 0.28) {
  const bundle = createThoughtWithSplits(text);
  if (!bundle) return;

  const added = deck.appendImmediateWithSplits([bundle.surfaceItem], bundle.hiddenSplits);
  world.dropItemsAt(added, dropX, dropY);
  domView.syncBodies(world.bodies);
  waterRenderer.dropRipple(dropX / window.innerWidth, dropY / window.innerHeight, 0.075, 0.68, false);
  sound.playSinkPulse(0.2);
  updateHudCounters();
  showToast('噗通！已丟入水池（壓球深潛放開時，這個念頭也會分裂出衍生回音）');
}

document.getElementById('thought-input-form')?.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const val = customThoughtInput?.value.trim() || '';
  if (!val) return;
  dropCustomThoughtOntoPool(val);
  if (customThoughtInput) customThoughtInput.value = '';
});

function ingestPhotoFiles(files, dropX = window.innerWidth * 0.5, dropY = window.innerHeight * 0.34) {
  const photos = createItemsFromImageFiles(files);
  if (photos.length === 0) return 0;

  if (photos.length <= 5) {
    const added = deck.appendImmediateWithSplits(photos, []);
    world.dropItemsAt(added, dropX, dropY);
  } else {
    // Pour first 6 onto the surface immediately, hide the rest underwater for ball-release eruptions!
    const immediate = photos.slice(0, 6);
    const underwater = photos.slice(6);
    const added = deck.appendImmediateWithSplits(immediate, []);
    deck.enqueueUserReserves(underwater);
    world.dropItemsAt(added, dropX, dropY);
  }

  domView.syncBodies(world.bodies);
  waterRenderer.dropRipple(dropX / window.innerWidth, dropY / window.innerHeight, 0.08, 0.72, false);
  updateHudCounters();
  showToast(
    photos.length > 5
      ? `已倒入 ${photos.length} 張照片（6 顆水滴浮上水面，${photos.length - 6} 顆潛伏水底等你壓球炸出！）`
      : `已將 ${photos.length} 張生活畫面化為液態水滴丟入水池！`
  );
  return photos.length;
}

async function ingestArchiveFiles(files) {
  try {
    showToast('正在瀏覽器本機解析紀錄檔……', 0);
    const recordItems = await parseArchiveFilesToPoolItems(files);
    if (recordItems.length === 0) {
      showToast('未在檔案中找到 ChatGPT 本人提問或 Google 活動紀錄。', 4200);
      return;
    }

    const surface = deck.loadBatch(recordItems, POOL_TUNING.deck.initialActiveCount);
    world.seedInitialItems(surface);
    domView.syncBodies(world.bodies);
    waterRenderer.dropRipple(0.5, 0.5, 0.11, 0.75, true);
    updateHudCounters();
    if (importModal) importModal.hidden = true;
    showToast(
      `成功在本地化入 ${recordItems.length} 筆真實紀錄液態水滴！（壓球深潛放開可伴隨氣泡噴出更多紀錄）`,
      4600
    );
  } catch (err) {
    showToast(`解析紀錄檔失敗：${err?.message || '格式不符'}`, 4500);
  }
}

document.getElementById('btn-pick-photos')?.addEventListener('click', () => {
  photoFileInput?.click();
});

photoFileInput?.addEventListener('change', () => {
  ingestPhotoFiles(photoFileInput.files);
  photoFileInput.value = '';
  if (importModal) importModal.hidden = true;
});

document.getElementById('btn-pick-archives')?.addEventListener('click', () => {
  archiveFileInput?.click();
});

archiveFileInput?.addEventListener('change', () => {
  if (archiveFileInput.files?.length) {
    ingestArchiveFiles(archiveFileInput.files);
  }
  archiveFileInput.value = '';
});

// Global Ctrl+V Clipboard Paste (Paste screenshot image OR text worry anywhere on the pool!)
window.addEventListener('paste', (ev) => {
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

  const items = Array.from(ev.clipboardData?.items || []);
  const imageFiles = items
    .filter((it) => it.kind === 'file' && /^image\//i.test(it.type))
    .map((it) => it.getAsFile())
    .filter(Boolean);

  if (imageFiles.length > 0) {
    ev.preventDefault();
    ingestPhotoFiles(imageFiles);
    return;
  }

  const pastedText = ev.clipboardData?.getData('text/plain')?.trim();
  if (pastedText) {
    ev.preventDefault();
    dropCustomThoughtOntoPool(pastedText);
  }
});

// Global Drag & Drop onto Pool (Auto-detects images vs .zip/.json/.html exports!)
window.addEventListener('dragover', (ev) => ev.preventDefault());
window.addEventListener('drop', (ev) => {
  ev.preventDefault();
  const dropped = Array.from(ev.dataTransfer?.files || []);
  if (dropped.length === 0) return;

  const imgs = dropped.filter((f) => /^image\//i.test(f.type || ''));
  const archives = dropped.filter((f) => /\.(zip|json|html|htm)$/i.test(f.name || ''));

  if (imgs.length > 0) {
    ingestPhotoFiles(imgs, ev.clientX, ev.clientY);
  }
  if (archives.length > 0) {
    ingestArchiveFiles(archives);
  }
});

// 6. Reset & Sound controls
document.getElementById('btn-reset-pool')?.addEventListener('click', () => {
  bootDefaultInnerTheater();
  showToast('已重置回預設日常腦內小劇場', 2400);
});

document.getElementById('btn-sound-toggle')?.addEventListener('click', async (ev) => {
  const btn = ev.currentTarget;
  const on = await sound.toggle();
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '🔊 水聲開啟' : '🔇 水聲';
});

// Sound is ON by default: attempt immediate start and auto-unlock on first user gesture
sound.unlockIfEnabled();
const unlockAudioOnFirstGesture = (ev) => {
  if (ev.target?.closest?.('#btn-sound-toggle')) return;
  sound.unlockIfEnabled().then((running) => {
    if (running) {
      window.removeEventListener('pointerdown', unlockAudioOnFirstGesture, true);
      window.removeEventListener('keydown', unlockAudioOnFirstGesture, true);
    }
  });
};
window.addEventListener('pointerdown', unlockAudioOnFirstGesture, true);
window.addEventListener('keydown', unlockAudioOnFirstGesture, true);

// 7. Main 60fps Simulation & Optical Water Render Loop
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
