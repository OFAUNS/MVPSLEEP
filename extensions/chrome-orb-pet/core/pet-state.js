/**
 * Shared Pet Core — Pure Physics & Interaction State (`src/pet-core/pet-state.js`)
 * Zero DOM / Zero Chrome / Zero WebGL dependency (100% testable in Node.js).
 *
 * Implements:
 * - Drag & toss with elastic 4-wall screen edge bouncing
 * - True 3D no-slip rolling orthonormal matrix (Rodrigues + Gram-Schmidt, det === 1)
 * - Long-press mini-abyssal charge-up -> release bubble burst + gentle whisper
 * - Sleep-routine mood evaluation (`day` / `winddown` / `latenight`)
 */

import { PET_CONFIG, evaluateSleepMood, pickWhisperLine } from './pet-config.js';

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

export class PetOrbState {
  constructor({
    viewportWidth = 1280,
    viewportHeight = 800,
    bedtime = PET_CONFIG.defaultBedtime,
    forceLateNight = false,
    config = PET_CONFIG,
  } = {}) {
    this.config = config;
    this.viewportWidth = Math.max(200, viewportWidth);
    this.viewportHeight = Math.max(200, viewportHeight);
    this.radiusPx = (config.diameterPx ?? 68) * 0.5;
    this.marginPx = (config.edgeMarginPx ?? 18) + this.radiusPx;

    // Default bottom-right resting position
    this.x = this.viewportWidth - this.marginPx - 14;
    this.y = this.viewportHeight - this.marginPx - 20;
    this.vx = 0;
    this.vy = 0;

    // Interaction state
    this.isPressing = false;
    this.isDragging = false;
    this.pressStartMs = 0;
    this.pressStartX = 0;
    this.pressStartY = 0;
    this.dragOffsetX = 0;
    this.dragOffsetY = 0;
    this.lastMoveMs = 0;
    this.lastMoveX = 0;
    this.lastMoveY = 0;

    // Mini-abyssal charge & rebound pop
    this.chargeDepth = 0;
    this.reboundPop = 0;
    this.reboundVel = 0;
    this.apparentScale = 1;

    // Bouncing liquid droplets sprayed on charge release (auto-fade after 5.0s)
    this.droplets = [];
    this.dropletSeq = 1;

    // Sleep mood & whispers
    this.bedtime = bedtime;
    this.forceLateNight = Boolean(forceLateNight);
    this.sleepPhase = 'day';
    this.nightFactor = 0;
    this.whisperSeq = 0;
    this.lastAutoWhisperMs = 0;

    // 3D rolling state
    this.timeSec = 0;
    this.rotMatrix = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    this.omega = { x: 0.35, y: -0.28, z: 0.08 };
  }

  setViewport(width, height) {
    this.viewportWidth = Math.max(200, width);
    this.viewportHeight = Math.max(200, height);
    this.clampToBounds();
  }

  updateSettings({ bedtime, forceLateNight } = {}) {
    if (typeof bedtime === 'string' && bedtime.trim()) {
      this.bedtime = bedtime.trim();
    }
    if (typeof forceLateNight === 'boolean') {
      this.forceLateNight = forceLateNight;
    }
  }

  clampToBounds() {
    const minX = this.marginPx;
    const maxX = Math.max(minX, this.viewportWidth - this.marginPx);
    const minY = this.marginPx;
    const maxY = Math.max(minY, this.viewportHeight - this.marginPx);
    this.x = Math.max(minX, Math.min(maxX, this.x));
    this.y = Math.max(minY, Math.min(maxY, this.y));
  }

  brush(pointerVx = 0, pointerVy = 0) {
    this.omega.y += Math.max(-10, Math.min(10, pointerVx * 0.014));
    this.omega.x += Math.max(-10, Math.min(10, pointerVy * 0.014));
  }

