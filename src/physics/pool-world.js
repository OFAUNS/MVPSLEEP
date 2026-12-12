/**
 * Physics Layer — `PoolWorld`
 * 100% pure state simulation (zero DOM, zero WebGL, zero global window dependency).
 *
 * Implements:
 * 1. View ① + View ② Hybrid Z-Axis Abyssal Dive (`apparentScale` shrinks down to `0.38x` deep
 *    in the funnel while `diveDarkness` approaches `1.0`, then pops to `1.32x` on surface breach!)
 * 2. Vortex Singularity Compression (`vortexScale` -> `0.03`, `vortexAlpha` -> `0.02` so sucked-in
 *    droplets compress into near-invisibility inside the abyss rather than clumping around the ball)
 * 3. Chaotic Metallic Cue-Ball Ricochet -> Rolling Home (`roamPhase`: `'idle' | 'diving' | 'ricochet' | 'homing'`,
 *    elastic wall bounces with shoreline waves, heavy-mass droplet collisions, and no-slip 3D rolling)
 * 4. Liquid-Glass Jelly Squash & Stretch Oscillator (`jellyDeform`, `jellyVel`) + Subtractive Text Timers (`textRevealSec`)
 */

import { POOL_TUNING } from '../config/tuning.js';

/**
 * Rotate a 3D vector `v` around unit axis `k` by `angleRad` (Rodrigues' rotation formula).
 */
function rotateVec3(v, kx, ky, kz, cosA, sinA) {
  const [vx, vy, vz] = v;
  const dotKV = kx * vx + ky * vy + kz * vz;
  const cx = ky * vz - kz * vy;
  const cy = kz * vx - kx * vz;
  const cz = kx * vy - ky * vx;
  const oneMinusCos = 1 - cosA;
  return [
    vx * cosA + cx * sinA + kx * dotKV * oneMinusCos,
    vy * cosA + cy * sinA + ky * dotKV * oneMinusCos,
    vz * cosA + cz * sinA + kz * dotKV * oneMinusCos,
  ];
}

/**
 * Advance a column-major 3x3 rotation matrix by angular velocity `(wx, wy, wz)` over `dt`,
 * then Gram-Schmidt orthonormalize so `det === 1` forever without drift.
 */
function integrateRotationMatrix3(mat, wx, wy, wz, dt) {
  const speed = Math.hypot(wx, wy, wz);
  if (speed < 1e-6) return;

  const angle = speed * dt;
  const kx = wx / speed;
  const ky = wy / speed;
  const kz = wz / speed;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  let c0 = rotateVec3([mat[0], mat[1], mat[2]], kx, ky, kz, cosA, sinA);
  let c1 = rotateVec3([mat[3], mat[4], mat[5]], kx, ky, kz, cosA, sinA);

  // Gram-Schmidt orthonormalization: c0 normalized, c1 orthogonalized, c2 = c0 x c1
  const len0 = Math.hypot(c0[0], c0[1], c0[2]) || 1;
  c0 = [c0[0] / len0, c0[1] / len0, c0[2] / len0];

  const dot01 = c0[0] * c1[0] + c0[1] * c1[1] + c0[2] * c1[2];
  c1 = [c1[0] - dot01 * c0[0], c1[1] - dot01 * c0[1], c1[2] - dot01 * c0[2]];
  const len1 = Math.hypot(c1[0], c1[1], c1[2]) || 1;
  c1 = [c1[0] / len1, c1[1] / len1, c1[2] / len1];

  const c2 = [
    c0[1] * c1[2] - c0[2] * c1[1],
    c0[2] * c1[0] - c0[0] * c1[2],
    c0[0] * c1[1] - c0[1] * c1[0],
  ];

  mat[0] = c0[0];
  mat[1] = c0[1];
  mat[2] = c0[2];
  mat[3] = c1[0];
  mat[4] = c1[1];
  mat[5] = c1[2];
  mat[6] = c2[0];
  mat[7] = c2[1];
  mat[8] = c2[2];
}

export class PoolWorld {
  constructor({ width = 1280, height = 800, tuning = POOL_TUNING } = {}) {
    this.width = Math.max(320, width);
    this.height = Math.max(320, height);
    this.tuning = tuning;

    this.bodies = [];
    this.timeSec = 0;

    const orbMass = tuning.orb.orbMass ?? 7.0;

    this.orb = {
      x: this.width / 2,
      y: this.height / 2,
      homeX: this.width / 2,
      homeY: this.height / 2,
      vx: 0,
      vy: 0,
      mass: orbMass,
      invMass: 1 / Math.max(1, orbMass),
      roamPhase: 'idle',     // 'idle' | 'diving' | 'ricochet' | 'homing'
      phaseTimerSec: 0,
      lastPressOffset: { x: 0.28, y: -0.22 },

      rawDepth: 0,           // UNBOUNDED current dive depth in [0, infinity)
      targetDepth: 0,        // UNBOUNDED target dive depth driven by clicks / hold
      diveDarkness: 0,       // [0..1) surrounding ocean abyssal extinction factor
      breachBurst: 0,        // Positive flash pulse when shooting back into bright surface
      apparentScale: 1,      // View ①+② hybrid: shrinks toward 0.38x in abyss, pops to 1.32x on breach
      apparentRadiusPx: tuning.orb.baseRadiusPx,
      hitRadiusPx: tuning.orb.baseRadiusPx,
      reboundHeight: 0,
      reboundVel: 0,
      isHeld: false,
      holdStartedMs: 0,
      comboActive: false,
      lastInteractMs: 0,
      // 3D Rolling state (column-major 3x3 rotation matrix + angular velocity rad/s)
      rotMatrix: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
      omega: { x: 0.34, y: -0.26, z: 0.09 },
    };
  }

