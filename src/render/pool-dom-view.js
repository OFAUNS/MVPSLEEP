/**
 * Render Layer — `PoolDomView`
 * GPU-accelerated (`transform3d`) renderer for:
 * 1. The central 3D refractive Focus Orb (visualizing sink depth, funnel rings, and upward rebound pop)
 * 2. Floating Mail Image Cards (rendering any external Gmail `<img src>` or Blob URL cleanly
 *    without WebGL CORS tainting, rocking in 3D on passing water waves)
 */

import { POOL_TUNING } from '../config/tuning.js';

export class PoolDomView {
  constructor({ stageEl, cardsLayerEl, orbEl, orbRingEl, tuning = POOL_TUNING }) {
    this.stageEl = stageEl;
    this.cardsLayerEl = cardsLayerEl;
    this.orbEl = orbEl;
    this.orbRingEl = orbRingEl;
    this.tuning = tuning;
    this.cardNodes = new Map();
  }

  /**
   * Synchronize DOM elements with current `PoolWorld` bodies (creates new cards, removes retired ones).
   */
  syncBodies(bodies = []) {
    const activeIds = new Set();

    for (const body of bodies) {
      activeIds.add(body.id);
      if (!this.cardNodes.has(body.id)) {
        const el = this.createCardElement(body.item);
        this.cardsLayerEl.appendChild(el);
        this.cardNodes.set(body.id, el);
      }
    }

    for (const [id, node] of this.cardNodes.entries()) {
      if (!activeIds.has(id)) {
        node.remove();
        this.cardNodes.delete(id);
      }
    }
  }

  createCardElement(item) {
    const card = document.createElement('article');
    card.className = 'mail-float-card';
    card.dataset.itemId = item.id;
    card.style.setProperty('--card-accent', item.accentColor || '#38bdf8');

    const imgWrap = document.createElement('div');
    imgWrap.className = 'mail-card-media';

    const img = document.createElement('img');
    img.className = 'mail-card-img';
    img.src = item.imageUrl;
    img.alt = item.title;
    img.loading = 'eager';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    // Graceful fallback if an external newsletter image URL expires or 404s
    img.addEventListener('error', () => {
      img.style.display = 'none';
      imgWrap.classList.add('is-fallback-gradient');
    });

    const sheen = document.createElement('div');
    sheen.className = 'mail-card-sheen';

    const pill = document.createElement('span');
    pill.className = 'mail-card-sender';
    pill.textContent = item.sender;

    imgWrap.append(img, sheen, pill);

    const caption = document.createElement('div');
    caption.className = 'mail-card-caption';
    const titleEl = document.createElement('p');
    titleEl.className = 'mail-card-title';
    titleEl.textContent = item.title;
    caption.appendChild(titleEl);

    if (item.timeLabel) {
      const timeEl = document.createElement('span');
      timeEl.className = 'mail-card-time';
      timeEl.textContent = item.timeLabel;
      caption.appendChild(timeEl);
    }

    card.append(imgWrap, caption);
    return card;
  }

  /**
   * Render 60fps transforms from `PoolWorld` snapshot.
   */
  render(world) {
    const { orb, bodies, timeSec } = world;

    // 1. Camera focus zoom when center orb sinks deeper
    if (this.stageEl) {
      this.stageEl.style.transform = `scale(${orb.focusZoom.toFixed(4)})`;
    }

    // 2. Central Focus Orb depth compression vs upward rebound pop
    if (this.orbEl) {
      const sinkScale = 1 - orb.depth * 0.28 + orb.reboundHeight * 0.34;
      const brightness = 1 - orb.depth * 0.18 + orb.reboundHeight * 0.45;
      this.orbEl.style.transform = `translate(-50%, -50%) scale(${sinkScale.toFixed(4)})`;
      this.orbEl.style.filter = `brightness(${brightness.toFixed(3)})`;
      this.orbEl.classList.toggle('is-sinking', orb.depth > 0.05);
      this.orbEl.style.setProperty('--orb-depth', orb.depth.toFixed(3));
    }

    if (this.orbRingEl) {
      const ringScale = 1 + orb.depth * 1.55 + orb.reboundHeight * 1.1;
      const ringAlpha = Math.min(0.92, orb.depth * 0.85 + orb.reboundHeight * 0.5);
      this.orbRingEl.style.transform = `translate(-50%, -50%) scale(${ringScale.toFixed(3)})`;
      this.orbRingEl.style.opacity = ringAlpha.toFixed(3);
    }

    // 3. Floating Mail Image Cards with 3D wave bobbing tilt
    const halfW = this.tuning.physics.cardWidthPx * 0.5;
    const halfH = this.tuning.physics.cardHeightPx * 0.5;

    for (const b of bodies) {
      const el = this.cardNodes.get(b.id);
      if (!el) continue;

      const bobX = Math.sin(timeSec * 1.9 + b.phase) * 7;
      const bobY = Math.cos(timeSec * 1.6 + b.phase * 1.2) * 7;
      // Tilt slightly into water funnel when pulled inward
      const sunkenScale = b.scale * (1 - orb.depth * 0.1);

      const tx = (b.x - halfW).toFixed(1);
      const ty = (b.y - halfH).toFixed(1);
      const rz = b.angleDeg.toFixed(2);

      el.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${sunkenScale.toFixed(3)}) rotateX(${bobX.toFixed(1)}deg) rotateY(${bobY.toFixed(1)}deg) rotateZ(${rz}deg)`;
    }
  }
}