  pointerDown(clientX, clientY, nowMs = 0) {
    this.isPressing = true;
    this.isDragging = false;
    this.pressStartMs = nowMs;
    this.pressStartX = clientX;
    this.pressStartY = clientY;
    this.dragOffsetX = this.x - clientX;
    this.dragOffsetY = this.y - clientY;
    this.lastMoveMs = nowMs;
    this.lastMoveX = clientX;
    this.lastMoveY = clientY;
    this.vx = 0;
    this.vy = 0;
    this.chargeDepth = 0;
    this.reboundPop = 0;
    this.reboundVel = 0;
  }

  pointerMove(clientX, clientY, nowMs = 0) {
    if (!this.isPressing) return;

    const movedDist = Math.hypot(clientX - this.pressStartX, clientY - this.pressStartY);
    if (!this.isDragging && movedDist >= (this.config.dragThresholdPx ?? 6)) {
      this.isDragging = true;
      this.chargeDepth = 0;
    }

    if (this.isDragging) {
      const dt = Math.max(0.008, (nowMs - this.lastMoveMs) / 1000);
      const nextX = clientX + this.dragOffsetX;
      const nextY = clientY + this.dragOffsetY;
      const instVx = (nextX - this.x) / dt;
      const instVy = (nextY - this.y) / dt;

      // Smooth velocity estimate for natural toss on release
      this.vx = this.vx * 0.45 + instVx * 0.55;
      this.vy = this.vy * 0.45 + instVy * 0.55;
      this.x = nextX;
      this.y = nextY;
      this.clampToBounds();

      // Roll the 3D sphere naturally along drag path
      this.omega.x = (this.vy / this.radiusPx) * 0.9;
      this.omega.y = (this.vx / this.radiusPx) * 0.9;
    }

    this.lastMoveMs = nowMs;
    this.lastMoveX = clientX;
    this.lastMoveY = clientY;
  }

  pointerUp(nowMs = 0, nowDate = new Date()) {
    if (!this.isPressing) return { burst: false, wasDrag: false };

    const wasDrag = this.isDragging;
    const releasedDepth = this.chargeDepth;
    this.isPressing = false;
    this.isDragging = false;
    this.chargeDepth = 0;

    if (wasDrag) {
      // Clamp throw speed and zero out stale velocity if pointer paused before release
      if (nowMs - this.lastMoveMs > 90) {
        this.vx *= 0.2;
        this.vy *= 0.2;
      }
      const speed = Math.hypot(this.vx, this.vy);
      const maxSpd = this.config.maxThrowSpeedPx ?? 1350;
      if (speed > maxSpd) {
        const s = maxSpd / speed;
        this.vx *= s;
        this.vy *= s;
      }
      return { burst: false, wasDrag: true };
    }

    if (releasedDepth > 0.12) {
      this.reboundPop = Math.min(0.32, 0.15 + Math.log2(1 + releasedDepth * 1.6) * 0.08);
      this.reboundVel = 0;
      this.omega.x += 5.2 + Math.min(4, releasedDepth);
      this.omega.y -= 4.6 + Math.min(4, releasedDepth);

      const spawnedDroplets = this.spawnBurstDroplets(releasedDepth);
      const whisper = pickWhisperLine(this.sleepPhase, nowDate, this.whisperSeq++, this.config);
      return {
        burst: true,
        wasDrag: false,
        chargeDepth: releasedDepth,
        bubbleCount: Math.min(12, 4 + Math.round(releasedDepth * 2)),
        dropletCount: spawnedDroplets.length,
        whisper,
      };
    }

    // Gentle tap feedback
    this.omega.x += 3.2;
    this.omega.y += 2.8;
    return { burst: false, wasDrag: false };
  }

