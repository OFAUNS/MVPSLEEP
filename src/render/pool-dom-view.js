/**
 * Render Layer — `PoolDomView`
 * Translucent Liquid-Glass Droplets (A) + Subtractive Ephemeral Text (B) + Eruption Bubbles & Waterline (C)
 *
 * Key Responsibilities:
 * 1. Tracks the roaming/bouncing 3D metallic sphere at 60fps by syncing `#focus-orb` to `(orb.x, orb.y)`.
 * 2. Renders pure translucent liquid-glass droplets (or full-bleed photo droplets) with area-preserving
 *    oriented jelly squash-and-stretch (`R(θ) S(sx, 1/sx) R(-θ)`) and vortex singularity compression (`0.03x`).
 * 3. Reveals inner-monologue typography ONLY temporarily (`textRevealSec > 0` on eruption / hard hit) or `:hover`.
 * 4. Emits rising white `.eruption-bubble` clusters around newly erupted droplets with zero DOM leaks.
 */

import { POOL_TUNING } from '../config/tuning.js';

export class PoolDomView {
  constructor({ cardsLayerEl, orbHitEl, depthBadgeEl, tuning = POOL_TUNING }) {
    this.cardsLayerEl = cardsLayerEl;
    this.orbHitEl = orbHitEl;
    this.depthBadgeEl = depthBadgeEl;
    this.tuning = tuning;
    this.cardNodes = new Map();
  }

