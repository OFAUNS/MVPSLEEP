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
      this.reboundPop = Math.min(0.28, 0.14 + releasedDepth * 0.06);
      this.reboundVel = 0;
      this.omega.x += 5.2;
      this.omega.y -= 4.6;
      const whisper = pickWhisperLine(this.sleepPhase, nowDate, this.whisperSeq++, this.config);
      return {
        burst: true,
        wasDrag: false,
        chargeDepth: releasedDepth,
        bubbleCount: 6,
        whisper,
      };
    }

    // Gentle tap feedback
    this.omega.x += 3.2;
    this.omega.y += 2.8;
    return { burst: false, wasDrag: false };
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

    // 2. Long-press mini-abyssal charge-up (when held still >= longPressMs)
    if (this.isPressing && !this.isDragging) {
      const heldMs = nowMs - this.pressStartMs;
      if (heldMs >= (this.config.longPressMs ?? 320)) {
        this.chargeDepth = Math.min(3.2, this.chargeDepth + 1.55 * clampedDt);
        this.omega.z += (2.8 + this.chargeDepth * 1.4) * clampedDt;
        this.omega.x += Math.sin(this.timeSec * 5.2) * 2.2 * clampedDt;
        this.omega.y += Math.cos(this.timeSec * 4.4) * 2.0 * clampedDt;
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

    return { bouncedWall, autoWhisper };
  }
}
