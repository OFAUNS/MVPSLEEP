/**
 * Chrome Extension Content Script Bootstrapper (`content-loader.js`)
 * Skips the main Living Water Pool site itself (avoiding duplicate spheres)
 * and dynamically imports the shared ES Module host.
 */

(() => {
  if (window.top !== window.self) return;
  const host = window.location.hostname;
  if (host === 'mvpsleep.vercel.app') return;
  if ((host === 'localhost' || host === '127.0.0.1') && window.location.port === '4173') return;
  if (document.getElementById('mvpsleep-orb-pet-root')) return;

  import(chrome.runtime.getURL('chrome-pet-host.js')).catch((err) => {
    console.warn('[MVPSLEEP Pet] Failed to load orb widget:', err);
  });
})();
