/**
 * Physics Layer — `PoolWorld`
 * 100% pure state simulation (zero DOM, zero WebGL, zero global window dependency).
 *
 * Implements:
 * 1. Ambient floating drift + elastic wall & card-to-card bouncing
 * 2. Center Focus Orb sinking (`click` combo OR continuous `hold`) -> camera focus zoom
 *    + funnel gravity suction pulling all floating cards tightly inward
 * 3. Instant release rebound -> center orb shoots upward, radial shockwave blasts all cards
 *    across the pool, and requests `spawnCount` new items to erupt out of the center splash!
 */

import { POOL_TUNING } from '../config/tuning.js';

export class PoolWorld {
  constructor({ width = 1280, height = 800, tuning = POOL_TUNING } = {}) {
    this.width = Math.max(320, width);
    this.height = Math.max(320, height);
    this.tuning = tuning;

    this.bodies = [];
    this.timeSec = 0;

    this.orb = {
      x: this.width / 2,
      y: this.height / 2,
      depth: 0,            // Smoothed current depression depth (0..1)
      targetDepth: 0,      // Target depth driven by clicks / hold
      reboundHeight: 0,    // Positive upward pop height right after release
      reboundVel: 0,
      isHeld: false,
      holdStartedMs: 0,
      comboActive: false,
      lastInteractMs: 0,
      focusZoom: 1,
    };
  }

  resize(width, height) {
    this.width = Math.max(320, width);
    this.height = Math.max(320, height);
    this.orb.x = this.width / 2;
    this.orb.y = this.height / 2;
  }

  /**
   * Place initial floating items nicely distributed around the pool (avoiding dead-center orb).
   */
  seedInitialItems(poolItems = []) {
    this.bodies = [];
    const count = poolItems.length;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const minRing = Math.min(this.width, this.height) * 0.24;
    const maxRing = Math.min(this.width, this.height) * 0.43;

    poolItems.forEach((item, idx) => {
      const angle = (idx / Math.max(1, count)) * Math.PI * 2 + (idx % 2) * 0.28;
      const dist = minRing + ((idx * 37) % 100) / 100 * (maxRing - minRing);
      const speed = 38 + (idx % 4) * 16;
      const moveAngle = angle + Math.PI * 0.55;

      this.bodies.push({
        id: item.id,
        item,
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        vx: Math.cos(moveAngle) * speed,
        vy: Math.sin(moveAngle) * speed,
        angleDeg: ((idx * 19) % 24) - 12,
        angularVel: ((idx % 2 === 0 ? 1 : -1) * 12),
        scale: 1,
        spawnAgeSec: 10,
        phase: idx * 1.17,
      });
    });
  }

  /**
   * Erupt newly spawned items outward from the center splash!
   * Enforces `maxActiveOnScreen` by retiring oldest outer items if needed.
   */
  eruptItemsFromCenter(poolItems = [], blastDepth = 0.6) {
    const cx = this.orb.x;
    const cy = this.orb.y;
    const baseSpeed = this.tuning.orb.reboundBlastSpeed * (0.58 + 0.5 * blastDepth);
    const addedIds = [];

    poolItems.forEach((item, idx) => {
      const angle =
        (idx / Math.max(1, poolItems.length)) * Math.PI * 2 +
        this.timeSec * 2.3 +
        Math.sin(idx * 9.1) * 0.35;
      const launchDist = 36 + (idx % 3) * 14;
      const speed = baseSpeed * (0.82 + ((idx * 29) % 35) / 100);

      this.bodies.push({
        id: item.id,
        item,
        x: cx + Math.cos(angle) * launchDist,
        y: cy + Math.sin(angle) * launchDist,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        angleDeg: 0,
        angularVel: (idx % 2 === 0 ? 1 : -1) * (95 + (idx % 4) * 35),
        scale: 0.25,
        spawnAgeSec: 0,
        phase: this.timeSec + idx * 0.9,
      });
      addedIds.push(item.id);
    });

    const removedIds = [];
    const maxBodies = this.tuning.deck.maxActiveOnScreen;
    while (this.bodies.length > maxBodies) {
      const removed = this.bodies.shift();
      if (removed) removedIds.push(removed.id);
    }

    return { addedIds, removedIds };
  }