  resize(width, height) {
    this.width = Math.max(320, width);
    this.height = Math.max(320, height);
    this.orb.homeX = this.width / 2;
    this.orb.homeY = this.height / 2;
    if (this.orb.roamPhase === 'idle') {
      this.orb.x = this.orb.homeX;
      this.orb.y = this.orb.homeY;
    } else {
      const r = this.tuning.orb.baseRadiusPx;
      this.orb.x = Math.max(r + 8, Math.min(this.width - r - 8, this.orb.x));
      this.orb.y = Math.max(r + 8, Math.min(this.height - r - 8, this.orb.y));
    }
  }

  createBodyFromItem(
    item,
    x,
    y,
    vx,
    vy,
    initialScale = 1,
    phase = 0,
    { textRevealSec = 0, eruptBubbles = false, initialJellyVel = 0 } = {}
  ) {
    const shape = item.shape || {
      widthPx: 116,
      heightPx: 92,
      collisionRadiusPx: 50,
      mass: 1,
    };
    return {
      id: item.id,
      item,
      x,
      y,
      vx,
      vy,
      width: shape.widthPx,
      height: shape.heightPx,
      radius: shape.collisionRadiusPx,
      mass: shape.mass,
      invMass: 1 / Math.max(0.25, shape.mass),
      angleDeg: ((Math.round(x + y) * 17) % 30) - 15,
      angularVel: (phase % 2 > 1 ? 1 : -1) * 14,
      scale: initialScale,
      vortexScale: 1,
      vortexAlpha: 1,
      jellyDeform: initialJellyVel !== 0 ? 0.18 : 0,
      jellyVel: initialJellyVel,
      stretchAngleRad: Math.atan2(vy || 0.01, vx || 1),
      textRevealSec,
      justEruptedBubbles: eruptBubbles,
      spawnAgeSec: initialScale >= 1 ? 10 : 0,
      phase,
    };
  }

  /**
   * Place initial calm translucent liquid droplets around the pool (no white-text clutter!).
   */
  seedInitialItems(poolItems = []) {
    this.bodies = [];
    this.orb.x = this.width / 2;
    this.orb.y = this.height / 2;
    this.orb.homeX = this.width / 2;
    this.orb.homeY = this.height / 2;
    this.orb.vx = 0;
    this.orb.vy = 0;
    this.orb.roamPhase = 'idle';
    this.orb.phaseTimerSec = 0;
    this.orb.rawDepth = 0;
    this.orb.targetDepth = 0;
    this.orb.diveDarkness = 0;
    this.orb.breachBurst = 0;
    this.orb.reboundHeight = 0;
    this.orb.reboundVel = 0;
    this.orb.isHeld = false;
    this.orb.comboActive = false;

    const count = poolItems.length;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const minRing = Math.min(this.width, this.height) * 0.25;
    const maxRing = Math.min(this.width, this.height) * 0.44;

    poolItems.forEach((item, idx) => {
      const angle = (idx / Math.max(1, count)) * Math.PI * 2 + (idx % 3) * 0.22;
      const dist = minRing + (((idx * 41) % 100) / 100) * (maxRing - minRing);
      const speed = 34 + (idx % 5) * 13;
      const moveAngle = angle + Math.PI * 0.54;

      this.bodies.push(
        this.createBodyFromItem(
          item,
          cx + Math.cos(angle) * dist,
          cy + Math.sin(angle) * dist,
          Math.cos(moveAngle) * speed,
          Math.sin(moveAngle) * speed,
          1,
          idx * 1.21,
          { textRevealSec: 0, eruptBubbles: false, initialJellyVel: 0 }
        )
      );
    });
  }

