/**
 * Render Layer — `PoolDomView` (Dual-Mode Polymorphic Stones + View-2 Abyssal Lighting)
 *
 * Dual Presentation:
 * - `kind === 'photo'`: Clean unobstructed full-bleed user photo/screenshot cut into random
 *   organic water-drop, circle, or crystal polygon shapes (caption only on hover).
 * - `kind === 'thought' | 'record'`: Translucent jewel-glass stone with readable face phrase
 *   so chain-split inner-monologue lines can be read at a glance as they burst & bounce!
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
    const isPhoto = item.kind === 'photo';

    const card = document.createElement('article');
    card.className = `mail-float-card shape-${shape.shapeType} kind-${item.kind}`;
    card.dataset.itemId = item.id;
    card.dataset.shapeType = shape.shapeType;
    card.dataset.itemKind = item.kind;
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
    img.addEventListener('error', () => {
      img.style.display = 'none';
      media.classList.add('is-fallback-gradient');
    });

    const sheen = document.createElement('div');
    sheen.className = 'mail-card-sheen';
    media.append(img, sheen);

    if (!isPhoto) {
      // Thought / Record Stone: show category pill + readable short phrase safely padded inside polygon/blob!
      const face = document.createElement('div');
      face.className = 'thought-stone-face';

      const tag = document.createElement('span');
      tag.className = 'thought-stone-tag';
      tag.textContent = item.sender;

      const text = document.createElement('p');
      text.className = 'thought-stone-text';
      text.textContent = item.title;

      face.append(tag, text);
      media.appendChild(face);
    }

    const caption = document.createElement('div');
    caption.className = 'mail-card-caption';
    const titleEl = document.createElement('p');
    titleEl.className = 'mail-card-title';
    titleEl.textContent = item.title;
    caption.appendChild(titleEl);

    if (item.timeLabel || item.sender) {
      const timeEl = document.createElement('span');
      timeEl.className = 'mail-card-time';
      timeEl.textContent = [item.sender, item.timeLabel].filter(Boolean).join(' · ');
      caption.appendChild(timeEl);
    }

    card.append(media, caption);
    return card;
  }

  render(world) {
    const { orb, bodies, timeSec } = world;

    if (this.orbHitEl) {
      const diameter = Math.round(orb.hitRadiusPx * 2);
      this.orbHitEl.style.width = `${diameter}px`;
      this.orbHitEl.style.height = `${diameter}px`;
      this.orbHitEl.classList.toggle('is-sinking', orb.rawDepth > 0.08);
    }

    if (this.depthBadgeEl) {
      if (orb.rawDepth > 0.1) {
        this.depthBadgeEl.hidden = false;
        this.depthBadgeEl.textContent = `深潛水壓 ${(orb.rawDepth * 4.5).toFixed(1)}m`;
      } else {
        this.depthBadgeEl.hidden = true;
      }
    }

    if (this.cardsLayerEl) {
      const diveDark = orb.diveDarkness || 0;
      const breach = orb.breachBurst || 0;
      const layerBrightness = Math.max(0.44, Math.min(1.22, 1 - diveDark * 0.52 + breach * 0.2));
      const layerSaturate = Math.max(0.7, 1 - diveDark * 0.24 + breach * 0.15);
      this.cardsLayerEl.style.filter =
        diveDark > 0.01 || breach > 0.01
          ? `brightness(${layerBrightness.toFixed(3)}) saturate(${layerSaturate.toFixed(3)})`
          : 'none';
    }

    for (const b of bodies) {
      const el = this.cardNodes.get(b.id);
      if (!el) continue;

      const bobX = Math.sin(timeSec * 1.95 + b.phase) * 8;
      const bobY = Math.cos(timeSec * 1.65 + b.phase * 1.2) * 8;

      const tx = (b.x - b.width * 0.5).toFixed(1);
      const ty = (b.y - b.height * 0.5).toFixed(1);
      const rz = b.angleDeg.toFixed(2);

      el.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${b.scale.toFixed(3)}) rotateX(${bobX.toFixed(1)}deg) rotateY(${bobY.toFixed(1)}deg) rotateZ(${rz}deg)`;
    }
  }
}
