/**
 * Render Layer — `PoolDomView`
 * Renders polymorphic floating Gmail objects (organic blobs, circular bubbles,
 * faceted crystal shards, capsules, pebbles) with silhouette drop-shadows,
 * and keeps the transparent pointer hit-target synced with the ray-traced WebGL2 sphere.
 */

export class PoolDomView {
  constructor({ cardsLayerEl, orbHitEl, depthBadgeEl }) {
    this.cardsLayerEl = cardsLayerEl;
    this.orbHitEl = orbHitEl;
    this.depthBadgeEl = depthBadgeEl;
    this.cardNodes = new Map();
  }

  syncBodies(bodies = []) {
    const activeIds = new Set();

    for (const body of bodies) {
      activeIds.add(body.id);
      if (!this.cardNodes.has(body.id)) {
        const el = this.createPolymorphicCardElement(body);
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

  createPolymorphicCardElement(body) {
    const { item } = body;
    const shape = item.shape;

    const card = document.createElement('article');
    card.className = `mail-float-card shape-${shape.shapeType}`;
    card.dataset.itemId = item.id;
    card.dataset.shapeType = shape.shapeType;
    card.style.width = `${shape.widthPx}px`;
    card.style.height = `${shape.heightPx}px`;
    card.style.setProperty('--card-accent', item.accentColor || '#38bdf8');

    const media = document.createElement('div');
    media.className = 'mail-card-media';
    media.style.borderRadius = shape.borderRadiusCss;
    if (shape.clipPathCss && shape.clipPathCss !== 'none') {
      media.style.clipPath = shape.clipPathCss;
    }

    const img = document.createElement('img');
    img.className = 'mail-card-img';
    img.src = item.imageUrl;
    img.alt = item.title;
    img.loading = 'eager';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      img.style.display = 'none';
      media.classList.add('is-fallback-gradient');
    });

    const sheen = document.createElement('div');
    sheen.className = 'mail-card-sheen';

    const pill = document.createElement('span');
    pill.className = 'mail-card-sender';
    pill.textContent = item.sender;

    media.append(img, sheen, pill);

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

    card.append(media, caption);
    return card;
  }

  render(world) {
    const { orb, bodies, timeSec } = world;

    // 1. Sync transparent pointer hit-area size with ray-traced sphere (clamped to minHitRadiusPx)
    if (this.orbHitEl) {
      const diameter = Math.round(orb.hitRadiusPx * 2);
      this.orbHitEl.style.width = `${diameter}px`;
      this.orbHitEl.style.height = `${diameter}px`;
      this.orbHitEl.classList.toggle('is-sinking', orb.rawDepth > 0.08);
    }

    // 2. Live unbounded water-pit depth readout badge
    if (this.depthBadgeEl) {
      if (orb.rawDepth > 0.12) {
        this.depthBadgeEl.hidden = false;
        this.depthBadgeEl.textContent = `下壓水深 ${(orb.rawDepth * 1.8).toFixed(1)}m`;
      } else {
        this.depthBadgeEl.hidden = true;
      }
    }

    // 3. Polymorphic floating items with 3D wave bobbing + perspective funnel descent
    const energyLog = Math.log2(1 + orb.rawDepth * 1.8);

    for (const b of bodies) {
      const el = this.cardNodes.get(b.id);
      if (!el) continue;

      const bobX = Math.sin(timeSec * 1.95 + b.phase) * 8;
      const bobY = Math.cos(timeSec * 1.65 + b.phase * 1.2) * 8;

      // Items pulled close into the deep water crater shrink perspectively down the funnel slope
      let funnelScale = 1;
      if (orb.rawDepth > 0.06) {
        const dist = Math.hypot(b.x - orb.x, b.y - orb.y);
        const proximity = Math.max(0, 1 - dist / 340);
        funnelScale = Math.max(0.54, 1 - proximity * Math.min(0.44, energyLog * 0.14));
      }

      const finalScale = b.scale * funnelScale;
      const tx = (b.x - b.width * 0.5).toFixed(1);
      const ty = (b.y - b.height * 0.5).toFixed(1);
      const rz = b.angleDeg.toFixed(2);

      el.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${finalScale.toFixed(3)}) rotateX(${bobX.toFixed(1)}deg) rotateY(${bobY.toFixed(1)}deg) rotateZ(${rz}deg)`;
    }
  }
}
