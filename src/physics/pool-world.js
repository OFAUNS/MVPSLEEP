/**
 * Physics Layer — `PoolWorld`
 * 100% pure state simulation (zero DOM, zero WebGL, zero global window dependency).
 *
 * Implements:
 * 1. Polymorphic floating bodies with individual `radius` and `mass` (momentum-conserving collisions)
 * 2. Unbounded Center Sphere Sinking (`rawDepth` in [0, infinity)) + View 1 Abyssal Perspective
 * 3. True 3D Sphere Rolling (`rotMatrix` 3x3 orthonormal matrix via Rodrigues' rotation + Gram-Schmidt)
 * 4. Displaced-water shockwave rebound + unbounded potential-energy eruption of new items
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

    this.orb = {
      x: this.width / 2,
      y: this.height / 2,
      rawDepth: 0,           // UNBOUNDED current dive depth in [0, infinity)
      targetDepth: 0,        // UNBOUNDED target dive depth driven by clicks / hold
      diveDarkness: 0,       // [0..1) surrounding ocean abyssal extinction factor
      breachBurst: 0,        // Positive flash pulse when shooting back into bright surface
      apparentScale: 1,      // View 2: sphere stays full-sized rolling at screen center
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
    this.orb.x = this.width / 2;
    this.orb.y = this.height / 2;
  }

  createBodyFromItem(item, x, y, vx, vy, initialScale = 1, phase = 0) {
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
      spawnAgeSec: initialScale >= 1 ? 10 : 0,
      phase,
    };
  }

  /**
   * Place initial floating items around the pool with varied orbits.
   */
  seedInitialItems(poolItems = []) {
    this.bodies = [];
    const count = poolItems.length;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const minRing = Math.min(this.width, this.height) * 0.25;
    const maxRing = Math.min(this.width, this.height) * 0.44;

    poolItems.forEach((item, idx) => {
      const angle = (idx / Math.max(1, count)) * Math.PI * 2 + (idx % 3) * 0.22;
      const dist = minRing + (((idx * 41) % 100) / 100) * (maxRing - minRing);
      const speed = 36 + (idx % 5) * 14;
      const moveAngle = angle + Math.PI * 0.54;

      this.bodies.push(
        this.createBodyFromItem(
          item,
          cx + Math.cos(angle) * dist,
          cy + Math.sin(angle) * dist,
          Math.cos(moveAngle) * speed,
          Math.sin(moveAngle) * speed,
          1,
          idx * 1.21
        )
      );
    });
  }

  /**
   * Erupt newly spawned polymorphic items outward from the center geyser!
   */
  eruptItemsFromCenter(poolItems = [], releaseEnergyLog = 1.2) {
    const cx = this.orb.x;
    const cy = this.orb.y;
    const baseSpeed = this.tuning.orb.reboundBlastSpeed * (0.62 + 0.42 * releaseEnergyLog);
    const addedIds = [];

    poolItems.forEach((item, idx) => {
      const angle =
        (idx / Math.max(1, poolItems.length)) * Math.PI * 2 +
        this.timeSec * 2.7 +
        Math.sin(idx * 8.3) * 0.32;
      const launchDist = 30 + (idx % 3) * 14;
      const massFactor = 1 / Math.sqrt(item.shape?.mass || 1);
      const speed = baseSpeed * (0.78 + ((idx * 31) % 38) / 100) * massFactor;

      const body = this.createBodyFromItem(
        item,
        cx + Math.cos(angle) * launchDist,
        cy + Math.sin(angle) * launchDist,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.22,
        this.timeSec + idx * 0.85
      );
      body.angularVel = (idx % 2 === 0 ? 1 : -1) * (120 + (idx % 4) * 45);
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
    poolItems.forEach((item, idx) => {
      const angle = (idx / Math.max(1, poolItems.length)) * Math.PI * 2;
      this.bodies.push(
        this.createBodyFromItem(
          item,
          x + Math.cos(angle) * 28,
          y + Math.sin(angle) * 28,
          Math.cos(angle) * 175,
          Math.sin(angle) * 175,
          0.35,
          idx * 1.3
        )
      );
    });

    while (this.bodies.length > this.tuning.deck.maxActiveOnScreen) {
      this.bodies.shift();
    }
  }

  /**
   * Press or click the center 3D metallic sphere!
   * `normOffsetX`, `normOffsetY` in [-1..1] represent where on the sphere the user pressed,
   * imparting realistic 3D rolling torque while sinking WITHOUT ANY UPPER BOUND!
   */
  pointerDownOrb(nowMs = 0, normOffsetX = 0.2, normOffsetY = -0.15) {
    this.orb.isHeld = true;
    this.orb.holdStartedMs = nowMs;
    this.orb.comboActive = true;
    this.orb.lastInteractMs = nowMs;
    this.orb.reboundHeight = 0;
    this.orb.reboundVel = 0;

    // Unbounded depth increment!
    this.orb.targetDepth += this.tuning.orb.sinkPerClick;

    // Off-center click imparts realistic 3D rolling impulse on the sphere
    const ox = Math.abs(normOffsetX) < 0.05 && Math.abs(normOffsetY) < 0.05 ? 0.28 : normOffsetX;
    const oy = Math.abs(normOffsetX) < 0.05 && Math.abs(normOffsetY) < 0.05 ? -0.22 : normOffsetY;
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
   * Release accumulated unbounded water-displacement potential energy!
   */
  releaseOrbNow() {
    const releaseDepth = Math.max(this.orb.rawDepth, this.orb.targetDepth);
    if (releaseDepth <= 0.05) {
      this.orb.isHeld = false;
      this.orb.comboActive = false;
      this.orb.targetDepth = 0;
      return null;
    }

    const energyLog = Math.log2(1 + releaseDepth * 1.9);

    this.orb.isHeld = false;
    this.orb.comboActive = false;
    this.orb.targetDepth = 0;
    this.orb.rawDepth = 0;
    this.orb.diveDarkness = 0;
    this.orb.breachBurst = Math.min(1.5, 0.55 + energyLog * 0.36);
    this.orb.reboundVel = 7.4 + energyLog * 4.6;
    this.orb.reboundHeight = Math.min(0.65, 0.22 + energyLog * 0.14);

    // Energetic upward spin as the metallic sphere shoots up out of the water pit
    this.orb.omega.x += (Math.sin(this.timeSec * 3.7) || 0.6) * (4.5 + energyLog * 2.5);
    this.orb.omega.y += (Math.cos(this.timeSec * 2.9) || -0.7) * (4.5 + energyLog * 2.5);

    const cx = this.orb.x;
    const cy = this.orb.y;
    const blastBase = this.tuning.orb.reboundBlastSpeed * (0.58 + 0.48 * energyLog);

    this.bodies.forEach((b, idx) => {
      let dx = b.x - cx;
      let dy = b.y - cy;
      const dist = Math.hypot(dx, dy);

      if (dist < 4) {
        const a = (idx / Math.max(1, this.bodies.length)) * Math.PI * 2;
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

      // Lighter shards fly faster than heavy boulders!
      const lightBoost = 1 / Math.sqrt(b.mass);
      const proximityFactor = Math.max(0.55, 1.3 - Math.min(dist, 560) / 720);
      const speed = blastBase * proximityFactor * lightBoost;

      b.vx = dirX * speed;
      b.vy = dirY * speed;
      b.angularVel = (idx % 2 === 0 ? 1 : -1) * (130 + energyLog * 95) * lightBoost;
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

    // 1. Unbounded Focus Orb dive progression & combo release
    if (this.orb.isHeld) {
      this.orb.targetDepth += this.tuning.orb.sinkHoldRatePerSec * clampedDt;
      this.orb.lastInteractMs = nowMs;
      // Accelerating 3D rolling turbulence as sphere plunges deeper into high-pressure abyss!
      const diveSpin = 1 + Math.log2(1 + this.orb.rawDepth);
      this.orb.omega.z += 2.4 * diveSpin * clampedDt;
      this.orb.omega.x += Math.sin(this.timeSec * 4.8) * 2.2 * diveSpin * clampedDt;
      this.orb.omega.y += Math.cos(this.timeSec * 3.9) * 2.0 * diveSpin * clampedDt;
    } else if (
      this.orb.comboActive &&
      nowMs - this.orb.lastInteractMs >= this.tuning.orb.comboWindowMs
    ) {
      explosion = this.releaseOrbNow();
    }

    const depthLerp = 1 - Math.exp(-13 * clampedDt);
    this.orb.rawDepth += (this.orb.targetDepth - this.orb.rawDepth) * depthLerp;

    // View 2 Dive-Follow Camera: sphere stays full-sized rolling at center while ocean darkens around it!
    const energyLog = Math.log2(1 + this.orb.rawDepth * 1.85);
    const darkenRate = this.tuning.orb.abyssDarkenRate ?? 0.54;
    const targetDarkness =
      this.orb.rawDepth > 0.01 ? 1 - Math.exp(-this.orb.rawDepth * darkenRate) : 0;
    this.orb.diveDarkness +=
      (targetDarkness - this.orb.diveDarkness) * (1 - Math.exp(-11 * clampedDt));

    if (this.orb.breachBurst > 0.002) {
      this.orb.breachBurst *= Math.exp(-3.6 * clampedDt);
      if (this.orb.breachBurst < 0.004) this.orb.breachBurst = 0;
    }

    this.orb.apparentScale = 1 - Math.min(0.055, energyLog * 0.016);
    this.orb.apparentRadiusPx = this.tuning.orb.baseRadiusPx * this.orb.apparentScale;
    this.orb.hitRadiusPx = Math.max(
      this.tuning.orb.minHitRadiusPx,
      this.orb.apparentRadiusPx
    );

    // Springy rebound oscillation above water surface
    if (this.orb.reboundHeight > 0.001 || Math.abs(this.orb.reboundVel) > 0.01) {
      this.orb.reboundHeight += this.orb.reboundVel * clampedDt;
      this.orb.reboundVel -= 40 * this.orb.reboundHeight * clampedDt;
      this.orb.reboundVel *= Math.pow(0.08, clampedDt);
      if (Math.abs(this.orb.reboundHeight) < 0.004 && Math.abs(this.orb.reboundVel) < 0.04) {
        this.orb.reboundHeight = 0;
        this.orb.reboundVel = 0;
      }
    }

    // 2. Integrate 3D Sphere Rolling Matrix + gentle ambient liquid roll
    const damp = Math.exp(-this.tuning.orb.rollDamping * clampedDt);
    this.orb.omega.x = this.orb.omega.x * damp + Math.sin(this.timeSec * 0.8) * 0.22 * clampedDt;
    this.orb.omega.y = this.orb.omega.y * damp + Math.cos(this.timeSec * 0.65) * 0.25 * clampedDt;
    this.orb.omega.z *= damp;

    integrateRotationMatrix3(
      this.orb.rotMatrix,
      this.orb.omega.x,
      this.orb.omega.y,
      this.orb.omega.z,
      clampedDt
    );

    if (explosion) {
      ripples.push({
        normX: 0.5,
        normY: 0.5,
        radius: 0.11,
        strength: Math.min(2.2, 0.85 + explosion.energyLog * 0.55),
      });
    }

    // 3. Update polymorphic floating bodies
    const cx = this.orb.x;
    const cy = this.orb.y;
    const wallRest = this.tuning.physics.wallRestitution;
    // Cluster tightly around the full-sized rolling metallic sphere
    const dynamicClusterR = this.orb.apparentRadiusPx + 34;

    for (let i = 0; i < this.bodies.length; i += 1) {
      const b = this.bodies[i];
      b.spawnAgeSec += clampedDt;
      if (b.scale < 1) {
        b.scale = Math.min(1, b.scale + clampedDt * 3.4);
      }

      if (this.orb.rawDepth > 0.04) {
        const toCenterX = cx - b.x;
        const toCenterY = cy - b.y;
        const dist = Math.hypot(toCenterX, toCenterY) || 1;
        const nx = toCenterX / dist;
        const ny = toCenterY / dist;

        if (dist > dynamicClusterR) {
          const pull =
            this.tuning.orb.suctionStrength *
            (0.45 + 0.65 * energyLog) *
            Math.min(1.8, dist / 210) *
            Math.sqrt(b.invMass);
          b.vx += nx * pull * clampedDt;
          b.vy += ny * pull * clampedDt;
        } else {
          const pushOut = (dynamicClusterR - dist) * 16;
          b.vx -= nx * pushOut * clampedDt;
          b.vy -= ny * pushOut * clampedDt;
        }

        const swirl = this.tuning.orb.vortexSwirlStrength * (0.5 + 0.55 * energyLog);
        b.vx += -ny * swirl * clampedDt;
        b.vy += nx * swirl * clampedDt;

        b.vx *= Math.pow(0.3, clampedDt);
        b.vy *= Math.pow(0.3, clampedDt);
      } else {
        const drift = this.tuning.physics.ambientDriftSpeed;
        b.vx += Math.cos(this.timeSec * 0.65 + b.phase) * drift * clampedDt;
        b.vy += Math.sin(this.timeSec * 0.52 + b.phase * 1.3) * drift * clampedDt;

        const speed = Math.hypot(b.vx, b.vy);
        const dragPerFrame =
          speed > 180 ? this.tuning.physics.waterDragFast : this.tuning.physics.waterDragCalm;
        const dtFactor = Math.pow(dragPerFrame, clampedDt * 60);
        b.vx *= dtFactor;
        b.vy *= dtFactor;

        // Solid elastic collision with the central 3D metallic sphere at rest (never overlap its face, and transfer spin!)
        const dxOrb = b.x - cx;
        const dyOrb = b.y - cy;
        const distOrb = Math.hypot(dxOrb, dyOrb);
        const minOrbSep = this.orb.apparentRadiusPx + b.radius * 0.88;
        if (distOrb > 0.001 && distOrb < minOrbSep) {
          const onx = dxOrb / distOrb;
          const ony = dyOrb / distOrb;
          b.x = cx + onx * minOrbSep;
          b.y = cy + ony * minOrbSep;
          const vDotN = b.vx * onx + b.vy * ony;
          if (vDotN < 0) {
            b.vx -= (1 + wallRest) * vDotN * onx;
            b.vy -= (1 + wallRest) * vDotN * ony;
            // Knock the 3D metallic sphere into a realistic roll on impact!
            this.orb.omega.x += ony * Math.abs(vDotN) * 0.012;
            this.orb.omega.y -= onx * Math.abs(vDotN) * 0.012;
            if (Math.abs(vDotN) > 70 && ripples.length < 18) {
              ripples.push({
                normX: (cx + onx * this.orb.apparentRadiusPx) / this.width,
                normY: (cy + ony * this.orb.apparentRadiusPx) / this.height,
                radius: 0.03,
                strength: Math.min(0.32, Math.abs(vDotN) / 700),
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
      b.angularVel *= Math.pow(0.22, clampedDt);
      // Self-righting weighted buoy damping: spins freely on blast, then gently settles upright for effortless reading
      b.angleDeg = ((((b.angleDeg + 180) % 360) + 360) % 360) - 180;
      if (Math.abs(b.angularVel) < 45) {
        b.angleDeg *= Math.pow(0.28, clampedDt);
      }

      // Wall bounce using each object's individual dimensions
      const halfW = b.width * 0.5;
      const halfH = b.height * 0.5;
      let hitWall = false;

      if (b.x < halfW + 8) {
        b.x = halfW + 8;
        b.vx = Math.abs(b.vx) * wallRest;
        hitWall = true;
      } else if (b.x > this.width - halfW - 8) {
        b.x = this.width - halfW - 8;
        b.vx = -Math.abs(b.vx) * wallRest;
        hitWall = true;
      }

      if (b.y < halfH + 8) {
        b.y = halfH + 8;
        b.vy = Math.abs(b.vy) * wallRest;
        hitWall = true;
      } else if (b.y > this.height - halfH - 8) {
        b.y = this.height - halfH - 8;
        b.vy = -Math.abs(b.vy) * wallRest;
        hitWall = true;
      }

      if (hitWall && Math.hypot(b.vx, b.vy) > 80) {
        b.angularVel += (Math.random() - 0.5) * 110;
        ripples.push({
          normX: b.x / this.width,
          normY: b.y / this.height,
          radius: 0.032,
          strength: 0.3,
        });
      }
    }

    // 4. Mass-weighted momentum-conserving collisions between varied-shape bodies
    const cardRest = this.tuning.physics.cardRestitution;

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

            if (Math.abs(velAlongNormal) > 105 && ripples.length < 18) {
              ripples.push({
                normX: ((a.x + b.x) * 0.5) / this.width,
                normY: ((a.y + b.y) * 0.5) / this.height,
                radius: 0.028,
                strength: Math.min(0.34, Math.abs(velAlongNormal) / 850),
              });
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