  /**
   * Spray bouncing translucent liquid droplets radially from the sphere!
   * Count scales smoothly with accumulated `chargeDepth`; each droplet bounces off all 4 walls
   * and fades away cleanly after `lifetimeSec` (default 5.0s).
   */
  spawnBurstDroplets(chargeDepth = 0.5) {
    const cfg = this.config.burstDroplets || {};
    const minC = cfg.minCount ?? 2;
    const maxC = cfg.maxCount ?? 14;
    const maxActive = cfg.maxActiveCount ?? 24;
    const lifetimeSec = cfg.lifetimeSec ?? 5.0;
    const minSpd = cfg.minSpeedPx ?? 440;
    const maxSpd = cfg.maxSpeedPx ?? 980;
    const phrases = cfg.phrases || ['深呼吸', '該睡了'];
    const accents = cfg.accents || ['#38bdf8', '#67e8f9', '#a78bfa'];

    const energy = Math.log2(1 + chargeDepth * 2.2);
    const count = Math.min(maxC, Math.max(minC, Math.round(minC + energy * 3.8)));
    const spawned = [];

    for (let i = 0; i < count; i += 1) {
      const seq = this.dropletSeq++;
      const angle =
        (i / count) * Math.PI * 2 +
        this.timeSec * 1.9 +
        Math.sin(seq * 5.7) * 0.28;
      const speedRatio = 0.35 + ((seq * 37) % 65) / 100;
      const speed = Math.min(maxSpd, (minSpd + energy * 165) * (0.72 + speedRatio * 0.52));

      const sizeScale = 0.84 + ((seq * 23) % 36) / 100;
      const width = Math.round(78 * sizeScale);
      const height = Math.round(62 * sizeScale);
      const a = 42 + ((seq * 19) % 20);
      const b = 40 + ((seq * 29) % 22);
      const c = 44 + ((seq * 13) % 18);
      const d = 38 + ((seq * 31) % 22);

      const drop = {
        id: `pet-drop-${seq}`,
        x: this.x + Math.cos(angle) * 14,
        y: this.y + Math.sin(angle) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        width,
        height,
        radius: Math.round(Math.sqrt(width * height) * 0.44),
        borderRadiusCss: `${a}% ${100 - a}% ${b}% ${100 - b}% / ${c}% ${d}% ${100 - d}% ${100 - c}%`,
        accent: accents[seq % accents.length],
        text: phrases[seq % phrases.length],
        ageSec: 0,
        lifetimeSec,
        scale: 0.14,
        opacity: 1,
        jellyDeform: 0.42,
        jellyVel: -3.2,
        stretchAngleRad: angle,
        angleDeg: ((seq * 17) % 20) - 10,
        angularVel: (seq % 2 === 0 ? 1 : -1) * 24,
      };
      this.droplets.push(drop);
      spawned.push(drop);
    }

    while (this.droplets.length > maxActive) {
      this.droplets.shift();
    }
    return spawned;
  }

  step(dt, nowMs = 0, nowDate = new Date()) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.timeSec += clampedDt;

    // 1. Evaluate sleep mood & smooth nightFactor
    const mood = evaluateSleepMood(nowDate, this.bedtime, this.forceLateNight, this.config);
    this.sleepPhase = mood.phase;
    const nightLerp = 1 - Math.exp(-3.5 * clampedDt);
    this.nightFactor += (mood.nightFactor - this.nightFactor) * nightLerp;

    let autoWhisper = null;
    if (
      this.sleepPhase === 'latenight' &&
      !this.isPressing &&
      nowMs - this.lastAutoWhisperMs >= (this.config.lateNightWhisperIntervalMs ?? 180000)
    ) {
      this.lastAutoWhisperMs = nowMs;
      autoWhisper = pickWhisperLine('latenight', nowDate, this.whisperSeq++, this.config);
    }

    // 2. Unbounded long-press mini-abyssal charge-up (hold longer -> spray more bouncing droplets!)
    if (this.isPressing && !this.isDragging) {
      const heldMs = nowMs - this.pressStartMs;
      if (heldMs >= (this.config.longPressMs ?? 320)) {
        this.chargeDepth += 1.65 * clampedDt;
        const spinBoost = 1 + Math.log2(1 + this.chargeDepth);
        this.omega.z += 3.2 * spinBoost * clampedDt;
        this.omega.x += Math.sin(this.timeSec * 5.6) * 2.4 * spinBoost * clampedDt;
        this.omega.y += Math.cos(this.timeSec * 4.8) * 2.2 * spinBoost * clampedDt;
      }
    }

