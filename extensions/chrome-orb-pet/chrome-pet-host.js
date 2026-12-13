/**
 * Chrome Extension Thin Host (`chrome-pet-host.js`)
 * Connects `chrome.storage.local` preferences to the shared `pet-widget.js` core.
 */

import { PET_CONFIG } from './core/pet-config.js';
import { mountPetWidget } from './core/pet-widget.js';

const DEFAULT_SETTINGS = {
  enabled: true,
  bedtime: PET_CONFIG.defaultBedtime,
  forceLateNight: false,
};

function readSettings() {
  return new Promise((resolve) => {
    if (!chrome?.storage?.local) {
      resolve({ ...DEFAULT_SETTINGS });
      return;
    }
    chrome.storage.local.get(DEFAULT_SETTINGS, (items) => {
      resolve({
        enabled: items?.enabled !== false,
        bedtime: typeof items?.bedtime === 'string' ? items.bedtime : DEFAULT_SETTINGS.bedtime,
        forceLateNight: Boolean(items?.forceLateNight),
      });
    });
  });
}

async function initChromePet() {
  const settings = await readSettings();
  const widget = mountPetWidget({
    bedtime: settings.bedtime,
    forceLateNight: settings.forceLateNight,
    visible: settings.enabled,
    onOpenPool: () => {
      window.open(PET_CONFIG.poolUrl, '_blank', 'noopener');
    },
  });

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      const patch = {};
      if (changes.enabled) patch.visible = Boolean(changes.enabled.newValue);
      if (changes.bedtime) patch.bedtime = String(changes.bedtime.newValue || DEFAULT_SETTINGS.bedtime);
      if (changes.forceLateNight) patch.forceLateNight = Boolean(changes.forceLateNight.newValue);
      widget.updateSettings(patch);
    });
  }
}

initChromePet();