  /**
   * Erupt newly split liquid droplets outward from the sphere's breach geyser
   * with rising bubbles, jelly wobble, and 2.6s ephemeral text reveal!
   */
  eruptItemsFromCenter(poolItems = [], releaseEnergyLog = 1.2) {
    const cx = this.orb.x;
    const cy = this.orb.y;
    const baseSpeed = this.tuning.orb.reboundBlastSpeed * (0.62 + 0.42 * releaseEnergyLog);
    const spawnRevealSec = this.tuning.droplet?.revealOnSpawnSec ?? 2.6;
    const addedIds = [];

    poolItems.forEach((item, idx) => {
      const angle =
        (idx / Math.max(1, poolItems.length)) * Math.PI * 2 +
        this.timeSec * 2.7 +
        Math.sin(idx * 8.3) * 0.32;
      const launchDist = 18 + (idx % 3) * 10;
      const massFactor = 1 / Math.sqrt(item.shape?.mass || 1);
      const speed = baseSpeed * (0.78 + ((idx * 31) % 38) / 100) * massFactor;

      const body = this.createBodyFromItem(
        item,
        cx + Math.cos(angle) * launchDist,
        cy + Math.sin(angle) * launchDist,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.12,
        this.timeSec + idx * 0.85,
        {
          textRevealSec: spawnRevealSec,
          eruptBubbles: true,
          initialJellyVel: 4.2,
        }
      );
      body.angularVel = (idx % 2 === 0 ? 1 : -1) * (26 + (idx % 3) * 12);
      this.bodies.push(body);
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

  dropItemsAt(poolItems = [], x = this.width * 0.5, y = this.height * 0.3) {
    const spawnRevealSec = this.tuning.droplet?.revealOnSpawnSec ?? 2.6;
    poolItems.forEach((item, idx) => {
      const angle = (idx / Math.max(1, poolItems.length)) * Math.PI * 2;
      this.bodies.push(
        this.createBodyFromItem(
          item,
          x + Math.cos(angle) * 24,
          y + Math.sin(angle) * 24,
          Math.cos(angle) * 175,
          Math.sin(angle) * 175,
          0.25,
          idx * 1.3,
          {
            textRevealSec: spawnRevealSec,
            eruptBubbles: true,
            initialJellyVel: 3.4,
          }
        )
      );
    });

    while (this.bodies.length > this.tuning.deck.maxActiveOnScreen) {
      this.bodies.shift();
    }
  }

  /**
   * Press or click the 3D metallic sphere (even while it is rolling back to center)!
   * Halts lateral motion and plunges down into the Z-axis abyssal vortex at `(orb.x, orb.y)`.
   */
  pointerDownOrb(nowMs = 0, normOffsetX = 0.2, normOffsetY = -0.15) {
    this.orb.isHeld = true;
    this.orb.holdStartedMs = nowMs;
    this.orb.comboActive = true;
    this.orb.lastInteractMs = nowMs;
    this.orb.reboundHeight = 0;
    this.orb.reboundVel = 0;
    this.orb.vx = 0;
    this.orb.vy = 0;
    this.orb.roamPhase = 'diving';
    this.orb.phaseTimerSec = 0;

    // Unbounded depth increment!
    this.orb.targetDepth += this.tuning.orb.sinkPerClick;

    // Save press offset for off-center launch & 3D rolling torque
    const ox = Math.abs(normOffsetX) < 0.05 && Math.abs(normOffsetY) < 0.05 ? 0.28 : normOffsetX;
    const oy = Math.abs(normOffsetX) < 0.05 && Math.abs(normOffsetY) < 0.05 ? -0.22 : normOffsetY;
    this.orb.lastPressOffset = { x: ox, y: oy };

    const torque = this.tuning.orb.rollClickTorque;
    this.orb.omega.x += oy * torque;
    this.orb.omega.y += ox * torque;
    this.orb.omega.z += (ox - oy) * 1.35;
  }

  /**
   * Brush / drag cursor across the sphere surface -> rolls the 3D sphere smoothly in cursor direction!
   */
  brushOrb(pointerVx = 0, pointerVy = 0) {
    const k = this.tuning.orb.rollBrushTorque;
    this.orb.omega.y += Math.max(-14, Math.min(14, pointerVx * k));
    this.orb.omega.x += Math.max(-14, Math.min(14, pointerVy * k));
  }

  pointerUpOrb(nowMs = 0) {
    const heldMs = nowMs - this.orb.holdStartedMs;
    this.orb.isHeld = false;
    this.orb.lastInteractMs = nowMs;

    if (heldMs >= 210 && Math.max(this.orb.rawDepth, this.orb.targetDepth) > 0.08) {
      return this.releaseOrbNow();
    }
    return null;
  }

  /**
   * Breach from the abyss!
   * 1. Sphere pops toward camera (`1.32x`) and launches into high-speed chaotic wall-bouncing `'ricochet'`!
   * 2. Compressed droplets expand violently from `0.03x` singularity outward across the pool!
   */
  releaseOrbNow() {
    const releaseDepth = Math.max(this.orb.rawDepth, this.orb.targetDepth);
    if (releaseDepth <= 0.05) {
      this.orb.isHeld = false;
      this.orb.comboActive = false;
      this.orb.targetDepth = 0;
      if (this.orb.roamPhase === 'diving') {
        this.orb.roamPhase = 'homing';
      }
      return null;
    }

    const energyLog = Math.log2(1 + releaseDepth * 1.9);
    const maxPopBoost = Math.max(0.15, (this.tuning.orb.breachPopScale ?? 1.32) - 1.0);

    this.orb.isHeld = false;
    this.orb.comboActive = false;
    this.orb.targetDepth = 0;
    this.orb.rawDepth = 0;
    this.orb.diveDarkness = 0;
    this.orb.breachBurst = Math.min(1.35, 0.52 + energyLog * 0.32);
    this.orb.reboundHeight = Math.min(maxPopBoost, 0.18 + energyLog * 0.07);
    this.orb.reboundVel = 0;

    // Launch the metallic cue ball into chaotic full-screen ricochet!
    const { x: ox, y: oy } = this.orb.lastPressOffset;
    let launchAngle =
      Math.atan2(-oy, -ox) + Math.sin(this.timeSec * 4.3 + releaseDepth * 1.7) * 0.58;
    // Guarantee rich diagonal trajectory so the sphere bounces dynamically off multiple walls
    if (Math.abs(Math.sin(launchAngle * 2)) < 0.38) {
      launchAngle += 0.44;
    }

    const minSpd = this.tuning.orb.ricochetSpeedMin ?? 940;
    const maxSpd = this.tuning.orb.ricochetSpeedMax ?? 1520;
    const launchSpeed = Math.min(maxSpd, minSpd + energyLog * 265);

    this.orb.vx = Math.cos(launchAngle) * launchSpeed;
    this.orb.vy = Math.sin(launchAngle) * launchSpeed;
    this.orb.roamPhase = 'ricochet';
    this.orb.phaseTimerSec = 0;

    // Lock initial 3D spin to launch velocity
    const rBase = Math.max(30, this.tuning.orb.baseRadiusPx);
    this.orb.omega.x = (this.orb.vy / rBase) * 1.15;
    this.orb.omega.y = (this.orb.vx / rBase) * 1.15;
    this.orb.omega.z += (Math.sin(this.timeSec * 3.7) || 0.6) * (2.5 + energyLog);

    const cx = this.orb.x;
    const cy = this.orb.y;
    const blastBase = this.tuning.orb.reboundBlastSpeed * (0.6 + 0.48 * energyLog);
    const hitRevealSec = (this.tuning.droplet?.revealOnHitSec ?? 1.6) * 0.75;

    this.bodies.forEach((b, idx) => {
      let dx = b.x - cx;
      let dy = b.y - cy;
      const dist = Math.hypot(dx, dy);

      if (dist < 14) {
        const a = (idx / Math.max(1, this.bodies.length)) * Math.PI * 2 + this.timeSec * 1.3;
        dx = Math.cos(a);
        dy = Math.sin(a);
      } else {
        dx /= dist;
        dy /= dist;
      }

      const scatter = Math.sin(idx * 7.13 + this.timeSec * 5) * 0.34;
      const cosS = Math.cos(scatter);
      const sinS = Math.sin(scatter);
      const dirX = dx * cosS - dy * sinS;
      const dirY = dx * sinS + dy * cosS;

      const lightBoost = 1 / Math.sqrt(b.mass);
      const proximityFactor = Math.max(0.58, 1.34 - Math.min(dist, 560) / 720);
      const speed = blastBase * proximityFactor * lightBoost;

      b.vx = dirX * speed;
      b.vy = dirY * speed;
      b.angularVel = (idx % 2 === 0 ? 1 : -1) * (28 + energyLog * 14) * lightBoost;
      b.stretchAngleRad = Math.atan2(b.vy, b.vx);
      b.jellyVel = 3.8;

      // Sucked-in droplets briefly shimmer as they explode out of the singularity
      if (dist < 110) {
        b.textRevealSec = Math.max(b.textRevealSec, hitRevealSec);
      }
    });

    const { minSpawnOnRelease, maxSpawnOnRelease } = this.tuning.orb;
    const spawnCount = Math.min(
      maxSpawnOnRelease,
      Math.max(minSpawnOnRelease, Math.round(minSpawnOnRelease + energyLog * 2.2))
    );

    return {
      exploded: true,
      releaseDepth,
      energyLog,
      spawnCount,
      originX: cx,
      originY: cy,
    };
  }

  stirWaterAt(x, y, pointerVx = 0, pointerVy = 0) {
    const dxOrb = x - this.orb.x;
    const dyOrb = y - this.orb.y;
    if (Math.hypot(dxOrb, dyOrb) <= this.orb.hitRadiusPx * 1.35) {
      this.brushOrb(pointerVx * 0.015, pointerVy * 0.015);
    }

    const pushR = this.tuning.physics.pointerPushRadiusPx;
    const forceScale = this.tuning.physics.pointerPushForce;

    for (const b of this.bodies) {
      const dx = b.x - x;
      const dy = b.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1 && dist < pushR) {
        const falloff = (1 - dist / pushR) * b.invMass;
        b.vx += (dx / dist) * forceScale * falloff * 0.08 + pointerVx * 0.14 * falloff;
        b.vy += (dy / dist) * forceScale * falloff * 0.08 + pointerVy * 0.14 * falloff;
      }
    }
  }

  step(dt, nowMs = 0) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.timeSec += clampedDt;
    const ripples = [];
    let explosion = null;

    this.orb.homeX = this.width * 0.5;
    this.orb.homeY = this.height * 0.5;

    // 1. Unbounded Focus Orb dive progression & combo release
    if (this.orb.isHeld) {
      this.orb.targetDepth += this.tuning.orb.sinkHoldRatePerSec * clampedDt;
      this.orb.lastInteractMs = nowMs;
      this.orb.roamPhase = 'diving';
      const diveSpin = 1 + Math.log2(1 + this.orb.rawDepth);
      this.orb.omega.z += 2.6 * diveSpin * clampedDt;
      this.orb.omega.x += Math.sin(this.timeSec * 4.8) * 2.3 * diveSpin * clampedDt;
      this.orb.omega.y += Math.cos(this.timeSec * 3.9) * 2.1 * diveSpin * clampedDt;
    } else if (
      this.orb.comboActive &&
      nowMs - this.orb.lastInteractMs >= this.tuning.orb.comboWindowMs
    ) {
      explosion = this.releaseOrbNow();
    }

    const depthLerp = 1 - Math.exp(-13 * clampedDt);
    this.orb.rawDepth += (this.orb.targetDepth - this.orb.rawDepth) * depthLerp;
    if (!this.orb.isHeld && !this.orb.comboActive && this.orb.rawDepth < 0.003) {
      this.orb.rawDepth = 0;
    }

    // View ① + View ② Hybrid:
    // - Ocean darkens into abyssal trench (`diveDarkness` -> 1)
    // - Sphere genuinely sinks down along Z-axis (`apparentScale` -> 0.38x), and pops (`1.32x`) on breach!
    const energyLog = Math.log2(1 + this.orb.rawDepth * 1.85);
    const darkenRate = this.tuning.orb.abyssDarkenRate ?? 0.56;
    const targetDarkness =
      this.orb.rawDepth > 0.01 ? 1 - Math.exp(-this.orb.rawDepth * darkenRate) : 0;
    this.orb.diveDarkness +=
      (targetDarkness - this.orb.diveDarkness) * (1 - Math.exp(-11 * clampedDt));

    if (this.orb.breachBurst > 0.002) {
      this.orb.breachBurst *= Math.exp(-3.6 * clampedDt);
      if (this.orb.breachBurst < 0.004) this.orb.breachBurst = 0;
    }

    // Springy rebound oscillation above water surface upon release (clamped to breachPopScale)
    if (Math.abs(this.orb.reboundHeight) > 0.001 || Math.abs(this.orb.reboundVel) > 0.01) {
      const maxPopBoost = Math.max(0.15, (this.tuning.orb.breachPopScale ?? 1.32) - 1.0);
      this.orb.reboundHeight = Math.max(
        -0.08,
        Math.min(maxPopBoost, this.orb.reboundHeight + this.orb.reboundVel * clampedDt)
      );
      this.orb.reboundVel -= 72 * this.orb.reboundHeight * clampedDt;
      this.orb.reboundVel *= Math.pow(0.025, clampedDt);
      if (Math.abs(this.orb.reboundHeight) < 0.003 && Math.abs(this.orb.reboundVel) < 0.03) {
        this.orb.reboundHeight = 0;
        this.orb.reboundVel = 0;
      }
    }

    const diveMinScale = this.tuning.orb.diveMinScale ?? 0.38;
    const diveShrinkRate = this.tuning.orb.diveShrinkRate ?? 1.15;
    const perspectiveDepthScale =
      diveMinScale + (1 - diveMinScale) / (1 + this.orb.rawDepth * diveShrinkRate);
    this.orb.apparentScale = Math.max(
      diveMinScale,
      perspectiveDepthScale * (1 + this.orb.reboundHeight)
    );
    this.orb.apparentRadiusPx = this.tuning.orb.baseRadiusPx * this.orb.apparentScale;
    this.orb.hitRadiusPx = Math.max(
      this.tuning.orb.minHitRadiusPx ?? 44,
      this.orb.apparentRadiusPx
    );

    // 2. Dynamic 2D Metallic Sphere Roaming ('ricochet' -> 'homing' -> 'idle') & No-Slip 3D Rolling
    const orbBoundR = this.tuning.orb.baseRadiusPx + 8;
    const orbWallRest = this.tuning.orb.wallRestitution ?? 0.86;

    if (!this.orb.isHeld && this.orb.rawDepth <= 0.04) {
      if (this.orb.roamPhase === 'ricochet') {
        this.orb.phaseTimerSec += clampedDt;
        const rDrag = Math.pow(this.tuning.orb.ricochetDrag ?? 0.986, clampedDt * 60);
        this.orb.vx *= rDrag;
        this.orb.vy *= rDrag;

        this.orb.x += this.orb.vx * clampedDt;
        this.orb.y += this.orb.vy * clampedDt;

        let bouncedWall = false;
        if (this.orb.x < orbBoundR) {
          this.orb.x = orbBoundR;
          this.orb.vx = Math.abs(this.orb.vx) * orbWallRest;
          bouncedWall = true;
        } else if (this.orb.x > this.width - orbBoundR) {
          this.orb.x = this.width - orbBoundR;
          this.orb.vx = -Math.abs(this.orb.vx) * orbWallRest;
          bouncedWall = true;
        }

        if (this.orb.y < orbBoundR) {
          this.orb.y = orbBoundR;
          this.orb.vy = Math.abs(this.orb.vy) * orbWallRest;
          bouncedWall = true;
        } else if (this.orb.y > this.height - orbBoundR) {
          this.orb.y = this.height - orbBoundR;
          this.orb.vy = -Math.abs(this.orb.vy) * orbWallRest;
          bouncedWall = true;
        }

        const orbSpeed = Math.hypot(this.orb.vx, this.orb.vy);
        if (bouncedWall) {
          ripples.push({
            normX: this.orb.x / this.width,
            normY: this.orb.y / this.height,
            radius: 0.075,
            strength: Math.min(0.56, 0.24 + orbSpeed / 2400),
            isRing: true,
          });
        } else if (orbSpeed > 220 && Math.floor(this.timeSec * 32) % 2 === 0) {
          ripples.push({
            normX: this.orb.x / this.width,
            normY: this.orb.y / this.height,
            radius: 0.034,
            strength: Math.min(0.24, orbSpeed / 3600),
          });
        }

        const freeDur = this.tuning.orb.ricochetFreeDurationSec ?? 1.4;
        const homeThresh = this.tuning.orb.homingSpeedThreshold ?? 230;
        if (this.orb.phaseTimerSec >= freeDur || orbSpeed <= homeThresh) {
          this.orb.roamPhase = 'homing';
          this.orb.phaseTimerSec = 0;
        }
      } else if (this.orb.roamPhase === 'homing') {
        this.orb.phaseTimerSec += clampedDt;
        const dxHome = this.orb.homeX - this.orb.x;
        const dyHome = this.orb.homeY - this.orb.y;
        const distHome = Math.hypot(dxHome, dyHome);

        const kSpring = this.tuning.orb.homeSpringStiffness ?? 7.4;
        const cDamp = this.tuning.orb.homeDamping ?? 4.9;

        this.orb.vx += (dxHome * kSpring - this.orb.vx * cDamp) * clampedDt;
        this.orb.vy += (dyHome * kSpring - this.orb.vy * cDamp) * clampedDt;
        this.orb.x += this.orb.vx * clampedDt;
        this.orb.y += this.orb.vy * clampedDt;

        // Keep strictly within pool bounds while curving home
        if (this.orb.x < orbBoundR) {
          this.orb.x = orbBoundR;
          this.orb.vx = Math.abs(this.orb.vx) * 0.7;
        } else if (this.orb.x > this.width - orbBoundR) {
          this.orb.x = this.width - orbBoundR;
          this.orb.vx = -Math.abs(this.orb.vx) * 0.7;
        }
        if (this.orb.y < orbBoundR) {
          this.orb.y = orbBoundR;
          this.orb.vy = Math.abs(this.orb.vy) * 0.7;
        } else if (this.orb.y > this.height - orbBoundR) {
          this.orb.y = this.height - orbBoundR;
          this.orb.vy = -Math.abs(this.orb.vy) * 0.7;
        }

        const orbSpeed = Math.hypot(this.orb.vx, this.orb.vy);
        if (orbSpeed > 75 && Math.floor(this.timeSec * 20) % 3 === 0) {
          ripples.push({
            normX: this.orb.x / this.width,
            normY: this.orb.y / this.height,
            radius: 0.03,
            strength: Math.min(0.28, orbSpeed / 1800),
          });
        }

        if (distHome < 2.2 && orbSpeed < 10) {
          this.orb.x = this.orb.homeX;
          this.orb.y = this.orb.homeY;
          this.orb.vx = 0;
          this.orb.vy = 0;
          this.orb.roamPhase = 'idle';
        }
      }
    }

    // Lock 3D Brushed-Chrome Rolling Matrix to No-Slip Velocity when roaming, else gentle liquid float
    const orbLinearSpeed = Math.hypot(this.orb.vx, this.orb.vy);
    if (
      (this.orb.roamPhase === 'ricochet' || this.orb.roamPhase === 'homing') &&
      orbLinearSpeed > 3
    ) {
      const rollR = Math.max(28, this.orb.apparentRadiusPx);
      const targetWx = (this.orb.vy / rollR) * 1.15;
      const targetWy = (this.orb.vx / rollR) * 1.15;
      const rollLock = 1 - Math.exp(-18 * clampedDt);
      this.orb.omega.x += (targetWx - this.orb.omega.x) * rollLock;
      this.orb.omega.y += (targetWy - this.orb.omega.y) * rollLock;
      this.orb.omega.z *= Math.exp(-2.2 * clampedDt);
    } else {
      const damp = Math.exp(-this.tuning.orb.rollDamping * clampedDt);
      this.orb.omega.x = this.orb.omega.x * damp + Math.sin(this.timeSec * 0.8) * 0.22 * clampedDt;
      this.orb.omega.y = this.orb.omega.y * damp + Math.cos(this.timeSec * 0.65) * 0.25 * clampedDt;
      this.orb.omega.z *= damp;
    }

    integrateRotationMatrix3(
      this.orb.rotMatrix,
      this.orb.omega.x,
      this.orb.omega.y,
      this.orb.omega.z,
      clampedDt
    );

    // 3. Update Translucent Liquid-Glass Droplets (Vortex Collapse, Cue-Ball Hits, Jelly Wobble, Text Timers)
    const cx = this.orb.x;
    const cy = this.orb.y;
    const wallRest = this.tuning.physics.wallRestitution;
    const collapseMinScale = this.tuning.vortex?.collapseMinScale ?? 0.03;
    const collapseMinAlpha = this.tuning.vortex?.collapseMinAlpha ?? 0.02;
    const collapseBaseR = this.tuning.vortex?.collapseRadiusPx ?? 230;
    const jStiff = this.tuning.droplet?.jellyStiffness ?? 185;
    const jDamp = this.tuning.droplet?.jellyDamping ?? 9.2;
    const maxJelly = this.tuning.droplet?.maxJellyDeform ?? 0.36;
    const revealOnHitSec = this.tuning.droplet?.revealOnHitSec ?? 1.6;

    for (let i = 0; i < this.bodies.length; i += 1) {
      const b = this.bodies[i];
      b.spawnAgeSec += clampedDt;
      if (b.scale < 1) {
        b.scale = Math.min(1, b.scale + clampedDt * 3.5);
      }
      if (b.textRevealSec > 0) {
        b.textRevealSec = Math.max(0, b.textRevealSec - clampedDt);
      }

      // Integrate spring-damper jelly squash & stretch oscillator
      if (Math.abs(b.jellyDeform) > 0.0005 || Math.abs(b.jellyVel) > 0.002) {
        b.jellyVel += (-jStiff * b.jellyDeform - jDamp * b.jellyVel) * clampedDt;
        b.jellyDeform = Math.max(-maxJelly, Math.min(maxJelly, b.jellyDeform + b.jellyVel * clampedDt));
        if (Math.abs(b.jellyDeform) < 0.0015 && Math.abs(b.jellyVel) < 0.008) {
          b.jellyDeform = 0;
          b.jellyVel = 0;
        }
      }

      if (this.orb.rawDepth > 0.04) {
        // VORTEX SINGULARITY SUCTION & COMPRESSION TO NEAR-INVISIBILITY (zero hard ring barrier!)
        const toCenterX = cx - b.x;
        const toCenterY = cy - b.y;
        const dist = Math.hypot(toCenterX, toCenterY);
        const nx = dist > 0.5 ? toCenterX / dist : 1;
        const ny = dist > 0.5 ? toCenterY / dist : 0;

        if (dist > 3) {
          const pull =
            this.tuning.orb.suctionStrength *
            (0.55 + 0.72 * energyLog) *
            Math.min(1.85, 0.38 + dist / 185) *
            Math.sqrt(b.invMass);
          b.vx += nx * pull * clampedDt;
          b.vy += ny * pull * clampedDt;

          // Taper swirl near the throat so centrifugal force never blocks droplets from entering the singularity
          const throatTaper = Math.min(1.15, dist / 95);
          const swirl =
            this.tuning.orb.vortexSwirlStrength * (0.48 + 0.52 * energyLog) * throatTaper;
          b.vx += -ny * swirl * clampedDt;
          b.vy += nx * swirl * clampedDt;
        }

        // Strong abyssal funnel drag + direct throat capture inside 42px
        b.vx *= Math.pow(0.24, clampedDt);
        b.vy *= Math.pow(0.24, clampedDt);
        if (dist < 42 && dist > 1.5) {
          const captureStep = Math.min(dist * 0.32, (90 + energyLog * 55) * clampedDt);
          b.x += nx * captureStep;
          b.y += ny * captureStep;
        }

        // Exponential compression of scale & opacity as droplets spiral down the drain!
        const collapseR = collapseBaseR * (1 + energyLog * 0.28);
        const normDist = Math.min(1, dist / Math.max(45, collapseR));
        const depthBlend = Math.min(1, this.orb.rawDepth / 0.75);
        const curve = Math.pow(normDist, 1.55 + energyLog * 0.55);

        const targetVScale = 1 - depthBlend * (1 - (collapseMinScale + (1 - collapseMinScale) * curve));
        const targetVAlpha = 1 - depthBlend * (1 - (collapseMinAlpha + (1 - collapseMinAlpha) * curve));
        const vLerp = 1 - Math.exp(-16 * clampedDt);

        b.vortexScale += (targetVScale - b.vortexScale) * vLerp;
        b.vortexAlpha += (targetVAlpha - b.vortexAlpha) * vLerp;

        // Tangential spaghettification stretch along spiral flow
        b.stretchAngleRad = Math.atan2(b.vy, b.vx);
        const targetStretch = Math.min(maxJelly, (1 - normDist) * 0.26 * depthBlend);
        b.jellyDeform += (targetStretch - b.jellyDeform) * (1 - Math.exp(-10 * clampedDt));
      } else {
        // Recover smoothly from vortex compression back to full crystal-clear droplet size!
        if (b.vortexScale < 0.999 || b.vortexAlpha < 0.999) {
          const recLerp = 1 - Math.exp(-13 * clampedDt);
          b.vortexScale += (1 - b.vortexScale) * recLerp;
          b.vortexAlpha += (1 - b.vortexAlpha) * recLerp;
          if (b.vortexScale > 0.996) b.vortexScale = 1;
          if (b.vortexAlpha > 0.996) b.vortexAlpha = 1;
        }

        const drift = this.tuning.physics.ambientDriftSpeed;
        b.vx += Math.cos(this.timeSec * 0.65 + b.phase) * drift * clampedDt;
        b.vy += Math.sin(this.timeSec * 0.52 + b.phase * 1.3) * drift * clampedDt;

        const speed = Math.hypot(b.vx, b.vy);
        const dragPerFrame =
          speed > 180 ? this.tuning.physics.waterDragFast : this.tuning.physics.waterDragCalm;
        const dtFactor = Math.pow(dragPerFrame, clampedDt * 60);
        b.vx *= dtFactor;
        b.vy *= dtFactor;

        // Elastic collision between the 3D metallic cue ball (moving OR parked) and floating droplets!
        const dxOrb = b.x - cx;
        const dyOrb = b.y - cy;
        const distOrb = Math.hypot(dxOrb, dyOrb);
        const minOrbSep = this.orb.apparentRadiusPx + b.radius * 0.88;
        if (distOrb > 0.001 && distOrb < minOrbSep) {
          const onx = dxOrb / distOrb;
          const ony = dyOrb / distOrb;
          const overlap = minOrbSep - distOrb;

          const effOrbInvMass = this.orb.roamPhase === 'idle' ? 0 : this.orb.invMass;
          const totalInv = b.invMass + effOrbInvMass;

          b.x += onx * overlap * (b.invMass / totalInv);
          b.y += ony * overlap * (b.invMass / totalInv);
          if (effOrbInvMass > 0) {
            this.orb.x -= onx * overlap * (effOrbInvMass / totalInv);
            this.orb.y -= ony * overlap * (effOrbInvMass / totalInv);
          }

          const rvx = b.vx - this.orb.vx;
          const rvy = b.vy - this.orb.vy;
          const vDotN = rvx * onx + rvy * ony;

          if (vDotN < 0) {
            const jImpulse = (-(1 + wallRest) * vDotN) / totalInv;
            b.vx += jImpulse * b.invMass * onx;
            b.vy += jImpulse * b.invMass * ony;
            if (effOrbInvMass > 0) {
              this.orb.vx -= jImpulse * effOrbInvMass * onx;
              this.orb.vy -= jImpulse * effOrbInvMass * ony;
            }

            const impactSpeed = Math.abs(vDotN);
            // Squash along normal & oscillate like liquid jelly!
            b.stretchAngleRad = Math.atan2(ony, onx);
            b.jellyVel -= Math.min(9.0, 1.5 + impactSpeed * 0.015);
            b.angularVel += (onx * rvy - ony * rvx) * 0.25;

            if (impactSpeed > 85) {
              b.textRevealSec = Math.max(b.textRevealSec, revealOnHitSec);
            }

            // Knock the 3D metallic sphere's spin on impact
            this.orb.omega.x += ony * impactSpeed * 0.01;
            this.orb.omega.y -= onx * impactSpeed * 0.01;

            if (impactSpeed > 70 && ripples.length < 22) {
              ripples.push({
                normX: (this.orb.x + onx * this.orb.apparentRadiusPx) / this.width,
                normY: (this.orb.y + ony * this.orb.apparentRadiusPx) / this.height,
                radius: 0.036,
                strength: Math.min(0.45, impactSpeed / 620),
              });
            }
          }
        }

        if (speed > 250 && (i + Math.floor(this.timeSec * 20)) % 5 === 0) {
          ripples.push({
            normX: b.x / this.width,
            normY: b.y / this.height,
            radius: 0.022,
            strength: Math.min(0.26, speed / 1700),
          });
        }
      }

      b.x += b.vx * clampedDt;
      b.y += b.vy * clampedDt;
      b.angleDeg += b.angularVel * clampedDt;
      b.angularVel *= Math.pow(0.12, clampedDt);
      b.angleDeg = Math.max(-24, Math.min(24, b.angleDeg * Math.pow(0.22, clampedDt)));

      // Wall bounce with jelly squash deformation
      const halfW = b.width * 0.5;
      const halfH = b.height * 0.5;
      let hitWall = false;
      let wallAngle = 0;

      if (b.x < halfW + 8) {
        b.x = halfW + 8;
        b.vx = Math.abs(b.vx) * wallRest;
        hitWall = true;
        wallAngle = 0;
      } else if (b.x > this.width - halfW - 8) {
        b.x = this.width - halfW - 8;
        b.vx = -Math.abs(b.vx) * wallRest;
        hitWall = true;
        wallAngle = 0;
      }

      if (b.y < halfH + 8) {
        b.y = halfH + 8;
        b.vy = Math.abs(b.vy) * wallRest;
        hitWall = true;
        wallAngle = Math.PI * 0.5;
      } else if (b.y > this.height - halfH - 8) {
        b.y = this.height - halfH - 8;
        b.vy = -Math.abs(b.vy) * wallRest;
        hitWall = true;
        wallAngle = Math.PI * 0.5;
      }

      const postWallSpeed = Math.hypot(b.vx, b.vy);
      if (hitWall && postWallSpeed > 80) {
        b.angularVel += (Math.sin(b.phase + this.timeSec * 9) || 0.5) * 85;
        b.stretchAngleRad = wallAngle;
        b.jellyVel -= Math.min(7.2, postWallSpeed * 0.013);
        ripples.push({
          normX: b.x / this.width,
          normY: b.y / this.height,
          radius: 0.032,
          strength: 0.3,
        });
      }
    }

    // 4. Mass-weighted momentum-conserving collisions between liquid droplets (with jelly wobble!)
    const cardRest = this.tuning.physics.cardRestitution;

    if (this.orb.rawDepth <= 0.04) {
      for (let i = 0; i < this.bodies.length; i += 1) {
        for (let j = i + 1; j < this.bodies.length; j += 1) {
          const a = this.bodies[i];
          const b = this.bodies[j];
          const minSep = a.radius + b.radius;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);

          if (dist > 0.001 && dist < minSep) {
            const nx = dx / dist;
            const ny = dy / dist;
            const totalInvMass = a.invMass + b.invMass;
            const overlap = minSep - dist;

            a.x -= nx * overlap * (a.invMass / totalInvMass);
            a.y -= ny * overlap * (a.invMass / totalInvMass);
            b.x += nx * overlap * (b.invMass / totalInvMass);
            b.y += ny * overlap * (b.invMass / totalInvMass);

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;

            if (velAlongNormal < 0) {
              const jImpulse = (-(1 + cardRest) * velAlongNormal) / totalInvMass;
              a.vx -= jImpulse * a.invMass * nx;
              a.vy -= jImpulse * a.invMass * ny;
              b.vx += jImpulse * b.invMass * nx;
              b.vy += jImpulse * b.invMass * ny;

              const impact = Math.abs(velAlongNormal);
              if (impact > 45) {
                const colAngle = Math.atan2(ny, nx);
                const wobble = Math.min(7.5, 1.0 + impact * 0.013);
                a.stretchAngleRad = colAngle;
                b.stretchAngleRad = colAngle;
                a.jellyVel -= wobble;
                b.jellyVel -= wobble;
              }
              if (impact > 150) {
                a.textRevealSec = Math.max(a.textRevealSec, revealOnHitSec);
                b.textRevealSec = Math.max(b.textRevealSec, revealOnHitSec);
              }

              if (impact > 105 && ripples.length < 22) {
                ripples.push({
                  normX: ((a.x + b.x) * 0.5) / this.width,
                  normY: ((a.y + b.y) * 0.5) / this.height,
                  radius: 0.028,
                  strength: Math.min(0.34, impact / 850),
                });
              }
            }
          }
        }
      }
    }

    return { explosion, ripples };
  }

  getAverageRadiusFromCenter() {
    if (this.bodies.length === 0) return 0;
    const sum = this.bodies.reduce(
      (acc, b) => acc + Math.hypot(b.x - this.orb.x, b.y - this.orb.y),
      0
    );
    return sum / this.bodies.length;
  }
}