    // 3. Springy rebound pop settle
    if (Math.abs(this.reboundPop) > 0.001 || Math.abs(this.reboundVel) > 0.01) {
      this.reboundPop = Math.max(-0.08, Math.min(0.3, this.reboundPop + this.reboundVel * clampedDt));
      this.reboundVel -= 76 * this.reboundPop * clampedDt;
      this.reboundVel *= Math.pow(0.03, clampedDt);
      if (Math.abs(this.reboundPop) < 0.003 && Math.abs(this.reboundVel) < 0.03) {
        this.reboundPop = 0;
        this.reboundVel = 0;
      }
    }

    // Apparent scale: shrinks gently inward during long-press charge, pops out on release
    const chargeScale = 0.72 + 0.28 / (1 + this.chargeDepth * 1.1);
    this.apparentScale = chargeScale * (1 + this.reboundPop);

    // 4. Free-gliding toss & elastic 4-wall bounces
    let bouncedWall = false;
    if (!this.isPressing) {
      const speed = Math.hypot(this.vx, this.vy);
      if (speed > 2) {
        const drag = Math.pow(this.config.glideDrag ?? 0.945, clampedDt * 60);
        this.vx *= drag;
        this.vy *= drag;
        this.x += this.vx * clampedDt;
        this.y += this.vy * clampedDt;

        const minX = this.marginPx;
        const maxX = Math.max(minX, this.viewportWidth - this.marginPx);
        const minY = this.marginPx;
        const maxY = Math.max(minY, this.viewportHeight - this.marginPx);
        const rest = this.config.wallRestitution ?? 0.76;

        if (this.x < minX) {
          this.x = minX;
          this.vx = Math.abs(this.vx) * rest;
          bouncedWall = true;
        } else if (this.x > maxX) {
          this.x = maxX;
          this.vx = -Math.abs(this.vx) * rest;
          bouncedWall = true;
        }

        if (this.y < minY) {
          this.y = minY;
          this.vy = Math.abs(this.vy) * rest;
          bouncedWall = true;
        } else if (this.y > maxY) {
          this.y = maxY;
          this.vy = -Math.abs(this.vy) * rest;
          bouncedWall = true;
        }

        // Lock 3D rolling kinematics to linear motion
        const rollLock = 1 - Math.exp(-18 * clampedDt);
        const targetWx = (this.vy / this.radiusPx) * 1.05;
        const targetWy = (this.vx / this.radiusPx) * 1.05;
        this.omega.x += (targetWx - this.omega.x) * rollLock;
        this.omega.y += (targetWy - this.omega.y) * rollLock;
        this.omega.z *= Math.exp(-2.4 * clampedDt);
      } else {
        this.vx = 0;
        this.vy = 0;
        const damp = Math.exp(-1.7 * clampedDt);
        const ambientSpeed = this.sleepPhase === 'latenight' ? 0.16 : 0.26;
        this.omega.x = this.omega.x * damp + Math.sin(this.timeSec * 0.75) * ambientSpeed * clampedDt;
        this.omega.y = this.omega.y * damp + Math.cos(this.timeSec * 0.62) * ambientSpeed * clampedDt;
        this.omega.z *= damp;
      }
    }

    integrateRotationMatrix3(
      this.rotMatrix,
      this.omega.x,
      this.omega.y,
      this.omega.z,
      clampedDt
    );

    // 5. Update sprayed bouncing droplets (4-wall elastic bounce + jelly wobble + 5s auto-fade removal)
    const dCfg = this.config.burstDroplets || {};
    const dWallRest = dCfg.wallRestitution ?? 0.85;
    const dDrag = Math.pow(dCfg.drag ?? 0.992, clampedDt * 60);
    const fadeStart = dCfg.fadeOutStartSec ?? 4.15;