  /**
   * Add dropped local images onto the pool at a given coordinate.
   */
  dropItemsAt(poolItems = [], x = this.width * 0.5, y = this.height * 0.3) {
    const addedIds = [];
    poolItems.forEach((item, idx) => {
      const angle = (idx / Math.max(1, poolItems.length)) * Math.PI * 2;
      this.bodies.push({
        id: item.id,
        item,
        x: x + Math.cos(angle) * 28,
        y: y + Math.sin(angle) * 28,
        vx: Math.cos(angle) * 160,
        vy: Math.sin(angle) * 160,
        angleDeg: 0,
        angularVel: 25,
        scale: 0.4,
        spawnAgeSec: 0,
        phase: idx * 1.3,
      });
      addedIds.push(item.id);
    });

    const removedIds = [];
    while (this.bodies.length > this.tuning.deck.maxActiveOnScreen) {
      const removed = this.bodies.shift();
      if (removed) removedIds.push(removed.id);
    }
    return { addedIds, removedIds };
  }

  /**
   * Begin pressing or clicking the center Focus Orb.
   */
  pointerDownOrb(nowMs = 0) {
    this.orb.isHeld = true;
    this.orb.holdStartedMs = nowMs;
    this.orb.comboActive = true;
    this.orb.lastInteractMs = nowMs;
    this.orb.reboundHeight = 0;
    this.orb.reboundVel = 0;
    this.orb.targetDepth = Math.min(1, this.orb.targetDepth + this.tuning.orb.sinkPerClick);
  }

  /**
   * Pointer released from the center Focus Orb.
   * - If the user was holding continuously (>= 210ms), immediately trigger the upward rebound explosion!
   * - If it was a quick tap (< 210ms), keep combo window open so rapid clicking sinks deeper and deeper,
   *   then explodes automatically as soon as rapid clicking stops!
   */
  pointerUpOrb(nowMs = 0) {
    const wasHeldDuration = nowMs - this.orb.holdStartedMs;
    this.orb.isHeld = false;
    this.orb.lastInteractMs = nowMs;

    if (wasHeldDuration >= 210 && Math.max(this.orb.depth, this.orb.targetDepth) > 0.08) {
      return this.releaseOrbNow();
    }
    return null;
  }

  /**
   * Force immediate release rebound of the Focus Orb (callable directly by tests or on hold release / combo end).
   */
  releaseOrbNow() {
    const releaseDepth = Math.max(this.orb.depth, this.orb.targetDepth);
    if (releaseDepth <= 0.04) {
      this.orb.isHeld = false;
      this.orb.comboActive = false;
      this.orb.targetDepth = 0;
      return null;
    }

    this.orb.isHeld = false;
    this.orb.comboActive = false;
    this.orb.targetDepth = 0;
    this.orb.depth = 0;
    this.orb.reboundVel = 6.5 + releaseDepth * 7.5;
    this.orb.reboundHeight = 0.25 + releaseDepth * 0.55;

    const cx = this.orb.x;
    const cy = this.orb.y;
    const blastBase = this.tuning.orb.reboundBlastSpeed * (0.52 + 0.62 * releaseDepth);

    this.bodies.forEach((b, idx) => {
      let dx = b.x - cx;
      let dy = b.y - cy;
      const dist = Math.hypot(dx, dy);

      if (dist < 4) {
        const fallbackAngle = (idx / Math.max(1, this.bodies.length)) * Math.PI * 2;
        dx = Math.cos(fallbackAngle);
        dy = Math.sin(fallbackAngle);
      } else {
        dx /= dist;
        dy /= dist;
      }

      // Slight angular scatter for energetic, organic multi-directional bouncing
      const scatter = Math.sin(idx * 7.13 + this.timeSec * 5) * 0.34;
      const cosS = Math.cos(scatter);
      const sinS = Math.sin(scatter);
      const dirX = dx * cosS - dy * sinS;
      const dirY = dx * sinS + dy * cosS;

      // Closer gathered items receive stronger outward kick
      const proximityFactor = Math.max(0.55, 1.25 - Math.min(dist, 520) / 720);
      const speed = blastBase * proximityFactor;

      b.vx = dirX * speed;
      b.vy = dirY * speed;
      b.angularVel = (idx % 2 === 0 ? 1 : -1) * (110 + releaseDepth * 150);
    });

    const { minSpawnOnRelease, maxSpawnOnRelease } = this.tuning.orb;
    const spawnCount = Math.round(
      minSpawnOnRelease + releaseDepth * (maxSpawnOnRelease - minSpawnOnRelease)
    );

    return {
      exploded: true,
      releaseDepth,
      spawnCount,
    };
  }

