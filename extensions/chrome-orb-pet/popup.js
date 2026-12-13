import { PET_CONFIG } from './core/pet-config.js';

const DEFAULT_SETTINGS = {
  enabled: true,
  bedtime: PET_CONFIG.defaultBedtime,
  forceLateNight: false,
};

const enabledEl = document.getElementById('toggle-enabled');
const bedtimeEl = document.getElementById('input-bedtime');
const lateNightEl = document.getElementById('toggle-latenight');
const openPoolBtn = document.getElementById('btn-open-pool');

chrome.storage.local.get(DEFAULT_SETTINGS, (items) => {
  enabledEl.checked = items.enabled !== false;
  bedtimeEl.value = items.bedtime || DEFAULT_SETTINGS.bedtime;
  lateNightEl.checked = Boolean(items.forceLateNight);
});

enabledEl.addEventListener('change', () => {
  chrome.storage.local.set({ enabled: enabledEl.checked });
});

bedtimeEl.addEventListener('change', () => {
  chrome.storage.local.set({ bedtime: bedtimeEl.value || DEFAULT_SETTINGS.bedtime });
});

lateNightEl.addEventListener('change', () => {
  chrome.storage.local.set({ forceLateNight: lateNightEl.checked });
});

openPoolBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: PET_CONFIG.poolUrl });
  window.close();
});
