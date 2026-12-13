/**
 * Windows Desktop Pet Renderer Host (`desktop/web/desktop-host.js`)
 * Mounts the 100% shared `src/pet-core/pet-widget.js` inside Electron's transparent overlay
 * and manages selective click-through (`window.desktopPetBridge.setInteractive`).
 */

import { PET_CONFIG } from './core/pet-config.js';
import { mountPetWidget } from './core/pet-widget.js';

const bridge = window.desktopPetBridge || {
  setInteractive: () => {},
  openPool: (url) => window.open(url, '_blank', 'noopener'),
  onCommand: () => {},
};

const widget = mountPetWidget({
  bedtime: PET_CONFIG.defaultBedtime,
  forceLateNight: false,
  visible: true,
  onOpenPool: () => {
    bridge.openPool(PET_CONFIG.poolUrl);
  },
});

const hitEl = widget.shadow.querySelector('.pet-orb-hit');
const whisperEl = widget.shadow.querySelector('.pet-whisper');

let hoveredCount = 0;

function syncMousePassThrough() {
  const interactive = hoveredCount > 0 || widget.state.isPressing || widget.state.isDragging;
  bridge.setInteractive(interactive);
}

for (const target of [hitEl, whisperEl]) {
  if (!target) continue;
  target.addEventListener('pointerenter', () => {
    hoveredCount += 1;
    syncMousePassThrough();
  });
  target.addEventListener('pointerleave', () => {
    hoveredCount = Math.max(0, hoveredCount - 1);
    syncMousePassThrough();
  });
}

window.addEventListener('pointerup', () => {
  setTimeout(syncMousePassThrough, 20);
});
window.addEventListener('pointercancel', () => {
  hoveredCount = 0;
  syncMousePassThrough();
});

bridge.onCommand((cmd) => {
  if (!cmd) return;
  if (cmd.type === 'set-visible') {
    widget.setVisible(Boolean(cmd.value));
    if (!cmd.value) {
      hoveredCount = 0;
      bridge.setInteractive(false);
    }
  } else if (cmd.type === 'set-latenight') {
    widget.updateSettings({ forceLateNight: Boolean(cmd.value) });
  }
});

// Friendly greeting on launch so the user immediately sees the pet is ready on their desktop
setTimeout(() => {
  widget.triggerWhisper('透明金屬球桌寵已就緒！長按蓄力噴滿螢幕水滴 · 拖曳亂甩 · 右下角系統匣可開選單');
}, 900);