  /**
   * Cursor stirring water across `(x, y)` pushes nearby floating items & creates wake ripples.
   */
  stirWaterAt(x, y, pointerVx = 0, pointerVy = 0) {
    const pushR = this.tuning.physics.pointerPushRadiusPx;
    const forceScale = this.tuning.physics.pointerPushForce;

    for (const b of this.bodies) {
      const dx = b.x - x;
      const dy = b.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1 && dist < pushR) {
        const falloff = 1 - dist / pushR;
        b.vx += (dx / dist) * forceScale * falloff * 0.08 + pointerVx * 0.14 * falloff;
        b.vy += (dy / dist) * forceScale * falloff * 0.08 + pointerVy * 0.14 * falloff;
      }
    }
  }

  /**
   * Advance simulation by `dt` seconds.
   * Returns `{ explosion, ripples }` so the coordinator can spawn new items and inject WebGL water waves.
   */
  step(dt, nowMs = 0) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.timeSec += clampedDt;
    const ripples = [];
    let explosion = null;

    // 1. Update Focus Orb depression or automatic combo release
    if (this.orb.isHeld) {
      this.orb.targetDepth = Math.min(
        1,
        this.orb.targetDepth + this.tuning.orb.sinkHoldRatePerSec * clampedDt
      );
      this.orb.lastInteractMs = nowMs;
    } else if (
      this.orb.comboActive &&
      nowMs - this.orb.lastInteractMs >= this.tuning.orb.comboWindowMs
    ) {
      explosion = this.releaseOrbNow();
    }

    // Smooth depth approach & springy rebound oscillation
    const depthLerp = 1 - Math.exp(-14 * clampedDt);
    this.orb.depth += (this.orb.targetDepth - this.orb.depth) * depthLerp;

    if (this.orb.reboundHeight > 0.001 || Math.abs(this.orb.reboundVel) > 0.01) {
      this.orb.reboundHeight += this.orb.reboundVel * clampedDt;
      this.orb.reboundVel -= 38 * this.orb.reboundHeight * clampedDt;
      this.orb.reboundVel *= Math.pow(0.08, clampedDt);
      if (Math.abs(this.orb.reboundHeight) < 0.004 && Math.abs(this.orb.reboundVel) < 0.04) {
        this.orb.reboundHeight = 0;
        this.orb.reboundVel = 0;
      }
    }

    const targetZoom = 1 + this.orb.depth * (this.tuning.orb.maxCameraZoom - 1);
    this.orb.focusZoom += (targetZoom - this.orb.focusZoom) * (1 - Math.exp(-8 * clampedDt));

    if (explosion) {
      ripples.push({
        normX: 0.5,
        normY: 0.5,
        radius: 0.085,
        strength: 0.75 + explosion.releaseDepth * 0.65,
      });
    } else if (this.orb.depth > 0.06) {
      // Continuous subtle inward tension ring around the sinking center orb
      ripples.push({
        normX: 0.5,
        normY: 0.5,
        radius: 0.055,
        strength: -0.16 * this.orb.depth,
      });
    }

    // 2. Update floating bodies
    const cx = this.orb.x;
    const cy = this.orb.y;
    const halfW = this.tuning.physics.cardWidthPx * 0.5;
    const halfH = this.tuning.physics.cardHeightPx * 0.5;
    const wallRest = this.tuning.physics.wallRestitution;
    const minClusterR = this.tuning.orb.minClusterRadiusPx;

    for (let i = 0; i < this.bodies.length; i += 1) {
      const b = this.bodies[i];
      b.spawnAgeSec += clampedDt;
      if (b.scale < 1) {
        b.scale = Math.min(1, b.scale + clampedDt * 3.4);
      }

      if (this.orb.depth > 0.04) {
        // Centripetal gravity funnel pulling items toward the sinking Focus Orb
        const toCenterX = cx - b.x;
        const toCenterY = cy - b.y;
        const dist = Math.hypot(toCenterX, toCenterY) || 1;
        const nx = toCenterX / dist;
        const ny = toCenterY / dist;

        if (dist > minClusterR) {
          const pull =
            this.tuning.orb.suctionStrength *
            (0.35 + 0.85 * this.orb.depth) *
            Math.min(1.5, dist / 220);
          b.vx += nx * pull * clampedDt;
          b.vy += ny * pull * clampedDt;
        } else {
          // Elastic rim around the sunken sphere so cards pack tightly without collapsing to 1 pixel
          const pushOut = (minClusterR - dist) * 14;
          b.vx -= nx * pushOut * clampedDt;
          b.vy -= ny * pushOut * clampedDt;
        }

        // Gentle vortex swirl around the funnel
        const swirl = this.tuning.orb.vortexSwirlStrength * this.orb.depth;
        b.vx += -ny * swirl * clampedDt;
        b.vy += nx * swirl * clampedDt;

        // Extra radial damping when tightly clustered so they visibly gather & tremble
        b.vx *= Math.pow(0.32, clampedDt);
        b.vy *= Math.pow(0.32, clampedDt);
      } else {
        // Ambient water current so floating cards gently bob & drift continuously
        const drift = this.tuning.physics.ambientDriftSpeed;
        b.vx += Math.cos(this.timeSec * 0.65 + b.phase) * drift * clampedDt;
        b.vy += Math.sin(this.timeSec * 0.52 + b.phase * 1.3) * drift * clampedDt;

        const speed = Math.hypot(b.vx, b.vy);
        const dragPerFrame =
          speed > 180 ? this.tuning.physics.waterDragFast : this.tuning.physics.waterDragCalm;
        const dtFactor = Math.pow(dragPerFrame, clampedDt * 60);
        b.vx *= dtFactor;
        b.vy *= dtFactor;

        if (speed > 260 && (i + Math.floor(this.timeSec * 20)) % 5 === 0) {
          ripples.push({
            normX: b.x / this.width,
            normY: b.y / this.height,
            radius: 0.022,
            strength: Math.min(0.24, speed / 1800),
          });
        }
      }

      b.x += b.vx * clampedDt;
      b.y += b.vy * clampedDt;
      b.angleDeg += b.angularVel * clampedDt;
      b.angularVel *= Math.pow(0.18, clampedDt);
      // Gentle return toward upright readability when moving slowly
      b.angleDeg *= Math.pow(0.75, clampedDt);

      // Wall bounce collisions
      let hitWall = false;
      if (b.x < halfW + 10) {
        b.x = halfW + 10;
        b.vx = Math.abs(b.vx) * wallRest;
        hitWall = true;
      } else if (b.x > this.width - halfW - 10) {
        b.x = this.width - halfW - 10;
        b.vx = -Math.abs(b.vx) * wallRest;
        hitWall = true;
      }

      if (b.y < halfH + 10) {
        b.y = halfH + 10;
        b.vy = Math.abs(b.vy) * wallRest;
        hitWall = true;
      } else if (b.y > this.height - halfH - 10) {
        b.y = this.height - halfH - 10;
        b.vy = -Math.abs(b.vy) * wallRest;
        hitWall = true;
      }

      if (hitWall && Math.hypot(b.vx, b.vy) > 85) {
        b.angularVel += (Math.random() - 0.5) * 90;
        ripples.push({
          normX: b.x / this.width,
          normY: b.y / this.height,
          radius: 0.032,
          strength: 0.28,
        });
      }
    }

    // 3. Pairwise card-to-card elastic collisions
    const minSep = this.tuning.physics.collisionRadiusPx * 2;
    const cardRest = this.tuning.physics.cardRestitution;

    for (let i = 0; i < this.bodies.length; i += 1) {
      for (let j = i + 1; j < this.bodies.length; j += 1) {
        const a = this.bodies[i];
        const b = this.bodies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 0.001 && dist < minSep) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minSep - dist) * 0.5;

          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;

          if (velAlongNormal < 0) {
            const impulse = (-(1 + cardRest) * velAlongNormal) * 0.5;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;

            if (Math.abs(velAlongNormal) > 110 && ripples.length < 16) {
              ripples.push({
                normX: ((a.x + b.x) * 0.5) / this.width,
                normY: ((a.y + b.y) * 0.5) / this.height,
                radius: 0.028,
                strength: Math.min(0.32, Math.abs(velAlongNormal) / 900),
              });
            }
          }
        }
      }
    }

    return { explosion, ripples };
  }

  /**
   * Average distance of all floating items from the center Focus Orb (used by tests & HUD telemetry).
   */
  getAverageRadiusFromCenter() {
    if (this.bodies.length === 0) return 0;
    const sum = this.bodies.reduce(
      (acc, b) => acc + Math.hypot(b.x - this.orb.x, b.y - this.orb.y),
      0
    );
    return sum / this.bodies.length;
  }
}