    for (let i = this.droplets.length - 1; i >= 0; i -= 1) {
      const d = this.droplets[i];
      d.ageSec += clampedDt;
      if (d.ageSec >= d.lifetimeSec) {
        this.droplets.splice(i, 1);
        continue;
      }

      // Smooth expansion on birth, then graceful shrink + fade during final 0.85s
      if (d.ageSec >= fadeStart) {
        const fadeT = Math.min(1, (d.ageSec - fadeStart) / Math.max(0.15, d.lifetimeSec - fadeStart));
        d.opacity = Math.max(0, 1 - fadeT);
        d.scale = 1 - fadeT * 0.72;
      } else {
        d.opacity = Math.min(1, d.ageSec * 8 + 0.35);
        d.scale = Math.min(1, d.scale + (1 - d.scale) * (1 - Math.exp(-12 * clampedDt)));
      }

      // Jelly squash & stretch oscillator
      if (Math.abs(d.jellyDeform) > 0.001 || Math.abs(d.jellyVel) > 0.005) {
        d.jellyVel += (-185 * d.jellyDeform - 9.5 * d.jellyVel) * clampedDt;
        d.jellyDeform = Math.max(-0.42, Math.min(0.42, d.jellyDeform + d.jellyVel * clampedDt));
      }

      d.vx *= dDrag;
      d.vy *= dDrag;
      d.x += d.vx * clampedDt;
      d.y += d.vy * clampedDt;
      d.angleDeg = Math.max(-20, Math.min(20, (d.angleDeg + d.angularVel * clampedDt) * Math.pow(0.35, clampedDt)));
      d.angularVel *= Math.pow(0.15, clampedDt);

      const halfW = d.width * 0.5;
      const halfH = d.height * 0.5;
      let hitWall = false;
      let wallAngle = 0;

      if (d.x < halfW + 6) {
        d.x = halfW + 6;
        d.vx = Math.abs(d.vx) * dWallRest;
        hitWall = true;
        wallAngle = 0;
      } else if (d.x > this.viewportWidth - halfW - 6) {
        d.x = this.viewportWidth - halfW - 6;
        d.vx = -Math.abs(d.vx) * dWallRest;
        hitWall = true;
        wallAngle = 0;
      }

      if (d.y < halfH + 6) {
        d.y = halfH + 6;
        d.vy = Math.abs(d.vy) * dWallRest;
        hitWall = true;
        wallAngle = Math.PI * 0.5;
      } else if (d.y > this.viewportHeight - halfH - 6) {
        d.y = this.viewportHeight - halfH - 6;
        d.vy = -Math.abs(d.vy) * dWallRest;
        hitWall = true;
        wallAngle = Math.PI * 0.5;
      }

      if (hitWall) {
        const spd = Math.hypot(d.vx, d.vy);
        d.stretchAngleRad = wallAngle;
        d.jellyVel -= Math.min(6.5, 1.4 + spd * 0.01);
      }
    }

    // Soft elastic collisions between sprayed droplets
    for (let i = 0; i < this.droplets.length; i += 1) {
      for (let j = i + 1; j < this.droplets.length; j += 1) {
        const a = this.droplets[i];
        const b = this.droplets[j];
        const minSep = a.radius + b.radius;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.5 && dist < minSep) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minSep - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
          const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (vn < 0) {
            const imp = -0.9 * vn;
            a.vx -= imp * nx;
            a.vy -= imp * ny;
            b.vx += imp * nx;
            b.vy += imp * ny;
            const colA = Math.atan2(ny, nx);
            a.stretchAngleRad = colA;
            b.stretchAngleRad = colA;
            a.jellyVel -= 2.4;
            b.jellyVel -= 2.4;
          }
        }
      }
    }

    return { bouncedWall, autoWhisper };
  }
}