  syncBodies(bodies = []) {
    const activeIds = new Set();

    for (const body of bodies) {
      activeIds.add(body.id);
      if (!this.cardNodes.has(body.id)) {
        const el = this.createLiquidDropletElement(body);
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

  createLiquidDropletElement(body) {
    const { item } = body;
    const shape = item.shape;
    const isPhoto = item.kind === 'photo' && item.hasRealImage;

    const card = document.createElement('article');
    card.className = `mail-float-card shape-${shape.shapeType} kind-${item.kind}`;
    card.dataset.itemId = item.id;
    card.dataset.shapeType = shape.shapeType;
    card.dataset.itemKind = item.kind;
    card.style.width = `${shape.widthPx}px`;
    card.style.height = `${shape.heightPx}px`;
    card.style.setProperty('--card-accent', item.accentColor || '#38bdf8');

    // (C) Outer delicate waterline surface-tension ring matching the droplet's organic curve
    const waterlineRing = document.createElement('div');
    waterlineRing.className = 'waterline-ring';
    waterlineRing.style.borderRadius = shape.borderRadiusCss;

    const media = document.createElement('div');
    media.className = isPhoto ? 'mail-card-media is-photo-droplet' : 'mail-card-media is-liquid-glass';
    media.style.borderRadius = shape.borderRadiusCss;

    if (isPhoto) {
      const img = document.createElement('img');
      img.className = 'mail-card-img';
      img.src = item.imageUrl;
      img.alt = item.title;
      img.loading = 'eager';
      img.decoding = 'async';
      img.addEventListener('error', () => {
        img.remove();
        media.classList.remove('is-photo-droplet');
        media.classList.add('is-liquid-glass');
      });
      media.appendChild(img);
    } else {
      // Tiny bioluminescent jewel core floating calmly inside translucent liquid-glass droplets
      const coreSpark = document.createElement('span');
      coreSpark.className = 'droplet-core-spark';
      media.appendChild(coreSpark);
    }

    const sheen = document.createElement('div');
    sheen.className = 'mail-card-sheen';
    media.appendChild(sheen);

    if (!isPhoto) {
      // (B) Subtractive Ephemeral Face Text: hidden at rest, revealed on eruption, hard impact, or hover!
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
    } else {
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
      card.appendChild(caption);
    }

    card.append(waterlineRing, media);
    return card;
  }

  /**
   * (C) Spawn rising & popping white underwater eruption bubbles around a newly emerged droplet.
   */
  spawnEruptionBubbles(cardEl) {
    const count = this.tuning.droplet?.eruptionBubbleCount ?? 5;
    for (let i = 0; i < count; i += 1) {
      const bubble = document.createElement('span');
      bubble.className = 'eruption-bubble';
      const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.45;
      const startR = 18 + (i % 3) * 12;
      const driftX = Math.cos(angle) * (24 + (i % 3) * 14);
      const driftY = -28 - (i % 4) * 14;
      const sizePx = 7 + (i % 4) * 3;
      const durMs = 680 + i * 110;

      bubble.style.width = `${sizePx}px`;
      bubble.style.height = `${sizePx}px`;
      bubble.style.left = `calc(50% + ${(Math.cos(angle) * startR).toFixed(1)}px)`;
      bubble.style.top = `calc(50% + ${(Math.sin(angle) * startR).toFixed(1)}px)`;
      bubble.style.setProperty('--bx', `${driftX.toFixed(1)}px`);
      bubble.style.setProperty('--by', `${driftY.toFixed(1)}px`);
      bubble.style.animationDuration = `${durMs}ms`;

      const cleanup = () => bubble.remove();
      bubble.addEventListener('animationend', cleanup, { once: true });
      setTimeout(cleanup, durMs + 180);

      cardEl.appendChild(bubble);
    }
  }

  render(world) {
    const { orb, bodies, timeSec } = world;

    if (this.orbHitEl) {
      const rHit = orb.hitRadiusPx;
      const diameter = Math.round(rHit * 2);
      this.orbHitEl.style.width = `${diameter}px`;
      this.orbHitEl.style.height = `${diameter}px`;
      this.orbHitEl.style.transform = `translate3d(${(orb.x - rHit).toFixed(1)}px, ${(orb.y - rHit).toFixed(1)}px, 0)`;
      this.orbHitEl.classList.toggle('is-sinking', orb.rawDepth > 0.08);
    }

    if (this.depthBadgeEl) {
      if (orb.rawDepth > 0.1) {
        this.depthBadgeEl.hidden = false;
        this.depthBadgeEl.textContent = `深淵下潛 ${(orb.rawDepth * 4.5).toFixed(1)}m`;
      } else {
        this.depthBadgeEl.hidden = true;
      }
    }

    if (this.cardsLayerEl) {
      const diveDark = orb.diveDarkness || 0;
      const breach = orb.breachBurst || 0;
      const layerBrightness = Math.max(0.46, Math.min(1.24, 1 - diveDark * 0.48 + breach * 0.22));
      const layerSaturate = Math.max(0.75, 1 - diveDark * 0.2 + breach * 0.16);
      this.cardsLayerEl.style.filter =
        diveDark > 0.01 || breach > 0.01
          ? `brightness(${layerBrightness.toFixed(3)}) saturate(${layerSaturate.toFixed(3)})`
          : 'none';
    }

    for (const b of bodies) {
      const el = this.cardNodes.get(b.id);
      if (!el) continue;

      if (b.justEruptedBubbles) {
        b.justEruptedBubbles = false;
        this.spawnEruptionBubbles(el);
      }

      const isRevealed = (b.textRevealSec || 0) > 0.04 && (b.vortexAlpha ?? 1) > 0.45;
      el.classList.toggle('is-text-revealed', isRevealed);

      const vScale = b.vortexScale ?? 1;
      const vAlpha = b.vortexAlpha ?? 1;
      const totalScale = Math.max(0.02, b.scale * vScale);

      // Area-preserving incompressible liquid jelly squash & stretch along `stretchAngleRad`
      const deform = b.jellyDeform || 0;
      const sx = Math.max(0.50, 1 + deform);
      const sy = 1 / sx;
      const stretchDeg = ((b.stretchAngleRad || 0) * 180) / Math.PI;

      const bobX = Math.sin(timeSec * 1.95 + b.phase) * 7;
      const bobY = Math.cos(timeSec * 1.65 + b.phase * 1.2) * 7;

      const tx = (b.x - b.width * 0.5).toFixed(1);
      const ty = (b.y - b.height * 0.5).toFixed(1);

      el.style.opacity = vAlpha.toFixed(3);
      el.style.pointerEvents = vAlpha < 0.28 ? 'none' : 'auto';
      el.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${totalScale.toFixed(3)}) rotateZ(${stretchDeg.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotateZ(${(-stretchDeg + b.angleDeg).toFixed(1)}deg) rotateX(${bobX.toFixed(1)}deg) rotateY(${bobY.toFixed(1)}deg)`;
    }
  }
}
